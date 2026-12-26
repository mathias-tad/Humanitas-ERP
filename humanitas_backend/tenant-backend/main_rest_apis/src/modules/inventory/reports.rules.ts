import { dayText } from '../../common/dates/day-text';
/**
 * Pure rules of the Inventory reports (featureslist §2; Odoo Inventory -> Reporting, and more).
 * The services read the rows; everything that turns rows into figures lives here and is tested.
 */

const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;
const DAY_MS = 86_400_000;

/** Whole days from `from` to `to` (YYYY-MM-DD or ISO), never negative. */
export function daysBetween(from: string | Date, to: string | Date): number {
  const a = new Date(typeof from === 'string' && from.length === 10 ? `${from}T00:00:00Z` : from).getTime();
  const b = new Date(typeof to === 'string' && to.length === 10 ? `${to}T00:00:00Z` : to).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.floor((b - a) / DAY_MS));
}

// ── Valuation ────────────────────────────────────────────────────────────────────────

export type CostingMethod = 'fifo' | 'avco' | 'standard';

/**
 * The unit cost a product is valued at, by its costing method:
 *  - FIFO: what its open layers are worth per unit (the layers the valuation engine keeps);
 *  - AVCO: the running average the engine keeps;
 *  - Standard: the product's cost price.
 * When the engine has nothing yet, the stock's own cost, then the product cost, stand in.
 */
export function valuationUnitCost(i: {
  method?: string | null; layer_qty?: number | null; layer_value?: number | null; average_cost?: number | null;
  cost_price?: number | null; quant_cost?: number | null;
}): { unit_cost: number; basis: 'layers' | 'average' | 'standard' | 'stock_cost' | 'product_cost' } {
  const fallback = () => {
    const q = Number(i.quant_cost ?? 0);
    if (q > 0) return { unit_cost: round4(q), basis: 'stock_cost' as const };
    return { unit_cost: round4(Number(i.cost_price ?? 0)), basis: 'product_cost' as const };
  };
  const method = (i.method ?? 'fifo') as CostingMethod;
  if (method === 'standard') return { unit_cost: round4(Number(i.cost_price ?? 0)), basis: 'standard' };
  if (method === 'avco') {
    const avg = Number(i.average_cost ?? 0);
    return avg > 0 ? { unit_cost: round4(avg), basis: 'average' } : fallback();
  }
  const lq = Number(i.layer_qty ?? 0);
  const lv = Number(i.layer_value ?? 0);
  return lq > 0 && lv >= 0 ? { unit_cost: round4(lv / lq), basis: 'layers' } : fallback();
}

export interface ValuationRow {
  product_id: string;
  product_name: string;
  sku: string | null;
  category_id: string | null;
  category_name: string | null;
  warehouse_id: string | null;
  warehouse_name: string | null;
  quantity: number;
  unit_cost: number;
  value: number;
}

export type ValuationGroup = 'product' | 'category' | 'warehouse';

/** Valuation rows (one per product and warehouse) grouped by product, category or warehouse, most valuable first. */
export function groupValuation(rows: ValuationRow[], by: ValuationGroup) {
  const groups = new Map<string, { key: string; label: string; sku?: string | null; products: Set<string>; quantity: number; value: number }>();
  for (const r of rows) {
    const key = by === 'product' ? r.product_id : by === 'category' ? (r.category_id ?? 'none') : (r.warehouse_id ?? 'none');
    const label = by === 'product' ? r.product_name : by === 'category' ? (r.category_name ?? 'No category') : (r.warehouse_name ?? 'No warehouse');
    const g = groups.get(key) ?? { key, label, ...(by === 'product' ? { sku: r.sku } : {}), products: new Set<string>(), quantity: 0, value: 0 };
    g.products.add(r.product_id);
    g.quantity = round4(g.quantity + Number(r.quantity));
    g.value = round2(g.value + Number(r.value));
    groups.set(key, g);
  }
  const total = round2(rows.reduce((s, r) => s + Number(r.value), 0));
  return [...groups.values()]
    .map(({ products, ...g }) => ({
      ...g,
      products: products.size,
      unit_cost: g.quantity ? round4(g.value / g.quantity) : 0,
      share: total ? Math.round((g.value / total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

/**
 * Valuation check (beyond Odoo): a product whose open layers do not hold the quantity in stock means
 * the valuation engine is behind or a move was posted while it was down. Standard cost needs no layers.
 */
export function layersOutOfStep(method: string | null | undefined, onHand: number, layerQty: number): boolean {
  if ((method ?? 'fifo') === 'standard') return false;
  return Math.abs(round4(Number(onHand) - Number(layerQty))) > 0.0001;
}

// ── Moves analysis (pivot) ───────────────────────────────────────────────────────────

export const PIVOT_DIMENSIONS = ['product', 'category', 'warehouse', 'type', 'direction', 'source', 'partner', 'day', 'week', 'month'] as const;
export type PivotDimension = (typeof PIVOT_DIMENSIONS)[number];
export const PIVOT_MEASURES = ['quantity', 'value', 'count'] as const;
export type PivotMeasure = (typeof PIVOT_MEASURES)[number];

const TIME_DIMENSIONS: readonly string[] = ['day', 'week', 'month'];

/**
 * Rows of (row key, column key, measures) into a pivot table: cells, row and column totals and the
 * grand total. Rows go biggest first (time rows in date order); columns go in date or name order.
 * At most `maxRows` rows are kept; the rest are summed into "Others" so the totals stay true.
 */
export function pivot(
  records: { row: string | null; col: string | null; quantity?: number | string | null; value?: number | string | null; count?: number | string | null }[],
  measure: PivotMeasure,
  opts: { rowDim?: string; colDim?: string; maxRows?: number } = {},
) {
  const pick = (r: (typeof records)[number]) => (measure === 'count' ? Number(r.count ?? 0) : measure === 'value' ? Number(r.value ?? 0) : Number(r.quantity ?? 0));
  const fix = measure === 'quantity' ? round4 : round2;
  const cells = new Map<string, Map<string, number>>();
  const cols = new Set<string>();
  for (const r of records) {
    const row = r.row ?? '—';
    const col = r.col ?? '—';
    cols.add(col);
    const line = cells.get(row) ?? new Map<string, number>();
    line.set(col, fix((line.get(col) ?? 0) + pick(r)));
    cells.set(row, line);
  }
  const rowTotal = (line: Map<string, number>) => fix([...line.values()].reduce((s, v) => s + v, 0));
  let rows = [...cells.keys()];
  rows.sort(TIME_DIMENSIONS.includes(opts.rowDim ?? '')
    ? (a, b) => a.localeCompare(b)
    : (a, b) => Math.abs(rowTotal(cells.get(b)!)) - Math.abs(rowTotal(cells.get(a)!)) || a.localeCompare(b));
  const max = opts.maxRows ?? 200;
  if (rows.length > max) {
    const others = new Map<string, number>();
    for (const r of rows.slice(max - 1)) for (const [c, v] of cells.get(r)!) others.set(c, fix((others.get(c) ?? 0) + v));
    rows = [...rows.slice(0, max - 1), 'Others'];
    cells.set('Others', others);
  }
  const colList = [...cols].sort((a, b) => a.localeCompare(b));
  const colTotals: Record<string, number> = {};
  for (const c of colList) colTotals[c] = fix(rows.reduce((s, r) => s + (cells.get(r)!.get(c) ?? 0), 0));
  return {
    measure,
    rows: rows.map((r) => {
      const line = cells.get(r)!;
      const values: Record<string, number> = {};
      for (const c of colList) values[c] = line.get(c) ?? 0;
      return { key: r, values, total: rowTotal(line) };
    }),
    cols: colList,
    col_totals: colTotals,
    total: fix(Object.values(colTotals).reduce((s, v) => s + v, 0)),
  };
}

// ── Aging ────────────────────────────────────────────────────────────────────────────

/** Age buckets in days: 0–30, 31–60, 61–90, 91–180, over 180. */
export const AGE_BUCKETS = [
  { key: 'd30', label: '0–30 days', max: 30 },
  { key: 'd60', label: '31–60 days', max: 60 },
  { key: 'd90', label: '61–90 days', max: 90 },
  { key: 'd180', label: '91–180 days', max: 180 },
  { key: 'older', label: 'Over 180 days', max: Infinity },
] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number]['key'];

export function ageBucket(days: number): AgeBucket {
  return (AGE_BUCKETS.find((b) => days <= b.max) ?? AGE_BUCKETS[AGE_BUCKETS.length - 1]).key;
}

/**
 * How old the stock on hand is. Stock leaves first-in first-out, so what is still there is the most
 * recent receipts: the quantity on hand is matched against the receipts newest first. Stock no
 * receipt explains (opening balances, history before the ledger) is "unknown age" and counted as
 * the oldest bucket, so nothing on hand is left out.
 */
export function ageStock(
  onHand: number,
  receipts: { done_at: string; quantity: number | string; unit_cost?: number | string | null }[],
  today: string,
  fallbackCost = 0,
) {
  const buckets: Record<AgeBucket, { quantity: number; value: number }> = {
    d30: { quantity: 0, value: 0 }, d60: { quantity: 0, value: 0 }, d90: { quantity: 0, value: 0 }, d180: { quantity: 0, value: 0 }, older: { quantity: 0, value: 0 },
  };
  let left = Math.max(0, Number(onHand));
  let weightedDays = 0;
  let oldest: number | null = null;
  // done_at may be a Date (a Date's text starts with the weekday), so compare instants.
  const at = (v: unknown) => { const t = new Date(v as string).getTime(); return Number.isNaN(t) ? 0 : t; };
  const newestFirst = [...receipts].sort((a, b) => at(b.done_at) - at(a.done_at));
  for (const r of newestFirst) {
    if (left <= 0) break;
    const take = Math.min(left, Number(r.quantity));
    if (take <= 0) continue;
    const days = daysBetween(dayText(r.done_at), today);
    const cost = Number(r.unit_cost ?? 0) || fallbackCost;
    const b = buckets[ageBucket(days)];
    b.quantity = round4(b.quantity + take);
    b.value = round2(b.value + take * cost);
    weightedDays += take * days;
    oldest = days;
    left = round4(left - take);
  }
  const unknown = left > 0 ? left : 0;
  if (unknown) {
    buckets.older.quantity = round4(buckets.older.quantity + unknown);
    buckets.older.value = round2(buckets.older.value + unknown * fallbackCost);
  }
  const explained = Math.max(0, Number(onHand)) - unknown;
  return {
    buckets,
    unknown_age_qty: unknown,
    oldest_days: oldest,
    average_age_days: explained > 0 ? Math.round(weightedDays / explained) : null,
  };
}

// ── Slow movers ──────────────────────────────────────────────────────────────────────

export type MovementStatus = 'dead' | 'slow' | 'moving';

/**
 * Whether stock is moving (beyond Odoo, which has no slow-mover report): no outgoing stock in the
 * window is dead stock; more days of cover than `slowCoverDays` at the window's pace is slow.
 */
export function movement(i: { on_hand: number; out_qty: number; window_days: number; slow_cover_days?: number }) {
  const onHand = Number(i.on_hand);
  const out = Math.max(0, Number(i.out_qty));
  const days = Math.max(1, Number(i.window_days));
  const perDay = out / days;
  const cover = perDay > 0 ? Math.round(onHand / perDay) : null;
  const turnover = onHand > 0 ? Math.round((out / onHand) * 100) / 100 : null;
  const status: MovementStatus = out <= 0 ? 'dead' : cover !== null && cover > (i.slow_cover_days ?? 180) ? 'slow' : 'moving';
  return { daily_usage: round4(perDay), days_of_cover: cover, turnover, status };
}

// ── Expiry ───────────────────────────────────────────────────────────────────────────

export type ExpiryStatus = 'expired' | 'week' | 'month' | 'later';

/** How soon a lot expires: past, within 7 days, within 30 days, or later. */
export function expiryStatus(expiry: string, today: string): { days_left: number; status: ExpiryStatus } {
  const a = new Date(`${String(expiry).slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${today}T00:00:00Z`).getTime();
  const daysLeft = Math.round((a - b) / DAY_MS);
  return { days_left: daysLeft, status: daysLeft < 0 ? 'expired' : daysLeft <= 7 ? 'week' : daysLeft <= 30 ? 'month' : 'later' };
}

// ── Stocktake variance audit ─────────────────────────────────────────────────────────

/**
 * Accuracy of whoever counted (beyond Odoo): lines counted, lines that differed, their value and the
 * share counted right. A posted line's variance is counted minus what was on hand when it was posted.
 */
export function counterAccuracy(lines: { counted_by: string | null; counter_name?: string | null; variance: number | string; unit_cost?: number | string | null }[]) {
  const by = new Map<string, { counted_by: string | null; name: string; lines: number; off: number; value_off: number }>();
  for (const l of lines) {
    const key = l.counted_by ?? 'unknown';
    const e = by.get(key) ?? { counted_by: l.counted_by, name: l.counter_name ?? 'Unknown', lines: 0, off: 0, value_off: 0 };
    e.lines += 1;
    const v = Number(l.variance);
    if (round4(v) !== 0) {
      e.off += 1;
      e.value_off = round2(e.value_off + Math.abs(v * Number(l.unit_cost ?? 0)));
    }
    by.set(key, e);
  }
  return [...by.values()]
    .map((e) => ({ ...e, accuracy: e.lines ? Math.round(((e.lines - e.off) / e.lines) * 1000) / 10 : null }))
    .sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0) || b.lines - a.lines);
}

/** Totals of posted count lines: counted, differing, accuracy, value gained and lost. */
export function varianceTotals(lines: { variance: number | string; unit_cost?: number | string | null }[]) {
  let off = 0;
  let gain = 0;
  let loss = 0;
  let net = 0;
  for (const l of lines) {
    const v = round4(Number(l.variance));
    if (v === 0) continue;
    off += 1;
    net = round4(net + v);
    const value = round2(v * Number(l.unit_cost ?? 0));
    if (value > 0) gain = round2(gain + value);
    else loss = round2(loss - value);
  }
  return {
    lines: lines.length,
    with_variance: off,
    accuracy: lines.length ? Math.round(((lines.length - off) / lines.length) * 1000) / 10 : null,
    net_quantity: net,
    gain_value: gain,
    loss_value: loss,
    net_value: round2(gain - loss),
  };
}
