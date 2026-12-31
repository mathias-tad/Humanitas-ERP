import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { summarizeVariances } from './costing.rules';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import type { Queryable } from '../../common/records/record-scope';
import { InventoryBase, type InventoryScope } from './inventory.base';
import { isoDay } from './lots.rules';
import {
  AGE_BUCKETS, ageStock, counterAccuracy, expiryStatus, groupValuation, layersOutOfStep, movement, pivot, valuationUnitCost, varianceTotals,
  type PivotDimension, type PivotMeasure, type ValuationGroup, type ValuationRow,
} from './reports.rules';

type Row = Record<string, unknown>;

export interface ReportQuery {
  warehouse_id?: string;
  product_id?: string;
  category_id?: string;
  search?: string;
  from?: string;
  to?: string;
  /** Valuation at the end of this day (from the ledger) instead of now. */
  at?: string;
  group?: ValuationGroup;
  rows?: PivotDimension;
  cols?: PivotDimension | 'none';
  measure?: PivotMeasure;
  direction?: 'in' | 'out' | 'internal';
  /** Slow movers: the window in days (default 90). */
  days?: number;
  /** Slow movers: more days of cover than this is slow (default 180). */
  cover?: number;
  /** Slow movers: dead, slow, moving; expiring lots: expired, week, month, later. */
  status?: string;
  /** Expiring lots: expiring within this many days (default 30). */
  within?: number;
}

/** A movement's direction for the warehouse: into storage, out of storage, or storage to storage. */
const DIRECTION = `CASE WHEN fl.usage = 'internal' AND tl.usage = 'internal' THEN 'internal' WHEN tl.usage = 'internal' THEN 'in' ELSE 'out' END`;

/** What each pivot dimension groups by (a fixed list: never text from the request in SQL). */
const DIMENSION_SQL: Record<PivotDimension, string> = {
  product: `p.name || COALESCE(' [' || p.sku || ']', '')`,
  category: `COALESCE(pc.name, 'No category')`,
  warehouse: `COALESCE(CASE WHEN tl.usage = 'internal' THEN tw.name END, fw.name, 'No warehouse')`,
  type: `m.move_type`,
  direction: DIRECTION,
  source: `m.source`,
  partner: `COALESCE(t.partner_name, '—')`,
  day: `to_char(date_trunc('day', m.done_at), 'YYYY-MM-DD')`,
  week: `to_char(date_trunc('week', m.done_at), 'IYYY-"W"IW')`,
  month: `to_char(date_trunc('month', m.done_at), 'YYYY-MM')`,
};

const MOVES_FROM = `FROM inventory_moves m
  JOIN products p ON p.id = m.product_id
  LEFT JOIN product_categories pc ON pc.id = p.category_id
  LEFT JOIN inventory_transfers t ON t.id = m.transfer_id
  LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
  LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
  LEFT JOIN inventory_warehouses fw ON fw.id = fl.warehouse_id
  LEFT JOIN inventory_warehouses tw ON tw.id = tl.warehouse_id`;

const n = (v: unknown) => Number(v ?? 0);
const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Inventory reports (featureslist §2; Odoo Inventory -> Reporting, and more):
 *  - stock valuation from the FIFO layers / AVCO averages / standard cost, by product, category or
 *    warehouse, at today or at the end of any past day, with a check that the layers hold the stock;
 *  - a moves analysis pivot (rows x columns of product, category, warehouse, type, direction,
 *    source, partner, day, week or month; quantity, value or number of moves);
 *  - stock aging (how old the stock on hand is, from the receipts it came in on);
 *  - slow movers and dead stock (days of cover and turnover over a window);
 *  - lots expiring or expired that are still in stock, with their value;
 *  - the stocktake variance audit: accuracy per count, per product and per person who counted.
 * Everything is read through the company/branch scope (rule 16); money is stripped by the
 * controller for people without view_stock_valuation.
 */
@Injectable()
export class InventoryReportsService extends InventoryBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  // ── Valuation ──────────────────────────────────────────────────────────────────────

  async valuation(ctx: CatalogContext, q: ReportQuery) {
    const { conn, scope } = await this.open(ctx);
    await this.checkFilters(conn, scope, q);
    const today = isoDay(new Date()) as string;
    const at = q.at && q.at < today ? q.at : null;
    const params: unknown[] = [q.warehouse_id ?? null, q.category_id ?? null, q.product_id ?? null, q.search ? `%${q.search.trim()}%` : null];
    const filters = [
      '($2::uuid IS NULL OR p.category_id = $2)',
      '($3::uuid IS NULL OR p.id = $3)',
      '($4::text IS NULL OR p.name ILIKE $4 OR p.sku ILIKE $4)',
    ];
    let stock: Row[];
    if (!at) {
      const where = ["s.usage = 'internal'", 's.quantity <> 0', '($1::uuid IS NULL OR s.warehouse_id = $1)', ...filters];
      const f = this.scopeFilter(scope, 's', params);
      if (f) { params.push(...f.param); where.push(f.sql); }
      stock = (await conn.query(
        `SELECT s.product_id, p.name AS product_name, p.sku, p.category_id, pc.name AS category_name, p.cost_price,
                s.warehouse_id, s.warehouse_name, sum(s.quantity) AS quantity, sum(s.stock_value) AS book_value
           FROM inventory_stock_on_hand s JOIN products p ON p.id = s.product_id LEFT JOIN product_categories pc ON pc.id = p.category_id
          WHERE ${where.join(' AND ')}
          GROUP BY s.product_id, p.name, p.sku, p.category_id, pc.name, p.cost_price, s.warehouse_id, s.warehouse_name`,
        params,
      )) as Row[];
    } else {
      // At a past day: what was in each warehouse then, from the ledger (every done move up to the end of that day).
      params.push(at);
      const atIdx = params.length;
      const f = this.scopeFilter(scope, 'm', params);
      let scoped = '';
      if (f) { params.push(...f.param); scoped = ` AND ${f.sql}`; }
      stock = (await conn.query(
        `SELECT x.product_id, p.name AS product_name, p.sku, p.category_id, pc.name AS category_name, p.cost_price,
                x.warehouse_id, w.name AS warehouse_name, sum(x.qty) AS quantity, NULL AS book_value
           FROM (
             SELECT m.product_id, tl.warehouse_id, m.quantity AS qty
               FROM inventory_moves m JOIN inventory_locations tl ON tl.id = m.to_location_id LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
              WHERE m.state = 'done' AND m.done_at < $${atIdx}::date + interval '1 day' AND tl.usage = 'internal'
                AND NOT (fl.usage IS NOT DISTINCT FROM 'internal' AND fl.warehouse_id IS NOT DISTINCT FROM tl.warehouse_id)${scoped}
             UNION ALL
             SELECT m.product_id, fl.warehouse_id, -m.quantity AS qty
               FROM inventory_moves m JOIN inventory_locations fl ON fl.id = m.from_location_id LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
              WHERE m.state = 'done' AND m.done_at < $${atIdx}::date + interval '1 day' AND fl.usage = 'internal'
                AND NOT (tl.usage IS NOT DISTINCT FROM 'internal' AND tl.warehouse_id IS NOT DISTINCT FROM fl.warehouse_id)${scoped}
           ) x
           JOIN products p ON p.id = x.product_id LEFT JOIN product_categories pc ON pc.id = p.category_id
           LEFT JOIN inventory_warehouses w ON w.id = x.warehouse_id
          WHERE ($1::uuid IS NULL OR x.warehouse_id = $1) AND ${filters.join(' AND ')}
          GROUP BY x.product_id, p.name, p.sku, p.category_id, pc.name, p.cost_price, x.warehouse_id, w.name
         HAVING sum(x.qty) <> 0`,
        params,
      )) as Row[];
    }

    const ids = [...new Set(stock.map((r) => String(r.product_id)))];
    const layers = new Map<string, Row>();
    const configs = new Map<string, Row>();
    const onHandAll = new Map<string, number>();
    if (ids.length) {
      const lp: unknown[] = [ids];
      const lf = this.scopeFilter(scope, 'v', lp);
      if (lf) lp.push(...lf.param);
      for (const r of (await conn.query(
        `SELECT v.product_id, COALESCE(sum(v.remaining_qty), 0) AS layer_qty, COALESCE(sum(v.remaining_value), 0) AS layer_value,
                min(v.created_at) FILTER (WHERE v.remaining_qty > 0) AS oldest_layer
           FROM inventory_valuation_layers v WHERE v.product_id = ANY($1::uuid[])${lf ? ` AND ${lf.sql}` : ''} GROUP BY v.product_id`,
        lp,
      )) as Row[]) layers.set(String(r.product_id), r);
      for (const r of (await conn.query(
        `SELECT product_id, costing_method, average_cost FROM inventory_product_config WHERE product_id = ANY($1::uuid[])`,
        [ids],
      )) as Row[]) configs.set(String(r.product_id), r);
      // On hand in every warehouse of the scope: what the layers must hold.
      const hp: unknown[] = [ids];
      const hf = this.scopeFilter(scope, 's', hp);
      if (hf) hp.push(...hf.param);
      for (const r of (await conn.query(
        `SELECT s.product_id, COALESCE(sum(s.quantity), 0) AS quantity FROM inventory_stock_on_hand s
          WHERE s.usage = 'internal' AND s.product_id = ANY($1::uuid[])${hf ? ` AND ${hf.sql}` : ''} GROUP BY s.product_id`,
        hp,
      )) as Row[]) onHandAll.set(String(r.product_id), n(r.quantity));
    }
    const settings = await this.settingsFor(conn, this.placement(scope).company_id);

    const rows = stock.map((r) => {
      const id = String(r.product_id);
      const layer = layers.get(id);
      const config = configs.get(id);
      const method = String(config?.costing_method ?? settings.default_costing_method ?? 'fifo');
      const quantity = n(r.quantity);
      const quantCost = quantity ? n(r.book_value) / quantity : 0;
      const { unit_cost, basis } = valuationUnitCost({
        method, layer_qty: n(layer?.layer_qty), layer_value: n(layer?.layer_value), average_cost: n(config?.average_cost),
        cost_price: n(r.cost_price), quant_cost: quantCost,
      });
      const value = round2(quantity * unit_cost);
      return {
        product_id: id, product_name: String(r.product_name), sku: (r.sku as string | null) ?? null,
        category_id: (r.category_id as string | null) ?? null, category_name: (r.category_name as string | null) ?? null,
        warehouse_id: (r.warehouse_id as string | null) ?? null, warehouse_name: (r.warehouse_name as string | null) ?? null,
        quantity, method, basis, unit_cost, value,
        book_value: r.book_value == null ? null : round2(n(r.book_value)),
        layer_qty: n(layer?.layer_qty), layer_value: round2(n(layer?.layer_value)),
        oldest_layer: layer?.oldest_layer ? isoDay(layer.oldest_layer as string) : null,
      };
    });
    const group = q.group ?? 'product';
    const checked = new Set<string>();
    const mismatches: { product_id: string; product_name: string; on_hand: number; layer_qty: number }[] = [];
    if (!at) {
      for (const r of rows) {
        if (checked.has(r.product_id)) continue;
        checked.add(r.product_id);
        const all = onHandAll.get(r.product_id) ?? 0;
        if (layersOutOfStep(r.method, all, r.layer_qty)) mismatches.push({ product_id: r.product_id, product_name: r.product_name, on_hand: all, layer_qty: r.layer_qty });
      }
    }
    const value = round2(rows.reduce((s, r) => s + r.value, 0));
    return {
      at: at ?? today,
      as_of_today: !at,
      group,
      totals: {
        products: new Set(rows.map((r) => r.product_id)).size,
        quantity: Math.round(rows.reduce((s, r) => s + r.quantity, 0) * 10_000) / 10_000,
        value,
        ...(at ? {} : { book_value: round2(rows.reduce((s, r) => s + n(r.book_value), 0)) }),
      },
      by_method: ['fifo', 'avco', 'standard'].map((m) => ({
        method: m, products: new Set(rows.filter((r) => r.method === m).map((r) => r.product_id)).size,
        value: round2(rows.filter((r) => r.method === m).reduce((s, r) => s + r.value, 0)),
      })),
      data: groupValuation(rows as ValuationRow[], group),
      lines: rows.sort((a, b) => b.value - a.value || a.product_name.localeCompare(b.product_name)).slice(0, 500),
      mismatches: mismatches.slice(0, 50),
    };
  }

  // ── Moves analysis ─────────────────────────────────────────────────────────────────

  async moves(ctx: CatalogContext, q: ReportQuery) {
    const { conn, scope } = await this.open(ctx);
    await this.checkFilters(conn, scope, q);
    const rowsDim: PivotDimension = q.rows ?? 'product';
    const colsDim = q.cols ?? 'direction';
    const measure: PivotMeasure = q.measure ?? 'quantity';
    if (colsDim === rowsDim) throw new BadRequestException('Choose different rows and columns');
    const { from, to } = this.window(q, 30);
    const { where, params } = this.movesWhere(scope, q, from, to);
    const records = (await conn.query(
      `SELECT ${DIMENSION_SQL[rowsDim]} AS row, ${colsDim === 'none' ? `'Total'` : DIMENSION_SQL[colsDim]} AS col,
              sum(m.quantity) AS quantity,
              sum(COALESCE(NULLIF(m.total_cost, 0), m.quantity * m.unit_cost)) AS value,
              count(*)::int AS count
         ${MOVES_FROM} WHERE ${where.join(' AND ')}
        GROUP BY 1, 2`,
      params,
    )) as { row: string; col: string; quantity: string; value: string; count: number }[];
    return { from, to, rows_by: rowsDim, cols_by: colsDim, ...pivot(records, measure, { rowDim: rowsDim, colDim: colsDim }) };
  }

  // ── Aging ──────────────────────────────────────────────────────────────────────────

  async aging(ctx: CatalogContext, q: ReportQuery) {
    const { conn, scope } = await this.open(ctx);
    await this.checkFilters(conn, scope, q);
    const today = isoDay(new Date()) as string;
    const stock = await this.onHand(conn, scope, q);
    const keys = stock.map((s) => [String(s.product_id), String(s.warehouse_id)]);
    const receipts = new Map<string, Row[]>();
    if (keys.length) {
      // The latest receipts of each product into each warehouse (enough to explain what is on hand).
      const rp: unknown[] = [[...new Set(keys.map((k) => k[0]))], q.warehouse_id ?? null];
      const rf = this.scopeFilter(scope, 'm', rp);
      if (rf) rp.push(...rf.param);
      for (const r of (await conn.query(
        `SELECT * FROM (
           SELECT m.product_id, tl.warehouse_id, m.quantity, m.unit_cost, m.done_at,
                  row_number() OVER (PARTITION BY m.product_id, tl.warehouse_id ORDER BY m.done_at DESC, m.id DESC) AS rn
             FROM inventory_moves m JOIN inventory_locations tl ON tl.id = m.to_location_id LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
            WHERE m.state = 'done' AND tl.usage = 'internal' AND m.product_id = ANY($1::uuid[])
              AND NOT (fl.usage IS NOT DISTINCT FROM 'internal' AND fl.warehouse_id IS NOT DISTINCT FROM tl.warehouse_id)
              AND ($2::uuid IS NULL OR tl.warehouse_id = $2)${rf ? ` AND ${rf.sql}` : ''}
         ) x WHERE x.rn <= 200`,
        rp,
      )) as Row[]) {
        const k = `${r.product_id}|${r.warehouse_id}`;
        const list = receipts.get(k) ?? [];
        list.push(r);
        receipts.set(k, list);
      }
    }
    const data = stock.map((s) => {
      const qty = n(s.quantity);
      const cost = qty ? n(s.book_value) / qty : n(s.cost_price);
      const aged = ageStock(qty, (receipts.get(`${s.product_id}|${s.warehouse_id}`) ?? []) as never, today, cost);
      return {
        product_id: s.product_id, product_name: s.product_name, sku: s.sku, warehouse_id: s.warehouse_id, warehouse_name: s.warehouse_name,
        quantity: qty, value: round2(qty * cost), ...aged,
      };
    }).sort((a, b) => (b.average_age_days ?? 9999) - (a.average_age_days ?? 9999));
    const buckets = AGE_BUCKETS.map((b) => ({
      key: b.key, label: b.label,
      quantity: Math.round(data.reduce((s, r) => s + r.buckets[b.key].quantity, 0) * 10_000) / 10_000,
      value: round2(data.reduce((s, r) => s + r.buckets[b.key].value, 0)),
    }));
    return { today, buckets, data: data.slice(0, 500), totals: { lines: data.length, value: round2(data.reduce((s, r) => s + r.value, 0)) } };
  }

  // ── Slow movers ────────────────────────────────────────────────────────────────────

  async slowMovers(ctx: CatalogContext, q: ReportQuery) {
    const { conn, scope } = await this.open(ctx);
    await this.checkFilters(conn, scope, q);
    const windowDays = q.days ?? 90;
    const cover = q.cover ?? 180;
    const stock = await this.onHand(conn, scope, q, true);
    const ids = stock.map((s) => String(s.product_id));
    const flow = new Map<string, Row>();
    if (ids.length) {
      const fp: unknown[] = [ids, windowDays, q.warehouse_id ?? null];
      const ff = this.scopeFilter(scope, 'm', fp);
      if (ff) fp.push(...ff.param);
      for (const r of (await conn.query(
        `SELECT m.product_id,
                COALESCE(sum(m.quantity) FILTER (WHERE fl.usage = 'internal' AND tl.usage IS DISTINCT FROM 'internal' AND m.done_at >= now() - ($2::int * interval '1 day')), 0) AS out_qty,
                max(m.done_at) FILTER (WHERE fl.usage = 'internal' AND tl.usage IS DISTINCT FROM 'internal') AS last_out,
                max(m.done_at) FILTER (WHERE tl.usage = 'internal' AND fl.usage IS DISTINCT FROM 'internal') AS last_in
           FROM inventory_moves m
           LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
           LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
          WHERE m.state = 'done' AND m.product_id = ANY($1::uuid[]) AND m.source NOT IN ('scrap', 'count')
            AND ($3::uuid IS NULL OR fl.warehouse_id = $3 OR tl.warehouse_id = $3)${ff ? ` AND ${ff.sql}` : ''}
          GROUP BY m.product_id`,
        fp,
      )) as Row[]) flow.set(String(r.product_id), r);
    }
    const today = isoDay(new Date()) as string;
    let data = stock.map((s) => {
      const f = flow.get(String(s.product_id));
      const qty = n(s.quantity);
      const m = movement({ on_hand: qty, out_qty: n(f?.out_qty), window_days: windowDays, slow_cover_days: cover });
      const lastOut = f?.last_out ? isoDay(f.last_out as string) : null;
      return {
        product_id: s.product_id, product_name: s.product_name, sku: s.sku, category_name: s.category_name,
        quantity: qty, value: round2(n(s.book_value)), out_qty: n(f?.out_qty), last_out: lastOut,
        days_since_out: lastOut ? Math.round((Date.parse(today) - Date.parse(lastOut)) / 86_400_000) : null,
        last_in: f?.last_in ? isoDay(f.last_in as string) : null, ...m,
      };
    });
    const summary = (['dead', 'slow', 'moving'] as const).map((st) => ({
      status: st, products: data.filter((r) => r.status === st).length, value: round2(data.filter((r) => r.status === st).reduce((s, r) => s + r.value, 0)),
    }));
    if (q.status) data = data.filter((r) => r.status === q.status);
    const rank = { dead: 0, slow: 1, moving: 2 } as const;
    data.sort((a, b) => rank[a.status] - rank[b.status] || b.value - a.value);
    return { window_days: windowDays, slow_cover_days: cover, summary, data: data.slice(0, 500) };
  }

  // ── Expiring lots ──────────────────────────────────────────────────────────────────

  async expiring(ctx: CatalogContext, q: ReportQuery) {
    const { conn, scope } = await this.open(ctx);
    await this.checkFilters(conn, scope, q);
    const within = q.within ?? 30;
    const today = isoDay(new Date()) as string;
    const params: unknown[] = [q.warehouse_id ?? null, within, q.product_id ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      "loc.usage = 'internal'", 'q.quantity > 0', 'q.owner_id IS NULL', 'l.expiry_date IS NOT NULL',
      "l.expiry_date <= CURRENT_DATE + ($2::int * interval '1 day')",
      '($1::uuid IS NULL OR loc.warehouse_id = $1)', '($3::uuid IS NULL OR l.product_id = $3)',
      '($4::text IS NULL OR l.name ILIKE $4 OR p.name ILIKE $4 OR p.sku ILIKE $4)',
    ];
    const f = this.scopeFilter(scope, 'l', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const rows = (await conn.query(
      `SELECT l.id AS lot_id, l.name AS lot_name, l.product_id, p.name AS product_name, p.sku, l.expiry_date, l.quality_state,
              sum(q.quantity) AS quantity, sum(q.quantity * q.unit_cost) AS value,
              string_agg(DISTINCT loc.code, ', ') AS locations, string_agg(DISTINCT w.name, ', ') AS warehouses
         FROM inventory_lots l
         JOIN products p ON p.id = l.product_id
         JOIN inventory_quants q ON q.lot_id = l.id
         JOIN inventory_locations loc ON loc.id = q.location_id
         LEFT JOIN inventory_warehouses w ON w.id = loc.warehouse_id
        WHERE ${where.join(' AND ')}
        GROUP BY l.id, l.name, l.product_id, p.name, p.sku, l.expiry_date, l.quality_state
        ORDER BY l.expiry_date, p.name LIMIT 1000`,
      params,
    )) as Row[];
    type ExpiringRow = Row & { expiry_date: string | null; quantity: number; value: number; days_left: number; status: ReturnType<typeof expiryStatus>['status'] };
    let data = rows.map((r): ExpiringRow => ({
      ...r, expiry_date: isoDay(r.expiry_date as string), quantity: n(r.quantity), value: round2(n(r.value)),
      ...expiryStatus(String(isoDay(r.expiry_date as string)), today),
    }));
    const summary = (['expired', 'week', 'month', 'later'] as const).map((st) => ({
      status: st, lots: data.filter((r) => r.status === st).length,
      quantity: data.filter((r) => r.status === st).reduce((s, r) => s + r.quantity, 0),
      value: round2(data.filter((r) => r.status === st).reduce((s, r) => s + r.value, 0)),
    }));
    if (q.status) data = data.filter((r) => r.status === q.status);
    return { today, within, summary, data };
  }

  // ── Stocktake variance audit ───────────────────────────────────────────────────────

  async stocktakeVariance(ctx: CatalogContext, q: ReportQuery) {
    const { conn, scope } = await this.open(ctx);
    await this.checkFilters(conn, scope, q);
    const { from, to } = this.window(q, 90);
    const params: unknown[] = [q.warehouse_id ?? null, from, to, q.product_id ?? null];
    const where = [
      "c.state = 'posted'", 'x.counted_qty IS NOT NULL',
      '($1::uuid IS NULL OR c.warehouse_id = $1)', 'c.posted_at >= $2::date', "c.posted_at < $3::date + interval '1 day'",
      '($4::uuid IS NULL OR x.product_id = $4)',
    ];
    const f = this.scopeFilter(scope, 'c', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const lines = (await conn.query(
      `SELECT x.count_id, c.name AS count_name, c.count_type, c.is_blind, c.posted_at, w.name AS warehouse_name,
              x.product_id, p.name AS product_name, p.sku, loc.code AS location_code, x.variance, x.unit_cost,
              x.counted_by, u.full_name AS counter_name
         FROM inventory_count_lines x
         JOIN inventory_counts c ON c.id = x.count_id
         JOIN products p ON p.id = x.product_id
         LEFT JOIN inventory_locations loc ON loc.id = x.location_id
         LEFT JOIN inventory_warehouses w ON w.id = c.warehouse_id
         LEFT JOIN users u ON u.id = x.counted_by
        WHERE ${where.join(' AND ')}
        ORDER BY c.posted_at DESC, x.id
        LIMIT 20000`,
      params,
    )) as Row[];
    const counts = new Map<string, { id: string; name: string; count_type: string; is_blind: boolean; posted_at: string | null; warehouse_name: string | null; lines: Row[] }>();
    const products = new Map<string, { product_id: string; product_name: string; sku: string | null; counts: Set<string>; times_off: number; net_quantity: number; value_off: number; last_off: string | null }>();
    for (const l of lines) {
      const id = String(l.count_id);
      const c = counts.get(id) ?? {
        id, name: String(l.count_name), count_type: String(l.count_type), is_blind: Boolean(l.is_blind),
        posted_at: isoDay(l.posted_at as string), warehouse_name: (l.warehouse_name as string | null) ?? null, lines: [],
      };
      c.lines.push(l);
      counts.set(id, c);
      const v = n(l.variance);
      if (Math.round(v * 10_000) === 0) continue;
      const pid = String(l.product_id);
      const p = products.get(pid) ?? {
        product_id: pid, product_name: String(l.product_name), sku: (l.sku as string | null) ?? null, counts: new Set<string>(),
        times_off: 0, net_quantity: 0, value_off: 0, last_off: null,
      };
      p.counts.add(id);
      p.times_off += 1;
      p.net_quantity = Math.round((p.net_quantity + v) * 10_000) / 10_000;
      p.value_off = round2(p.value_off + Math.abs(v * n(l.unit_cost)));
      const day = isoDay(l.posted_at as string);
      if (day && (!p.last_off || day > p.last_off)) p.last_off = day;
      products.set(pid, p);
    }
    return {
      from, to,
      totals: { counts: counts.size, ...varianceTotals(lines as never) },
      counts: [...counts.values()].map(({ lines: ls, ...c }) => ({ ...c, ...varianceTotals(ls as never) })),
      products: [...products.values()]
        .map(({ counts: cs, ...p }) => ({ ...p, counts: cs.size, repeat: cs.size >= 2 }))
        .sort((a, b) => b.value_off - a.value_off || b.times_off - a.times_off)
        .slice(0, 50),
      counters: counterAccuracy(lines as never),
    };
  }

  // ── Standard costing: purchase price variances and revaluations ─────────────────────

  /**
   * Cost variances (featureslist §2): what products valued at standard cost were really bought at
   * against their standard, by product, vendor and month, and the revaluations when the standard
   * changed. Everything here is money: the controller only serves it with view_stock_valuation.
   */
  async costVariances(ctx: CatalogContext, q: ReportQuery) {
    const { conn, scope } = await this.open(ctx);
    await this.checkFilters(conn, scope, q);
    const { from, to } = this.window(q, 90);
    const params: unknown[] = [q.warehouse_id ?? null, from, to, q.product_id ?? null, q.category_id ?? null];
    const where = [
      '($1::uuid IS NULL OR v.warehouse_id = $1)', 'v.created_at >= $2::date', "v.created_at < $3::date + interval '1 day'",
      '($4::uuid IS NULL OR v.product_id = $4)', '($5::uuid IS NULL OR p.category_id = $5)',
    ];
    const f = this.scopeFilter(scope, 'v', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const rows = (await conn.query(
      `SELECT v.id, v.kind, v.product_id, p.name AS product_name, p.sku, p.cost_price AS current_cost, v.partner_name, v.quantity,
              v.standard_cost, v.actual_cost, v.amount, v.created_at, v.transfer_id, t.name AS transfer_name,
              w.name AS warehouse_name, u.full_name AS created_by_name
         FROM inventory_cost_variances v
         JOIN products p ON p.id = v.product_id
         LEFT JOIN inventory_transfers t ON t.id = v.transfer_id
         LEFT JOIN inventory_warehouses w ON w.id = v.warehouse_id
         LEFT JOIN users u ON u.id = v.created_by
        WHERE ${where.join(' AND ')}
        ORDER BY v.created_at DESC, v.id
        LIMIT 20000`,
      params,
    )) as Row[];
    const summary = summarizeVariances(rows as never);
    return {
      from, to,
      ...summary,
      products: summary.products.slice(0, 100),
      vendors: summary.vendors.slice(0, 50),
      revaluations: rows.filter((r) => r.kind === 'revaluation').slice(0, 100).map((r) => ({
        id: r.id, product_id: r.product_id, product_name: r.product_name, sku: r.sku ?? null, warehouse_name: r.warehouse_name ?? null,
        quantity: n(r.quantity), old_cost: n(r.actual_cost), new_cost: n(r.standard_cost), amount: n(r.amount),
        date: isoDay(r.created_at as string), by: r.created_by_name ?? null,
      })),
      receipts: rows.filter((r) => r.kind === 'purchase_price').slice(0, 200).map((r) => ({
        id: r.id, product_id: r.product_id, product_name: r.product_name, sku: r.sku ?? null, partner_name: r.partner_name ?? null,
        transfer_id: r.transfer_id ?? null, transfer_name: r.transfer_name ?? null, warehouse_name: r.warehouse_name ?? null,
        quantity: n(r.quantity), standard_cost: n(r.standard_cost), actual_cost: n(r.actual_cost), amount: n(r.amount), date: isoDay(r.created_at as string),
      })),
    };
  }

  // ── CSV ────────────────────────────────────────────────────────────────────────────

  /** One CSV per report, the same figures as on screen (money columns only with view_stock_valuation). */
  async exportCsv(ctx: CatalogContext, kind: string, q: ReportQuery, money: boolean): Promise<string> {
    const csv = (head: string[], body: unknown[][]) => [head, ...body].map((r) => r.map(csvCell).join(',')).join('\n');
    if (kind === 'valuation') {
      const r = await this.valuation(ctx, q);
      return csv(
        ['Product', 'SKU', 'Category', 'Warehouse', 'Quantity', 'Costing', ...(money ? ['Unit cost', 'Value'] : [])],
        r.lines.map((l) => [l.product_name, l.sku ?? '', l.category_name ?? '', l.warehouse_name ?? '', l.quantity, l.method.toUpperCase(), ...(money ? [l.unit_cost, l.value] : [])]),
      );
    }
    if (kind === 'moves') {
      const r = await this.moves(ctx, { ...q, measure: !money && q.measure === 'value' ? 'quantity' : q.measure });
      return csv(['', ...r.cols, 'Total'], [...r.rows.map((x) => [x.key, ...r.cols.map((c) => x.values[c]), x.total]), ['Total', ...r.cols.map((c) => r.col_totals[c]), r.total]]);
    }
    if (kind === 'aging') {
      const r = await this.aging(ctx, q);
      return csv(
        ['Product', 'SKU', 'Warehouse', 'Quantity', ...AGE_BUCKETS.map((b) => b.label), 'Average age (days)', 'Oldest (days)', ...(money ? ['Value'] : [])],
        r.data.map((l) => [l.product_name, l.sku ?? '', l.warehouse_name ?? '', l.quantity, ...AGE_BUCKETS.map((b) => l.buckets[b.key].quantity),
          l.average_age_days ?? '', l.oldest_days ?? '', ...(money ? [l.value] : [])]),
      );
    }
    if (kind === 'slow-movers') {
      const r = await this.slowMovers(ctx, q);
      return csv(
        ['Product', 'SKU', 'Category', 'On hand', `Out in ${r.window_days} days`, 'Last out', 'Days of cover', 'Turnover', 'Status', ...(money ? ['Value'] : [])],
        r.data.map((l) => [l.product_name, l.sku ?? '', l.category_name ?? '', l.quantity, l.out_qty, l.last_out ?? '', l.days_of_cover ?? '', l.turnover ?? '', l.status, ...(money ? [l.value] : [])]),
      );
    }
    if (kind === 'expiring') {
      const r = await this.expiring(ctx, q);
      return csv(
        ['Lot/Serial', 'Product', 'SKU', 'Expiry', 'Days left', 'Quality', 'Quantity', 'Locations', ...(money ? ['Value'] : [])],
        r.data.map((l) => [l.lot_name, l.product_name, l.sku ?? '', l.expiry_date ?? '', l.days_left, l.quality_state, l.quantity, l.locations ?? '', ...(money ? [l.value] : [])]),
      );
    }
    if (kind === 'stocktake-variance') {
      const r = await this.stocktakeVariance(ctx, q);
      return csv(
        ['Stocktake', 'Type', 'Warehouse', 'Posted', 'Lines counted', 'Lines off', 'Accuracy %', 'Net quantity', ...(money ? ['Gained', 'Lost', 'Net value'] : [])],
        r.counts.map((c) => [c.name, c.count_type, c.warehouse_name ?? '', c.posted_at ?? '', c.lines, c.with_variance, c.accuracy ?? '', c.net_quantity,
          ...(money ? [c.gain_value, c.loss_value, c.net_value] : [])]),
      );
    }
    if (kind === 'cost-variances') {
      // All money: without view_stock_valuation there is nothing to export.
      if (!money) throw new ForbiddenException('Cost variances show stock values; you need permission to see them');
      const r = await this.costVariances(ctx, q);
      return csv(
        ['Date', 'Kind', 'Product', 'SKU', 'Vendor', 'Transfer', 'Warehouse', 'Quantity', 'Standard cost', 'Paid / previous standard', 'Variance'],
        [
          ...r.receipts.map((x) => [x.date ?? '', 'Purchase price', x.product_name, x.sku ?? '', x.partner_name ?? '', x.transfer_name ?? '', x.warehouse_name ?? '',
            x.quantity, x.standard_cost, x.actual_cost, x.amount]),
          ...r.revaluations.map((x) => [x.date ?? '', 'Revaluation', x.product_name, x.sku ?? '', '', '', x.warehouse_name ?? '', x.quantity, x.new_cost, x.old_cost, x.amount]),
        ],
      );
    }
    throw new BadRequestException('Unknown report');
  }

  // ── Helpers ────────────────────────────────────────────────────────────────────────

  /** A warehouse, category or product filter must be one the person may see (rule 16). */
  private async checkFilters(conn: Queryable, scope: InventoryScope, q: ReportQuery) {
    if (q.warehouse_id) await this.findVisible(conn, scope, 'inventory_warehouses', q.warehouse_id, 'warehouse');
    if (q.product_id) await this.findVisible(conn, scope, 'products', q.product_id, 'product');
    if (q.category_id) await this.findVisible(conn, scope, 'product_categories', q.category_id, 'category');
  }

  /** The report's date window; the default is the last `days` days up to today. */
  private window(q: ReportQuery, days: number) {
    const to = q.to ?? (isoDay(new Date()) as string);
    const from = q.from ?? (isoDay(new Date(Date.parse(`${to}T00:00:00Z`) - (days - 1) * 86_400_000)) as string);
    if (from > to) throw new BadRequestException('The start date is after the end date');
    return { from, to };
  }

  private movesWhere(scope: InventoryScope, q: ReportQuery, from: string, to: string) {
    const params: unknown[] = [from, to, q.warehouse_id ?? null, q.product_id ?? null, q.category_id ?? null, q.direction ?? null];
    const where = [
      "m.state = 'done'", 'm.done_at >= $1::date', "m.done_at < $2::date + interval '1 day'",
      // Only movements that touch storage: supplier -> customer drop-ships and the like are not stock.
      "(fl.usage = 'internal' OR tl.usage = 'internal')",
      '($3::uuid IS NULL OR fl.warehouse_id = $3 OR tl.warehouse_id = $3)',
      '($4::uuid IS NULL OR m.product_id = $4)',
      '($5::uuid IS NULL OR p.category_id = $5)',
      `($6::text IS NULL OR ${DIRECTION} = $6)`,
    ];
    const f = this.scopeFilter(scope, 'm', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    return { where, params };
  }

  /** Stock on hand per product and warehouse (storage locations), with its value at the stock's cost. */
  private async onHand(conn: Queryable, scope: InventoryScope, q: ReportQuery, perProduct = false) {
    const params: unknown[] = [q.warehouse_id ?? null, q.product_id ?? null, q.category_id ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      "s.usage = 'internal'", 's.quantity > 0', '($1::uuid IS NULL OR s.warehouse_id = $1)', '($2::uuid IS NULL OR s.product_id = $2)',
      '($3::uuid IS NULL OR p.category_id = $3)', '($4::text IS NULL OR p.name ILIKE $4 OR p.sku ILIKE $4)',
    ];
    const f = this.scopeFilter(scope, 's', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const wh = perProduct ? '' : ', s.warehouse_id, s.warehouse_name';
    return (await conn.query(
      `SELECT s.product_id, p.name AS product_name, p.sku, pc.name AS category_name, p.cost_price${wh},
              sum(s.quantity) AS quantity, sum(s.stock_value) AS book_value
         FROM inventory_stock_on_hand s JOIN products p ON p.id = s.product_id LEFT JOIN product_categories pc ON pc.id = p.category_id
        WHERE ${where.join(' AND ')}
        GROUP BY s.product_id, p.name, p.sku, pc.name, p.cost_price${wh}
        ORDER BY p.name LIMIT 5000`,
      params,
    )) as Row[];
  }
}
