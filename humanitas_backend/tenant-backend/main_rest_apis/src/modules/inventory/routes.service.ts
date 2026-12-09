import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { Queryable } from '../../common/records/record-scope';
import { InventoryBase, ENTITY, blankToNull, type LedgerMove } from './inventory.base';
import {
  STEP_LABELS, deliveryPlan, deliverySteps, missingLocations, nextReceiptStep, putawayTarget, receptionSteps, ruleProblem,
  type PutawayRule, type RouteLocations, type Step,
} from './routes.rules';
import type {
  CreatePutawayRuleDto, ListOperationsQueryDto, ListPutawayRulesQueryDto, PutawayPreviewQueryDto, SetRoutesDto, UpdatePutawayRuleDto,
} from './routes.dto';

type Row = Record<string, unknown>;

/** The order steps are shown in, whatever order they were created in. */
const STEP_ORDER: Record<string, number> = { receive: 0, quality: 1, store: 2, pick: 3, pack: 4, ship: 5, dispatch: 6, arrival: 7 };
const RECEIPT_TYPES = ['receipt'];

/** The locations a route may need, created on first use like Odoo does. */
const ROUTE_LOCATIONS = {
  input: { key: 'input_location_id', code: 'IN', name: 'Input' },
  quality: { key: 'quality_location_id', code: 'QC', name: 'Quality Control' },
  pack: { key: 'pack_location_id', code: 'PACK', name: 'Packing Zone' },
  output: { key: 'output_location_id', code: 'OUT', name: 'Output' },
} as const;

export const locationsOf = (wh: Row): RouteLocations => ({
  input: (wh.input_location_id as string | null) ?? null,
  quality: (wh.quality_location_id as string | null) ?? null,
  stock: (wh.stock_location_id as string | null) ?? null,
  pack: (wh.pack_location_id as string | null) ?? null,
  output: (wh.output_location_id as string | null) ?? null,
});

/**
 * Warehouse routes, chained steps and putaway (featureslist §2; Odoo routes and putaway rules).
 *
 *  - A warehouse receives in 1, 2 or 3 steps and delivers in 1, 2 or 3 steps.
 *  - Receipts: when a receipt (or its quality check) is done, the next step is created ready to do
 *    with exactly what was received, lots included, from where it landed.
 *  - Deliveries: when a delivery is marked To do (or validated) at a warehouse that picks first,
 *    the Pick (and Pack) transfers are created and the delivery waits; each done step rebuilds the
 *    next one's lines from what it really moved, and the delivery is ready once the last is done.
 *  - Cancelling a step cancels every open step of its chain.
 *  - Putaway rules redirect what arrives in a location, applied when a transfer is validated.
 * The hooks run inside the transfer's own transaction, so a chain is never left half made.
 */
@Injectable()
export class InventoryRoutesService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  // ── Warehouse routes ───────────────────────────────────────────────────────────────

  async getRoutes(ctx: CatalogContext, warehouseId: string) {
    const { conn, scope } = await this.open(ctx);
    const wh = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_warehouses', warehouseId, 'warehouse');
    return this.describe(conn, wh);
  }

  async setRoutes(ctx: CatalogContext, warehouseId: string, dto: SetRoutesDto) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_warehouses', warehouseId, 'warehouse');
    const reception = dto.reception_steps ?? String(before.reception_steps ?? 'one_step');
    const delivery = dto.delivery_steps ?? String(before.delivery_steps ?? 'ship_only');
    if (!before.stock_location_id) throw new BadRequestException(`Warehouse ${before.name} has no stock location; set it up first`);
    await conn.transaction(async (m: Queryable) => {
      for (const need of missingLocations(reception, delivery, locationsOf(before))) {
        const spec = ROUTE_LOCATIONS[need];
        const [loc] = await m.query(
          `INSERT INTO inventory_locations (warehouse_id, parent_id, code, name, usage, company_id, branch_id, created_by, updated_by)
           VALUES ($1, $2, $3, $4, 'internal', $5, $6, $7, $7)
           ON CONFLICT DO NOTHING RETURNING id`,
          [warehouseId, before.view_location_id ?? null, `${before.code}/${spec.code}`, `${before.name} ${spec.name}`,
            before.company_id ?? null, before.branch_id ?? null, ctx.user?.sub ?? null],
        );
        // The code is taken already (an older location): use that one.
        const id = loc?.id ?? (await m.query(
          `SELECT id FROM inventory_locations WHERE warehouse_id = $1 AND lower(code) = lower($2)`, [warehouseId, `${before.code}/${spec.code}`],
        ))[0]?.id;
        if (!id) throw new BadRequestException(`Could not set up the ${spec.name} location`);
        await m.query(`UPDATE inventory_warehouses SET ${spec.key} = $1 WHERE id = $2`, [id, warehouseId]);
      }
      await m.query(
        `UPDATE inventory_warehouses SET reception_steps = $1, delivery_steps = $2, updated_by = $3, updated_at = now() WHERE id = $4`,
        [reception, delivery, ctx.user?.sub ?? null, warehouseId],
      );
    });
    const after = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_warehouses', warehouseId, 'warehouse');
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.warehouse, entityId: warehouseId, moduleKey: 'inventory', before, after,
      fields: { reception_steps: 'Receipts', delivery_steps: 'Deliveries' }, actorId: ctx.user?.sub, client: ctx.client,
    });
    return this.describe(conn, after);
  }

  private async describe(conn: Queryable, wh: Row) {
    const l = locationsOf(wh);
    const ids = Object.values(l).filter(Boolean) as string[];
    const codes = new Map<string, string>();
    if (ids.length) {
      for (const r of (await conn.query(`SELECT id, code FROM inventory_locations WHERE id = ANY($1::uuid[])`, [ids])) as Row[]) codes.set(String(r.id), String(r.code));
    }
    const code = (id: string | null) => (id ? codes.get(id) ?? null : null);
    const reception = String(wh.reception_steps ?? 'one_step');
    const delivery = String(wh.delivery_steps ?? 'ship_only');
    return {
      warehouse_id: wh.id, warehouse_name: wh.name, reception_steps: reception, delivery_steps: delivery,
      locations: { input: code(l.input), quality: code(l.quality), stock: code(l.stock), pack: code(l.pack), output: code(l.output) },
      reception_flow: receptionSteps(reception as never).map((s) => STEP_LABELS[s]),
      delivery_flow: deliverySteps(delivery as never).map((s) => STEP_LABELS[s]),
    };
  }

  // ── Hooks for TransfersService (inside its transaction) ─────────────────────────────

  /**
   * Mark To do / validate of a delivery at a warehouse that picks first: create the Pick (and Pack)
   * transfers with the delivery's lines and make the delivery wait for them. Null when the
   * delivery ships in one step or is already planned.
   */
  async planDelivery(conn: Queryable, t: Row, actorId?: string | null): Promise<{ id: string; name: string; step: Step } | null> {
    if (t.transfer_type !== 'delivery' || t.step || !t.from_warehouse_id) return null;
    const [wh] = (await conn.query(`SELECT * FROM inventory_warehouses WHERE id = $1`, [t.from_warehouse_id])) as Row[];
    if (!wh || String(wh.delivery_steps ?? 'ship_only') === 'ship_only') return null;
    const l = locationsOf(wh);
    const plan = deliveryPlan(String(wh.delivery_steps), l);
    if (plan.some((p) => p.step !== 'ship' && (!p.from || !p.to))) {
      throw new BadRequestException(`Warehouse ${wh.name} is missing a Packing or Output location; save its routes again`);
    }
    const moves = (await conn.query(
      `SELECT * FROM inventory_moves WHERE transfer_id = $1 AND state IN ('draft', 'confirmed', 'assigned') ORDER BY created_at, id`, [t.id],
    )) as Row[];
    if (!moves.length) throw new BadRequestException('This delivery has no lines to pick');
    // The caller runs this inside its transaction, so the chain is made whole or not at all.
    const m = conn;
    let first = null as { id: string; name: string; step: Step } | null;
    {
      let previous: string | null = null;
      for (const [i, p] of plan.filter((x) => x.step !== 'ship').entries()) {
        const created = await this.createStep(m, t, wh, p.step, i === 0 ? 'ready' : 'waiting', previous, actorId,
          moves.map((mv) => ({ ...mv, from_location_id: i === 0 ? (mv.from_location_id ?? p.from) : p.from, to_location_id: p.to })));
        if (previous) await m.query(`UPDATE inventory_transfers SET next_transfer_id = $1 WHERE id = $2`, [created.id, previous]);
        previous = created.id;
        if (!first) first = { id: created.id, name: created.name, step: p.step };
      }
      await m.query(`UPDATE inventory_transfers SET next_transfer_id = $1 WHERE id = $2`, [t.id, previous]);
      await m.query(
        `UPDATE inventory_transfers SET step = 'ship', state = 'waiting', chain_id = $1, previous_transfer_id = $2, updated_by = $3, updated_at = now() WHERE id = $1`,
        [t.id, previous, actorId ?? null],
      );
      // The delivery now ships what was picked: from Output.
      await m.query(`UPDATE inventory_moves SET from_location_id = $1, updated_at = now() WHERE transfer_id = $2 AND state IN ('draft', 'confirmed', 'assigned')`,
        [l.output, t.id]);
    }
    return first;
  }

  /** Why a waiting transfer cannot be validated yet. */
  async waitingMessage(conn: Queryable, t: Row): Promise<string> {
    const [prev] = t.previous_transfer_id
      ? ((await conn.query(`SELECT name, step, state FROM inventory_transfers WHERE id = $1`, [t.previous_transfer_id])) as Row[])
      : [];
    if (!prev) return `${t.name} is waiting for another operation`;
    return `${t.name} waits for ${prev.name} (${STEP_LABELS[prev.step as Step] ?? 'previous step'}); do that one first`;
  }

  /**
   * A transfer was just done (inside its transaction): set up what comes next.
   *  - It has a next step (a pick before a pack or a delivery): rebuild that step's lines from what
   *    was really moved, lots included, and make it ready.
   *  - It is a receipt or quality check at a multi-step warehouse: create the next step ready to do.
   */
  async afterDone(conn: Queryable, t: Row, done: LedgerMove[], actorId?: string | null): Promise<{ id: string; name: string; step: Step } | null> {
    if (t.next_transfer_id) {
      const [next] = (await conn.query(`SELECT * FROM inventory_transfers WHERE id = $1`, [t.next_transfer_id])) as Row[];
      if (!next || ['done', 'cancelled'].includes(String(next.state))) return null;
      const [wh] = (await conn.query(`SELECT * FROM inventory_warehouses WHERE id = $1`, [next.from_warehouse_id ?? next.to_warehouse_id])) as Row[];
      const l = wh ? locationsOf(wh) : null;
      const to = next.step === 'pack' ? l?.output ?? null : next.step === 'store' ? l?.stock ?? null : next.step === 'quality' ? l?.quality ?? null : null;
      await conn.query(`UPDATE inventory_moves SET state = 'cancelled', updated_at = now() WHERE transfer_id = $1 AND state IN ('draft', 'confirmed', 'assigned')`, [next.id]);
      for (const lm of done) {
        // What was packed travels as its package: the next step takes the package and keeps it whole.
        const pkg = lm.result_package_id ?? null;
        await this.insertStepMove(conn, next, {
          product_id: lm.product_id, lot_id: lm.lot_id, quantity: lm.quantity, from_location_id: lm.to_location_id, to_location_id: to,
          package_id: pkg, result_package_id: to ? pkg : null,
        }, actorId);
      }
      await conn.query(`UPDATE inventory_transfers SET state = 'ready', updated_at = now() WHERE id = $1`, [next.id]);
      return { id: String(next.id), name: String(next.name), step: next.step as Step };
    }
    const receiving = (RECEIPT_TYPES.includes(String(t.transfer_type)) && (!t.step || t.step === 'receive')) || t.step === 'quality';
    if (!receiving || !t.to_warehouse_id) return null;
    const [wh] = (await conn.query(`SELECT * FROM inventory_warehouses WHERE id = $1`, [t.to_warehouse_id])) as Row[];
    if (!wh) return null;
    const l = locationsOf(wh);
    const doneStep = (t.step as Step | null) ?? 'receive';
    const next = nextReceiptStep(String(wh.reception_steps ?? 'one_step'), doneStep, l);
    if (!next || !next.to) return null;
    // Only what landed where the route expects it moves on (a line received straight into a bin stays).
    const landed = doneStep === 'quality' ? l.quality : l.input;
    const lines = done.filter((lm) => lm.to_location_id && lm.to_location_id === landed);
    if (!lines.length) return null;
    const chainId = (t.chain_id as string | null) ?? (t.id as string);
    if (!t.step) await conn.query(`UPDATE inventory_transfers SET step = 'receive', chain_id = $1 WHERE id = $1`, [t.id]);
    const created = await this.createStep(conn, { ...t, chain_id: chainId }, wh, next.step, 'ready', t.id as string, actorId,
      lines.map((lm) => ({
        product_id: lm.product_id, lot_id: lm.lot_id, quantity: lm.quantity, from_location_id: lm.to_location_id, to_location_id: next.to,
        package_id: lm.result_package_id ?? null, result_package_id: lm.result_package_id ?? null,
      })));
    await conn.query(`UPDATE inventory_transfers SET next_transfer_id = $1 WHERE id = $2`, [created.id, t.id]);
    return { id: created.id, name: created.name, step: next.step };
  }

  // ── Inter-warehouse transit (featureslist §2, transit.rules.ts) ─────────────────────

  /**
   * The Transit location of the warehouse the goods leave, created on first use like the route
   * locations (older warehouses may not have one). Runs inside the transfer's transaction.
   */
  async transitLocation(conn: Queryable, warehouseId: string, actorId?: string | null): Promise<string> {
    const [wh] = (await conn.query(`SELECT * FROM inventory_warehouses WHERE id = $1`, [warehouseId])) as Row[];
    if (!wh) throw new BadRequestException('The source warehouse no longer exists');
    if (wh.transit_location_id) return String(wh.transit_location_id);
    const code = `${wh.code}/TRANSIT`;
    const [loc] = (await conn.query(
      `INSERT INTO inventory_locations (warehouse_id, parent_id, code, name, usage, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, 'transit', $5, $6, $7, $7)
       ON CONFLICT DO NOTHING RETURNING id`,
      [wh.id, wh.view_location_id ?? null, code, `${wh.name} Transit`, wh.company_id ?? null, wh.branch_id ?? null, actorId ?? null],
    )) as Row[];
    const id = loc?.id ?? ((await conn.query(
      `SELECT id FROM inventory_locations WHERE warehouse_id = $1 AND lower(code) = lower($2)`, [wh.id, code],
    )) as Row[])[0]?.id;
    if (!id) throw new BadRequestException(`Could not set up the Transit location of ${wh.name}`);
    await conn.query(`UPDATE inventory_warehouses SET transit_location_id = $1 WHERE id = $2`, [id, wh.id]);
    return String(id);
  }

  /**
   * A shipment between warehouses was just done (inside its transaction): mark it as the Ship to
   * warehouse step and create the Receive from transit step, ready to do, with exactly what was
   * shipped (lots and packages kept), into the bin the line named at the destination, else its stock.
   */
  async createArrival(
    conn: Queryable, t: Row, shipped: LedgerMove[], actorId?: string | null, finalDestination: Map<string, string> = new Map(),
  ): Promise<{ id: string; name: string; step: Step }> {
    const [dest] = (await conn.query(`SELECT * FROM inventory_warehouses WHERE id = $1`, [t.to_warehouse_id])) as Row[];
    if (!dest?.stock_location_id) throw new BadRequestException('The destination warehouse has no stock location; set it up first');
    const company = (t.company_id as string | null) ?? null;
    const name = await this.nextNumber(conn, 'internal', company);
    const [row] = (await conn.query(
      `INSERT INTO inventory_transfers
         (name, transfer_type, state, step, origin, from_warehouse_id, to_warehouse_id, scheduled_date, responsible_user_id,
          chain_id, previous_transfer_id, notes, company_id, branch_id, created_by, updated_by)
       VALUES ($1, 'internal', 'ready', 'arrival', $2, $3, $4, $5, $6, $7, $7, $8, $9, $10, $11, $11)
       RETURNING id`,
      [name, t.name ?? null, t.from_warehouse_id, t.to_warehouse_id, t.scheduled_date ?? null, t.responsible_user_id ?? null,
        t.id, t.notes ?? null, company, (t.branch_id as string | null) ?? null, actorId ?? null],
    )) as Row[];
    const arrival = { ...t, id: row.id, name, company_id: company, branch_id: t.branch_id ?? null };
    for (const lm of shipped) {
      const pkg = lm.result_package_id ?? null;
      await this.insertStepMove(conn, arrival, {
        product_id: lm.product_id, lot_id: lm.lot_id, quantity: lm.quantity, from_location_id: lm.to_location_id,
        to_location_id: finalDestination.get(lm.id) ?? dest.stock_location_id, package_id: pkg, result_package_id: pkg,
      }, actorId);
    }
    await conn.query(
      `UPDATE inventory_transfers SET step = 'dispatch', chain_id = $1, next_transfer_id = $2, updated_at = now() WHERE id = $1`,
      [t.id, row.id],
    );
    return { id: String(row.id), name, step: 'arrival' };
  }

  /** Cancelling one step cancels every open step of its chain (nothing waits for ever). */
  async cancelChain(conn: Queryable, t: Row, actorId?: string | null): Promise<string[]> {
    if (!t.chain_id) return [];
    const open = (await conn.query(
      `SELECT id, name FROM inventory_transfers WHERE chain_id = $1 AND id <> $2 AND state NOT IN ('done', 'cancelled')`, [t.chain_id, t.id],
    )) as Row[];
    for (const o of open) {
      await conn.query(`UPDATE inventory_transfers SET state = 'cancelled', updated_by = $1, updated_at = now() WHERE id = $2`, [actorId ?? null, o.id]);
      await conn.query(`UPDATE inventory_moves SET state = 'cancelled', updated_at = now() WHERE transfer_id = $1 AND state <> 'done'`, [o.id]);
    }
    return open.map((o) => String(o.name));
  }

  /** Every transfer of a chain, in step order, for the steps bar. */
  async chain(conn: Queryable, t: Row): Promise<{ id: string; name: string; step: string | null; state: string; transfer_type: string }[]> {
    if (!t.chain_id) return [];
    const rows = (await conn.query(
      `SELECT id, name, step, state, transfer_type, created_at FROM inventory_transfers WHERE chain_id = $1 OR id = $1 ORDER BY created_at, name`, [t.chain_id],
    )) as Row[];
    return rows
      .map((r) => ({ id: String(r.id), name: String(r.name), step: (r.step as string | null) ?? null, state: String(r.state), transfer_type: String(r.transfer_type) }))
      .sort((a, b) => (STEP_ORDER[a.step ?? ''] ?? 9) - (STEP_ORDER[b.step ?? ''] ?? 9));
  }

  /**
   * Putaway (when a move is validated): where the goods arriving in its destination should go.
   * Returns the new location, or null when no rule applies.
   */
  async putaway(conn: Queryable, lm: LedgerMove): Promise<{ location_id: string; rule_id: string } | null> {
    if (!lm.to_location_id) return null;
    const rules = (await conn.query(
      `SELECT r.* FROM inventory_putaway_rules r JOIN inventory_locations o ON o.id = r.location_out_id
        WHERE r.location_in_id = $1 AND r.is_active AND COALESCE(o.is_active, true)
          AND (r.company_id IS NULL OR $2::uuid IS NULL OR r.company_id = $2)`,
      [lm.to_location_id, lm.company_id ?? null],
    )) as Row[];
    if (!rules.length) return null;
    const [p] = (await conn.query(`SELECT category_id FROM products WHERE id = $1`, [lm.product_id])) as Row[];
    const held = await this.heldAt(conn, rules.map((r) => String(r.location_out_id)));
    const target = putawayTarget(rules.map(toRule), {
      to_location_id: lm.to_location_id, product_id: lm.product_id, category_id: (p?.category_id as string | null) ?? null, quantity: Number(lm.quantity),
    }, held);
    if (!target.rule_id || target.location_id === lm.to_location_id) return null;
    return { location_id: target.location_id, rule_id: target.rule_id };
  }

  private async heldAt(conn: Queryable, locationIds: string[]): Promise<Record<string, number>> {
    const held: Record<string, number> = {};
    if (!locationIds.length) return held;
    for (const r of (await conn.query(
      `SELECT location_id, COALESCE(sum(quantity), 0) AS qty FROM inventory_quants WHERE location_id = ANY($1::uuid[]) GROUP BY location_id`,
      [[...new Set(locationIds)]],
    )) as Row[]) held[String(r.location_id)] = Number(r.qty);
    return held;
  }

  private async createStep(
    conn: Queryable, t: Row, wh: Row, step: Step, state: 'ready' | 'waiting', previousId: string | null, actorId: string | null | undefined,
    lines: Row[],
  ): Promise<{ id: string; name: string }> {
    const company = (t.company_id as string | null) ?? null;
    const name = await this.nextNumber(conn, 'internal', company);
    const [row] = (await conn.query(
      `INSERT INTO inventory_transfers
         (name, transfer_type, state, step, origin, partner_contact_id, partner_name, from_warehouse_id, to_warehouse_id,
          scheduled_date, chain_id, previous_transfer_id, company_id, branch_id, created_by, updated_by)
       VALUES ($1, 'internal', $2, $3, $4, $5, $6, $7, $7, $8, $9, $10, $11, $12, $13, $13)
       RETURNING id`,
      [name, state, step, t.name ?? t.origin ?? null, t.partner_contact_id ?? null, t.partner_name ?? null, wh.id, t.scheduled_date ?? null,
        (t.chain_id as string | null) ?? t.id, previousId, company, (t.branch_id as string | null) ?? null, actorId ?? null],
    )) as Row[];
    const created = { ...t, id: row.id, name, company_id: company, branch_id: t.branch_id ?? null };
    for (const line of lines) await this.insertStepMove(conn, created, line, actorId);
    return { id: String(row.id), name };
  }

  private async insertStepMove(conn: Queryable, t: Row, line: Row, actorId?: string | null) {
    await conn.query(
      `INSERT INTO inventory_moves
         (transfer_id, move_type, product_id, lot_id, from_location_id, to_location_id, quantity, unit_cost,
          state, source, operator_user_id, company_id, branch_id, created_by, updated_by, package_id, result_package_id)
       VALUES ($1, 'internal', $2, $3, $4, $5, $6, $7, 'draft', 'transfer', $8, $9, $10, $8, $8, $11, $12)`,
      [t.id, line.product_id, (line.lot_id as string | null) ?? null, (line.from_location_id as string | null) ?? null,
        (line.to_location_id as string | null) ?? null, line.quantity, Number(line.unit_cost ?? 0), actorId ?? null,
        (t.company_id as string | null) ?? null, (t.branch_id as string | null) ?? null,
        (line.package_id as string | null) ?? null, (line.result_package_id as string | null) ?? null],
    );
  }

  // ── Putaway rules ──────────────────────────────────────────────────────────────────

  async listRules(ctx: CatalogContext, q: ListPutawayRulesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.warehouse_id ?? null, q.location_id ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      '($1::uuid IS NULL OR r.warehouse_id = $1 OR li.warehouse_id = $1)',
      '($2::uuid IS NULL OR r.location_in_id = $2 OR r.location_out_id = $2)',
      '($3::text IS NULL OR p.name ILIKE $3 OR p.sku ILIKE $3 OR pc.name ILIKE $3 OR li.code ILIKE $3 OR lo.code ILIKE $3)',
    ];
    const f = this.scopeFilter(scope, 'r', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const data = (await conn.query(
      `SELECT r.*, li.code AS location_in_code, lo.code AS location_out_code, w.name AS warehouse_name,
              p.name AS product_name, p.sku, pc.name AS category_name,
              (SELECT COALESCE(sum(q.quantity), 0) FROM inventory_quants q WHERE q.location_id = r.location_out_id) AS held_quantity
         FROM inventory_putaway_rules r
         JOIN inventory_locations li ON li.id = r.location_in_id
         JOIN inventory_locations lo ON lo.id = r.location_out_id
         LEFT JOIN inventory_warehouses w ON w.id = COALESCE(r.warehouse_id, li.warehouse_id)
         LEFT JOIN products p ON p.id = r.product_id
         LEFT JOIN product_categories pc ON pc.id = r.category_id
        WHERE ${where.join(' AND ')}
        ORDER BY li.code, (CASE WHEN r.product_id IS NOT NULL THEN 0 WHEN r.category_id IS NOT NULL THEN 1 ELSE 2 END), r.sequence, r.created_at
        LIMIT 500`,
      params,
    )) as Row[];
    return {
      data: data.map((r) => ({
        ...r, held_quantity: Number(r.held_quantity ?? 0), max_quantity: r.max_quantity == null ? null : Number(r.max_quantity),
        full: r.max_quantity != null && Number(r.held_quantity ?? 0) >= Number(r.max_quantity),
      })),
    };
  }

  async createRule(ctx: CatalogContext, dto: CreatePutawayRuleDto) {
    const { conn, scope } = await this.open(ctx);
    const problem = ruleProblem(dto);
    if (problem) throw new BadRequestException(problem);
    const li = await this.usableLocation(conn, scope, dto.location_in_id);
    const lo = await this.usableLocation(conn, scope, dto.location_out_id);
    this.sameWarehouse(li, lo);
    if (lo.usage !== 'internal') throw new BadRequestException('Goods can only be put away in a storage location');
    if (dto.product_id) await this.visibleProduct(conn, scope, dto.product_id);
    if (dto.category_id) await this.findVisible(conn, scope, 'product_categories', dto.category_id, 'category');
    const place = this.placement(scope, (li.company_id as string | null) ?? undefined, (li.branch_id as string | null) ?? undefined);
    const [row] = (await conn.query(
      `INSERT INTO inventory_putaway_rules
         (warehouse_id, location_in_id, location_out_id, product_id, category_id, sequence, max_quantity, notes, is_active, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12) RETURNING *`,
      [li.warehouse_id ?? null, dto.location_in_id, dto.location_out_id, dto.product_id ?? null, dto.category_id ?? null, dto.sequence ?? 10,
        dto.max_quantity ?? null, blankToNull(dto.notes) ?? null, dto.is_active ?? true, place.company_id, place.branch_id ?? null, ctx.user?.sub ?? null],
    )) as Row[];
    await this.record(ctx, ENTITY.putaway, String(row.id), 'created', `Putaway rule: ${li.code} -> ${lo.code}`);
    return row;
  }

  async updateRule(ctx: CatalogContext, id: string, dto: UpdatePutawayRuleDto) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_putaway_rules', id, 'putaway rule');
    const next = { ...before, ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) } as Row;
    const problem = ruleProblem(next as never);
    if (problem) throw new BadRequestException(problem);
    const li = await this.usableLocation(conn, scope, String(next.location_in_id));
    const lo = await this.usableLocation(conn, scope, String(next.location_out_id));
    this.sameWarehouse(li, lo);
    if (lo.usage !== 'internal') throw new BadRequestException('Goods can only be put away in a storage location');
    if (dto.product_id) await this.visibleProduct(conn, scope, dto.product_id);
    if (dto.category_id) await this.findVisible(conn, scope, 'product_categories', dto.category_id, 'category');
    const cols = ['location_in_id', 'location_out_id', 'product_id', 'category_id', 'sequence', 'max_quantity', 'notes', 'is_active']
      .filter((c) => (dto as Row)[c] !== undefined);
    if (!cols.length) return before;
    const values = cols.map((c) => (c === 'notes' ? blankToNull((dto as Row)[c]) : (dto as Row)[c]));
    if (cols.includes('location_in_id')) { cols.push('warehouse_id'); values.push(li.warehouse_id ?? null); }
    const [row] = (await conn.query(
      `UPDATE inventory_putaway_rules SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now()
        WHERE id = $${cols.length + 2} RETURNING *`,
      [...values, ctx.user?.sub ?? null, id],
    )) as Row[];
    return row;
  }

  async removeRule(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const rule = await this.findVisible<Row & { company_id?: string | null; branch_id?: string | null }>(conn, scope, 'inventory_putaway_rules', id, 'putaway rule');
    await conn.query(`DELETE FROM inventory_putaway_rules WHERE id = $1`, [id]);
    await this.record(ctx, ENTITY.putaway, id, 'deleted', 'Putaway rule removed');
    return { id, deleted: true };
  }

  /** Where would this product (and quantity) go if it arrived in this location now? */
  async preview(ctx: CatalogContext, q: PutawayPreviewQueryDto) {
    const { conn, scope } = await this.open(ctx);
    await this.visibleProduct(conn, scope, q.product_id);
    const [product] = (await conn.query(`SELECT category_id FROM products WHERE id = $1`, [q.product_id])) as Row[];
    const loc = await this.usableLocation(conn, scope, q.location_id);
    const rules = (await conn.query(`SELECT * FROM inventory_putaway_rules WHERE location_in_id = $1 AND is_active`, [q.location_id])) as Row[];
    const held = await this.heldAt(conn, rules.map((r) => String(r.location_out_id)));
    const target = putawayTarget(rules.map(toRule), {
      to_location_id: q.location_id, product_id: q.product_id, category_id: (product?.category_id as string | null) ?? null, quantity: Number(q.quantity ?? 1),
    }, held);
    const [to] = (await conn.query(`SELECT id, code, name FROM inventory_locations WHERE id = $1`, [target.location_id])) as Row[];
    return {
      arrives_in: { id: loc.id, code: loc.code }, goes_to: to ?? null, rule_id: target.rule_id,
      skipped_full: target.skipped_full.length, held: target.rule_id ? held[target.location_id] ?? 0 : null,
    };
  }

  private sameWarehouse(li: Row, lo: Row) {
    if (li.warehouse_id && lo.warehouse_id && li.warehouse_id !== lo.warehouse_id) {
      throw new BadRequestException('Putaway stays inside one warehouse; move stock between warehouses with an internal transfer');
    }
  }

  // ── Operations to do ───────────────────────────────────────────────────────────────

  /** Transfers to do now (or waiting), with their step, for the warehouse floor and the mobile To do list. */
  async operations(ctx: CatalogContext, q: ListOperationsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const show = q.show ?? 'ready';
    const states = show === 'waiting' ? ['waiting'] : show === 'all' ? ['draft', 'waiting', 'ready', 'in_progress'] : ['draft', 'ready', 'in_progress'];
    const params: unknown[] = [states, q.step ?? null, q.transfer_type ?? null, q.warehouse_id ?? null];
    const where = [
      't.state = ANY($1::text[])', '($2::text IS NULL OR t.step = $2)', '($3::text IS NULL OR t.transfer_type = $3)',
      '($4::uuid IS NULL OR t.from_warehouse_id = $4 OR t.to_warehouse_id = $4)',
    ];
    const f = this.scopeFilter(scope, 't', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const data = (await conn.query(
      `SELECT t.id, t.name, t.transfer_type, t.state, t.step, t.origin, t.partner_name, t.scheduled_date,
              COALESCE(fw.name, tw.name) AS warehouse_name,
              (SELECT count(*)::int FROM inventory_moves m WHERE m.transfer_id = t.id AND m.state <> 'cancelled') AS move_count,
              (SELECT COALESCE(sum(m.quantity), 0) FROM inventory_moves m WHERE m.transfer_id = t.id AND m.state <> 'cancelled') AS quantity,
              (t.scheduled_date IS NOT NULL AND t.scheduled_date < now()) AS late
         FROM inventory_transfers t
         LEFT JOIN inventory_warehouses fw ON fw.id = t.from_warehouse_id
         LEFT JOIN inventory_warehouses tw ON tw.id = t.to_warehouse_id
        WHERE ${where.join(' AND ')}
        ORDER BY (t.scheduled_date IS NULL), t.scheduled_date, t.created_at
        LIMIT 200`,
      params,
    )) as Row[];
    const counts: Record<string, number> = {};
    for (const r of data) {
      const k = String(r.step ?? r.transfer_type);
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return { data: data.map((r) => ({ ...r, quantity: Number(r.quantity ?? 0), late: Boolean(r.late) })), counts };
  }
}

const toRule = (r: Row): PutawayRule => ({
  id: String(r.id), location_in_id: String(r.location_in_id), location_out_id: String(r.location_out_id),
  product_id: (r.product_id as string | null) ?? null, category_id: (r.category_id as string | null) ?? null,
  sequence: Number(r.sequence ?? 10), max_quantity: r.max_quantity == null ? null : Number(r.max_quantity), is_active: r.is_active !== false,
});
