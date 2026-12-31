import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import type { Queryable } from '../../common/records/record-scope';
import { InventoryBase, ENTITY, blankToNull, type InventoryScope } from './inventory.base';
import {
  INBOUND_TYPES, OUTBOUND_TYPES, daysToExpiry, isoDay, lotDates, lotStatus, parseLotNames, pickLots, serialRange,
  type PickSource,
} from './lots.rules';
import type {
  CreateLotDto, GenerateSerialsDto, LotQualityDto, RecallLotDto, ResolveLotDto, SplitMoveLotsDto, UpdateLotDto, UpdateTrackingDto,
} from './lots.dto';

type Row = Record<string, unknown>;
type Tx = Queryable & { transaction<T>(fn: (m: Queryable) => Promise<T>): Promise<T> };

export interface ListLotsQuery {
  product_id?: string;
  warehouse_id?: string;
  /** expired | expiring | remove | quarantined | recalled | rejected | in_stock | empty */
  status?: string;
  kind?: string;
  search?: string;
  page?: number;
  limit?: number;
}

const today = () => isoDay(new Date()) as string;

/** Internal stock of a lot: what sits in the company's own storage locations. */
const ON_HAND = `LEFT JOIN LATERAL (
    SELECT COALESCE(sum(q.quantity), 0) AS on_hand,
           COALESCE(sum(q.reserved_quantity), 0) AS reserved,
           COALESCE(sum(q.quantity * q.unit_cost), 0) AS stock_value,
           count(*) FILTER (WHERE q.quantity <> 0)::int AS location_count
      FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
     WHERE q.lot_id = l.id AND loc.usage = 'internal' AND q.owner_id IS NULL${'$WH'}
  ) s ON true`;

const STATUS_SQL: Record<string, string> = {
  expired: `(l.quality_state = 'expired' OR (l.quality_state = 'available' AND l.expiry_date < CURRENT_DATE))`,
  expiring: `(l.quality_state = 'available' AND l.alert_date <= CURRENT_DATE AND (l.expiry_date IS NULL OR l.expiry_date >= CURRENT_DATE))`,
  remove: `(l.quality_state = 'available' AND l.removal_date <= CURRENT_DATE AND (l.expiry_date IS NULL OR l.expiry_date >= CURRENT_DATE))`,
  quarantined: `l.quality_state = 'quarantined'`,
  recalled: `l.quality_state = 'recalled'`,
  rejected: `l.quality_state = 'rejected'`,
  in_stock: `s.on_hand > 0`,
  empty: `s.on_hand <= 0`,
};

/**
 * Lots and serial numbers (featureslist §2; Odoo stock.lot + product_expiry, and more):
 *  - per-product tracking (none, lot, serial) with shelf life, best before, removal and alert days,
 *    so a new lot's dates are worked out on receipt;
 *  - lot numbering per product (prefix + number) or LOT/00001, and serial generation in bulk;
 *  - quarantine, release, reject and recall, each recorded with who, when and why; delivering a
 *    quarantined, recalled, rejected or expired lot is refused at validation;
 *  - FEFO/FIFO/LIFO picking: a delivery's lines are split into the lots and bins to take from;
 *  - traceability: where a lot came from, where it went (customers) and where it still is.
 * Every read and write goes through the company/branch scope (rule 16).
 */
@Injectable()
export class LotsService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: ListLotsQuery) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.product_id ?? null, q.search ? `%${q.search.trim()}%` : null, q.kind ?? null];
    const where = [
      '($1::uuid IS NULL OR l.product_id = $1)',
      '($2::text IS NULL OR l.name ILIKE $2 OR l.ref ILIKE $2 OR p.name ILIKE $2 OR p.sku ILIKE $2 OR l.supplier_name ILIKE $2)',
      '($3::text IS NULL OR l.kind = $3)',
    ];
    let onHand = ON_HAND.replace('$WH', '');
    if (q.warehouse_id) {
      params.push(q.warehouse_id);
      onHand = ON_HAND.replace('$WH', ` AND loc.warehouse_id = $${params.length}`);
    }
    if (q.status && STATUS_SQL[q.status]) where.push(STATUS_SQL[q.status]);
    const f = this.scopeFilter(scope, 'l', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const limit = Math.min(Math.max(Number.isFinite(q.limit) ? Number(q.limit) : 50, 1), 200);
    const page = Math.max(Number.isFinite(q.page) ? Math.floor(Number(q.page)) : 1, 1);
    const from = `FROM inventory_lots l JOIN products p ON p.id = l.product_id ${onHand} WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total ${from}`, params);
    const rows = await conn.query(
      `SELECT l.*, p.name AS product_name, p.sku, s.on_hand, s.reserved, s.stock_value, s.location_count ${from}
        ORDER BY (l.expiry_date IS NULL), l.expiry_date, l.created_at DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    // Counters for the filter chips, over the whole scope (not just this page).
    const cp: unknown[] = [];
    const cw: string[] = ['true'];
    const cf = this.scopeFilter(scope, 'l', cp);
    if (cf) { cp.push(...cf.param); cw.push(cf.sql); }
    const [counts] = await conn.query(
      `SELECT count(*) FILTER (WHERE ${STATUS_SQL.expired})::int AS expired,
              count(*) FILTER (WHERE ${STATUS_SQL.expiring})::int AS expiring,
              count(*) FILTER (WHERE ${STATUS_SQL.remove})::int AS remove,
              count(*) FILTER (WHERE ${STATUS_SQL.quarantined})::int AS quarantined,
              count(*) FILTER (WHERE ${STATUS_SQL.recalled})::int AS recalled
         FROM inventory_lots l WHERE ${cw.join(' AND ')}`,
      cp,
    );
    const day = today();
    const data = (rows as Row[]).map((r) => this.decorate(r, day));
    return { data, meta: { page, limit, total }, counts: counts ?? {} };
  }

  /** A lot with its stock by location and the product's tracking settings. */
  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const lot = await this.findVisible<Row>(conn, scope, 'inventory_lots', id, 'lot or serial number');
    return this.detail(conn, scope, lot);
  }

  async create(ctx: CatalogContext, dto: CreateLotDto) {
    const { conn, scope } = await this.open(ctx);
    const product = await this.visibleProduct(conn, scope, dto.product_id);
    const config = await this.config(conn, dto.product_id);
    const created = await (conn as Tx).transaction(async (m: Queryable) => {
      const name = (blankToNull(dto.name) as string | null) ?? (await this.nextLotName(m, config, scope));
      return this.insertLot(m, scope, product, config, { ...dto, name }, ctx.user?.sub);
    });
    await this.record(ctx, ENTITY.lot, created.id as string, 'created', `${created.kind === 'serial' ? 'Serial' : 'Lot'} ${created.name} created for ${product.name}`);
    return this.get(ctx, created.id as string);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateLotDto) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findVisible<Row>(conn, scope, 'inventory_lots', id, 'lot or serial number');
    const cols = ['name', 'ref', 'manufacture_date', 'expiry_date', 'best_before_date', 'removal_date', 'alert_date', 'supplier_name', 'notes']
      .filter((c) => (dto as Row)[c] !== undefined);
    if (!cols.length) return this.detail(conn, scope, before);
    const values = cols.map((c) => blankToNull((dto as Row)[c]) ?? null);
    if (cols.includes('name') && !values[cols.indexOf('name')]) throw new BadRequestException('A lot needs a number');
    try {
      await conn.query(
        `UPDATE inventory_lots SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now()
          WHERE id = $${cols.length + 2}`,
        [...values, ctx.user?.sub ?? null, id],
      );
    } catch (e) {
      this.rethrow(e);
    }
    const after = await this.findVisible<Row>(conn, scope, 'inventory_lots', id, 'lot or serial number');
    await this.timeline.recordChanges(ctx.tenantId, {
      entityType: ENTITY.lot, entityId: id, moduleKey: 'inventory', before, after,
      fields: { name: 'Number', ref: 'Reference', manufacture_date: 'Made on', expiry_date: 'Expiry', best_before_date: 'Best before',
        removal_date: 'Removal', alert_date: 'Alert', supplier_name: 'Supplier', notes: 'Notes' },
      actorId: ctx.user?.sub, client: ctx.client,
    });
    return this.detail(conn, scope, after);
  }

  /** Quarantine, release (available) or reject a lot. A recalled lot is released only through the recall endpoints. */
  async setQuality(ctx: CatalogContext, id: string, dto: LotQualityDto) {
    const { conn, scope } = await this.open(ctx);
    const lot = await this.findVisible<Row>(conn, scope, 'inventory_lots', id, 'lot or serial number');
    if (lot.quality_state === 'recalled') throw new BadRequestException(`${lot.name} is recalled; end the recall to release it`);
    if (lot.quality_state === dto.quality_state) return this.detail(conn, scope, lot);
    if (dto.quality_state !== 'available' && !blankToNull(dto.note)) {
      throw new BadRequestException('Say why: the reason is kept with the lot');
    }
    const after = await this.changeQuality(conn, id, dto.quality_state, blankToNull(dto.note) as string | null, ctx.user?.sub);
    await this.record(ctx, ENTITY.lot, id, 'stage_changed', `${lot.name}: ${lot.quality_state} → ${dto.quality_state}`, { note: dto.note ?? null });
    return this.detail(conn, scope, after);
  }

  /**
   * Recall a lot: it can no longer be delivered, and the answer lists who received it and where the
   * rest still is, so the customers can be contacted and the stock pulled.
   */
  async recall(ctx: CatalogContext, id: string, dto: RecallLotDto) {
    const { conn, scope } = await this.open(ctx);
    const lot = await this.findVisible<Row>(conn, scope, 'inventory_lots', id, 'lot or serial number');
    const note = blankToNull(dto.note) as string | null;
    if (!note) throw new BadRequestException('Say why the lot is recalled');
    await this.changeQuality(conn, id, 'recalled', note, ctx.user?.sub);
    await this.record(ctx, ENTITY.lot, id, 'stage_changed', `${lot.name} recalled`, { note });
    return this.trace(ctx, id);
  }

  async endRecall(ctx: CatalogContext, id: string, dto: RecallLotDto) {
    const { conn, scope } = await this.open(ctx);
    const lot = await this.findVisible<Row>(conn, scope, 'inventory_lots', id, 'lot or serial number');
    if (lot.quality_state !== 'recalled') throw new BadRequestException(`${lot.name} is not recalled`);
    const after = await this.changeQuality(conn, id, 'available', blankToNull(dto.note) as string | null, ctx.user?.sub);
    await this.record(ctx, ENTITY.lot, id, 'stage_changed', `Recall of ${lot.name} ended`, { note: dto.note });
    return this.detail(conn, scope, after);
  }

  /**
   * A lot by its number on a product (scanning, typing on a transfer line). With create, a missing
   * number is created (receiving); without it, a missing number is a 404.
   */
  async resolve(ctx: CatalogContext, dto: ResolveLotDto) {
    const { conn, scope } = await this.open(ctx);
    const product = await this.visibleProduct(conn, scope, dto.product_id);
    const name = String(blankToNull(dto.name) ?? '');
    if (!name) throw new BadRequestException('Type or scan the lot or serial number');
    const [found] = await conn.query(`SELECT * FROM inventory_lots WHERE product_id = $1 AND lower(name) = lower($2)`, [dto.product_id, name]);
    if (found) {
      await this.visibleLot(conn, scope, found.id as string, dto.product_id);
      return { ...this.decorate(found as Row, today()), created: false };
    }
    if (!dto.create) throw new NotFoundException(`${product.name} has no lot or serial ${name}`);
    const config = await this.config(conn, dto.product_id);
    const lot = await this.insertLot(conn, scope, product, config, { name, expiry_date: dto.expiry_date }, ctx.user?.sub);
    await this.record(ctx, ENTITY.lot, lot.id as string, 'created', `${lot.kind === 'serial' ? 'Serial' : 'Lot'} ${lot.name} created for ${product.name}`);
    return { ...this.decorate(lot, today()), created: true };
  }

  /** Many serial numbers at once, from a first number and a count, or a pasted list. Existing numbers are skipped. */
  async generateSerials(ctx: CatalogContext, dto: GenerateSerialsDto) {
    const { conn, scope } = await this.open(ctx);
    const product = await this.visibleProduct(conn, scope, dto.product_id);
    const config = await this.config(conn, dto.product_id);
    if (config.tracking === 'none') throw new BadRequestException(`${product.name} is not tracked; turn on lot or serial tracking first`);
    const names = dto.names?.trim() ? parseLotNames(dto.names) : serialRange(dto.first ?? '', dto.count ?? 0);
    if (!names.length) throw new BadRequestException('Give a first number and how many, or paste the numbers');
    if (names.length > 1000) throw new BadRequestException('At most 1,000 numbers at a time');
    const existing = new Set(
      ((await conn.query(`SELECT lower(name) AS n FROM inventory_lots WHERE product_id = $1 AND lower(name) = ANY($2)`,
        [dto.product_id, names.map((n) => n.toLowerCase())])) as Row[]).map((r) => String(r.n)),
    );
    const fresh = names.filter((n) => !existing.has(n.toLowerCase()));
    const created: Row[] = await (conn as Tx).transaction(async (m: Queryable) => {
      const out: Row[] = [];
      for (const name of fresh) out.push(await this.insertLot(m, scope, product, config, { name, expiry_date: dto.expiry_date }, ctx.user?.sub));
      return out;
    });
    await this.record(ctx, ENTITY.lot, dto.product_id, 'created', `${created.length} ${config.tracking === 'serial' ? 'serial numbers' : 'lots'} created for ${product.name}`);
    return { created: created.map((r) => this.decorate(r, today())), skipped: names.filter((n) => existing.has(n.toLowerCase())) };
  }

  /**
   * Upstream and downstream traceability: every done move of the lot, where it came from (suppliers,
   * adjustments), where it went (customers, scrap) and where it still is.
   */
  async trace(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const lot = await this.findVisible<Row>(conn, scope, 'inventory_lots', id, 'lot or serial number');
    const moves = (await conn.query(
      `SELECT m.id, m.move_type, m.reference, m.quantity, m.done_at, m.reason, m.source,
              t.id AS transfer_id, t.name AS transfer_name, t.transfer_type, t.partner_name, t.partner_contact_id, t.origin,
              fl.code AS from_location_code, fl.usage AS from_usage, tl.code AS to_location_code, tl.usage AS to_usage
         FROM inventory_moves m
         LEFT JOIN inventory_transfers t ON t.id = m.transfer_id
         LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
         LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
        WHERE m.lot_id = $1 AND m.state = 'done'
        ORDER BY m.done_at, m.created_at`,
      [id],
    )) as Row[];
    const upstream = moves.filter((m) => INBOUND_TYPES.includes(String(m.transfer_type)) || ['supplier', 'production'].includes(String(m.from_usage))
      || (m.from_usage === 'inventory' && m.to_usage === 'internal') || (!m.from_location_code && m.to_usage === 'internal'));
    const downstream = moves.filter((m) => OUTBOUND_TYPES.includes(String(m.transfer_type)) || ['customer', 'scrap'].includes(String(m.to_usage)));
    const partners = (rows: Row[]) => {
      const by = new Map<string, { partner_name: string; partner_contact_id: unknown; quantity: number; transfers: string[]; last_date: unknown }>();
      for (const r of rows) {
        const key = String(r.partner_contact_id ?? r.partner_name ?? '—');
        const e = by.get(key) ?? { partner_name: String(r.partner_name ?? (r.to_usage === 'scrap' ? 'Scrap' : '—')), partner_contact_id: r.partner_contact_id ?? null, quantity: 0, transfers: [], last_date: null };
        e.quantity = Math.round((e.quantity + Math.abs(Number(r.quantity))) * 10_000) / 10_000;
        if (r.transfer_name && !e.transfers.includes(String(r.transfer_name))) e.transfers.push(String(r.transfer_name));
        e.last_date = r.done_at;
        by.set(key, e);
      }
      return [...by.values()];
    };
    const detail = await this.detail(conn, scope, lot);
    return {
      ...detail,
      moves,
      upstream,
      downstream,
      suppliers: partners(upstream),
      customers: partners(downstream.filter((m) => m.to_usage !== 'scrap')),
    };
  }

  async exportCsv(ctx: CatalogContext, q: ListLotsQuery, money: boolean): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Lot/Serial', 'Kind', 'Product', 'SKU', 'Reference', 'Status', 'On hand', 'Made on', 'Expiry', 'Best before', 'Removal', 'Alert', 'Days left', 'Supplier', ...(money ? ['Value'] : [])];
    const body = (data as Row[]).map((r) => [
      r.name, r.kind, r.product_name, r.sku, r.ref ?? '', r.status, r.on_hand, isoDay(r.manufacture_date as string) ?? '', isoDay(r.expiry_date as string) ?? '',
      isoDay(r.best_before_date as string) ?? '', isoDay(r.removal_date as string) ?? '', isoDay(r.alert_date as string) ?? '', r.days_to_expiry ?? '',
      r.supplier_name ?? '', ...(money ? [r.stock_value] : []),
    ].map(csvCell).join(','));
    return [head.map(csvCell).join(','), ...body].join('\n');
  }

  // ── Product tracking settings ───────────────────────────────────────────────────

  async tracking(ctx: CatalogContext, productId: string) {
    const { conn, scope } = await this.open(ctx);
    await this.visibleProduct(conn, scope, productId);
    const config = await this.config(conn, productId);
    const [stock] = await conn.query(
      `SELECT COALESCE(sum(q.quantity) FILTER (WHERE q.lot_id IS NULL), 0) AS untracked,
              COALESCE(sum(q.quantity) FILTER (WHERE q.lot_id IS NOT NULL), 0) AS tracked,
              (SELECT count(*)::int FROM inventory_lots WHERE product_id = $1) AS lot_count
         FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
        WHERE q.product_id = $1 AND loc.usage = 'internal' AND q.owner_id IS NULL`,
      [productId],
    );
    return { ...this.trackingView(config), untracked_on_hand: Number(stock?.untracked ?? 0), tracked_on_hand: Number(stock?.tracked ?? 0), lot_count: Number(stock?.lot_count ?? 0) };
  }

  /**
   * Change how a product is tracked. Turning tracking off is refused while lots still hold stock;
   * turning it on with untracked stock is allowed, and the answer says how much needs its lots
   * (a stocktake or an adjustment assigns them).
   */
  async updateTracking(ctx: CatalogContext, productId: string, dto: UpdateTrackingDto) {
    const { conn, scope } = await this.open(ctx);
    const product = await this.visibleProduct(conn, scope, productId);
    const before = await this.config(conn, productId);
    if (dto.tracking && dto.tracking !== before.tracking) {
      const [held] = await conn.query(
        `SELECT COALESCE(sum(q.quantity), 0) AS qty FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
          WHERE q.product_id = $1 AND q.lot_id IS NOT NULL AND loc.usage = 'internal' AND q.owner_id IS NULL`,
        [productId],
      );
      if (dto.tracking === 'none' && Number(held?.qty ?? 0) > 0) {
        throw new BadRequestException(`${product.name} still has ${Number(held.qty)} in stock under lots; move or count it out before turning tracking off`);
      }
      if (dto.tracking === 'serial' && before.tracking === 'lot') {
        const [big] = await conn.query(
          `SELECT count(*)::int AS n FROM inventory_quants q JOIN inventory_locations loc ON loc.id = q.location_id
            WHERE q.product_id = $1 AND q.lot_id IS NOT NULL AND loc.usage = 'internal' AND q.owner_id IS NULL AND q.quantity > 1`,
          [productId],
        );
        if (Number(big?.n ?? 0) > 0) throw new BadRequestException('Some lots hold more than one item; a serial number is one item, so split them first');
      }
    }
    const cols = ['tracking', 'shelf_life_days', 'best_before_days', 'removal_days', 'expiry_warn_days', 'lot_prefix'].filter((c) => (dto as Row)[c] !== undefined);
    if (cols.length) {
      await conn.query(
        `UPDATE inventory_product_config SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now()
          WHERE product_id = $${cols.length + 2}`,
        [...cols.map((c) => (c === 'lot_prefix' ? blankToNull((dto as Row)[c]) : (dto as Row)[c]) ?? null), ctx.user?.sub ?? null, productId],
      );
      const after = await this.config(conn, productId);
      await this.timeline.recordChanges(ctx.tenantId, {
        entityType: ENTITY.config, entityId: productId, moduleKey: 'inventory', before, after,
        fields: { tracking: 'Tracking', shelf_life_days: 'Shelf life (days)', best_before_days: 'Best before (days before expiry)',
          removal_days: 'Removal (days before expiry)', expiry_warn_days: 'Alert (days before expiry)', lot_prefix: 'Lot prefix' },
        actorId: ctx.user?.sub, client: ctx.client,
      });
    }
    return this.tracking(ctx, productId);
  }

  // ── Picking (FEFO) and lot lines on transfers ───────────────────────────────────

  /** Which lots and bins to pick a quantity from, by the warehouse's removal strategy. */
  async suggest(ctx: CatalogContext, q: { product_id: string; warehouse_id?: string; location_id?: string; quantity: number }) {
    const { conn, scope } = await this.open(ctx);
    await this.visibleProduct(conn, scope, q.product_id);
    if (!q.warehouse_id && !q.location_id) throw new BadRequestException('Choose the warehouse or location to pick from');
    if (q.warehouse_id) await this.findVisible(conn, scope, 'inventory_warehouses', q.warehouse_id, 'warehouse');
    if (q.location_id) await this.usableLocation(conn, scope, q.location_id);
    const sources = await this.sources(conn, scope, q.product_id, q.warehouse_id ?? null, q.location_id ?? null, null);
    const strategy = await this.strategy(conn, q.location_id ?? null, scope);
    return { strategy, ...pickLots(sources, Number(q.quantity), strategy, today()) };
  }

  /**
   * Split a draft transfer line into its lots or serial numbers. On a receipt a new number is
   * created; elsewhere it must exist. Outbound lines pick the bins that hold the lot. What is not
   * split stays on the original line.
   */
  async splitMove(ctx: CatalogContext, transferId: string, moveId: string, dto: SplitMoveLotsDto) {
    const { conn, scope } = await this.open(ctx);
    const { t, move } = await this.draftMove(conn, scope, transferId, moveId);
    const product = await this.visibleProduct(conn, scope, move.product_id as string);
    const config = await this.config(conn, move.product_id as string);
    if (config.tracking === 'none') throw new BadRequestException(`${product.name} is not tracked by lot or serial number`);
    const total = Math.round(dto.lots.reduce((s, p) => s + Number(p.quantity), 0) * 10_000) / 10_000;
    if (total > Number(move.quantity)) throw new BadRequestException(`The lots add up to ${total}, more than the line's ${Number(move.quantity)}`);
    if (config.tracking === 'serial' && dto.lots.some((p) => Number(p.quantity) !== 1)) {
      throw new BadRequestException('A serial number is one item: give each serial a quantity of 1');
    }
    const inbound = INBOUND_TYPES.includes(String(t.transfer_type));
    const seen = new Set<string>();
    await (conn as Tx).transaction(async (m: Queryable) => {
      for (const part of dto.lots) {
        let lot: Row;
        if (part.lot_id) lot = await this.visibleLot(m, scope, part.lot_id, move.product_id as string);
        else {
          const name = String(blankToNull(part.lot_name) ?? '');
          if (!name) throw new BadRequestException('Each part needs a lot or serial number');
          const [found] = await m.query(`SELECT * FROM inventory_lots WHERE product_id = $1 AND lower(name) = lower($2)`, [move.product_id, name]);
          if (found) lot = await this.visibleLot(m, scope, found.id as string, move.product_id as string);
          else if (inbound) lot = await this.insertLot(m, scope, product, config, { name, expiry_date: part.expiry_date }, ctx.user?.sub);
          else throw new BadRequestException(`${product.name} has no lot or serial ${name}`);
        }
        const key = String(lot.id);
        if (config.tracking === 'serial' && seen.has(key)) throw new BadRequestException(`${lot.name} is given twice`);
        seen.add(key);
        if (!inbound && !move.from_location_id && t.from_warehouse_id) {
          // Take the lot from the bins that hold it, in removal order.
          const sources = await this.sources(m, scope, move.product_id as string, t.from_warehouse_id as string, null, key);
          const { picks, missing } = pickLots(sources, Number(part.quantity), 'fefo', today());
          for (const p of picks) await this.copyMove(m, move, key, p.quantity, p.location_id, ctx.user?.sub);
          if (missing > 0) await this.copyMove(m, move, key, missing, null, ctx.user?.sub);
        } else {
          await this.copyMove(m, move, key, Number(part.quantity), (move.from_location_id as string | null) ?? null, ctx.user?.sub);
        }
      }
      await this.shrinkMove(m, move, total, ctx.user?.sub);
    });
    await this.record(ctx, ENTITY.transfer, transferId, 'updated', `${product.name}: line split into ${dto.lots.length} ${config.tracking === 'serial' ? 'serial numbers' : 'lots'}`);
    return { transfer_id: transferId };
  }

  /**
   * Reserve lots for every tracked outbound line still without one, first expiry first out
   * (Odoo's "Check availability" for tracked products). Lines it cannot fully cover keep the rest.
   */
  async assignLots(ctx: CatalogContext, transferId: string) {
    const { conn, scope } = await this.open(ctx);
    const t = await this.findVisible<Row>(conn, scope, 'inventory_transfers', transferId, 'transfer');
    if (['done', 'cancelled'].includes(String(t.state))) throw new BadRequestException(`${t.name} is ${t.state}`);
    if (INBOUND_TYPES.includes(String(t.transfer_type))) throw new BadRequestException('Receipts get new lots: split the line and type the numbers');
    if (!t.from_warehouse_id) throw new BadRequestException('Set the source warehouse first');
    const moves = (await conn.query(
      `SELECT m.*, c.tracking FROM inventory_moves m JOIN inventory_product_config c ON c.product_id = m.product_id
        WHERE m.transfer_id = $1 AND m.state = 'draft' AND m.lot_id IS NULL AND c.tracking <> 'none' ORDER BY m.created_at`,
      [transferId],
    )) as Row[];
    const strategy = await this.strategy(conn, null, scope);
    let assigned = 0;
    let missing = 0;
    await (conn as Tx).transaction(async (m: Queryable) => {
      for (const move of moves) {
        const sources = await this.sources(m, scope, move.product_id as string, t.from_warehouse_id as string, (move.from_location_id as string | null) ?? null, null, true);
        const pick = pickLots(sources, Number(move.quantity), strategy, today());
        let taken = 0;
        for (const p of pick.picks) {
          if (!p.lot_id) continue;
          if (move.tracking === 'serial') {
            for (let i = 0; i < Math.floor(p.quantity); i += 1) await this.copyMove(m, move, p.lot_id, 1, p.location_id, ctx.user?.sub);
            taken += Math.floor(p.quantity);
          } else {
            await this.copyMove(m, move, p.lot_id, p.quantity, p.location_id, ctx.user?.sub);
            taken += p.quantity;
          }
        }
        taken = Math.round(taken * 10_000) / 10_000;
        if (taken > 0) await this.shrinkMove(m, move, taken, ctx.user?.sub);
        assigned += taken;
        missing += Math.max(0, Number(move.quantity) - taken);
      }
    });
    await this.record(ctx, ENTITY.transfer, transferId, 'updated', `Lots assigned (${strategy.toUpperCase()}): ${assigned} picked${missing ? `, ${missing} short` : ''}`);
    return { transfer_id: transferId, strategy, lines: moves.length, assigned, missing: Math.round(missing * 10_000) / 10_000 };
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────────

  private decorate(r: Row, day: string): Row {
    return {
      ...r,
      on_hand: Number(r.on_hand ?? 0),
      status: lotStatus(r as never, day),
      days_to_expiry: daysToExpiry(r.expiry_date as string, day),
    };
  }

  private async detail(conn: Queryable, scope: InventoryScope, lot: Row) {
    const [product] = await conn.query(`SELECT id, name, sku, barcode FROM products WHERE id = $1`, [lot.product_id]);
    const params: unknown[] = [lot.id];
    const where = ['s.lot_id = $1'];
    const f = this.scopeFilter(scope, 's', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const stock = (await conn.query(
      `SELECT s.location_id, s.location_code, s.usage, s.warehouse_id, s.warehouse_name, s.quantity, s.reserved_quantity, s.free_quantity, s.unit_cost, s.stock_value
         FROM inventory_stock_on_hand s WHERE ${where.join(' AND ')} AND s.quantity <> 0 ORDER BY s.warehouse_name, s.location_code`,
      params,
    )) as Row[];
    const internal = stock.filter((s) => s.usage === 'internal');
    const on_hand = Math.round(internal.reduce((sum, s) => sum + Number(s.quantity ?? 0), 0) * 10_000) / 10_000;
    const stock_value = Math.round(internal.reduce((sum, s) => sum + Number(s.stock_value ?? 0), 0) * 100) / 100;
    const config = await this.config(conn, lot.product_id as string);
    return {
      ...this.decorate({ ...lot, on_hand }, today()),
      product_name: product?.name ?? null, sku: product?.sku ?? null,
      stock_value, stock, tracking: this.trackingView(config),
    };
  }

  private trackingView(c: Row) {
    return {
      product_id: c.product_id, tracking: c.tracking ?? 'none', shelf_life_days: c.shelf_life_days ?? null, best_before_days: c.best_before_days ?? null,
      removal_days: c.removal_days ?? null, expiry_warn_days: c.expiry_warn_days ?? 30, lot_prefix: c.lot_prefix ?? null, lot_next_number: c.lot_next_number ?? 1,
    };
  }

  private async nextLotName(conn: Queryable, config: Row, scope: InventoryScope): Promise<string> {
    const prefix = blankToNull(config.lot_prefix) as string | null;
    if (prefix) {
      const [row] = await conn.query(
        `UPDATE inventory_product_config SET lot_next_number = lot_next_number + 1, updated_at = now()
          WHERE product_id = $1 RETURNING lot_next_number - 1 AS n`,
        [config.product_id],
      );
      return `${prefix}${String(Number(row?.n ?? 1)).padStart(5, '0')}`;
    }
    const n = await this.nextNumber(conn, 'lot', this.placement(scope).company_id);
    // A company's first counter row has no prefix yet: number it LOT/00001 all the same.
    return /\D/.test(n) ? n : `LOT/${n.padStart(5, '0')}`;
  }

  private async insertLot(conn: Queryable, scope: InventoryScope, product: Row, config: Row, dto: Partial<CreateLotDto> & { name: string }, actorId?: string | null): Promise<Row> {
    if (config.tracking === 'none') throw new BadRequestException(`${product.name} is not tracked; turn on lot or serial tracking in its Inventory settings`);
    const dates = lotDates(config as never, dto, today());
    const place = this.placement(scope, (product.company_id as string | null) ?? undefined, (product.branch_id as string | null) ?? undefined);
    try {
      const [lot] = await conn.query(
        `INSERT INTO inventory_lots
           (product_id, kind, name, ref, manufacture_date, expiry_date, best_before_date, removal_date, alert_date,
            supplier_name, supplier_contact_id, notes, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $15)
         RETURNING *`,
        [product.id, config.tracking === 'serial' ? 'serial' : 'lot', dto.name.trim(), blankToNull(dto.ref) ?? null,
          isoDay(dto.manufacture_date) ?? null, dates.expiry_date, dates.best_before_date, dates.removal_date, dates.alert_date,
          blankToNull(dto.supplier_name) ?? null, dto.supplier_contact_id ?? null, blankToNull(dto.notes) ?? null,
          place.company_id, place.branch_id ?? null, actorId ?? null],
      );
      return lot as Row;
    } catch (e) {
      this.rethrow(e);
    }
  }

  private async changeQuality(conn: Queryable, id: string, state: string, note: string | null, actorId?: string | null): Promise<Row> {
    const [after] = await conn.query(
      `UPDATE inventory_lots SET quality_state = $1, quality_note = $2, quality_changed_by = $3, quality_changed_at = now(),
              updated_by = $3, updated_at = now()
        WHERE id = $4 RETURNING *`,
      [state, note, actorId ?? null, id],
    );
    return after as Row;
  }

  /** Free stock of a product (optionally one lot) in a warehouse or under one location, for picking. */
  private async sources(conn: Queryable, scope: InventoryScope, productId: string, warehouseId: string | null, rootId: string | null, lotId: string | null, lotsOnly = false): Promise<PickSource[]> {
    const params: unknown[] = [productId, warehouseId, rootId, lotId];
    const where = [
      'q.product_id = $1', "loc.usage = 'internal'", 'NOT COALESCE(loc.is_staging, false)', 'loc.is_active', '(q.quantity - q.reserved_quantity) > 0',
      'q.owner_id IS NULL',
      '($2::uuid IS NULL OR loc.warehouse_id = $2)',
      '($3::uuid IS NULL OR loc.id IN (SELECT id FROM tree))',
      '($4::uuid IS NULL OR q.lot_id = $4)',
      ...(lotsOnly ? ['q.lot_id IS NOT NULL'] : []),
    ];
    const f = this.scopeFilter(scope, 'q', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const rows = (await conn.query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM inventory_locations WHERE id = $3
         UNION ALL SELECT c.id FROM inventory_locations c JOIN tree ON c.parent_id = tree.id
       )
       SELECT q.lot_id, l.name AS lot_name, q.location_id, loc.code AS location_code, (q.quantity - q.reserved_quantity) AS free,
              l.quality_state, l.expiry_date, l.removal_date, l.created_at AS lot_created_at, q.created_at AS quant_created_at
         FROM inventory_quants q
         JOIN inventory_locations loc ON loc.id = q.location_id
         LEFT JOIN inventory_lots l ON l.id = q.lot_id
        WHERE ${where.join(' AND ')}`,
      params,
    )) as Row[];
    return rows.map((r) => ({ ...r, free: Number(r.free) })) as unknown as PickSource[];
  }

  /** The removal strategy: the location's own, else the company setting (FEFO by default). */
  private async strategy(conn: Queryable, locationId: string | null, scope: InventoryScope): Promise<string> {
    if (locationId) {
      const [loc] = await conn.query(`SELECT removal_strategy FROM inventory_locations WHERE id = $1`, [locationId]);
      if (loc?.removal_strategy && loc.removal_strategy !== 'closest') return String(loc.removal_strategy);
    }
    const s = await this.settingsFor(conn, this.placement(scope).company_id);
    const v = String(s.default_removal_strategy ?? 'fefo');
    return v === 'closest' ? 'fefo' : v;
  }

  private async draftMove(conn: Queryable, scope: InventoryScope, transferId: string, moveId: string) {
    const t = await this.findVisible<Row>(conn, scope, 'inventory_transfers', transferId, 'transfer');
    if (['done', 'cancelled'].includes(String(t.state))) throw new BadRequestException(`${t.name} is ${t.state}`);
    const [move] = await conn.query(`SELECT * FROM inventory_moves WHERE id = $1 AND transfer_id = $2`, [moveId, transferId]);
    if (!move) throw new NotFoundException('That line is not part of this transfer');
    if (move.state !== 'draft') throw new BadRequestException('Only draft lines can be split');
    return { t, move: move as Row };
  }

  /** A copy of a draft line for one lot and quantity (and bin, when picking). */
  private async copyMove(conn: Queryable, move: Row, lotId: string, quantity: number, fromLocationId: string | null, actorId?: string | null) {
    await conn.query(
      `INSERT INTO inventory_moves
         (transfer_id, move_type, product_id, lot_id, from_location_id, to_location_id, quantity, uom_id, unit_cost,
          state, source, operator_user_id, company_id, branch_id, created_by, updated_by)
       SELECT transfer_id, move_type, product_id, $2, $3, to_location_id, $4, uom_id, unit_cost,
              'draft', source, operator_user_id, company_id, branch_id, $5, $5
         FROM inventory_moves WHERE id = $1`,
      [move.id, lotId, fromLocationId, quantity, actorId ?? null],
    );
  }

  /** Take what was split off the original line; a line left with nothing is cancelled (the ledger keeps it). */
  private async shrinkMove(conn: Queryable, move: Row, taken: number, actorId?: string | null) {
    const rest = Math.round((Number(move.quantity) - taken) * 10_000) / 10_000;
    if (rest > 0) {
      await conn.query(`UPDATE inventory_moves SET quantity = $1, updated_by = $2, updated_at = now() WHERE id = $3`, [rest, actorId ?? null, move.id]);
    } else {
      await conn.query(`UPDATE inventory_moves SET state = 'cancelled', updated_by = $1, updated_at = now() WHERE id = $2`, [actorId ?? null, move.id]);
    }
  }
}
