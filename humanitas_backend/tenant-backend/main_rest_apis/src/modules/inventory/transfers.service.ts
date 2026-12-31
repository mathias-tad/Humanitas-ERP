import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { InventoryBase, ENTITY, blankToNull, type InventoryScope, type LedgerMove } from './inventory.base';
import { isVisible, type Queryable } from '../../common/records/record-scope';
import { ValuationClient } from './valuation-client';
import { ReplenishmentService } from './replenishment.service';
import { InventoryRoutesService, locationsOf } from './routes.service';
import { deliverySource, receiptLanding } from './routes.rules';
import { ARRIVAL_CANCEL_MESSAGE, goesThroughTransit } from './transit.rules';
import { purchasePriceVariance } from './costing.rules';
import { availabilityOf } from './reservations.rules';
import { needsDispatchScan, packBreakdown, shipmentTotals, unitMeasures, unscannedLines, type Packaging } from './dispatch.rules';
import type {
  AddMoveDto, CreateTransferDto, ListTransfersQueryDto, SetMovePickedDto, TRANSFER_STATES, UpdateTransferDto,
} from './dto/inventory.dto';
import type { CreateMoveDto } from './dto/inventory.dto';

const STATE_FLOW: Record<string, typeof TRANSFER_STATES[number][]> = {
  draft: ['in_progress', 'cancelled'],
  waiting: ['in_progress', 'cancelled'],
  ready: ['in_progress', 'cancelled'],
  in_progress: ['done', 'cancelled'],
  done: [],
  cancelled: [],
};

/**
 * Which sides of a move a transfer fills in from its warehouses when the line leaves them open
 * (one-step routes, Odoo's default): receipts and customer returns land in the destination
 * warehouse's stock location, deliveries and vendor returns leave from the source warehouse's,
 * internal transfers go from one warehouse's stock to the other's. The outside party (vendor,
 * customer) is no location: an inbound move has no source, an outbound one no destination.
 */
const SIDES: Record<string, ('from' | 'to')[]> = {
  receipt: ['to'],
  return_in: ['to'],
  delivery: ['from'],
  return_out: ['from'],
  internal: ['from', 'to'],
  dropship: [],
};

const COLUMNS = ['origin', 'partner_contact_id', 'partner_name', 'from_warehouse_id', 'to_warehouse_id',
  'scheduled_date', 'responsible_user_id', 'reason', 'notes'] as const;

/** The columns the service reads back from inventory_transfers, with loose but safe types. */
export interface TransferRow {
  id: string;
  name: string;
  transfer_type: string;
  state: string;
  from_warehouse_id: string | null;
  to_warehouse_id: string | null;
  company_id: string | null;
  branch_id: string | null;
  [k: string]: unknown;
}

/** Sort transfer moves by source location code (for picking lists), then product name/sku. */
export function sortMovesByLocation<T extends { from_location_code?: unknown; product_name?: unknown; sku?: unknown }>(moves: T[]): T[] {
  return [...moves].sort((a, b) => {
    const loc = String(a.from_location_code ?? '').localeCompare(String(b.from_location_code ?? ''));
    if (loc !== 0) return loc;
    const prod = String(a.product_name ?? '').localeCompare(String(b.product_name ?? ''));
    if (prod !== 0) return prod;
    return String(a.sku ?? '').localeCompare(String(b.sku ?? ''));
  });
}

/**
 * Transfers: receipts, deliveries, internal moves and returns (featureslist §2).
 *
 * A transfer is a document with move lines. Nothing moves until someone marks it done, and then
 * every move is applied to the quants in one `conn.transaction` and recorded in the append-only
 * ledger — a done transfer is never edited, it is cancelled or reversed. Stock moves atomically;
 * the valuation layers follow, computed by the Python engine (rule 8) and triggered afterwards.
 *
 * Multi-company/branch (rule 16): the transfer, its warehouses and every product/lot on its moves
 * must be visible in the scope; a branch-limited user can only move their own branch's stock.
 */
@Injectable()
export class TransfersService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
    private readonly valuation: ValuationClient,
    /** Automatic reordering rules order as soon as stock goes out; optional so the specs can leave it out. */
    @Optional() private readonly replenishment?: ReplenishmentService,
    /** Multi-step routes and putaway (featureslist §2); optional so the specs can leave it out. */
    @Optional() private readonly routes?: InventoryRoutesService,
    /** Tells the modules built on Inventory (the Sales bridge) that a transfer is done (rule 30). */
    @Optional() private readonly hooks?: ModuleHooksService,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: ListTransfersQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.transfer_type ?? null, q.state ?? null, q.warehouse_id ?? null, q.product_id ?? null,
      q.search ? `%${q.search}%` : null, q.from ?? null, q.to ?? null,
    ];
    const where = [
      '($1::text IS NULL OR t.transfer_type = $1)',
      '($2::text IS NULL OR t.state = $2)',
      '($3::uuid IS NULL OR t.from_warehouse_id = $3 OR t.to_warehouse_id = $3)',
      `($4::uuid IS NULL OR EXISTS (SELECT 1 FROM inventory_moves m WHERE m.transfer_id = t.id AND m.product_id = $4))`,
      '($5::text IS NULL OR t.name ILIKE $5 OR t.partner_name ILIKE $5 OR t.origin ILIKE $5)',
      '($6::date IS NULL OR t.scheduled_date >= $6)',
      '($7::date IS NULL OR t.scheduled_date <= $7)',
    ];
    const f = this.scopeFilter(scope, 't', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 50, 200);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM inventory_transfers t ${w}`, params);
    const data = await conn.query(
      `SELECT t.*, (SELECT count(*)::int FROM inventory_moves m WHERE m.transfer_id = t.id AND m.state <> 'cancelled') AS move_count
         FROM inventory_transfers t ${w}
        ORDER BY t.created_at DESC, t.name LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE state = 'draft' OR state = 'waiting' OR state = 'ready')::int AS open,
             count(*) FILTER (WHERE state = 'in_progress')::int AS in_progress,
             count(*) FILTER (WHERE state = 'done')::int AS done,
             count(*) FILTER (WHERE state = 'cancelled')::int AS cancelled
        FROM inventory_transfers t ${w}`,
      params,
    );
    return { data, meta: { page, limit, total }, counts };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.findVisible<TransferRow>(conn, scope, 'inventory_transfers', id, 'transfer');
    const moves = await conn.query(
      `SELECT m.*, p.name AS product_name, p.sku,
              -- products has no barcode column: a product's barcodes live in product_barcodes.
              (SELECT pb.barcode FROM product_barcodes pb WHERE pb.product_id = p.id ORDER BY pb.is_primary DESC, pb.created_at LIMIT 1) AS barcode, l.name AS lot_name, l.expiry_date AS lot_expiry_date,
              COALESCE(pc.tracking, 'none') AS tracking,
              fl.code AS from_location_code, tl.code AS to_location_code,
              pk.name AS package_name, rpk.name AS result_package_name,
              COALESCE((SELECT sum(r.quantity) FROM inventory_reservations r WHERE r.move_id = m.id), 0) AS reserved_quantity
         FROM inventory_moves m
         JOIN products p ON p.id = m.product_id
         LEFT JOIN inventory_product_config pc ON pc.product_id = m.product_id
         LEFT JOIN inventory_lots l ON l.id = m.lot_id
         LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
         LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
         LEFT JOIN inventory_packages pk ON pk.id = m.package_id
         LEFT JOIN inventory_packages rpk ON rpk.id = m.result_package_id
        WHERE m.transfer_id = $1 AND m.state <> 'cancelled' ORDER BY m.created_at, m.id`,
      [id],
    );
    // The whole chain (Receive -> Store, Pick -> Pack -> Ship) for the steps bar.
    const chain = this.routes ? await this.routes.chain(conn, t as Record<string, unknown>) : [];
    // Proof of delivery (who received it, signature, photos), when one was taken.
    const [proof] = ((await conn.query(
      `SELECT d.recipient_name, d.recipient_phone, d.notes, d.signature_path, d.photo_paths, d.latitude, d.longitude, d.captured_at,
              u.full_name AS captured_by_name
         FROM inventory_delivery_proofs d LEFT JOIN users u ON u.id = d.captured_by WHERE d.transfer_id = $1`,
      [id],
    )) ?? []) as Record<string, unknown>[];
    return {
      ...t, moves, chain, proof: proof ?? null,
      availability: availabilityOf(this.canReserve(t as Record<string, unknown>), moves as Record<string, unknown>[]),
    };
  }

  /**
   * Check availability: hold the free stock the open lines still need (featureslist §4). A Sales order
   * confirmation does this for its delivery; people can run it again when stock arrives.
   */
  async reserve(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.editable(ctx, conn, scope, id);
    if (!this.canReserve(t as Record<string, unknown>)) throw new BadRequestException(`${t.name} does not take stock out of a warehouse; nothing to reserve`);
    const lines: { quantity: number; reserved: number }[] = await conn.transaction((m: Queryable) => this.reserveTransfer(m, t as Record<string, unknown>));
    const held = Math.round(lines.reduce((a, l) => a + l.reserved, 0) * 10_000) / 10_000;
    const wanted = Math.round(lines.reduce((a, l) => a + l.quantity, 0) * 10_000) / 10_000;
    await this.record(ctx, ENTITY.transfer, id, 'updated',
      held >= wanted ? `Transfer ${t.name}: all stock reserved` : held > 0 ? `Transfer ${t.name}: stock partly reserved (${held} of ${wanted})` : `Transfer ${t.name}: no free stock to reserve yet`);
    return this.get(ctx, id);
  }

  /**
   * Scan verification (featureslist §4): when Inventory settings ask for it, the goods of a delivery
   * leave only after every line was scanned in full (picked quantity = planned) on the step that
   * packs them, or on the last step when the warehouse does not pack.
   */
  private async checkDispatchScan(conn: Queryable, t: Record<string, unknown>) {
    if (t.transfer_type !== 'delivery') return;
    const settings = await this.settingsFor(conn, (t.company_id as string | null) ?? null);
    if (!settings.dispatch_scan_required) return;
    const [pack] = t.chain_id ? ((await conn.query(`SELECT 1 AS x FROM inventory_transfers WHERE chain_id = $1 AND step = 'pack' LIMIT 1`, [t.chain_id])) ?? []) : [];
    if (!needsDispatchScan({ transfer_type: String(t.transfer_type), step: (t.step as string | null) ?? null }, !!pack)) return;
    const lines = (await conn.query(
      `SELECT m.quantity, m.picked_quantity, m.state, p.name AS product_name
         FROM inventory_moves m JOIN products p ON p.id = m.product_id
        WHERE m.transfer_id = $1 ORDER BY m.created_at, m.id`,
      [t.id],
    )) as { quantity: string; picked_quantity: string | null; state: string; product_name: string }[];
    const missing = unscannedLines(lines ?? []);
    if (missing.length) {
      throw new BadRequestException(
        `Scan every item before it leaves (scan verification is on in Inventory settings): ${missing.slice(0, 5).join('; ')}${missing.length > 5 ? `; and ${missing.length - 5} more` : ''}`,
      );
    }
  }

  /** Give the held stock back (it becomes free for other orders). */
  async unreserve(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.editable(ctx, conn, scope, id);
    await conn.transaction((m: Queryable) => this.releaseTransfer(m, id));
    await this.record(ctx, ENTITY.transfer, id, 'updated', `Transfer ${t.name}: reserved stock released`);
    return this.get(ctx, id);
  }

  /** Everything the printable delivery slip, picking list and packing slip (A4) show. */
  async printData(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.findVisible<TransferRow>(conn, scope, 'inventory_transfers', id, 'transfer');
    const moves = (await conn.query(
      `SELECT m.*, p.name AS product_name, p.sku,
              -- products has no barcode column: a product's barcodes live in product_barcodes.
              (SELECT pb.barcode FROM product_barcodes pb WHERE pb.product_id = p.id ORDER BY pb.is_primary DESC, pb.created_at LIMIT 1) AS barcode,
              COALESCE(u.name, pu.name) AS uom_name,
              l.name AS lot_name, l.expiry_date AS lot_expiry_date,
              COALESCE(pc.tracking, 'none') AS tracking,
              fl.code AS from_location_code, fl.name AS from_location_name,
              tl.code AS to_location_code, tl.name AS to_location_name,
              pk.name AS package_name, pk.package_type AS package_type, pk.max_weight_kg AS package_weight,
              rpk.name AS result_package_name, rpk.package_type AS result_package_type, rpk.max_weight_kg AS result_package_weight
         FROM inventory_moves m
         JOIN products p ON p.id = m.product_id
         LEFT JOIN uoms u ON u.id = m.uom_id
         LEFT JOIN uoms pu ON pu.id = p.uom_id
         LEFT JOIN inventory_product_config pc ON pc.product_id = m.product_id
         LEFT JOIN inventory_lots l ON l.id = m.lot_id
         LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
         LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
         LEFT JOIN inventory_packages pk ON pk.id = m.package_id
         LEFT JOIN inventory_packages rpk ON rpk.id = m.result_package_id
        WHERE m.transfer_id = $1 AND m.state <> 'cancelled'
        ORDER BY m.created_at, m.id`,
      [id],
    )) as Record<string, unknown>[];
    const [extra] = await conn.query(
      `SELECT fw.name AS from_warehouse_name, tw.name AS to_warehouse_name, ru.full_name AS responsible_name
         FROM (SELECT 1) one
         LEFT JOIN inventory_warehouses fw ON fw.id = $1
         LEFT JOIN inventory_warehouses tw ON tw.id = $2
         LEFT JOIN users ru ON ru.id = $3`,
      [t.from_warehouse_id ?? null, t.to_warehouse_id ?? null, t.responsible_user_id ?? null],
    );
    const [c] = t.company_id ? await conn.query(`SELECT * FROM companies WHERE id = $1`, [t.company_id]).catch(() => []) : [];
    const seller = {
      legal_name: c?.legal_name ?? c?.name ?? null,
      trade_name: null,
      tin: c?.tin ?? null,
      sub_tin: null,
      vat_number: c?.vat_number ?? null,
      vat_registered_on: null,
      region: null,
      city: c?.city ?? null,
      zone: null,
      subcity: null,
      wereda: null,
      kebele: null,
      house_number: null,
      phone: c?.phone ?? null,
      email: c?.email ?? null,
      logo_url: c?.logo_url ?? null,
    };
    const [partnerRow] = t.partner_contact_id
      ? await conn.query(
          `SELECT id, name, legal_name, tin, vat_number, phone, email, region, city, subcity, woreda, kebele, house_number, zone
             FROM contacts WHERE id = $1`,
          [t.partner_contact_id],
        ).catch(() => [])
      : [];
    const partner = partnerRow ?? (t.partner_name ? { name: t.partner_name } : null);
    // The notice prints only when the rest is really on its way: a done transfer whose source document
    // (a sales order, a stock request) has another open transfer of the same kind made after it, as the
    // Sales bridge does for a backorder. Inventory keeps no backorder link of its own (rule 30), so it
    // never reads the Sales tables; before Mark done every line is short, so nothing prints then.
    const has_backorder = t.state === 'done' && !!t.origin && (await conn.query(
      `SELECT 1 FROM inventory_transfers b
        WHERE b.origin = $1 AND b.id <> $2 AND b.transfer_type = $3 AND b.state NOT IN ('done', 'cancelled')
          AND b.created_at >= $4 LIMIT 1`,
      [t.origin, id, t.transfer_type, t.done_date ?? t.created_at ?? null],
    )).length > 0;
    // Weight, volume and whole packages per line from the products' packaging levels (featureslist §4).
    const productIds = [...new Set(moves.map((m) => String(m.product_id)))];
    const packagings = (productIds.length ? ((await conn.query(
      `SELECT product_id, name, level, quantity, weight_kg, length_cm, width_cm, height_cm, can_sell, is_active
         FROM product_packagings WHERE product_id = ANY($1::uuid[]) AND is_active`,
      [productIds],
    ).catch(() => [])) ?? []) : []) as Packaging[];
    for (const m of moves) {
      const own = packagings.filter((p) => String(p.product_id) === String(m.product_id));
      const unit = unitMeasures(own);
      const qty = Number(m.quantity);
      m.unit_weight_kg = unit.weight_kg;
      m.weight_kg = unit.weight_kg === null ? null : Math.round(unit.weight_kg * qty * 1000) / 1000;
      m.volume_m3 = unit.volume_m3 === null ? null : Math.round(unit.volume_m3 * qty * 1_000_000) / 1_000_000;
      m.pack_breakdown = packBreakdown(qty, own);
    }
    const totals = shipmentTotals(moves.map((m) => ({
      quantity: Number(m.quantity), weight_kg: (m.weight_kg as number | null) ?? null, volume_m3: (m.volume_m3 as number | null) ?? null,
      result_package_id: (m.result_package_id as string | null) ?? null,
    })));
    const picking_moves = sortMovesByLocation(moves);
    return { ...t, ...(extra ?? {}), qr_code: `HTR:${t.id}`, moves, picking_moves, seller, partner, has_backorder, totals };
  }

  /**
   * Look up a transfer by its printed QR code ("HTR:<id>"), UUID or reference (WH/INT/00012) and
   * return the step to receive: the arrival of a shipment between warehouses, else the transfer.
   *
   * The slip is printed where the goods leave, and the receiving branch often cannot see that
   * transfer. So the code is resolved first and only the transfer to open is checked against the
   * person's company/branch scope; nothing about a transfer they may not see is revealed, except
   * that goods coming to a warehouse they can see have not been dispatched yet.
   */
  async lookup(ctx: CatalogContext, rawCode: string) {
    const parsed = parseTransferLookupCode(rawCode);
    if (!parsed) throw new BadRequestException('Enter or scan a transfer code or reference');
    const { conn, scope } = await this.open(ctx);
    const cols = `t.id, t.name, t.state, t.step, t.transfer_type, t.next_transfer_id, t.previous_transfer_id,
                  t.chain_id, t.from_warehouse_id, t.to_warehouse_id, t.company_id, t.branch_id`;
    // A reference is numbered per company, so the same name can exist in two companies: try each.
    const candidates = (await conn.query(
      `SELECT ${cols} FROM inventory_transfers t
        WHERE ${parsed.kind === 'id' ? 't.id = $1' : 'LOWER(t.name) = LOWER($1)'}
        ORDER BY t.created_at DESC LIMIT 10`,
      [parsed.value],
    )) as TransferRow[];
    const visible = (r: TransferRow) => isVisible(scope, (r.company_id as string | null) ?? null, (r.branch_id as string | null) ?? null);
    const pick = (row: TransferRow) => ({
      id: row.id, name: row.name, state: row.state, step: row.step ?? null, transfer_type: row.transfer_type,
      from_warehouse_id: row.from_warehouse_id ?? null, to_warehouse_id: row.to_warehouse_id ?? null,
    });
    const crossWarehouse = (r: TransferRow) =>
      r.transfer_type === 'internal' && !!r.from_warehouse_id && !!r.to_warehouse_id && r.from_warehouse_id !== r.to_warehouse_id;
    let otherBranch = false;
    for (const scanned of candidates) {
      const arrival = scanned.step === 'arrival' ? scanned : await this.arrivalOf(conn, scanned);
      const target = arrival ?? scanned;
      if (!visible(target)) {
        // Goods on their way to a warehouse this person sees, not shipped yet: say so.
        if (!arrival && crossWarehouse(scanned) && !['done', 'cancelled'].includes(String(scanned.state))
          && (await this.warehouseVisible(conn, scope, scanned.to_warehouse_id as string))) {
          throw new BadRequestException(`Transfer ${scanned.name} is still not dispatched`);
        }
        // They can see the shipment but another branch receives it.
        if (arrival && visible(scanned)) otherBranch = true;
        continue;
      }
      if (target.state === 'done') throw new BadRequestException(`Transfer ${target.name} has already been received`);
      if (target.state === 'cancelled') throw new BadRequestException(`Transfer ${target.name} was cancelled`);
      if (target.step === 'arrival' && target.state === 'waiting') throw new BadRequestException(`Transfer ${scanned.name} is still not dispatched`);
      // A shipment between warehouses that has not been marked done has no arrival yet.
      if (!arrival && crossWarehouse(scanned)) throw new BadRequestException(`Transfer ${scanned.name} is still not dispatched`);
      return pick(target);
    }
    if (otherBranch) throw new ForbiddenException('Another branch receives that transfer');
    throw new NotFoundException('Transfer not found or not in your branch');
  }

  /** The arrival step of a shipment between warehouses (through its chain or its next step), if made. */
  private async arrivalOf(conn: Queryable, t: TransferRow): Promise<TransferRow | null> {
    if (!t.chain_id && !t.next_transfer_id) return null;
    const [row] = (await conn.query(
      `SELECT id, name, state, step, transfer_type, previous_transfer_id, from_warehouse_id, to_warehouse_id, company_id, branch_id
         FROM inventory_transfers
        WHERE step = 'arrival' AND (chain_id = $1 OR id = $2)
        ORDER BY created_at DESC LIMIT 1`,
      [t.chain_id ?? null, t.next_transfer_id ?? null],
    )) as TransferRow[];
    return row ?? null;
  }

  private async warehouseVisible(conn: Queryable, scope: InventoryScope, warehouseId: string): Promise<boolean> {
    const [w] = (await conn.query(`SELECT company_id, branch_id FROM inventory_warehouses WHERE id = $1`, [warehouseId])) as TransferRow[];
    return !!w && isVisible(scope, (w.company_id as string | null) ?? null, (w.branch_id as string | null) ?? null);
  }

  async create(ctx: CatalogContext, dto: CreateTransferDto) {
    const { conn, scope } = await this.open(ctx);
    if (dto.from_warehouse_id) await this.findVisible(conn, scope, 'inventory_warehouses', dto.from_warehouse_id, 'warehouse');
    if (dto.to_warehouse_id) await this.findVisible(conn, scope, 'inventory_warehouses', dto.to_warehouse_id, 'warehouse');
    if (!dto.from_warehouse_id && !dto.to_warehouse_id && dto.transfer_type !== 'dropship') {
      throw new BadRequestException('A transfer needs at least a source or a destination warehouse');
    }
    if (dto.responsible_user_id) await this.checkUser(conn, dto.responsible_user_id);
    const place = this.placement(scope, dto.company_id, dto.branch_id);
    // Every product (rule 20) and lot on the transfer's moves must be visible in the scope.
    for (const m of dto.moves ?? []) await this.checkLine(conn, scope, m);
    const moves = (dto.moves ?? []).map((m) => this.cleanMove(m));

    const { id: createdId, name: documentName } = await conn.transaction(async (m: Queryable) => {
      const name = await this.nextNumber(m, this.kindOf(dto.transfer_type), place.company_id);
      const [t] = await m.query(
        `INSERT INTO inventory_transfers
           (name, transfer_type, origin, partner_contact_id, partner_name, from_warehouse_id, to_warehouse_id,
            scheduled_date, responsible_user_id, reason, notes, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14)
         RETURNING id`,
        [
          name, dto.transfer_type, blankToNull(dto.origin), dto.partner_contact_id ?? null, blankToNull(dto.partner_name),
          dto.from_warehouse_id ?? null, dto.to_warehouse_id ?? null, dto.scheduled_date ?? null,
          dto.responsible_user_id ?? null, blankToNull(dto.reason), blankToNull(dto.notes),
          place.company_id, place.branch_id ?? null, ctx.user?.sub ?? null,
        ],
      );
      for (const mv of moves) await this.insertMove(m, t.id as string, dto.transfer_type, mv, place, ctx.user?.sub);
      return { id: t.id as string, name };
    });
    await this.record(ctx, ENTITY.transfer, createdId, 'created', `Transfer ${documentName} created (${dto.transfer_type})`, { moves: moves.length });
    return this.get(ctx, createdId);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateTransferDto) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findVisible<TransferRow>(conn, scope, 'inventory_transfers', id, 'transfer');
    if (['done', 'cancelled'].includes(String(before.state))) {
      throw new BadRequestException('A finished transfer cannot be edited; cancel it and start a new one');
    }
    if (dto.from_warehouse_id) await this.findVisible(conn, scope, 'inventory_warehouses', dto.from_warehouse_id, 'warehouse');
    if (dto.to_warehouse_id) await this.findVisible(conn, scope, 'inventory_warehouses', dto.to_warehouse_id, 'warehouse');
    if (dto.responsible_user_id) await this.checkUser(conn, dto.responsible_user_id);
    const row = this.clean(dto);
    const cols = COLUMNS.filter((c) => row[c] !== undefined);
    if (!cols.length) return before;
    await conn.query(
      `UPDATE inventory_transfers SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')},
              updated_by = $${cols.length + 1}, updated_at = now() WHERE id = $${cols.length + 2}`,
      [...cols.map((c) => row[c]), ctx.user?.sub ?? null, id],
    );
    const after = await this.findVisible<TransferRow>(conn, scope, 'inventory_transfers', id, 'transfer');
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.transfer, entityId: id, moduleKey: 'inventory', before, after,
      fields: { origin: 'Origin', partner_name: 'Partner', from_warehouse_id: 'From warehouse', to_warehouse_id: 'To warehouse',
        scheduled_date: 'Scheduled', responsible_user_id: 'Responsible', reason: 'Reason', notes: 'Notes' },
      actorId: ctx.user?.sub, client: ctx.client,
    });
    return after;
  }

  // ── Move lines (while the transfer is not done) ────────────────────────────────

  /** A move line, shaped for the ledger; product/lot visibility is asserted by the caller. */
  private cleanMove(m: CreateMoveDto): Record<string, unknown> {
    if (!m.quantity || m.quantity <= 0) throw new BadRequestException('A move must carry a quantity greater than zero');
    return {
      product_id: m.product_id,
      quantity: m.quantity,
      lot_id: m.lot_id ?? null,
      from_location_id: m.from_location_id ?? null,
      to_location_id: m.to_location_id ?? null,
      uom_id: m.uom_id ?? null,
      unit_cost: m.unit_cost ?? null,
      move_type: m.move_type ?? null,
    };
  }

  async addMove(ctx: CatalogContext, transferId: string, dto: AddMoveDto) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.editable(ctx, conn, scope, transferId);
    this.notWaiting(t);
    await this.checkLine(conn, scope, dto);
    const place = { company_id: (t.company_id as string | null) ?? null, branch_id: t.branch_id as string | null };
    let move;
    await conn.transaction(async (m: Queryable) => {
      move = await this.insertMove(m, t.id, t.transfer_type as string, this.cleanMove(dto), place, ctx.user?.sub);
    });
    await this.record(ctx, ENTITY.transfer, t.id, 'updated', `Move added to transfer ${t.name}`);
    return move;
  }

  async updateMove(ctx: CatalogContext, transferId: string, moveId: string, dto: AddMoveDto) {
    const { conn, scope } = await this.open(ctx);
    this.notWaiting(await this.editable(ctx, conn, scope, transferId));
    const [move] = await conn.query(`SELECT * FROM inventory_moves WHERE id = $1 AND transfer_id = $2`, [moveId, transferId]);
    if (!move) throw new BadRequestException('That move is not part of this transfer');
    if (move.state !== 'draft') throw new BadRequestException('Only draft moves can be changed; the rest is in the ledger');
    await this.checkLine(conn, scope, dto);
    const row = this.cleanMove(dto);
    const cols = ['product_id', 'lot_id', 'from_location_id', 'to_location_id', 'quantity', 'uom_id', 'unit_cost', 'move_type'].filter((c) => row[c] !== undefined);
    await conn.query(
      `UPDATE inventory_moves SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = now() WHERE id = $${cols.length + 1}`,
      [...cols.map((c) => row[c]), moveId],
    );
    await this.rereserve(conn, transferId);
    return this.get(ctx, transferId);
  }

  /** Cancels a draft move line (the ledger keeps it, flagged cancelled). */
  async cancelMove(ctx: CatalogContext, transferId: string, moveId: string) {
    const { conn, scope } = await this.open(ctx);
    await this.editable(ctx, conn, scope, transferId);
    const [move] = await conn.query(`SELECT * FROM inventory_moves WHERE id = $1 AND transfer_id = $2`, [moveId, transferId]);
    if (!move) throw new BadRequestException('That move is not part of this transfer');
    if (move.state !== 'draft') throw new BadRequestException('A picked move is in the ledger; do not cancel it');
    await conn.query(`UPDATE inventory_moves SET state = 'cancelled', updated_at = now() WHERE id = $1`, [moveId]);
    await this.rereserve(conn, transferId);
    return this.get(ctx, transferId);
  }

  /** After a line changes or goes: release the holds and take them again for what the lines now need. */
  private async rereserve(conn: Queryable & { transaction<R>(fn: (m: Queryable) => Promise<R>): Promise<R> }, transferId: string) {
    const [held] = ((await conn.query(
      `SELECT 1 AS x FROM inventory_reservations r JOIN inventory_moves mv ON mv.id = r.move_id WHERE mv.transfer_id = $1 LIMIT 1`, [transferId])) ?? []) as unknown[];
    if (!held) return;
    await conn.transaction(async (m: Queryable) => {
      await this.releaseTransfer(m, transferId);
      const [t] = await m.query(`SELECT * FROM inventory_transfers WHERE id = $1`, [transferId]);
      if (t) await this.reserveTransfer(m, t as Record<string, unknown>);
    });
  }

  /**
   * Record what was picked on an open line before Mark done (mobile barcode scanning). Mark done then
   * moves the picked quantity (0 leaves the line out); lines nobody picked move their full quantity.
   * A scanned lot or serial number is set on the line when it exists for the product.
   */
  async setMovePicked(ctx: CatalogContext, transferId: string, moveId: string, dto: SetMovePickedDto) {
    const { conn, scope } = await this.open(ctx);
    this.notWaiting(await this.editable(ctx, conn, scope, transferId));
    const [move] = await conn.query(`SELECT * FROM inventory_moves WHERE id = $1 AND transfer_id = $2`, [moveId, transferId]);
    if (!move) throw new BadRequestException('That move is not part of this transfer');
    if (move.state === 'done' || move.state === 'cancelled') {
      throw new BadRequestException('A finished move cannot be changed');
    }
    const qty = Number(dto.picked_quantity);
    if (!Number.isFinite(qty) || qty < 0) {
      throw new BadRequestException('Picked quantity must be zero or greater');
    }
    if (qty > Number(move.quantity) && !dto.allow_over) {
      throw new BadRequestException('Picked quantity exceeds planned quantity');
    }
    let lotId: string | null = null;
    const lotName = dto.lot_name?.trim();
    if (lotName) {
      const [lot] = await conn.query(`SELECT * FROM inventory_lots WHERE product_id = $1 AND lower(name) = lower($2) LIMIT 1`, [move.product_id, lotName]);
      if (!lot) throw new BadRequestException(`Lot or serial ${lotName} does not exist for this product; create it first (Assign lots on the transfer)`);
      lotId = String((await this.visibleLot(conn, scope, String(lot.id), String(move.product_id))).id);
    }
    await conn.query(
      `UPDATE inventory_moves SET picked_quantity = $1, lot_id = COALESCE($2, lot_id), updated_by = $3, updated_at = now() WHERE id = $4`,
      [qty, lotId, ctx.user?.sub ?? null, moveId],
    );
    return this.get(ctx, transferId);
  }

  // ── State ──────────────────────────────────────────────────────────────────────

  /** Picking starts: draft -> in_progress, the move lines are confirmed. */
  async start(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.editable(ctx, conn, scope, id);
    const planned = await this.waitOrPlan(ctx, conn, t, (fn) => conn.transaction(fn));
    if (planned) return { ...(await this.get(ctx, id)), planned };
    await this.transition(t.state, 'in_progress');
    await conn.transaction(async (m: Queryable) => {
      await m.query(`UPDATE inventory_transfers SET state = 'in_progress', updated_by = $1, updated_at = now() WHERE id = $2`,
        [ctx.user?.sub ?? null, id]);
      await m.query(`UPDATE inventory_moves SET state = 'confirmed', updated_at = now() WHERE transfer_id = $1 AND state = 'draft'`, [id]);
    });
    await this.record(ctx, ENTITY.transfer, id, 'updated', `Transfer ${t.name} is being processed`);
    return this.get(ctx, id);
  }

  /**
   * Mark done: apply every open move to the stock quants in one transaction, close the document,
   * and hand the moves to the Python valuation engine. A failing move rolls back the whole transfer
   * — nothing is left half-applied (all-or-nothing).
   */
  async validate(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.editable(ctx, conn, scope, id);
    // Modules built on Inventory may stop it (Sales: a customer with overdue invoices).
    const refusal = await this.hooks?.veto('inventory.transfer.validate', {
      tenantId: ctx.tenantId, ctx, conn, transferId: id, transferType: String(t.transfer_type), step: (t.step as string | null) ?? null, name: String(t.name),
    });
    if (refusal) throw new BadRequestException(refusal);
    // A delivery at a warehouse that picks first gets its Pick (and Pack) now and waits for them.
    const planned = await this.waitOrPlan(ctx, conn, t, (fn) => conn.transaction(fn));
    if (planned) return { ...(await this.get(ctx, id)), planned };
    await this.checkDispatchScan(conn, t as Record<string, unknown>);
    if (['draft', 'waiting', 'ready'].includes(String(t.state))) t.state = 'in_progress';
    await this.transition(t.state, 'done');
    const moves = await conn.query(
      `SELECT m.*, p.cost_price, p.name AS product_name FROM inventory_moves m
         JOIN products p ON p.id = m.product_id
        WHERE m.transfer_id = $1 AND m.state IN ('draft', 'confirmed', 'assigned') ORDER BY m.created_at, m.id`,
      [id],
    );
    if (!moves.length) throw new BadRequestException('This transfer has no moves to post');
    // Picked on the phone (featureslist §2, scanning): a line picked short moves what was picked, a line
    // picked 0 is left out; lines nobody picked move in full. The Sales bridge then backorders the rest.
    const leftOut = (moves as Record<string, unknown>[]).filter((m) => m.picked_quantity !== null && m.picked_quantity !== undefined && Number(m.picked_quantity) === 0);
    const shortened = (moves as Record<string, unknown>[]).filter((m) => m.picked_quantity !== null && m.picked_quantity !== undefined
      && Number(m.picked_quantity) > 0 && Number(m.picked_quantity) !== Number(m.quantity));
    if (leftOut.length === moves.length) throw new BadRequestException('Nothing was picked; pick at least one line, or cancel the transfer');
    for (const m of shortened) m.quantity = m.picked_quantity;
    if (leftOut.length) moves.splice(0, moves.length, ...(moves as Record<string, unknown>[]).filter((m) => !leftOut.includes(m)));
    // Lots and serials (featureslist §2): every tracked line has its number, and nothing on hold goes out.
    const lotIssues = await this.lotProblems(conn, String(t.transfer_type), moves as Record<string, unknown>[]);
    if (lotIssues.length) {
      throw new BadRequestException(lotIssues.slice(0, 5).join('; ') + (lotIssues.length > 5 ? ` (and ${lotIssues.length - 5} more)` : ''));
    }
    if (t.transfer_type === 'delivery') {
      const fromIds = [...new Set((moves as Record<string, unknown>[]).map((m) => m.from_location_id).filter(Boolean))];
      if (fromIds.length) {
        const staged = (await conn.query(
          `SELECT code FROM inventory_locations WHERE id = ANY($1::uuid[]) AND is_staging = true LIMIT 1`,
          [fromIds],
        )) as { code: string }[];
        if (staged.length) {
          throw new BadRequestException(`Cannot pick from staging location ${staged[0].code} for a delivery; move goods to stock first`);
        }
      }
    }

    // Consignment: a receipt from a vendor with consignment stock routes → vendor-owned quants.
    const consignmentOwners = new Map<string, string>();
    if (t.transfer_type === 'receipt' && t.partner_contact_id) {
      const productIds = [...new Set((moves as Record<string, unknown>[]).map((m) => m.product_id as string))];
      if (productIds.length) {
        const cRoutes: { product_id: string }[] = await conn.query(
          `SELECT product_id FROM inventory_stock_routes WHERE product_id = ANY($1::uuid[]) AND vendor_contact_id = $2 AND route_type = 'consignment' AND is_active`,
          [productIds, t.partner_contact_id],
        );
        for (const r of cRoutes) consignmentOwners.set(r.product_id, String(t.partner_contact_id));
      }
    }

    const ledger: LedgerMove[] = (moves as Record<string, unknown>[]).map((m) => ({
      id: m.id as string,
      product_id: m.product_id as string,
      lot_id: (m.lot_id as string | null) ?? null,
      from_location_id: (m.from_location_id as string | null) ?? null,
      to_location_id: (m.to_location_id as string | null) ?? null,
      quantity: m.quantity as string | number,
      inbound_cost: Number(m.unit_cost ?? 0) > 0 ? Number(m.unit_cost ?? 0) : Number(m.cost_price ?? 0),
      package_id: (m.package_id as string | null) ?? null,
      result_package_id: (m.result_package_id as string | null) ?? null,
      owner_id: consignmentOwners.get(m.product_id as string) ?? null,
      company_id: (t.company_id as string | null) ?? null,
      branch_id: (t.branch_id as string | null) ?? null,
    }));

    // Standard costing (featureslist §2): a product valued at standard enters stock at its standard,
    // and what was paid differently is that receipt's purchase price variance. Only the goods
    // arriving from the vendor count (not the later Quality/Store steps of the same receipt).
    const variances: { lm: LedgerMove; standard: number; actual: number; amount: number }[] = [];
    if (t.transfer_type === 'receipt') {
      for (const [i, lm] of ledger.entries()) {
        const mv = moves[i] as Record<string, unknown>;
        if (mv.from_location_id) continue;
        if (String((await this.config(conn, lm.product_id))?.costing_method ?? 'fifo') !== 'standard') continue;
        const standard = Number(mv.cost_price ?? 0);
        const actual = Number(mv.unit_cost ?? 0) > 0 ? Number(mv.unit_cost) : null;
        lm.inbound_cost = standard;
        const amount = purchasePriceVariance(Number(lm.quantity), standard, actual);
        if (amount !== null) variances.push({ lm, standard, actual: actual as number, amount });
      }
    }

    const negative = new Map<string, boolean>();
    for (const lm of ledger) {
      if (!negative.has(lm.product_id)) negative.set(lm.product_id, await this.allowsNegative(conn, lm.product_id, lm.company_id));
    }
    // Between two warehouses: ship into the source warehouse's Transit location now, receive later (featureslist §2).
    const transit = !!this.routes && goesThroughTransit(t, true)
      && goesThroughTransit(t, (await this.settingsFor(conn, (t.company_id as string | null) ?? null)).transit_between_warehouses);
    let next = null as { id: string; name: string; step: string } | null;
    await conn.transaction(async (m: Queryable) => {
      // Reserved stock is released just before it moves; a line with no source of its own is taken
      // from where it was held.
      const heldAt = await this.releaseTransfer(m, id);
      for (const lm of ledger) {
        const src = heldAt.get(lm.id);
        if (!src || lm.from_location_id || !(SIDES[String(t.transfer_type)] ?? []).includes('from') || t.step === 'ship') continue;
        lm.from_location_id = src.location_id;
        if (!lm.lot_id && src.lot_id) lm.lot_id = src.lot_id;
        await m.query(`UPDATE inventory_moves SET from_location_id = $1, lot_id = COALESCE(lot_id, $2), updated_at = now() WHERE id = $3`,
          [src.location_id, src.lot_id, lm.id]);
      }
      for (const x of leftOut) await m.query(`UPDATE inventory_moves SET state = 'cancelled', updated_at = now() WHERE id = $1`, [x.id]);
      for (const x of shortened) await m.query(`UPDATE inventory_moves SET quantity = $1, updated_at = now() WHERE id = $2`, [x.quantity, x.id]);
      const transitLocation = transit ? await this.routes!.transitLocation(m, String(t.from_warehouse_id), ctx.user?.sub) : null;
      const finalDestination = new Map<string, string>();
      for (const lm of ledger) {
        if (transitLocation) {
          // The source side comes from the warehouse as usual; the goods go on the road, not to the other warehouse yet.
          if (!lm.to_location_id || (await this.inWarehouse(m, lm.to_location_id, t.to_warehouse_id))) {
            if (lm.to_location_id) finalDestination.set(lm.id, lm.to_location_id);
            lm.to_location_id = transitLocation;
            await m.query(`UPDATE inventory_moves SET to_location_id = $1, updated_at = now() WHERE id = $2`, [transitLocation, lm.id]);
          }
        }
        await this.placeMove(m, t as Record<string, unknown>, lm);
        if (!lm.from_location_id && !lm.to_location_id && t.transfer_type !== 'dropship') {
          throw new BadRequestException('A move has neither a source nor a destination; set the warehouses on the transfer');
        }
        // Putaway rules: what arrives in a location may belong in a better one (featureslist §2).
        if (this.routes && lm.to_location_id && lm.to_location_id !== transitLocation) {
          const put = await this.routes.putaway(m, lm);
          if (put && put.location_id !== lm.from_location_id) {
            lm.to_location_id = put.location_id;
            await m.query(`UPDATE inventory_moves SET to_location_id = $1, updated_at = now() WHERE id = $2`, [put.location_id, lm.id]);
          }
        }
        await this.applyMove(m, lm, { allowNegative: negative.get(lm.product_id) ?? false, actorId: ctx.user?.sub });
      }
      for (const v of variances) {
        await m.query(
          `INSERT INTO inventory_cost_variances
             (kind, product_id, warehouse_id, move_id, transfer_id, partner_name, quantity, standard_cost, actual_cost, amount, company_id, branch_id, created_by)
           VALUES ('purchase_price', $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [v.lm.product_id, t.to_warehouse_id ?? null, v.lm.id, id, (t.partner_name as string | null) ?? null, Number(v.lm.quantity), v.standard,
            v.actual, v.amount, v.lm.company_id, v.lm.branch_id, ctx.user?.sub ?? null],
        );
      }
      await m.query(
        `UPDATE inventory_transfers SET state = 'done', done_date = now(), updated_by = $1, updated_at = now() WHERE id = $2`,
        [ctx.user?.sub ?? null, id],
      );
      // Routes: the next step (Store, Quality check, Pack, Ship) gets what was really moved; a
      // shipment between warehouses gets its Receive from transit step.
      if (transitLocation) {
        next = await this.routes!.createArrival(m, t as Record<string, unknown>,
          ledger.filter((lm) => lm.to_location_id === transitLocation), ctx.user?.sub, finalDestination);
      }
      else if (this.routes) next = await this.routes.afterDone(m, t as Record<string, unknown>, ledger, ctx.user?.sub);
    });

    await this.record(ctx, ENTITY.transfer, id, 'updated', transit
      ? `Transfer ${t.name} shipped; the goods are in transit${next ? ` until ${next.name} is received` : ''}`
      : `Transfer ${t.name} done; stock moved${next ? `; ${next.name} is ready` : ''}`);
    await this.hooks?.notify('inventory.transfer.done', {
      tenantId: ctx.tenantId, ctx, conn, transferId: id, transferType: String(t.transfer_type), step: (t.step as string | null) ?? null, name: t.name,
    });
    await this.valuation.notify(ctx.tenantId, await this.forValuation(conn, ledger
      .filter((lm) => !lm.owner_id)
      .map((lm) => ({
        move_id: lm.id, product_id: lm.product_id, lot_id: lm.lot_id, from_location_id: lm.from_location_id,
        to_location_id: lm.to_location_id, quantity: lm.quantity, unit_cost: lm.inbound_cost ?? 0,
        company_id: lm.company_id, branch_id: lm.branch_id,
      }))));
    // Stock went out of a warehouse: automatic reordering rules order what they now need (featureslist §2).
    if (t.from_warehouse_id && this.replenishment) {
      await this.replenishment.afterStockOut(ctx, [...new Set(ledger.filter((lm) => lm.from_location_id).map((lm) => lm.product_id))]);
    }
    return { ...(await this.get(ctx, id)), next };
  }

  /** Open transfers only: undo the document and its draft moves. */
  async cancel(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.editable(ctx, conn, scope, id);
    if (t.step === 'arrival') throw new BadRequestException(ARRIVAL_CANCEL_MESSAGE);
    await this.transition(String(t.state), 'cancelled');
    let alsoCancelled: string[] = [];
    await conn.transaction(async (m: Queryable) => {
      await m.query(`UPDATE inventory_transfers SET state = 'cancelled', updated_by = $1, updated_at = now() WHERE id = $2`,
        [ctx.user?.sub ?? null, id]);
      await m.query(`UPDATE inventory_moves SET state = 'cancelled', updated_at = now() WHERE transfer_id = $1 AND state <> 'done'`, [id]);
      await this.releaseTransfer(m, id);
      // A chain is cancelled as a whole: nothing is left waiting for a step that will never come.
      if (this.routes) alsoCancelled = await this.routes.cancelChain(m, t as Record<string, unknown>, ctx.user?.sub);
      if (t.chain_id) {
        const others = ((await m.query(`SELECT id FROM inventory_transfers WHERE chain_id = $1 AND id <> $2 AND state = 'cancelled'`, [t.chain_id, id])) ?? []) as { id: string }[];
        for (const o of others) await this.releaseTransfer(m, o.id);
      }
    });
    await this.record(ctx, ENTITY.transfer, id, 'note', `Transfer ${t.name} cancelled${alsoCancelled.length ? ` with ${alsoCancelled.join(', ')}` : ''}`);
    return this.get(ctx, id);
  }

  /**
   * Delete a not-yet-posted transfer (draft / in-progress / cancelled). A done transfer has already
   * posted to the append-only ledger and can never be removed — cancel it instead. The moves that
   * were still open are dropped with it (ON DELETE CASCADE on the transfer FK).
   */
  async delete(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.findVisible<TransferRow>(conn, scope, 'inventory_transfers', id, 'transfer');
    if (t.state === 'done') {
      throw new BadRequestException('A done transfer is in the stock ledger and cannot be deleted; cancel it instead');
    }
    await conn.transaction(async (m: Queryable) => {
      // Give held stock back before the lines (and their holds) go.
      await this.releaseTransfer(m, id);
      await m.query(`DELETE FROM inventory_transfers WHERE id = $1`, [id]);
    });
    await this.record(ctx, ENTITY.transfer, id, 'deleted', `Transfer ${t.name} deleted (not yet posted)`);
    return { id, deleted: true };
  }

  /** Transfer + move CSV for the reports export. */
  async exportCsv(ctx: CatalogContext, q: ListTransfersQueryDto): Promise<string> {
    const { data } = await this.list(ctx, { ...q, limit: 200, page: 1 });
    const rows = data as Record<string, unknown>[];
    const head = ['Number', 'Type', 'State', 'From warehouse', 'To warehouse', 'Scheduled', 'Partner', 'Reason'];
    const body = rows.map((r) => [r.name, r.transfer_type, r.state, r.from_warehouse_id ?? '', r.to_warehouse_id ?? '', r.scheduled_date ?? '', r.partner_name ?? '', r.reason ?? ''].map(csvCell).join(','));
    return [head.map(csvCell).join(','), ...body].join('\n');
  }

  /**
   * A move line without explicit locations uses the warehouse's virtual location:
   * receipts land in input, deliveries come from output, internal moves use stock.
   */
  /** Whether a location belongs to the given warehouse (a line already pointed at the other warehouse goes on the road). */
  private async inWarehouse(client: Queryable, locationId: string, warehouseId: unknown): Promise<boolean> {
    if (!warehouseId) return false;
    const [loc] = await client.query(`SELECT warehouse_id FROM inventory_locations WHERE id = $1`, [locationId]);
    return !!loc && loc.warehouse_id === warehouseId;
  }

  private async placeMove(client: Queryable, t: Record<string, unknown>, m: LedgerMove): Promise<void> {
    for (const side of SIDES[String(t.transfer_type)] ?? []) {
      if (side === 'to' ? m.to_location_id : m.from_location_id) continue;
      const warehouseId = side === 'to' ? t.to_warehouse_id : t.from_warehouse_id;
      if (!warehouseId) {
        throw new BadRequestException(`This ${String(t.transfer_type).replace('_', ' ')} has no ${side === 'to' ? 'destination' : 'source'} warehouse; set one on the transfer`);
      }
      const [wh] = await client.query(`SELECT * FROM inventory_warehouses WHERE id = $1`, [warehouseId]);
      if (!wh) throw new NotFoundException('That warehouse no longer exists');
      // Routes: a receipt lands in Input when the warehouse receives in 2 or 3 steps; a planned delivery ships from Output.
      const l = locationsOf(wh);
      const locationId = side === 'to' && t.transfer_type === 'receipt' && !t.step ? receiptLanding(wh.reception_steps as string, l)
        : side === 'from' && t.step === 'ship' ? deliverySource(wh.delivery_steps as string, l) : l.stock;
      if (!locationId) throw new BadRequestException(`Warehouse ${wh.name} is missing a location its routes need; save its routes again`);
      if (side === 'to') m.to_location_id = locationId;
      else m.from_location_id = locationId;
      await client.query(
        `UPDATE inventory_moves SET ${side === 'to' ? 'to_location_id' : 'from_location_id'} = $1, updated_at = now() WHERE id = $2`,
        [locationId, m.id],
      );
    }
    if (m.from_location_id && m.from_location_id === m.to_location_id) {
      throw new BadRequestException('A move cannot go from a location to the same location');
    }
  }

  private async insertMove(client: Queryable, transferId: string, transferType: string, m: Record<string, unknown>,
    place: { company_id: string | null; branch_id?: string | null }, actorId?: string | null) {
    const [move] = await client.query(
      `INSERT INTO inventory_moves
         (transfer_id, move_type, product_id, lot_id, from_location_id, to_location_id, quantity, unit_cost,
          state, source, operator_user_id, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'draft', 'transfer', $9, $10, $11, $12, $12)
       RETURNING *`,
      [transferId, m.move_type ?? transferType, m.product_id, (m.lot_id as string | null) ?? null,
        (m.from_location_id as string | null) ?? null, (m.to_location_id as string | null) ?? null,
        m.quantity, Number(m.unit_cost ?? 0), actorId ?? null, place.company_id, place.branch_id ?? null, actorId ?? null],
    );
    return move;
  }

  /** A transfer that can still change: visible, and neither done nor cancelled. */
  private async editable(ctx: CatalogContext, conn: Queryable, scope: import('../../common/records/record-scope').CompanyScope, id: string) {
    const t = await this.findVisible<TransferRow>(conn, scope, 'inventory_transfers', id, 'transfer');
    if (t.state === 'done') throw new BadRequestException(`${t.name} is done; its stock is in the ledger`);
    if (t.state === 'cancelled') throw new BadRequestException(`${t.name} is cancelled`);
    return t;
  }

  /** A move line's product, lot and locations must be usable in the person's scope (rules 16, 20). */
  private async checkLine(conn: Queryable, scope: import('../../common/records/record-scope').CompanyScope, m: CreateMoveDto) {
    await this.visibleProduct(conn, scope, m.product_id);
    if (m.lot_id) await this.visibleLot(conn, scope, m.lot_id, m.product_id);
    if (m.from_location_id) await this.usableLocation(conn, scope, m.from_location_id);
    if (m.to_location_id) await this.usableLocation(conn, scope, m.to_location_id);
  }

  /** A step that waits for an earlier one cannot be done or changed yet. */
  private notWaiting(t: TransferRow) {
    if (t.state === 'waiting' && t.previous_transfer_id) {
      throw new BadRequestException(`${t.name} waits for an earlier step; change that step instead`);
    }
  }

  /**
   * Before a transfer is started or validated: refuse a step still waiting for the one before it,
   * and plan a delivery's Pick (and Pack) when its warehouse picks first. Returns the planned step.
   */
  private async waitOrPlan(
    ctx: CatalogContext, conn: Queryable, t: TransferRow,
    inTransaction: <R>(fn: (m: Queryable) => Promise<R>) => Promise<R>,
  ) {
    if (t.state === 'waiting' && t.previous_transfer_id) {
      throw new BadRequestException(this.routes ? await this.routes.waitingMessage(conn, t) : `${t.name} is waiting for another operation`);
    }
    const routes = this.routes;
    const planned = routes ? await inTransaction(async (m) => {
      const p = await routes.planDelivery(m, t, ctx.user?.sub);
      if (p) {
        // The goods now leave storage on the Pick step: the holds move with them.
        await this.releaseTransfer(m, t.id);
        const [pick] = await m.query(`SELECT * FROM inventory_transfers WHERE id = $1`, [p.id]);
        if (pick) await this.reserveTransfer(m, pick as Record<string, unknown>);
      }
      return p;
    }) : null;
    if (planned) await this.record(ctx, ENTITY.transfer, t.id, 'updated', `Transfer ${t.name} waits for ${planned.name} (${planned.step})`);
    return planned;
  }

  private transition(from: string, to: string) {
    const allowed = STATE_FLOW[from] ?? [];
    if (!allowed.includes(to as typeof TRANSFER_STATES[number])) {
      throw new BadRequestException(`A transfer in ${from} cannot move to ${to}`);
    }
  }

  private kindOf(transferType: string): string {
    if (transferType === 'internal') return 'internal';
    if (transferType === 'delivery' || transferType === 'return_out') return 'delivery';
    if (transferType === 'dropship') return 'dropship';
    return 'receipt';
  }

  private clean(dto: object): Record<string, unknown> {
    const out: Record<string, unknown> = { ...(dto as Record<string, unknown>) };
    for (const k of COLUMNS) if (out[k] !== undefined) out[k] = blankToNull(out[k]);
    return out;
  }

  private async checkUser(conn: Queryable, id: string) {
    const [u] = await conn.query(`SELECT id FROM users WHERE id = $1 AND COALESCE(is_active, true)`, [id]);
    if (!u) throw new BadRequestException('That responsible user is not an active user');
  }
}

/** A scanned or typed transfer code: "HTR:<id>" from a printed QR, a bare id, or a reference (pure; tested). */
export function parseTransferLookupCode(raw: string): { kind: 'id' | 'name'; value: string } | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const stripped = /^HTR:/i.test(trimmed) ? trimmed.replace(/^HTR:/i, '').trim() : trimmed;
  if (!stripped) return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(stripped)) {
    return { kind: 'id', value: stripped };
  }
  return { kind: 'name', value: stripped };
}
