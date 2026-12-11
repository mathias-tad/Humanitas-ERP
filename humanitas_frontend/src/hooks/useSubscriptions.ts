import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';
export { money } from '@/lib/printFormat';

// ── Subscription types ───────────────────────────────────────────────────────
export const SUBSCRIPTION_STATES = ['draft', 'active', 'paused', 'to_renew', 'closed'] as const;
export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];
export const STATE_LABELS: Record<SubscriptionState, string> = {
  draft: 'Draft', active: 'Active', paused: 'Paused', to_renew: 'To renew', closed: 'Closed',
};

export const RECURRENCE_UNITS = ['week', 'month', 'quarter', 'semi_annual', 'year'] as const;
export type RecurrenceUnit = (typeof RECURRENCE_UNITS)[number];
export const RECURRENCE_LABELS: Record<RecurrenceUnit, string> = {
  week: 'Weekly', month: 'Monthly', quarter: 'Quarterly', semi_annual: 'Semi-annual', year: 'Annual',
};

export const BILLING_MODES = ['advance', 'arrears'] as const;
export type BillingMode = (typeof BILLING_MODES)[number];
export const BILLING_MODE_LABELS: Record<BillingMode, string> = { advance: 'In advance', arrears: 'In arrears' };

// ── Interfaces ───────────────────────────────────────────────────────────────
export interface SubscriptionPlan {
  id: string;
  name: string;
  recurrence_unit: RecurrenceUnit;
  recurrence_interval: number;
  billing_mode: BillingMode;
  min_term_months: number | null;
  auto_renew: boolean;
  renewal_lead_days: number;
}

export interface SubscriptionRow {
  id: string;
  number: string;
  state: SubscriptionState;
  customer_id: string;
  customer_name: string;
  plan_id: string | null;
  plan_name: string | null;
  start_date: string;
  end_date: string | null;
  next_invoice_date: string | null;
  billing_mode: BillingMode;
  recurrence_unit: RecurrenceUnit;
  recurrence_interval: number;
  currency: string;
  amount_recurring: string;
  company_id: string | null;
  branch_id: string | null;
}

export interface SubscriptionLine {
  id?: string;
  product_id: string | null;
  product_name?: string | null;
  name: string;
  quantity: number | string;
  unit_price: number | string;
  discount_percent: number | string;
  tax_code: string | null;
  excise_rate?: number | string;
}

export interface SubscriptionDetail extends SubscriptionRow {
  lines: SubscriptionLine[];
  close_reason: string | null;
  close_date: string | null;
  paused_at: string | null;
  notes: string | null;
}

export interface SubscriptionFilters {
  state?: SubscriptionState;
  search?: string;
  customer_id?: string;
  from?: string;
  to?: string;
}

export interface SubscriptionInput {
  customer_id?: string;
  plan_id?: string;
  start_date?: string;
  end_date?: string;
  billing_mode?: BillingMode;
  recurrence_unit?: RecurrenceUnit;
  recurrence_interval?: number;
  currency?: string;
  notes?: string;
  lines?: { product_id?: string; name?: string; quantity?: number; unit_price?: number; discount_percent?: number }[];
  company_id?: string;
  branch_id?: string;
}

export interface MrrEntry {
  month: string;
  new_mrr: number;
  expansion: number;
  contraction: number;
  churn: number;
  net_mrr: number;
  total_mrr: number;
}

// ── Helpers ──────────────────────────────────────────────────────────────────
export function recurrenceLabel(unit: RecurrenceUnit, interval: number): string {
  if (interval === 1) return RECURRENCE_LABELS[unit];
  return `Every ${interval} ${unit === 'semi_annual' ? 'half-years' : unit + 's'}`;
}

// ── Query keys ───────────────────────────────────────────────────────────────
const keys = {
  all: ['subscriptions'] as const,
  list: (f: SubscriptionFilters) => ['subscriptions', 'list', ...scopeKey(), f] as const,
  one: (id: string) => ['subscriptions', ...scopeKey(), id] as const,
  plans: () => ['subscriptions', 'plans', ...scopeKey()] as const,
  mrr: (q: { from?: string; to?: string }) => ['subscriptions', 'mrr', ...scopeKey(), q] as const,
};

// ── Subscription queries ─────────────────────────────────────────────────────
export function useInfiniteSubscriptions(filters: SubscriptionFilters) {
  return useInfiniteList<SubscriptionRow>(keys.list(filters), (page, limit) =>
    api.get(`/sales/subscriptions${toQueryString({ ...filters, page, limit })}`));
}

export function useSubscription(id: string | undefined) {
  return useQuery({
    queryKey: keys.one(id ?? ''),
    queryFn: () => api.get<SubscriptionDetail>(`/sales/subscriptions/${id}`),
    enabled: !!id,
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: keys.all });
}

export function useSaveSubscription() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: SubscriptionInput }) =>
      id ? api.patch<SubscriptionDetail>(`/sales/subscriptions/${id}`, input) : api.post<SubscriptionDetail>('/sales/subscriptions', input),
    onSuccess: invalidate,
  });
}

export type SubscriptionAction = 'activate' | 'pause' | 'close' | 'invoice' | 'upsell' | 'renew';

export function useSubscriptionAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: SubscriptionAction; body?: Record<string, unknown> }) =>
      api.post<SubscriptionDetail>(`/sales/subscriptions/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

export function useDeleteSubscription() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete<{ id: string }>(`/sales/subscriptions/${id}`), onSuccess: invalidate });
}

// ── Plans ────────────────────────────────────────────────────────────────────
export function useSubscriptionPlans() {
  return useQuery({ queryKey: keys.plans(), queryFn: () => api.get<SubscriptionPlan[]>('/sales/subscription-plans') });
}

export function useSavePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<SubscriptionPlan> }) =>
      id ? api.patch<SubscriptionPlan>(`/sales/subscription-plans/${id}`, input) : api.post<SubscriptionPlan>('/sales/subscription-plans', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.plans() }),
  });
}

// ── MRR dashboard ────────────────────────────────────────────────────────────
export function useMrrDashboard(query: { from?: string; to?: string }) {
  return useQuery({
    queryKey: keys.mrr(query),
    queryFn: () => api.get<MrrEntry[]>(`/sales/subscriptions/mrr${toQueryString(query)}`),
  });
}

// ── CSV export ───────────────────────────────────────────────────────────────
export async function downloadSubscriptionsCsv(filters: SubscriptionFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/sales/subscriptions/export.csv${toQueryString({ ...filters })}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'subscriptions.csv';
  a.click();
  URL.revokeObjectURL(url);
}
