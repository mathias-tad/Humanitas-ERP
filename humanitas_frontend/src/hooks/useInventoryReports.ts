import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

// ── Types (mirror /inventory/reports/*, featureslist §2) ──────────────────────────────
export const REPORT_TABS = ['valuation', 'moves', 'aging', 'slow-movers', 'expiring', 'stocktake-variance', 'cost-variances'] as const;
export type ReportTab = (typeof REPORT_TABS)[number];
export const REPORT_TAB_LABELS: Record<ReportTab, string> = {
  valuation: 'Valuation', moves: 'Moves analysis', aging: 'Aging', 'slow-movers': 'Slow movers', expiring: 'Expiring lots', 'stocktake-variance': 'Stocktake variance', 'cost-variances': 'Cost variances',
};

export const PIVOT_DIMENSIONS = ['product', 'category', 'warehouse', 'type', 'direction', 'source', 'partner', 'day', 'week', 'month'] as const;
export type PivotDimension = (typeof PIVOT_DIMENSIONS)[number];
export const PIVOT_DIMENSION_LABELS: Record<PivotDimension, string> = {
  product: 'Product', category: 'Category', warehouse: 'Warehouse', type: 'Move type', direction: 'Direction', source: 'Source',
  partner: 'Partner', day: 'Day', week: 'Week', month: 'Month',
};
export type PivotMeasure = 'quantity' | 'value' | 'count';

export type ValuationGroup = 'product' | 'category' | 'warehouse';

export interface ReportFilters {
  warehouse_id?: string;
  product_id?: string;
  category_id?: string;
  search?: string;
  from?: string;
  to?: string;
  at?: string;
  group?: ValuationGroup;
  rows?: PivotDimension;
  cols?: PivotDimension | 'none';
  measure?: PivotMeasure;
  direction?: 'in' | 'out' | 'internal';
  days?: number;
  cover?: number;
  status?: string;
  within?: number;
}

/** Money fields are absent without view_stock_valuation. */
export interface ValuationReport {
  at: string;
  as_of_today: boolean;
  group: ValuationGroup;
  totals: { products: number; quantity: number; value?: number; book_value?: number };
  by_method: { method: 'fifo' | 'avco' | 'standard'; products: number; value?: number }[];
  data: { key: string; label: string; sku?: string | null; products: number; quantity: number; value?: number; unit_cost?: number; share: number }[];
  lines: {
    product_id: string; product_name: string; sku: string | null; category_name: string | null; warehouse_id: string | null; warehouse_name: string | null;
    quantity: number; method: string; basis: string; unit_cost?: number; value?: number; book_value?: number | null; layer_qty: number; oldest_layer: string | null;
  }[];
  mismatches: { product_id: string; product_name: string; on_hand: number; layer_qty: number }[];
}

export interface PivotReport {
  from: string;
  to: string;
  rows_by: PivotDimension;
  cols_by: PivotDimension | 'none';
  measure: PivotMeasure;
  rows: { key: string; values: Record<string, number>; total: number }[];
  cols: string[];
  col_totals: Record<string, number>;
  total: number;
}

export type AgeBucketKey = 'd30' | 'd60' | 'd90' | 'd180' | 'older';
export interface AgingReport {
  today: string;
  buckets: { key: AgeBucketKey; label: string; quantity: number; value?: number }[];
  data: {
    product_id: string; product_name: string; sku: string | null; warehouse_id: string | null; warehouse_name: string | null; quantity: number; value?: number;
    buckets: Record<AgeBucketKey, { quantity: number; value?: number }>; unknown_age_qty: number; oldest_days: number | null; average_age_days: number | null;
  }[];
  totals: { lines: number; value?: number };
}

export type MovementStatus = 'dead' | 'slow' | 'moving';
export interface SlowMoversReport {
  window_days: number;
  slow_cover_days: number;
  summary: { status: MovementStatus; products: number; value?: number }[];
  data: {
    product_id: string; product_name: string; sku: string | null; category_name: string | null; quantity: number; value?: number; out_qty: number;
    last_out: string | null; days_since_out: number | null; last_in: string | null; daily_usage: number; days_of_cover: number | null; turnover: number | null; status: MovementStatus;
  }[];
}

export type ExpiryStatus = 'expired' | 'week' | 'month' | 'later';
export interface ExpiringReport {
  today: string;
  within: number;
  summary: { status: ExpiryStatus; lots: number; quantity: number; value?: number }[];
  data: {
    lot_id: string; lot_name: string; product_id: string; product_name: string; sku: string | null; expiry_date: string; days_left: number; status: ExpiryStatus;
    quality_state: string; quantity: number; value?: number; locations: string | null; warehouses: string | null;
  }[];
}

export interface VarianceFigures { lines: number; with_variance: number; accuracy: number | null; net_quantity: number; gain_value?: number; loss_value?: number; net_value?: number }
export interface VarianceReport {
  from: string;
  to: string;
  totals: VarianceFigures & { counts: number };
  counts: (VarianceFigures & { id: string; name: string; count_type: string; is_blind: boolean; posted_at: string | null; warehouse_name: string | null })[];
  products: { product_id: string; product_name: string; sku: string | null; counts: number; times_off: number; net_quantity: number; value_off?: number; last_off: string | null; repeat: boolean }[];
  counters: { counted_by: string | null; name: string; lines: number; off: number; value_off?: number; accuracy: number | null }[];
}

/** Standard costing: what was paid against the standard, and the revaluations (all money). */
export interface CostVarianceReport {
  from: string;
  to: string;
  totals: { purchase_price_variance: number; unfavourable: number; favourable: number; revaluation: number; receipts: number; revaluations: number };
  products: { product_id: string; product_name: string; sku: string | null; receipts: number; quantity: number; average_paid: number; standard_cost: number; variance: number; gap_percent: number | null; suggested_standard: number | null }[];
  vendors: { partner_name: string; receipts: number; quantity: number; variance: number }[];
  months: { month: string; purchase_price: number; revaluation: number }[];
  revaluations: { id: string; product_id: string; product_name: string; sku: string | null; warehouse_name: string | null; quantity: number; old_cost: number; new_cost: number; amount: number; date: string | null; by: string | null }[];
  receipts: { id: string; product_id: string; product_name: string; sku: string | null; partner_name: string | null; transfer_id: string | null; transfer_name: string | null; warehouse_name: string | null; quantity: number; standard_cost: number; actual_cost: number; amount: number; date: string | null }[];
}

/** The report tabs this person can open: Cost variances is all money (pure; tested). */
export function visibleReportTabs(canMoney: boolean): ReportTab[] {
  return REPORT_TABS.filter((t) => t !== 'cost-variances' || canMoney);
}

/** A variance as shown: "+1,250.00" (paid more, unfavourable) or "−300.00" (pure; tested). */
export function signedMoney(v: number, format: (n: number) => string): string {
  if (!v) return format(0);
  return v > 0 ? `+${format(v)}` : `−${format(-v)}`;
}

export const MOVEMENT_LABELS: Record<MovementStatus, string> = { dead: 'Dead stock', slow: 'Slow', moving: 'Moving' };
export const EXPIRY_LABELS: Record<ExpiryStatus, string> = { expired: 'Expired', week: 'Within 7 days', month: 'Within 30 days', later: 'Later' };
export const DIRECTION_LABELS: Record<string, string> = { in: 'In', out: 'Out', internal: 'Internal' };

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
/** The filters a report actually uses, so a change on another tab does not refetch this one. */
export function filtersFor(tab: ReportTab, f: ReportFilters): ReportFilters {
  const base = { warehouse_id: f.warehouse_id, category_id: f.category_id, search: f.search || undefined };
  switch (tab) {
    case 'valuation': return { ...base, group: f.group, at: f.at || undefined };
    case 'moves': return { warehouse_id: f.warehouse_id, category_id: f.category_id, rows: f.rows, cols: f.cols, measure: f.measure, from: f.from || undefined, to: f.to || undefined, direction: f.direction };
    case 'aging': return base;
    case 'slow-movers': return { ...base, days: f.days, cover: f.cover, status: f.status };
    case 'expiring': return { warehouse_id: f.warehouse_id, search: f.search || undefined, within: f.within, status: f.status };
    case 'stocktake-variance': return { warehouse_id: f.warehouse_id, from: f.from || undefined, to: f.to || undefined };
    case 'cost-variances': return { warehouse_id: f.warehouse_id, category_id: f.category_id, from: f.from || undefined, to: f.to || undefined };
  }
}

/** A pivot column's display label (directions are words; time and names show as they are). */
export function pivotLabel(dim: PivotDimension | 'none', key: string): string {
  if (dim === 'direction') return DIRECTION_LABELS[key] ?? key;
  if (dim === 'type' || dim === 'source') return key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  return key;
}

/** A cell's share of the largest cell, for the heat shading of the pivot (0–100). */
export function heat(value: number, max: number): number {
  if (!max || !value) return 0;
  return Math.min(100, Math.round((Math.abs(value) / Math.abs(max)) * 100));
}

/** The largest absolute cell of a pivot. */
export function pivotMax(p: Pick<PivotReport, 'rows'>): number {
  let max = 0;
  for (const r of p.rows) for (const v of Object.values(r.values)) max = Math.max(max, Math.abs(v));
  return max;
}

/** "92.5%" or "—" when nothing was counted. */
export function percent(v: number | null | undefined): string {
  return v === null || v === undefined ? '—' : `${v}%`;
}

// ── Queries ───────────────────────────────────────────────────────────────────────────
export function useInventoryReport<T>(tab: ReportTab, filters: ReportFilters, enabled = true) {
  const f = filtersFor(tab, filters);
  return useQuery({
    queryKey: ['inventory', 'reports', tab, ...scopeKey(), f],
    queryFn: () => api.get<T>(`/inventory/reports/${tab}${toQueryString({ ...f })}`),
    enabled,
  });
}

export async function downloadReportCsv(tab: ReportTab, filters: ReportFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/inventory/reports/${tab}/export.csv${toQueryString({ ...filtersFor(tab, filters) })}`, {
    headers: getAuthHeaders(), credentials: 'include',
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `inventory-${tab}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
