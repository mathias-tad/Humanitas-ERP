import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import type { Queryable } from '../../common/records/record-scope';
import { InventoryBase, ENTITY, blankToNull, type InventoryScope, type LedgerMove } from './inventory.base';
import { ValuationClient } from './valuation-client';
import { isoDay } from './lots.rules';
import { SCRAP_REASON_LABELS, scrapProblem, scrapTotals, scrapValue, type ScrapReason } from './scrap.rules';
import type { CreateScrapDto, ReverseScrapDto, ScrapExpiredDto } from './scrap.dto';

type Row = Record<string, unknown>;
type Tx = Queryable & { transaction<T>(fn: (m: Queryable) => Promise<T>): Promise<T> };

export interface ListScrapQuery {
  warehouse_id?: string;
  product_id?: string;
  reason?: string;
  from?: string;
  to?: string;
  search?: string;
  page?: number;
  limit?: number;
}

/** A scrap is a done move from a storage location into the warehouse's scrap location. */
const SCRAP_FROM = `FROM inventory_moves m
  JOIN products p ON p.id = m.product_id
  LEFT JOIN inventory_lots l ON l.id = m.lot_id
  LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
  LEFT JOIN inventory_warehouses w ON w.id = fl.warehouse_id
  LEFT JOIN users u ON u.id = m.operator_user_id`;

/**
 * Scrap (featureslist §2; Odoo Inventory -> Scrap, and more):
 *  - take damaged, expired, defective… stock out of a location into the warehouse's scrap location
 *    (made the first time it is needed), with a reason, a note, who and when;
 *  - its value at the cost of the stock it came from, and the valuation engine follows;
 *  - scrap every expired lot of a warehouse in one go;
 *  - undo a scrap (back to where it came from), recorded as its own move;
 *  - the scrap value report: totals by reason, product and month; CSV export.
 * Every read and write goes through the company/branch scope (rule 16).
 */
@Injectable()
export class ScrapService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
    @Optional() private readonly valuation?: ValuationClient,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: ListScrapQuery) {
    const { conn, scope } = await this.open(ctx);
    const { where, params } = this.filters(scope, q);
    const limit = Math.min(Math.max(Number.isFinite(q.limit) ? Number(q.limit) : 50, 1), 200);
    const page = Math.max(Number.isFinite(q.page) ? Math.floor(Number(q.page)) : 1, 1);
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total ${SCRAP_FROM} ${w}`, params);
    const data = await conn.query(
      `SELECT m.id, m.reference, m.product_id, p.name AS product_name, p.sku, m.lot_id, l.name AS lot_name,
              m.from_location_id, fl.code AS location_code, w.id AS warehouse_id, w.name AS warehouse_name,
              m.quantity, m.unit_cost, m.total_cost AS value, m.reason, m.notes, m.done_at, u.full_name AS scrapped_by,
              EXISTS (SELECT 1 FROM inventory_moves r WHERE r.reversed_move_id = m.id AND r.state = 'done') AS reversed
         ${SCRAP_FROM} ${w}
        ORDER BY m.done_at DESC NULLS LAST, m.id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const [sum] = await conn.query(`SELECT COALESCE(sum(m.total_cost), 0) AS value, COALESCE(sum(m.quantity), 0) AS quantity ${SCRAP_FROM} ${w}`, params);
    return {
      data: (data as Row[]).map((r) => this.decorate(r)),
      meta: { page, limit, total },
      totals: { count: total, value: Number(sum?.value ?? 0), quantity: Number(sum?.quantity ?? 0) },
    };
  }

  /** The scrap value report: by reason, by product and by month, over the filters. */
  async report(ctx: CatalogContext, q: ListScrapQuery) {
    const { conn, scope } = await this.open(ctx);
    const { where, params } = this.filters(scope, q, true);
    const w = `WHERE ${where.join(' AND ')}`;
    const rows = (await conn.query(
      `SELECT m.reason, m.quantity, m.total_cost AS value ${SCRAP_FROM} ${w}`,
      params,
    )) as Row[];
    const byProduct = await conn.query(
      `SELECT m.product_id, p.name AS product_name, p.sku, count(*)::int AS count, sum(m.quantity) AS quantity, sum(m.total_cost) AS value
         ${SCRAP_FROM} ${w} GROUP BY m.product_id, p.name, p.sku ORDER BY sum(m.total_cost) DESC LIMIT 20`,
      params,
    );
    const byMonth = await conn.query(
      `SELECT to_char(date_trunc('month', m.done_at), 'YYYY-MM') AS month, count(*)::int AS count, sum(m.quantity) AS quantity, sum(m.total_cost) AS value
         ${SCRAP_FROM} ${w} GROUP BY 1 ORDER BY 1 DESC LIMIT 24`,
      params,
    );
    const totals = scrapTotals(rows as never);
    return {
      ...totals,
      by_reason: totals.by_reason.map((r) => ({ ...r, label: SCRAP_REASON_LABELS[r.reason as ScrapReason] ?? r.reason })),
      by_product: (byProduct as Row[]).map((r) => ({ ...r, quantity: Number(r.quantity), value: Number(r.value) })),
      by_month: (byMonth as Row[]).map((r) => ({ ...r, quantity: Number(r.quantity), value: Number(r.value) })),
    };
  }

  async create(ctx: CatalogContext, dto: CreateScrapDto) {
    const { conn, scope } = await this.open(ctx);
    const location = await this.usableLocation(conn, scope, dto.location_id);
    // Transit too: goods lost on the road between warehouses are scrapped from the Transit location (featureslist §2).
    if (location.usage !== 'internal' && location.usage !== 'transit') throw new BadRequestException('Scrap from a storage location of a warehouse');
    if (!location.warehouse_id) throw new BadRequestException('That location is not in a warehouse');
    const product = await this.visibleProduct(conn, scope, dto.product_id);
    if (dto.lot_id) await this.visibleLot(conn, scope, dto.lot_id, dto.product_id);
    const config = await this.config(conn, dto.product_id);
    const [quant] = await conn.query(
      // Loose and packed stock alike: a scrap takes loose stock first, then packed (featureslist §2).
      `SELECT COALESCE(sum(quantity), 0) AS quantity, max(unit_cost) AS unit_cost
         FROM (SELECT quantity, unit_cost FROM inventory_quants WHERE product_id = $1 AND location_id = $2 AND lot_id IS NOT DISTINCT FROM $3 AND owner_id IS NULL) q`,
      [dto.product_id, dto.location_id, dto.lot_id ?? null],
    );
    const problem = scrapProblem({
      quantity: dto.quantity, reason: dto.reason, notes: dto.notes, available: Number(quant?.quantity ?? 0),
      tracking: String(config.tracking ?? 'none'), lot_id: dto.lot_id,
    });
    if (problem) throw new BadRequestException(problem);
    const { unit_cost, value } = scrapValue(dto.quantity, Number(quant?.unit_cost ?? 0), Number(product.cost_price ?? 0));
    const moves = await (conn as Tx).transaction(async (m: Queryable) => {
      const scrapLoc = await this.scrapLocation(m, String(location.warehouse_id));
      return [await this.post(ctx, m, {
        product_id: dto.product_id, lot_id: dto.lot_id ?? null, from: dto.location_id, to: scrapLoc, quantity: dto.quantity,
        unit_cost, value, reason: dto.reason, notes: blankToNull(dto.notes) as string | null,
        company_id: (location.company_id as string | null) ?? null, branch_id: (location.branch_id as string | null) ?? null,
      })];
    });
    await this.record(ctx, ENTITY.move, dto.product_id, 'updated',
      `Scrapped ${dto.quantity} of "${product.name}" (${SCRAP_REASON_LABELS[dto.reason as ScrapReason] ?? dto.reason}) — ${moves[0].reference}`);
    await this.notify(ctx, moves);
    return this.one(conn, moves[0].id);
  }

  /** Scrap everything of the expired lots held in a warehouse, one move per lot and location. */
  async scrapExpired(ctx: CatalogContext, dto: ScrapExpiredDto) {
    const { conn, scope } = await this.open(ctx);
    const wh = await this.findVisible<Row>(conn, scope, 'inventory_warehouses', dto.warehouse_id, 'warehouse');
    const params: unknown[] = [dto.warehouse_id];
    const where = ['loc.warehouse_id = $1', "loc.usage = 'internal'", 'q.quantity > 0', 'q.lot_id IS NOT NULL',
      "(l.quality_state = 'expired' OR l.expiry_date < CURRENT_DATE)", 'q.owner_id IS NULL'];
    const f = this.scopeFilter(scope, 'q', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const quants = (await conn.query(
      `SELECT q.product_id, q.lot_id, q.location_id, q.quantity, q.unit_cost, q.company_id, q.branch_id, p.cost_price, p.name AS product_name, l.name AS lot_name
         FROM inventory_quants q
         JOIN inventory_locations loc ON loc.id = q.location_id
         JOIN inventory_lots l ON l.id = q.lot_id
         JOIN products p ON p.id = q.product_id
        WHERE ${where.join(' AND ')}
        ORDER BY p.name, l.name`,
      params,
    )) as Row[];
    if (!quants.length) return { scrapped: 0, value: 0, moves: [] };
    const moves = await (conn as Tx).transaction(async (m: Queryable) => {
      const scrapLoc = await this.scrapLocation(m, dto.warehouse_id);
      const out: { id: string; reference: string; ledger: LedgerMove; value: number }[] = [];
      for (const q of quants) {
        const { unit_cost, value } = scrapValue(Number(q.quantity), Number(q.unit_cost ?? 0), Number(q.cost_price ?? 0));
        out.push(await this.post(ctx, m, {
          product_id: String(q.product_id), lot_id: String(q.lot_id), from: String(q.location_id), to: scrapLoc, quantity: Number(q.quantity),
          unit_cost, value, reason: 'expired', notes: (blankToNull(dto.notes) as string | null) ?? `Expired lot ${q.lot_name}`,
          company_id: (q.company_id as string | null) ?? null, branch_id: (q.branch_id as string | null) ?? null,
        }));
      }
      return out;
    });
    const value = Math.round(moves.reduce((s, mv) => s + mv.value, 0) * 100) / 100;
    await this.record(ctx, ENTITY.warehouse, dto.warehouse_id, 'updated', `Expired stock scrapped in ${wh.name}: ${moves.length} lot line${moves.length === 1 ? '' : 's'}`);
    await this.notify(ctx, moves);
    return { scrapped: moves.length, value, moves: moves.map((mv) => ({ id: mv.id, reference: mv.reference })) };
  }

  /** Undo a scrap: the same quantity goes back from the scrap location to where it came from. */
  async reverse(ctx: CatalogContext, id: string, dto: ReverseScrapDto) {
    const { conn, scope } = await this.open(ctx);
    const original = await this.findVisible<Row>(conn, scope, 'inventory_moves', id, 'scrap', `source = 'scrap' AND state = 'done'`);
    const note = blankToNull(dto.note) as string | null;
    if (!note) throw new BadRequestException('Say why the scrap is undone');
    const [done] = await conn.query(`SELECT 1 FROM inventory_moves WHERE reversed_move_id = $1 AND state = 'done'`, [id]);
    if (done) throw new BadRequestException(`${original.reference} was already undone`);
    const from = await this.usableLocation(conn, scope, String(original.from_location_id));
    const moves = await (conn as Tx).transaction(async (m: Queryable) => [await this.post(ctx, m, {
      product_id: String(original.product_id), lot_id: (original.lot_id as string | null) ?? null, from: String(original.to_location_id),
      to: String(from.id), quantity: Number(original.quantity), unit_cost: Number(original.unit_cost ?? 0), value: Number(original.total_cost ?? 0),
      reason: String(original.reason ?? 'other'), notes: note, company_id: (original.company_id as string | null) ?? null,
      branch_id: (original.branch_id as string | null) ?? null, reverses: id,
    })]);
    await this.record(ctx, ENTITY.move, String(original.product_id), 'updated', `Scrap ${original.reference} undone: ${note}`);
    await this.notify(ctx, moves);
    return this.one(conn, id);
  }

  async exportCsv(ctx: CatalogContext, q: ListScrapQuery, money: boolean): Promise<string> {
    const { data } = await this.list(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Reference', 'Date', 'Product', 'SKU', 'Lot/Serial', 'Warehouse', 'Location', 'Quantity', 'Reason', 'Note', 'Scrapped by', 'Undone', ...(money ? ['Unit cost', 'Value'] : [])];
    const body = (data as Row[]).map((r) => [
      r.reference, isoDay(r.done_at as string) ?? '', r.product_name, r.sku, r.lot_name ?? '', r.warehouse_name ?? '', r.location_code ?? '', r.quantity,
      r.reason_label, r.notes ?? '', r.scrapped_by ?? '', r.reversed ? 'yes' : '', ...(money ? [r.unit_cost, r.value] : []),
    ].map(csvCell).join(','));
    return [head.map(csvCell).join(','), ...body].join('\n');
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────────

  private filters(scope: InventoryScope, q: ListScrapQuery, excludeReversed = false) {
    const params: unknown[] = [q.warehouse_id ?? null, q.product_id ?? null, q.reason ?? null, q.from ?? null, q.to ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      "m.source = 'scrap'", "m.state = 'done'",
      '($1::uuid IS NULL OR fl.warehouse_id = $1)',
      '($2::uuid IS NULL OR m.product_id = $2)',
      '($3::text IS NULL OR m.reason = $3)',
      '($4::date IS NULL OR m.done_at >= $4::date)',
      "($5::date IS NULL OR m.done_at < $5::date + interval '1 day')",
      '($6::text IS NULL OR p.name ILIKE $6 OR p.sku ILIKE $6 OR l.name ILIKE $6 OR m.reference ILIKE $6 OR m.notes ILIKE $6)',
    ];
    // The value report counts what was really lost: an undone scrap is left out.
    if (excludeReversed) where.push(`NOT EXISTS (SELECT 1 FROM inventory_moves r WHERE r.reversed_move_id = m.id AND r.state = 'done')`);
    const f = this.scopeFilter(scope, 'm', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    return { where, params };
  }

  private decorate(r: Row): Row {
    return {
      ...r, quantity: Number(r.quantity), unit_cost: Number(r.unit_cost ?? 0), value: Number(r.value ?? 0),
      reason_label: SCRAP_REASON_LABELS[r.reason as ScrapReason] ?? r.reason, reversed: r.reversed === true,
    };
  }

  private async one(conn: Queryable, id: string): Promise<Row> {
    const [r] = await conn.query(
      `SELECT m.id, m.reference, m.product_id, p.name AS product_name, p.sku, m.lot_id, l.name AS lot_name,
              m.from_location_id, fl.code AS location_code, w.id AS warehouse_id, w.name AS warehouse_name,
              m.quantity, m.unit_cost, m.total_cost AS value, m.reason, m.notes, m.done_at, u.full_name AS scrapped_by,
              EXISTS (SELECT 1 FROM inventory_moves r WHERE r.reversed_move_id = m.id AND r.state = 'done') AS reversed
         ${SCRAP_FROM} WHERE m.id = $1`,
      [id],
    );
    if (!r) throw new NotFoundException('That scrap was not found');
    return this.decorate(r as Row);
  }

  /** The warehouse's scrap location, made the first time it is needed (code <WAREHOUSE>/SCRAP). */
  private async scrapLocation(conn: Queryable, warehouseId: string): Promise<string> {
    const [found] = await conn.query(
      `SELECT id FROM inventory_locations WHERE warehouse_id = $1 AND usage = 'scrap' AND is_active ORDER BY created_at LIMIT 1`,
      [warehouseId],
    );
    if (found) return String(found.id);
    const [wh] = await conn.query(`SELECT id, code, name, view_location_id, company_id, branch_id FROM inventory_warehouses WHERE id = $1`, [warehouseId]);
    if (!wh) throw new NotFoundException('That warehouse no longer exists');
    const [created] = await conn.query(
      `INSERT INTO inventory_locations (warehouse_id, parent_id, code, name, usage, company_id, branch_id)
       VALUES ($1, $2, $3, $4, 'scrap', $5, $6)
       ON CONFLICT DO NOTHING RETURNING id`,
      [warehouseId, wh.view_location_id ?? null, `${wh.code}/SCRAP`, `${wh.name} scrap`, wh.company_id ?? null, wh.branch_id ?? null],
    );
    if (created) return String(created.id);
    const [again] = await conn.query(`SELECT id FROM inventory_locations WHERE warehouse_id = $1 AND lower(code) = lower($2)`, [warehouseId, `${wh.code}/SCRAP`]);
    if (!again) throw new BadRequestException('Could not set up the scrap location');
    return String(again.id);
  }

  /** One done scrap move, applied to the quants; its reference is WH/SP/00001. */
  private async post(ctx: CatalogContext, m: Queryable, s: {
    product_id: string; lot_id: string | null; from: string; to: string; quantity: number; unit_cost: number; value: number;
    reason: string; notes: string | null; company_id: string | null; branch_id: string | null; reverses?: string;
  }) {
    const reference = await this.nextNumber(m, 'scrap_order', s.company_id);
    const [row] = await m.query(
      `INSERT INTO inventory_moves
         (reference, move_type, product_id, lot_id, from_location_id, to_location_id, quantity, done_quantity, unit_cost, total_cost,
          state, source, reason, notes, reversed_move_id, operator_user_id, company_id, branch_id, created_by, updated_by)
       VALUES ($1, 'scrap', $2, $3, $4, $5, $6, $6, $7, $8, 'draft', $9, $10, $11, $12, $13, $14, $15, $13, $13)
       RETURNING id`,
      [reference, s.product_id, s.lot_id, s.from, s.to, s.quantity, s.unit_cost, s.value, s.reverses ? 'scrap_reversal' : 'scrap',
        s.reason, s.notes, s.reverses ?? null, ctx.user?.sub ?? null, s.company_id, s.branch_id],
    );
    const ledger: LedgerMove = {
      id: String(row.id), product_id: s.product_id, lot_id: s.lot_id, from_location_id: s.from, to_location_id: s.to, quantity: s.quantity,
      inbound_cost: s.reverses ? s.unit_cost : null, company_id: s.company_id, branch_id: s.branch_id,
    };
    // Scrapping never goes below zero, whatever the negative-stock setting.
    await this.applyMove(m, ledger, { allowNegative: false, actorId: ctx.user?.sub });
    return { id: String(row.id), reference, ledger, value: s.value };
  }

  private async notify(ctx: CatalogContext, moves: { ledger: LedgerMove }[]) {
    if (!this.valuation || !moves.length) return;
    const { conn } = await this.open(ctx);
    // The scrap location is outside the stock: scrapping consumes the layers (forValuation).
    await this.valuation.notify(ctx.tenantId, await this.forValuation(conn, moves.map(({ ledger: l }) => ({
      move_id: l.id, product_id: l.product_id, lot_id: l.lot_id, from_location_id: l.from_location_id, to_location_id: l.to_location_id,
      quantity: l.quantity, unit_cost: l.inbound_cost ?? 0, company_id: l.company_id, branch_id: l.branch_id,
    }))));
  }
}
