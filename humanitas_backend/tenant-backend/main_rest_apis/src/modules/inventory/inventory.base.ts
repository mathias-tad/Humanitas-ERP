import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { ActivityEventType } from '../activity-timeline/activity-timeline.types';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable,
  assertCompanyAssignable,
  companyFilter,
  defaultRecordBranch,
  defaultRecordCompany,
  isVisible,
  resolveCompanyScope,
  type CompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import { INBOUND_TYPES, isoDay, moveLotProblem } from './lots.rules';

/** The company and branch scope of an inventory request. Stock is always read through it. */
export type InventoryScope = CompanyScope;

/** Timeline entity types of inventory records. */
export const ENTITY = {
  warehouse: 'inventory_warehouse',
  location: 'inventory_location',
  transfer: 'inventory_transfer',
  move: 'inventory_move',
  count: 'inventory_count',
  lot: 'inventory_lot',
  config: 'inventory_product_config',
  orderpoint: 'inventory_orderpoint',
  putaway: 'inventory_putaway_rule',
  settings: 'inventory_settings',
  stockRoute: 'inventory_stock_route',
  consignment: 'inventory_consignment',
} as const;

/** A trimmed value, or null when it is blank, for text columns that must not store ''. */
export const blankToNull = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v);

/** The one move line `applyMove` needs to post. */
export interface LedgerMove {
  id: string;
  product_id: string;
  lot_id: string | null;
  from_location_id: string | null;
  to_location_id: string | null;
  quantity: string | number;
  /**
   * Cost applied to the RECEIVING quant on the inbound side (null = leave its existing cost
   * untouched). Outbound moves never change a quant's cost. The caller resolves the product's
   * cost_price here when no explicit cost was given, so a cost basis always reaches the engine.
   */
  inbound_cost?: number | null;
  /** Packages (featureslist §2): the package the stock is taken out of; none = loose stock first, then packed. */
  package_id?: string | null;
  /** The package the stock is put into on the receiving side; none = loose. */
  result_package_id?: string | null;
  /** Consignment: the contact who owns this stock, or null/undefined for company-owned. */
  owner_id?: string | null;
  company_id: string | null;
  branch_id: string | null;
}

/**
 * Shared plumbing of the Inventory services: tenant connection, company and branch scope,
 * product/lot lookups with scope and variant checks, numbering, the append-only stock ledger, and
 * history.
 *
 * Stock rules enforced here (schema notes in 20261123000001_inventory_core.sql):
 *  - inventory_quants is the only place a balance lives.
 *  - inventory_moves is append-only: a done move is never edited, it is reversed.
 *  - valuation arithmetic belongs to the Python calculation service (AGENTS.md rule 8);
 *    this class only records the quantities and costs and hands them over.
 *
 * Multi-company/branch (AGENTS.md rule 16): every record read goes through `findVisible`, so a
 * person can never see or move another company's or branch's stock.
 */
/** Locations that are not stock and keep no quants (see adjustQuant). */
export const NO_QUANT_USAGES = ['inventory', 'supplier', 'customer', 'production'];

export abstract class InventoryBase {
  protected abstract readonly databaseService: DatabaseService;
  protected abstract readonly timeline: ActivityTimelineService;

  protected async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /** The company and branch a new record belongs to, checked against the person's access. */
  protected placement(scope: InventoryScope, companyId?: string | null, branchId?: string | null) {
    const company = companyId !== undefined ? companyId : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, company);
    const branch = branchId !== undefined ? branchId : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branch);
    return { company_id: company ?? null, ...(branch ? { branch_id: branch } : {}) };
  }

  /** A record the scope may see, or 404. Never leaks the existence of another company's/branch's row. */
  protected async findVisible<T extends { company_id?: string | null; branch_id?: string | null }>(
    conn: Queryable,
    scope: InventoryScope,
    table: string,
    id: string,
    what: string,
    extraWhere = '',
  ): Promise<T> {
    if (!/^[a-z_]+$/.test(table)) throw new Error(`Unsafe table name: ${table}`);
    const [row] = await conn.query(
      `SELECT * FROM ${table} WHERE id = $1${extraWhere ? ` AND ${extraWhere}` : ''}`,
      [id],
    );
    if (!row || !isVisible(scope, row.company_id, row.branch_id)) {
      throw new NotFoundException(`That ${what} was not found`);
    }
    return row as T;
  }

  /**
   * A product usable in a move/adjust/count (rule 20): it must be visible in the scope and not a
   * variant parent. Returns the product with its cost basis and scope columns.
   */
  protected async visibleProduct(conn: Queryable, scope: InventoryScope, id: string): Promise<Record<string, unknown>> {
    const [p] = await conn.query(
      `SELECT id, name, sku, product_type, uom_id, cost_price, has_variants, is_active, company_id, branch_id
         FROM products WHERE id = $1`,
      [id],
    );
    if (!p) throw new NotFoundException('That product was not found');
    if (!isVisible(scope, p.company_id, p.branch_id)) {
      throw new NotFoundException('That product is not in your company or branch');
    }
    if (p.has_variants) {
      throw new BadRequestException('A product with variants cannot hold stock; pick one of its variants');
    }
    if (p.product_type === 'service') {
      throw new BadRequestException(`"${p.name}" is a service; services are not kept in stock`);
    }
    if (p.is_active === false) throw new BadRequestException(`"${p.name}" is archived; restore it before moving its stock`);
    return p as Record<string, unknown>;
  }

  /**
   * A location a move may use (rule 16): visible in the scope and able to hold stock. A view
   * location only groups others; an archived one takes nothing new.
   */
  protected async usableLocation(conn: Queryable, scope: InventoryScope, id: string): Promise<Record<string, unknown>> {
    const loc = await this.findVisible<Record<string, unknown>>(conn, scope, 'inventory_locations', id, 'location');
    if (loc.usage === 'view') throw new BadRequestException(`"${loc.name}" only groups other locations; choose a storage location`);
    if (loc.is_active === false) throw new BadRequestException(`"${loc.name}" is archived`);
    return loc;
  }

  /** Whether a product may go below zero: allowed on the product, or for the whole company. */
  protected async allowsNegative(conn: Queryable, productId: string, companyId: string | null): Promise<boolean> {
    const config = await this.config(conn, productId);
    if (config?.allow_negative) return true;
    return Boolean((await this.settingsFor(conn, companyId)).allow_negative_stock);
  }

  /** A lot/serial usable in a move/adjust/count (rule 16): visible and, when given, on this product. */
  protected async visibleLot(conn: Queryable, scope: InventoryScope, lotId: string, productId?: string): Promise<Record<string, unknown>> {
    const [lot] = await conn.query(`SELECT * FROM inventory_lots WHERE id = $1`, [lotId]);
    if (!lot) throw new BadRequestException('That lot or serial number was not found');
    if (productId && lot.product_id !== productId) throw new BadRequestException('That lot belongs to another product');
    if (!isVisible(scope, lot.company_id, lot.branch_id)) {
      throw new NotFoundException('That lot is not in your company or branch');
    }
    return lot as Record<string, unknown>;
  }

  protected record(
    ctx: CatalogContext,
    entityType: string,
    entityId: string,
    eventType: ActivityEventType,
    summary: string,
    payload?: Record<string, unknown>,
  ) {
    return this.timeline.record(ctx.tenantId, {
      entityType, entityId, eventType, moduleKey: 'inventory', summary, payload, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  /** The next document number of its kind for the company (WH/IN/00001, WH/CNT/00003…). */
  protected async nextNumber(conn: Queryable, kind: string, companyId: string | null): Promise<string> {
    const [row] = await conn.query(
      `INSERT INTO inventory_sequences (kind, prefix, next_number, company_id)
       -- A company's first counter takes the shared prefix (WH/IN/…), never an empty one.
       -- Explicit casts: $1 is both a value and a comparison, which PostgreSQL 16 refuses untyped.
       VALUES ($1::varchar, COALESCE((SELECT s.prefix FROM inventory_sequences s WHERE s.kind = $1::varchar AND s.company_id IS NULL LIMIT 1), ''), 2, $2::uuid)
       ON CONFLICT (kind, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = inventory_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [kind, companyId],
    );
    if (!row) throw new BadRequestException('Could not number this document');
    const prefix = String(row.prefix ?? '').trim();
    const n = Number(row.n ?? 1);
    return `${prefix}${String(n).padStart(prefix ? 5 : 1, '0')}`;
  }

  /**
   * Post one move onto the stock quants and stamp its ledger row done.
   *
   * Runs inside the caller's `conn.transaction(...)` so a transfer or a stocktake is all-or-nothing.
   * The `FOR UPDATE` lock on the quant (in adjustQuant) is what serialises concurrent moves; it
   * holds for the whole transaction.
   *
   *  - outbound (the source quant) NEVER changes the quant's unit_cost;
   *  - inbound applies `inbound_cost` to the receiving quant; when it is null the existing cost is
   *    left untouched (the caller resolves the product's cost_price into it).
   */
  protected async applyMove(
    conn: Queryable,
    move: LedgerMove,
    opts: { allowNegative: boolean; actorId?: string | null },
  ): Promise<void> {
    const qty = Number(move.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new BadRequestException('A move must carry a quantity greater than zero');
    }
    if (move.from_location_id) await this.adjustQuant(conn, move, -qty, null, opts);
    if (move.to_location_id) await this.adjustQuant(conn, move, qty, move.inbound_cost ?? null, opts);
    await conn.query(
      `UPDATE inventory_moves SET state = 'done', done_quantity = $1, done_at = now(), updated_at = now() WHERE id = $2`,
      [qty, move.id],
    );
  }

  /** Upsert one side of a move onto its quant, refusing to go below zero unless negative stock is on. */
  private async adjustQuant(
    conn: Queryable,
    move: LedgerMove,
    delta: number,
    cost: number | null,
    opts: { allowNegative: boolean; actorId?: string | null },
  ): Promise<void> {
    const locationId = delta < 0 ? move.from_location_id : move.to_location_id;
    // The other side of an adjustment (Inventory adjustment) and the supplier, customer and
    // production locations are not stock: they keep no quants, so nothing that sums quants (archive
    // checks, valuation, reports) ever counts them, and they never run short (rule 24.32).
    const [where] = await conn.query(`SELECT usage FROM inventory_locations WHERE id = $1`, [locationId]);
    if (NO_QUANT_USAGES.includes(String(where?.usage ?? ''))) return;
    // A quant is one product, lot, package and owner in one location; loose stock has no package.
    const packageId = (delta < 0 ? move.package_id : move.result_package_id) ?? null;
    const ownerId = move.owner_id ?? null;
    const [existing] = await conn.query(
      `SELECT id, quantity FROM inventory_quants
        WHERE product_id = $1 AND location_id = $2 AND lot_id IS NOT DISTINCT FROM $3
              AND package_id IS NOT DISTINCT FROM $4 AND owner_id IS NOT DISTINCT FROM $5
        FOR UPDATE`,
      [move.product_id, locationId, move.lot_id, packageId, ownerId],
    );
    let next = Number(existing?.quantity ?? 0) + delta;
    if (next < 0 && delta < 0 && !move.package_id) {
      // Not enough loose stock and no package named: take the rest out of the packages there
      // (oldest first), so packed stock is never stuck. Those packages simply hold less.
      let short = -next;
      const packed = await conn.query(
        `SELECT id, quantity, package_id FROM inventory_quants
          WHERE product_id = $1 AND location_id = $2 AND lot_id IS NOT DISTINCT FROM $3
                AND owner_id IS NOT DISTINCT FROM $4 AND package_id IS NOT NULL AND quantity > 0
          ORDER BY created_at, id FOR UPDATE`,
        [move.product_id, locationId, move.lot_id, ownerId],
      );
      for (const q of packed as { id: string; quantity: string | number }[]) {
        if (short <= 0) break;
        const take = Math.min(short, Number(q.quantity));
        await conn.query(`UPDATE inventory_quants SET quantity = $1, updated_at = now() WHERE id = $2`, [Number(q.quantity) - take, q.id]);
        short = Math.round((short - take) * 10_000) / 10_000;
      }
      next = short > 0 ? -short : 0;
      if (next === 0 && !existing) return;
    }
    if (next < 0 && !opts.allowNegative) {
      throw new BadRequestException(
        'There is not enough stock in that location; turn on negative stock in Inventory Settings, or receive stock first',
      );
    }
    if (existing) {
      // Only an inbound side with an explicit cost moves the quant's cost; everything else keeps it.
      if (delta > 0 && cost != null) {
        await conn.query(
          `UPDATE inventory_quants SET quantity = $1, unit_cost = $2, updated_at = now() WHERE id = $3`,
          [next, cost, existing.id],
        );
      } else {
        await conn.query(`UPDATE inventory_quants SET quantity = $1, updated_at = now() WHERE id = $2`, [next, existing.id]);
      }
      return;
    }
    // A brand-new quant: carry the inbound cost when there is one, otherwise zero (the valuation
    // engine owns the authoritative layers).
    const unitCost = delta > 0 && cost != null ? cost : 0;
    await conn.query(
      `INSERT INTO inventory_quants (product_id, location_id, lot_id, quantity, unit_cost, company_id, branch_id, package_id, owner_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [move.product_id, locationId, move.lot_id, next, unitCost, move.company_id, move.branch_id, packageId, ownerId],
    );
  }

  /**
   * Moves as the valuation engine must see them. The engine reads a move's direction from which side
   * is empty: no source = inbound (adds a layer), no destination = outbound (consumes layers), both =
   * internal (value moves with the stock). Virtual locations (Inventory adjustment, scrap, supplier,
   * customer, production) are outside the stock, so they are sent as empty: a loss into the
   * adjustment or scrap location consumes layers and a gain out of it adds one. Transit stays a
   * stock location (the goods keep their value on the road). A location that is not found keeps its id.
   */
  protected async forValuation<T extends { from_location_id?: string | null; to_location_id?: string | null }>(conn: Queryable, moves: T[]): Promise<T[]> {
    const ids = [...new Set(moves.flatMap((m) => [m.from_location_id, m.to_location_id]).filter((x): x is string => !!x))];
    if (!ids.length) return moves;
    const rows = ((await conn.query(`SELECT id, usage FROM inventory_locations WHERE id = ANY($1::uuid[])`, [ids])) ?? []) as { id: string; usage: string }[];
    const outside = new Set(rows.filter((r) => r.usage !== 'internal' && r.usage !== 'transit').map((r) => String(r.id)));
    if (!outside.size) return moves;
    return moves.map((m) => ({
      ...m,
      from_location_id: m.from_location_id && outside.has(m.from_location_id) ? null : (m.from_location_id ?? null),
      to_location_id: m.to_location_id && outside.has(m.to_location_id) ? null : (m.to_location_id ?? null),
    }));
  }

  // ── Reservations (featureslist §4 "stock reservation upon SO confirmation") ─────────
  //
  // An open transfer that takes stock out of a warehouse (a delivery, or the Pick step of one, an
  // internal transfer, a return to a vendor) can hold the free stock it needs. Each hold is one row
  // of inventory_reservations (move, quant, quantity) and adds to the quant's reserved_quantity, so
  // free stock (quantity − reserved) is what nobody has promised yet. Holds are released when the
  // transfer is marked done (just before its stock moves) or cancelled.

  /** Transfers whose stock leaves a warehouse and so can hold stock. */
  protected canReserve(t: Record<string, unknown>): boolean {
    const type = String(t.transfer_type);
    if (!t.from_warehouse_id || ['done', 'cancelled'].includes(String(t.state))) return false;
    if (type === 'delivery') return !t.step || t.step === 'pick';
    if (type === 'internal') return !t.step || t.step === 'dispatch';
    return type === 'return_out';
  }

  /**
   * Hold the free stock each open line of the transfer still needs, in its source warehouse (or
   * its source location and the locations under it), first-expiring then oldest first; lots on hold
   * and staging locations are skipped. Runs inside the caller's transaction. Returns, per line, how
   * much it needs and how much is held.
   */
  protected async reserveTransfer(m: Queryable, t: Record<string, unknown>): Promise<{ move_id: string; product_id: string; quantity: number; reserved: number }[]> {
    if (!this.canReserve(t)) return [];
    const moves = (await m.query(
      `SELECT mv.id, mv.product_id, mv.lot_id, mv.from_location_id, mv.quantity, mv.company_id, mv.branch_id,
              COALESCE((SELECT sum(r.quantity) FROM inventory_reservations r WHERE r.move_id = mv.id), 0) AS reserved
         FROM inventory_moves mv
        WHERE mv.transfer_id = $1 AND mv.state NOT IN ('done', 'cancelled')
        ORDER BY mv.created_at, mv.id`,
      [t.id],
    )) as Record<string, any>[];
    const out: { move_id: string; product_id: string; quantity: number; reserved: number }[] = [];
    for (const mv of moves) {
      const need = Math.round((Number(mv.quantity) - Number(mv.reserved)) * 10_000) / 10_000;
      let held = Number(mv.reserved);
      if (need > 0) {
        const quants = (await m.query(
          `WITH RECURSIVE tree AS (
             SELECT id FROM inventory_locations WHERE id = $3
             UNION ALL SELECT c.id FROM inventory_locations c JOIN tree ON c.parent_id = tree.id
           )
           SELECT q.id, q.location_id, q.lot_id, (q.quantity - q.reserved_quantity) AS free
             FROM inventory_quants q
             JOIN inventory_locations loc ON loc.id = q.location_id
             LEFT JOIN inventory_lots l ON l.id = q.lot_id
            WHERE q.product_id = $1 AND loc.warehouse_id = $2 AND loc.usage = 'internal' AND loc.is_active
              AND q.owner_id IS NULL
              AND NOT COALESCE(loc.is_staging, false)
              AND ($3::uuid IS NULL OR loc.id IN (SELECT id FROM tree))
              AND ($4::uuid IS NULL OR q.lot_id = $4)
              AND COALESCE(l.quality_state, 'available') = 'available'
              AND (q.quantity - q.reserved_quantity) > 0
            ORDER BY l.expiry_date NULLS LAST, q.created_at, q.id
            FOR UPDATE OF q`,
          [mv.product_id, t.from_warehouse_id, mv.from_location_id ?? null, mv.lot_id ?? null],
        )) as Record<string, any>[];
        let left = need;
        for (const q of quants) {
          if (left <= 0) break;
          const take = Math.min(left, Number(q.free));
          if (take <= 0) continue;
          await m.query(`UPDATE inventory_quants SET reserved_quantity = reserved_quantity + $1, updated_at = now() WHERE id = $2`, [take, q.id]);
          await m.query(
            `INSERT INTO inventory_reservations (move_id, quant_id, quantity, company_id, branch_id) VALUES ($1, $2, $3, $4, $5)`,
            [mv.id, q.id, take, mv.company_id ?? null, mv.branch_id ?? null],
          );
          left = Math.round((left - take) * 10_000) / 10_000;
          held = Math.round((held + take) * 10_000) / 10_000;
        }
      }
      out.push({ move_id: String(mv.id), product_id: String(mv.product_id), quantity: Number(mv.quantity), reserved: held });
    }
    return out;
  }

  /**
   * Release every hold of a transfer (inside the caller's transaction). Returns, for each line whose
   * holds all sat in one location and lot, that location and lot, so the goods are taken from where
   * they were held.
   */
  protected async releaseTransfer(m: Queryable, transferId: string): Promise<Map<string, { location_id: string; lot_id: string | null }>> {
    const rows = (await m.query(
      `SELECT r.id, r.move_id, r.quant_id, r.quantity, q.location_id, q.lot_id
         FROM inventory_reservations r
         JOIN inventory_moves mv ON mv.id = r.move_id
         LEFT JOIN inventory_quants q ON q.id = r.quant_id
        WHERE mv.transfer_id = $1`,
      [transferId],
    )) as Record<string, any>[];
    const sources = new Map<string, { location_id: string; lot_id: string | null } | null>();
    for (const r of rows) {
      if (r.quant_id) {
        await m.query(`UPDATE inventory_quants SET reserved_quantity = GREATEST(reserved_quantity - $1, 0), updated_at = now() WHERE id = $2`, [r.quantity, r.quant_id]);
      }
      const key = String(r.move_id);
      const here = r.location_id ? { location_id: String(r.location_id), lot_id: (r.lot_id as string | null) ?? null } : null;
      const before = sources.get(key);
      if (before === undefined) sources.set(key, here);
      else if (before && (!here || before.location_id !== here.location_id || before.lot_id !== here.lot_id)) sources.set(key, null);
    }
    if (rows.length) {
      await m.query(`DELETE FROM inventory_reservations r USING inventory_moves mv WHERE mv.id = r.move_id AND mv.transfer_id = $1`, [transferId]);
    }
    const out = new Map<string, { location_id: string; lot_id: string | null }>();
    for (const [k, v] of sources) if (v) out.set(k, v);
    return out;
  }

  /** A product's inventory configuration, created with the defaults the first time it is needed. */
  protected async config(conn: Queryable, productId: string): Promise<Record<string, unknown>> {
    const [existing] = await conn.query(`SELECT * FROM inventory_product_config WHERE product_id = $1`, [productId]);
    if (existing) return existing;
    const [created] = await conn.query(
      // A new product starts with its company's default costing method and expiry alert (Inventory Settings).
      `INSERT INTO inventory_product_config (product_id, costing_method, expiry_warn_days)
       SELECT $1::uuid, COALESCE(s.default_costing_method, 'fifo'), COALESCE(s.expiry_warn_days, 30)
         FROM (SELECT 1) AS one
         LEFT JOIN products p ON p.id = $1::uuid
         LEFT JOIN LATERAL (
           SELECT st.default_costing_method, st.expiry_warn_days FROM inventory_settings st
            WHERE st.company_id = p.company_id OR st.company_id IS NULL
            ORDER BY (st.company_id IS NULL) LIMIT 1
         ) s ON true
       ON CONFLICT (product_id) DO UPDATE SET updated_at = now() RETURNING *`,
      [productId],
    );
    return created;
  }

  /**
   * Inventory settings for a record's company (the switcher's, rule 16): the company's own row if it
   * has one, else the shared (company NULL) row, else the built-in defaults.
   */
  protected async settingsFor(conn: Queryable, company: string | null): Promise<Record<string, unknown>> {
    let s: Record<string, unknown> | undefined;
    if (company) s = (await conn.query(`SELECT * FROM inventory_settings WHERE company_id = $1 LIMIT 1`, [company]))[0];
    if (!s) s = (await conn.query(`SELECT * FROM inventory_settings WHERE company_id IS NULL LIMIT 1`))[0];
    return s ?? {
      default_costing_method: 'fifo', default_removal_strategy: 'fefo', allow_negative_stock: false,
      auto_reserve: true, receipt_steps: 1, delivery_steps: 1, expiry_warn_days: 30, low_stock_alert: true,
      transit_between_warehouses: true, transit_alert_days: 7, count_approval_value: null, dispatch_scan_required: false,
    };
  }

  /**
   * What stops a transfer's lines from posting for lot reasons (featureslist §2): a tracked product
   * without its lot or serial, a serial line of more than one, the same serial twice, a serial that
   * is already in stock being received again, and a quarantined, recalled, rejected or expired lot
   * going out. Empty when the lines may post.
   */
  protected async lotProblems(conn: Queryable, transferType: string, moves: Record<string, unknown>[]): Promise<string[]> {
    const today = isoDay(new Date()) as string;
    const problems: string[] = [];
    const tracking = new Map<string, string>();
    const serials = new Set<string>();
    for (const m of moves) {
      const productId = String(m.product_id);
      if (!tracking.has(productId)) {
        const [c] = await conn.query(`SELECT tracking FROM inventory_product_config WHERE product_id = $1`, [productId]);
        tracking.set(productId, String(c?.tracking ?? 'none'));
      }
      const kind = tracking.get(productId) as string;
      const lotId = (m.lot_id as string | null) ?? null;
      const [lot] = lotId ? await conn.query(`SELECT name, quality_state, expiry_date FROM inventory_lots WHERE id = $1`, [lotId]) : [];
      const problem = moveLotProblem({ product_name: m.product_name as string, quantity: m.quantity as string, lot_id: lotId }, kind, transferType, lot ?? null, today);
      if (problem) { problems.push(problem); continue; }
      if (kind !== 'serial' || !lotId) continue;
      if (serials.has(lotId)) problems.push(`Serial ${lot?.name ?? lotId} is on this transfer twice`);
      serials.add(lotId);
      if (INBOUND_TYPES.includes(transferType)) {
        const [held] = await conn.query(
          `SELECT COALESCE(sum(q.quantity), 0) AS qty FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
            WHERE q.lot_id = $1 AND loc.usage = 'internal' AND q.owner_id IS NULL`,
          [lotId],
        );
        if (Number(held?.qty ?? 0) > 0) problems.push(`Serial ${lot?.name ?? lotId} is already in stock; a serial number is one item`);
      }
    }
    return problems;
  }

  /** Postgres unique-constraint errors as readable conflicts. */
  protected rethrow(e: unknown): never {
    const err = e as { code?: string; constraint?: string };
    if (err?.code === '23505') {
      const messages: Record<string, string> = {
        uq_inventory_warehouses_code: 'Another warehouse already uses this code in this company',
        uq_inventory_locations_code: 'This warehouse already has a location with this code',
        uq_inventory_locations_barcode: 'Another location already uses this barcode',
        uq_inventory_transfers_name: 'Another transfer already has this number',
        uq_inventory_counts_name: 'Another stocktake already has this number',
        uq_inventory_product_config_product: 'This product already has inventory settings',
        uq_inventory_orderpoints: 'This product already has a reorder point in that warehouse',
        uq_inventory_lots_product_name: 'This product already has a lot or serial with this name',
        uq_inventory_sequences: 'This numbering counter already exists',
      };
      throw new ConflictException(messages[err.constraint ?? ''] ?? 'This would duplicate an existing record');
    }
    throw e;
  }

  /** The scope filter for a listing query, or null when the person sees everything. */
  protected scopeFilter(scope: InventoryScope, alias: string, params: unknown[]): { sql: string; param: unknown[] } | null {
    const f = companyFilter(scope, alias, params.length + 1);
    // The filter has ONE placeholder ($n::uuid[]) for the whole list of ids. Callers spread
    // `param` into their parameters, so it carries the list as its only element; spreading the
    // ids themselves sent 'id'::uuid[] (a malformed array) to Postgres for anyone with a
    // company or branch picked.
    return f ? { sql: f.sql, param: [f.param] } : null;
  }

  /** The warehouse's virtual Inventory adjustment location (usage = 'inventory'), created on first use. */
  protected async adjustmentLocation(
    conn: Queryable,
    warehouseId: string | null | undefined,
    actorId?: string | null,
  ): Promise<string | null> {
    if (!warehouseId) return null;
    const [found] = await conn.query(
      `SELECT id FROM inventory_locations WHERE warehouse_id = $1 AND usage = 'inventory' AND is_active ORDER BY created_at LIMIT 1`,
      [warehouseId],
    );
    if (found?.id) return String(found.id);
    const [wh] = await conn.query(
      `SELECT id, code, name, view_location_id, company_id, branch_id FROM inventory_warehouses WHERE id = $1`,
      [warehouseId],
    );
    if (!wh) return null;
    const code = `${wh.code}/ADJ`;
    const [created] = await conn.query(
      `INSERT INTO inventory_locations (warehouse_id, parent_id, code, name, usage, is_staging, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, 'inventory', false, $5, $6, $7, $7)
       ON CONFLICT DO NOTHING RETURNING id`,
      [warehouseId, wh.view_location_id ?? null, code, `${wh.name} Inventory adjustment`, wh.company_id ?? null, wh.branch_id ?? null, actorId ?? null],
    );
    if (created?.id) return String(created.id);
    const [again] = await conn.query(
      `SELECT id FROM inventory_locations WHERE warehouse_id = $1 AND lower(code) = lower($2) LIMIT 1`,
      [warehouseId, code],
    );
    return again?.id ? String(again.id) : null;
  }

  /** The warehouse's Damaged / Quarantine internal staging location (is_staging = true), created on first use. */
  protected async stagingLocation(
    conn: Queryable,
    warehouseId: string,
    actorId?: string | null,
  ): Promise<{ id: string; code: string; name: string }> {
    const [found] = await conn.query(
      `SELECT id, code, name FROM inventory_locations WHERE warehouse_id = $1 AND is_staging = true AND is_active ORDER BY created_at LIMIT 1`,
      [warehouseId],
    );
    if (found?.id) return { id: String(found.id), code: String(found.code), name: String(found.name) };
    const [wh] = await conn.query(
      `SELECT id, code, name, view_location_id, company_id, branch_id FROM inventory_warehouses WHERE id = $1`,
      [warehouseId],
    );
    if (!wh) throw new NotFoundException('That warehouse no longer exists');
    const code = `${wh.code}/QUARANTINE`;
    const name = `${wh.name} Damaged / Quarantine`;
    const [created] = await conn.query(
      `INSERT INTO inventory_locations (warehouse_id, parent_id, code, name, usage, is_staging, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, 'internal', true, $5, $6, $7, $7)
       ON CONFLICT DO NOTHING RETURNING id, code, name`,
      [warehouseId, wh.view_location_id ?? null, code, name, wh.company_id ?? null, wh.branch_id ?? null, actorId ?? null],
    );
    if (created?.id) return { id: String(created.id), code: String(created.code), name: String(created.name) };
    const [again] = await conn.query(
      `SELECT id, code, name FROM inventory_locations WHERE warehouse_id = $1 AND lower(code) = lower($2) LIMIT 1`,
      [warehouseId, code],
    );
    if (!again?.id) throw new BadRequestException('Could not set up the staging location');
    return { id: String(again.id), code: String(again.code), name: String(again.name) };
  }
}
