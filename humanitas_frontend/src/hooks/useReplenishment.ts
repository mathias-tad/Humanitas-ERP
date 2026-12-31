import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString, type Paged } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types (mirror /inventory/replenishment, featureslist §2) ──────────────────────────
export type RuleFilter = 'to_order' | 'all' | 'snoozed' | 'auto' | 'manual';
export type RuleRoute = 'buy' | 'resupply' | 'make_to_order' | 'dropship';
export type RuleTrigger = 'auto' | 'manual';

export interface ReorderRule {
  id: string;
  product_id: string;
  product_name: string;
  sku: string | null;
  warehouse_id: string;
  warehouse_name: string | null;
  location_id: string | null;
  location_code: string | null;
  min_qty: number;
  max_qty: number;
  multiple_qty: number;
  trigger_mode: RuleTrigger;
  route: RuleRoute;
  source_warehouse_id: string | null;
  source_warehouse_name: string | null;
  vendor_name: string | null;
  lead_days: number | null;
  effective_lead_days: number;
  notes: string | null;
  is_active: boolean;
  snoozed_until: string | null;
  is_snoozed: boolean;
  last_ordered_at: string | null;
  on_hand: number;
  incoming: number;
  outgoing: number;
  forecast: number;
  qty_to_order: number;
  daily_usage: number;
  days_of_cover: number | null;
  suggested: { min_qty: number; max_qty: number } | null;
  arrival_date: string;
}

export interface RuleSuggestion {
  product_id: string;
  product_name: string;
  sku: string | null;
  warehouse_id: string;
  warehouse_name: string;
  on_hand: number;
  incoming: number;
  outgoing: number;
  forecast: number;
  qty_to_order: number;
}

export interface RuleInput {
  product_id?: string;
  warehouse_id?: string;
  location_id?: string | null;
  min_qty?: number;
  max_qty?: number;
  multiple_qty?: number;
  trigger_mode?: RuleTrigger;
  route?: RuleRoute;
  source_warehouse_id?: string | null;
  vendor_name?: string;
  lead_days?: number | null;
  notes?: string;
  is_active?: boolean;
}

export interface OrderResult {
  transfers: { id: string; name: string; transfer_type: string; lines: number }[];
  lines: number;
}

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
const n = (v: number) => (Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100));

/** "15 days", "today", or "—" when nothing is used. */
export function coverLabel(days: number | null | undefined): string {
  if (days === null || days === undefined) return '—';
  if (days === 0) return 'runs out today';
  return days === 1 ? '1 day' : `${days} days`;
}

/** Where a rule orders from: "Buy · Abebe Farms" or "From Main warehouse". */
export function routeLabel(r: Pick<ReorderRule, 'route' | 'vendor_name' | 'source_warehouse_name'>): string {
  if (r.route === 'resupply') return `From ${r.source_warehouse_name ?? 'another warehouse'}`;
  if (r.route === 'make_to_order') return r.vendor_name ? `MTO · ${r.vendor_name}` : 'Make to Order';
  if (r.route === 'dropship') return r.vendor_name ? `Dropship · ${r.vendor_name}` : 'Dropship';
  return r.vendor_name ? `Buy · ${r.vendor_name}` : 'Buy';
}

/** Whether the suggested min/max differs enough from the rule to be worth offering. */
export function suggestionDiffers(r: Pick<ReorderRule, 'min_qty' | 'max_qty' | 'suggested'>): boolean {
  if (!r.suggested) return false;
  return r.suggested.min_qty !== r.min_qty || r.suggested.max_qty !== r.max_qty;
}

/** "min 10 · max 50" with the multiple when there is one. */
export function ruleLabel(r: Pick<ReorderRule, 'min_qty' | 'max_qty' | 'multiple_qty'>): string {
  return `min ${n(r.min_qty)} · max ${n(r.max_qty)}${r.multiple_qty > 0 ? ` · by ${n(r.multiple_qty)}` : ''}`;
}

// ── Queries ───────────────────────────────────────────────────────────────────────────
const keys = {
  all: ['inventory', 'replenishment'] as const,
};

export interface RuleFilters { filter?: RuleFilter; warehouse_id?: string; search?: string; product_id?: string }

export function useInfiniteRules(filters: RuleFilters) {
  return useInfiniteList<ReorderRule>(['inventory', 'replenishment', 'list', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<ReorderRule>>(`/inventory/replenishment${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useRuleCounts(warehouseId?: string) {
  return useQuery({
    queryKey: ['inventory', 'replenishment', 'counts', ...scopeKey(), warehouseId ?? ''],
    queryFn: async () => (await api.get<{ counts?: Record<string, number> }>(`/inventory/replenishment${toQueryString({ filter: 'all', limit: 1, warehouse_id: warehouseId })}`)).counts ?? {},
  });
}

export function useRuleSuggestions(warehouseId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['inventory', 'replenishment', 'suggestions', ...scopeKey(), warehouseId ?? ''],
    queryFn: () => api.get<{ data: RuleSuggestion[] }>(`/inventory/replenishment/suggestions${toQueryString({ warehouse_id: warehouseId })}`),
    enabled,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: keys.all });
    qc.invalidateQueries({ queryKey: ['inventory'] });
  };
}

export function useCreateRule() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: RuleInput) => api.post<ReorderRule>('/inventory/replenishment', input), onSuccess: invalidate });
}

export function useUpdateRule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RuleInput }) => api.patch<ReorderRule>(`/inventory/replenishment/${id}`, input),
    onSuccess: invalidate,
  });
}

export function useDeleteRule() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete<{ id: string }>(`/inventory/replenishment/${id}`), onSuccess: invalidate });
}

export function useSnoozeRule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, period, until }: { id: string; period?: 'day' | 'week' | 'month' | 'none'; until?: string }) =>
      api.post<ReorderRule>(`/inventory/replenishment/${id}/snooze`, { ...(period ? { period } : {}), ...(until ? { until } : {}) }),
    onSuccess: invalidate,
  });
}

export function useOrderReplenishment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (lines: { id: string; quantity?: number }[]) => api.post<OrderResult>('/inventory/replenishment/order', { lines }),
    onSuccess: invalidate,
  });
}

export function useRunReplenishment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (warehouseId?: string) => api.post<OrderResult>(`/inventory/replenishment/run${toQueryString({ warehouse_id: warehouseId })}`, {}),
    onSuccess: invalidate,
  });
}

export async function downloadReplenishmentCsv(filters: RuleFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/inventory/replenishment/export.csv${toQueryString({ ...filters })}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'replenishment.csv';
  a.click();
  URL.revokeObjectURL(url);
}
