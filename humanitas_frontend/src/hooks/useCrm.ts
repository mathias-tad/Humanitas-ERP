import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { useInfiniteList } from '@/components/platform/InfiniteList';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

// ── Types (mirror the tenant API, featureslist §4.1) ───────────────────────────────────
export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'converted' | 'lost';
export type DealStatus = 'open' | 'won' | 'lost';
export type ActivityType = 'call' | 'meeting' | 'email' | 'visit' | 'todo';
export type RelatedType = 'lead' | 'opportunity' | 'contact';

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  new: 'New', contacted: 'Contacted', qualified: 'Qualified', converted: 'Converted', lost: 'Lost',
};
export const ACTIVITY_TYPE_LABEL: Record<ActivityType, string> = { call: 'Call', meeting: 'Meeting', email: 'Email', visit: 'Visit', todo: 'To-do' };

export interface Lead {
  id: string;
  code: string;
  title: string;
  person_name: string | null;
  company_name: string | null;
  job_title: string | null;
  email: string | null;
  phone: string | null;
  mobile: string | null;
  city: string | null;
  source_id: string | null;
  source_name: string | null;
  owner_id: string | null;
  owner_name: string | null;
  status: LeadStatus;
  status_changed_at: string;
  need: string | null;
  budget: string | null;
  timeline: string | null;
  decision_maker: string | null;
  expected_revenue: string | null;
  lost_reason_id: string | null;
  lost_reason_name: string | null;
  lost_note: string | null;
  converted_contact_id: string | null;
  converted_contact_name: string | null;
  converted_opportunity_id: string | null;
  converted_opportunity_name: string | null;
  tags: string[];
  notes: string | null;
  company_id: string | null;
  branch_id?: string | null;
  is_active: boolean;
  next_activity_at: string | null;
  last_contact_at: string | null;
  last_contact_channel: string | null;
  contact_count: number;
  created_at: string;
}

export interface Deal {
  id: string;
  code: string;
  name: string;
  contact_id: string | null;
  contact_name: string | null;
  person_id: string | null;
  person_name: string | null;
  pipeline_id: string;
  pipeline_name: string;
  stage_id: string;
  stage_name: string;
  stage_probability: number;
  stage_is_won: boolean;
  stage_is_lost: boolean;
  rotting_days: number | null;
  owner_id: string | null;
  owner_name: string | null;
  expected_revenue: string;
  currency: string;
  probability: number | null;
  effective_probability: number;
  weighted_revenue: number;
  expected_close_date: string | null;
  status: DealStatus;
  closed_at: string | null;
  lost_reason_id: string | null;
  lost_reason_name: string | null;
  lost_note: string | null;
  lead_id: string | null;
  lead_code: string | null;
  lead_title: string | null;
  source_id: string | null;
  source_name: string | null;
  tags: string[];
  notes: string | null;
  company_id: string | null;
  branch_id?: string | null;
  is_active: boolean;
  days_in_stage: number;
  is_stuck: boolean;
  next_activity_at: string | null;
  last_contact_at: string | null;
  last_contact_channel: string | null;
  contact_count: number;
  created_at: string;
}

export interface Stage {
  id: string;
  pipeline_id: string;
  name: string;
  probability: number;
  rotting_days: number | null;
  is_won: boolean;
  is_lost: boolean;
  sort_order: number;
  is_active: boolean;
  open_count?: number;
}

export interface Pipeline {
  id: string;
  name: string;
  is_default: boolean;
  company_id: string | null;
  branch_id?: string | null;
  is_active: boolean;
  stages: Stage[];
}

export interface BoardStage extends Stage {
  count: number;
  revenue: number;
  weighted: number;
  deals: Deal[];
}

export interface Board {
  pipeline: Pipeline;
  stages: BoardStage[];
}

export interface Activity {
  id: string;
  activity_type: ActivityType;
  subject: string;
  notes: string | null;
  due_at: string;
  duration_minutes: number | null;
  assigned_to: string;
  assigned_to_name: string | null;
  related_type: RelatedType | null;
  related_id: string | null;
  related_name: string | null;
  done_at: string | null;
  outcome: string | null;
  is_active: boolean;
}

export interface ListItem {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export interface Forecast {
  months: { month: string; count: number; revenue: number; weighted: number }[];
  open_count: number;
  open_revenue: number;
  open_weighted: number;
  overdue_count: number;
  stuck_count: number;
  won_this_month: { count: number; revenue: number };
}

interface Paged<T> {
  data: T[];
  meta: { page: number; limit: number; total: number };
}

export type LeadCounts = Partial<Record<LeadStatus, number>>;

// ── Pure helpers ──────────────────────────────────────────────────────────────────────
const money = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatMoney = (v: number | string | null | undefined) => money.format(Number(v ?? 0) || 0);

/** "Nov 2026"; "No close date" for the bucket without one. */
export function monthLabel(month: string): string {
  if (month === 'none') return 'No close date';
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Whether an open deal is past its expected close date (dates are YYYY-MM-DD). */
export function isOverdue(d: Pick<Deal, 'status' | 'expected_close_date'>, today = new Date().toISOString().slice(0, 10)): boolean {
  return d.status === 'open' && !!d.expected_close_date && String(d.expected_close_date).slice(0, 10) < today;
}

export type DealHealth = 'won' | 'lost' | 'late' | 'attention' | 'on_track';

/**
 * A deal card's colour: won, lost, late (a step past due or past the close date), needs attention
 * (no next step planned, or stuck in its stage too long) or on track.
 */
export function dealHealth(
  d: Pick<Deal, 'status' | 'expected_close_date' | 'next_activity_at' | 'is_stuck'>,
  now = new Date(),
): DealHealth {
  if (d.status === 'won') return 'won';
  if (d.status === 'lost') return 'lost';
  if ((d.next_activity_at && new Date(d.next_activity_at) < now) || isOverdue(d, now.toISOString().slice(0, 10))) return 'late';
  if (!d.next_activity_at || d.is_stuck) return 'attention';
  return 'on_track';
}

export const DEAL_HEALTH: Record<DealHealth, { label: string; card: string; dot: string }> = {
  on_track: { label: 'On track', card: 'border-l-emerald-500', dot: 'bg-emerald-500' },
  attention: { label: 'Needs a next step', card: 'border-l-warning', dot: 'bg-warning' },
  late: { label: 'Late', card: 'border-l-destructive', dot: 'bg-destructive' },
  won: { label: 'Won', card: 'border-l-emerald-600 bg-emerald-50 dark:bg-emerald-950/40', dot: 'bg-emerald-600' },
  lost: { label: 'Lost', card: 'border-l-muted-foreground bg-muted opacity-80', dot: 'bg-muted-foreground' },
};

/** Where an activity falls for the person looking at it. */
export function activityState(a: Pick<Activity, 'due_at' | 'done_at'>, now = new Date()): 'done' | 'overdue' | 'today' | 'upcoming' {
  if (a.done_at) return 'done';
  const due = new Date(a.due_at);
  const sameDay = due.getFullYear() === now.getFullYear() && due.getMonth() === now.getMonth() && due.getDate() === now.getDate();
  if (sameDay) return due < now ? 'overdue' : 'today';
  return due < now ? 'overdue' : 'upcoming';
}

/** Lead status moves a person can make by hand (converted and lost have their own actions). */
export const MANUAL_LEAD_STATUSES: LeadStatus[] = ['new', 'contacted', 'qualified'];

/** "Sara · Abebe Trading" for a lead's who. */
export function leadWho(l: Pick<Lead, 'person_name' | 'company_name'>): string {
  return [l.person_name, l.company_name].filter(Boolean).join(' · ') || '—';
}

/** A local date-time input value (YYYY-MM-DDTHH:mm) for a Date. */
export function toLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** The browser's time zone for "today" and "overdue" (Africa/Addis_Ababa when unknown). */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Addis_Ababa';
  } catch {
    return 'Africa/Addis_Ababa';
  }
}

// ── Leads ─────────────────────────────────────────────────────────────────────────────
export interface LeadFilters {
  q?: string;
  status?: LeadStatus | 'open';
  owner_id?: string;
  source_id?: string;
  archived?: 'active' | 'archived';
}

export function useInfiniteLeads(filters: LeadFilters) {
  return useInfiniteList<Lead>(['crm', 'leads', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<Lead>>(`/crm/leads${toQueryString({ ...filters, page, limit })}`),
  );
}

/** Counts per status for the tabs (same filters, any status). */
export function useLeadCounts(filters: Omit<LeadFilters, 'status'>) {
  return useQuery({
    queryKey: ['crm', 'lead-counts', ...scopeKey(), filters],
    queryFn: () => api.get<Paged<Lead> & { counts: LeadCounts }>(`/crm/leads${toQueryString({ ...filters, limit: 1 })}`).then((r) => r.counts ?? {}),
  });
}

export function searchLeads(q: string) {
  return api.get<Paged<Lead>>(`/crm/leads${toQueryString({ q, status: 'open', limit: 20 })}`).then((r) => r.data);
}

export function useLead(id: string | undefined) {
  return useQuery({ queryKey: ['crm', 'lead', id], queryFn: () => api.get<Lead>(`/crm/leads/${id}`), enabled: !!id });
}

function useCrmInvalidate() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['crm'] });
    qc.invalidateQueries({ queryKey: ['timeline'] });
  };
}

export type LeadInput = Partial<Omit<Lead, 'budget' | 'expected_revenue'>> & { budget?: number | null; expected_revenue?: number | null };

export function useSaveLead() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: LeadInput }) =>
      id ? api.patch<Lead>(`/crm/leads/${id}`, input) : api.post<Lead>('/crm/leads', input),
    onSuccess: invalidate,
  });
}

export function useLeadAction() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'lose' | 'convert' | 'restore' | 'archive'; body?: unknown }) =>
      action === 'archive' ? api.delete<Lead>(`/crm/leads/${id}`) : api.post<Lead>(`/crm/leads/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

// ── Opportunities ─────────────────────────────────────────────────────────────────────
export interface DealFilters {
  q?: string;
  pipeline_id?: string;
  status?: DealStatus;
  owner_id?: string;
  contact_id?: string;
  attention?: 'overdue' | 'no_activity' | 'stuck';
  archived?: 'active' | 'archived';
}

export function useBoard(f: { pipeline_id?: string; owner_id?: string; q?: string }) {
  return useQuery({
    queryKey: ['crm', 'board', ...scopeKey(), f],
    queryFn: () => api.get<Board>(`/crm/opportunities/board${toQueryString(f)}`),
    placeholderData: (prev) => prev,
  });
}

export function useInfiniteDeals(filters: DealFilters) {
  return useInfiniteList<Deal>(['crm', 'deals', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<Deal>>(`/crm/opportunities${toQueryString({ ...filters, page, limit })}`),
  );
}

export function searchDeals(q: string) {
  return api.get<Paged<Deal>>(`/crm/opportunities${toQueryString({ q, status: 'open', limit: 20 })}`).then((r) => r.data);
}

export function useDeal(id: string | undefined) {
  return useQuery({ queryKey: ['crm', 'deal', id], queryFn: () => api.get<Deal>(`/crm/opportunities/${id}`), enabled: !!id });
}

export function useForecast(f: { pipeline_id?: string; owner_id?: string }) {
  return useQuery({ queryKey: ['crm', 'forecast', ...scopeKey(), f], queryFn: () => api.get<Forecast>(`/crm/opportunities/forecast${toQueryString(f)}`) });
}

export type DealInput = Partial<Omit<Deal, 'expected_revenue'>> & { expected_revenue?: number };

export function useSaveDeal() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: DealInput }) =>
      id ? api.patch<Deal>(`/crm/opportunities/${id}`, input) : api.post<Deal>('/crm/opportunities', input),
    onSuccess: invalidate,
  });
}

export function useDealAction() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'stage' | 'won' | 'lose' | 'reopen' | 'restore' | 'archive'; body?: unknown }) =>
      action === 'archive' ? api.delete<Deal>(`/crm/opportunities/${id}`) : api.post<Deal>(`/crm/opportunities/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

// ── CRM ↔ Sales bridge (featureslist §28) ────────────────────────────────────────────
export interface LinkedOrder { order_id: string; order_code: string; customer_name: string | null; state: string; total: number; currency: string; created_at: string }
export interface LinkedOpportunity { opportunity_id: string; opportunity_code: string; opportunity_name: string; status: string; expected_revenue: number; currency: string }

export function useCreateQuotation() {
  const invalidate = useCrmInvalidate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (opportunityId: string) => api.post<LinkedOrder>(`/crm-sales/opportunities/${opportunityId}/quote`, {}),
    onSuccess: () => { invalidate(); qc.invalidateQueries({ queryKey: ['sales'] }); },
  });
}

export function useLinkedOrder(opportunityId: string | undefined) {
  return useQuery({
    queryKey: ['crm-sales', 'linked-order', opportunityId],
    queryFn: () => api.get<LinkedOrder>(`/crm-sales/opportunities/${opportunityId}/order`),
    enabled: !!opportunityId,
    retry: false,
  });
}

export function useLinkedOpportunity(orderId: string | undefined) {
  return useQuery({
    queryKey: ['crm-sales', 'linked-opportunity', orderId],
    queryFn: () => api.get<LinkedOpportunity>(`/crm-sales/orders/${orderId}/opportunity`),
    enabled: !!orderId,
    retry: false,
  });
}

export interface QuotationTracking {
  order_id: string; order_code: string; state: string; customer_name: string | null;
  total: number; currency: string; created_at: string; confirmed_at: string | null; expiry_date: string | null;
}

export function useOpportunityQuotations(opportunityId: string | undefined) {
  return useQuery({
    queryKey: ['crm-sales', 'quotations', opportunityId, ...scopeKey()],
    queryFn: () => api.get<QuotationTracking[]>(`/crm-sales/opportunities/${opportunityId}/quotations`),
    enabled: !!opportunityId,
  });
}

export function useSyncDealValue() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: (opportunityId: string) => api.post<{ expected_revenue: number; currency: string }>(`/crm-sales/opportunities/${opportunityId}/sync-value`, {}),
    onSuccess: invalidate,
  });
}

export interface PurchaseHistoryData {
  orders: { id: string; code: string; state: string; total: number; currency: string; order_date: string; confirmed_at: string | null }[];
  invoices: { id: string; number: string; document_type: string; state: string; payment_state: string; total: number; residual: number; currency: string; date: string }[];
  totals: { order_count: number; total_revenue: number; last_order_date: string | null };
}

export function useCustomerPurchaseHistory(customerId: string | undefined, page = 1) {
  return useQuery({
    queryKey: ['crm-sales', 'purchase-history', customerId, page, ...scopeKey()],
    queryFn: () => api.get<PurchaseHistoryData>(`/crm-sales/customers/${customerId}/purchase-history?page=${page}&limit=20`),
    enabled: !!customerId,
  });
}

// ── New reports ──────────────────────────────────────────────────────────────────────
export interface CustomerAnalysisData {
  by_segment: { segment: string; customers: number; revenue: number; orders: number }[];
  top_customers: { id: string; name: string; segment: string | null; order_count: number; revenue: number; last_order: string | null; activities: number }[];
  by_region: { region: string; customers: number; revenue: number }[];
}

export interface TeamPerformanceData {
  teams: { id: string; name: string; member_count: number; deals_won: number; won_revenue: number; open_deals: number; pipeline_value: number; activities_done: number }[];
}

export interface CustomerActivityData {
  by_type: { type: string; total: number; completed: number }[];
  by_month: { month: string; total: number; completed: number }[];
  overdue_count: number;
  top_reps: { rep: string; total_activities: number; completed: number }[];
}

export function useCustomerAnalysis(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ['crm', 'report-customer-analysis', ...scopeKey(), filters],
    queryFn: () => api.get<CustomerAnalysisData>(`/crm/reports/customer-analysis${toQueryString(filters ?? {})}`),
  });
}

export function useTeamPerformance(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ['crm', 'report-team-performance', ...scopeKey(), filters],
    queryFn: () => api.get<TeamPerformanceData>(`/crm/reports/team-performance${toQueryString(filters ?? {})}`),
  });
}

export function useCustomerActivity(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ['crm', 'report-customer-activity', ...scopeKey(), filters],
    queryFn: () => api.get<CustomerActivityData>(`/crm/reports/customer-activity${toQueryString(filters ?? {})}`),
  });
}

// ── Activities ────────────────────────────────────────────────────────────────────────
export interface ActivityFilters {
  assigned_to?: string;
  when?: 'overdue' | 'today' | 'upcoming' | 'open' | 'done';
  related_type?: RelatedType;
  related_id?: string;
}

export function useInfiniteActivities(filters: ActivityFilters) {
  const tz = browserTimeZone();
  return useInfiniteList<Activity>(['crm', 'activities', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<Activity>>(`/crm/activities${toQueryString({ ...filters, tz, page, limit })}`),
  );
}

export function useActivitySummary() {
  const tz = browserTimeZone();
  return useQuery({
    queryKey: ['crm', 'activity-summary', ...scopeKey()],
    queryFn: () => api.get<{ overdue: number; today: number; upcoming: number }>(`/crm/activities/summary${toQueryString({ tz })}`),
  });
}

export interface ActivityInput {
  activity_type: ActivityType;
  subject: string;
  notes?: string | null;
  due_at: string;
  duration_minutes?: number | null;
  assigned_to?: string;
  related_type?: RelatedType | null;
  related_id?: string | null;
  reminder_minutes?: number | null;
  email_message_id?: string | null;
  email_from?: string | null;
  email_to?: string | string[] | null;
  email_subject?: string | null;
}

export function useSaveActivity() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<ActivityInput> }) =>
      id ? api.patch<Activity>(`/crm/activities/${id}`, input) : api.post<Activity>('/crm/activities', input),
    onSuccess: invalidate,
  });
}

export function useCompleteActivity() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, outcome }: { id: string; outcome?: string }) => api.post<Activity>(`/crm/activities/${id}/done`, { outcome: outcome?.trim() || null }),
    onSuccess: invalidate,
  });
}

export function useRemoveActivity() {
  const invalidate = useCrmInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/crm/activities/${id}`), onSuccess: invalidate });
}

// ── Set-up ────────────────────────────────────────────────────────────────────────────
export function usePipelines(includeArchived = false) {
  return useQuery({
    queryKey: ['crm', 'pipelines', ...scopeKey(), includeArchived],
    queryFn: () => api.get<Pipeline[]>(`/crm/setup/pipelines${includeArchived ? '?include_archived=true' : ''}`),
    staleTime: 60 * 1000,
  });
}

export function useCrmList(kind: 'sources' | 'lost-reasons', includeArchived = false) {
  return useQuery({
    queryKey: ['crm', kind, includeArchived],
    queryFn: () => api.get<ListItem[]>(`/crm/setup/${kind}${includeArchived ? '?include_archived=true' : ''}`),
    staleTime: 60 * 1000,
  });
}

export function useSetupAction() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ method, path, body }: { method: 'post' | 'patch' | 'delete'; path: string; body?: unknown }) =>
      method === 'delete' ? api.delete(`/crm/setup/${path}`) : api[method](`/crm/setup/${path}`, body ?? {}),
    onSuccess: invalidate,
  });
}

// ── Duplicate check ──────────────────────────────────────────────────────────────────
export interface DuplicateMatch { id: string; code: string; title: string; status: string; reason: string }

export function useDuplicateCheck() {
  return useMutation({
    mutationFn: (body: { phone?: string; mobile?: string; email?: string; company_name?: string }) =>
      api.post<DuplicateMatch[]>('/crm/leads/check-duplicates', body),
  });
}

// ── Teams ────────────────────────────────────────────────────────────────────────────
export interface CrmTeam {
  id: string;
  name: string;
  leader_id: string | null;
  leader_name: string | null;
  member_count: number;
  members: { user_id: string; full_name: string; role: string }[];
  company_id: string | null;
  branch_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface CrmTerritory {
  id: string;
  name: string;
  regions: string[];
  industries: string[];
  company_size: string | null;
  team_id: string | null;
  team_name: string | null;
  owner_id: string | null;
  owner_name: string | null;
  company_id: string | null;
  branch_id: string | null;
  is_active: boolean;
}

export interface CrmTarget {
  id: string;
  period_type: string;
  period_start: string;
  period_end: string;
  user_id: string | null;
  user_name: string | null;
  team_id: string | null;
  team_name: string | null;
  target_revenue: number;
  target_deals: number;
  target_leads: number;
  actual_revenue: number;
  actual_deals: number;
  actual_leads: number;
  company_id: string | null;
  branch_id: string | null;
}

export interface CommissionRate {
  id: string;
  user_id: string;
  user_name: string;
  rate_percent: number;
  effective_from: string;
}

export function useTeams(includeArchived = false) {
  return useQuery({
    queryKey: ['crm', 'teams', ...scopeKey(), includeArchived],
    queryFn: () => api.get<CrmTeam[]>(`/crm/teams${includeArchived ? '?include_archived=true' : ''}`),
  });
}

export function useTeam(id: string | undefined) {
  return useQuery({ queryKey: ['crm', 'team', id], queryFn: () => api.get<CrmTeam>(`/crm/teams/${id}`), enabled: !!id });
}

export function useSaveTeam() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<CrmTeam> & { member_ids?: string[] } }) =>
      id ? api.patch<CrmTeam>(`/crm/teams/${id}`, input) : api.post<CrmTeam>('/crm/teams', input),
    onSuccess: invalidate,
  });
}

export function useTerritories() {
  return useQuery({
    queryKey: ['crm', 'territories', ...scopeKey()],
    queryFn: () => api.get<CrmTerritory[]>('/crm/territories'),
  });
}

export function useSaveTerritory() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<CrmTerritory> }) =>
      id ? api.patch<CrmTerritory>(`/crm/territories/${id}`, input) : api.post<CrmTerritory>('/crm/territories', input),
    onSuccess: invalidate,
  });
}

export function useTargets(filters?: { period_type?: string; user_id?: string; team_id?: string }) {
  return useQuery({
    queryKey: ['crm', 'targets', ...scopeKey(), filters],
    queryFn: () => api.get<CrmTarget[]>(`/crm/targets${toQueryString(filters ?? {})}`),
  });
}

export function useSaveTarget() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<CrmTarget> }) =>
      id ? api.patch<CrmTarget>(`/crm/targets/${id}`, input) : api.post<CrmTarget>('/crm/targets', input),
    onSuccess: invalidate,
  });
}

export function useCommissions(userId?: string) {
  return useQuery({
    queryKey: ['crm', 'commissions', ...scopeKey(), userId],
    queryFn: () => api.get<CommissionRate[]>(`/crm/targets/commissions${toQueryString({ user_id: userId })}`),
  });
}

export function useSetCommission() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: (input: { user_id: string; rate_percent: number; effective_from?: string }) =>
      api.post<CommissionRate>('/crm/targets/commissions', input),
    onSuccess: invalidate,
  });
}

// ── Complaints ───────────────────────────────────────────────────────────────────────
export type ComplaintStatus = 'open' | 'in_progress' | 'resolved' | 'closed' | 'reopened';
export type ComplaintPriority = 'low' | 'medium' | 'high' | 'urgent';

export const COMPLAINT_STATUS_LABEL: Record<ComplaintStatus, string> = {
  open: 'Open', in_progress: 'In Progress', resolved: 'Resolved', closed: 'Closed', reopened: 'Reopened',
};
export const COMPLAINT_PRIORITY_LABEL: Record<ComplaintPriority, string> = {
  low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent',
};

export interface Complaint {
  id: string;
  code: string;
  subject: string;
  description: string | null;
  status: ComplaintStatus;
  priority: ComplaintPriority;
  contact_id: string | null;
  contact_name: string | null;
  assigned_to: string | null;
  assigned_to_name: string | null;
  team_id: string | null;
  team_name: string | null;
  reported_by_name: string | null;
  reported_by_email: string | null;
  reported_by_phone: string | null;
  related_type: string | null;
  related_id: string | null;
  tags: string[];
  due_date: string | null;
  resolved_at: string | null;
  closed_at: string | null;
  resolution_notes: string | null;
  satisfaction_rating: number | null;
  satisfaction_comment: string | null;
  company_id: string | null;
  branch_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ComplaintSummary {
  open: number;
  in_progress: number;
  resolved: number;
  closed: number;
  reopened: number;
  avg_resolution_hours: number;
  avg_satisfaction: number;
}

export interface ComplaintFilters {
  q?: string;
  status?: string;
  priority?: string;
  assigned_to?: string;
  contact_id?: string;
  request_type?: string;
  archived?: string;
}

export function useInfiniteComplaints(filters: ComplaintFilters) {
  return useInfiniteList<Complaint>(['crm', 'complaints', ...scopeKey(), filters], (page, limit) =>
    api.get<Paged<Complaint>>(`/crm/complaints${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useComplaint(id: string | undefined) {
  return useQuery({ queryKey: ['crm', 'complaint', id], queryFn: () => api.get<Complaint>(`/crm/complaints/${id}`), enabled: !!id });
}

export function useComplaintSummary(requestType?: string) {
  return useQuery({
    queryKey: ['crm', 'complaint-summary', ...scopeKey(), requestType],
    queryFn: () => api.get<ComplaintSummary>(`/crm/complaints/summary${toQueryString({ request_type: requestType })}`),
  });
}

export function useSaveComplaint() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<Complaint> }) =>
      id ? api.patch<Complaint>(`/crm/complaints/${id}`, input) : api.post<Complaint>('/crm/complaints', input),
    onSuccess: invalidate,
  });
}

export function useComplaintAction() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'resolve' | 'close' | 'reopen' | 'rate' | 'archive'; body?: unknown }) =>
      action === 'archive' ? api.delete(`/crm/complaints/${id}`) : api.post(`/crm/complaints/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

// ── Reports & Dashboard ──────────────────────────────────────────────────────────────
export interface CrmDashboard {
  leads: { total_leads: number; open_leads: number; leads_this_month: number; converted_leads: number; conversion_rate: number };
  deals: { open_deals: number; won_deals: number; lost_deals: number; won_this_month: number; pipeline_value: number; won_revenue_this_month: number; avg_cycle_days: number; win_rate: number };
}

export interface LeadReportData {
  by_source: { source: string; total: number; converted: number; lost: number }[];
  by_month: { month: string; total: number; converted: number }[];
  by_owner: { owner: string; total: number; converted: number; lost: number }[];
}

export interface DealReportData {
  summary: { won: number; lost: number; open: number; avg_won_size: number; avg_cycle_days: number; total_won_revenue: number };
  lost_reasons: { reason: string; count: number }[];
  by_month: { month: string; won: number; revenue: number }[];
  by_competitor: { competitor: string; won: number; lost: number }[];
}

export interface RepPerformance {
  rep: string;
  total_deals: number;
  won: number;
  lost: number;
  won_revenue: number;
  avg_cycle_days: number;
  activities_done: number;
}

export interface SalesVelocity {
  open_deals: number;
  avg_deal_size: number;
  win_rate: number;
  avg_cycle_days: number;
  velocity: number;
}

export interface FunnelData {
  leads_created: number;
  opportunities_created: number;
  deals_won: number;
  won_revenue: number;
  lead_to_opp_rate: number;
  opp_to_won_rate: number;
}

export function useCrmDashboard() {
  return useQuery({
    queryKey: ['crm', 'dashboard', ...scopeKey()],
    queryFn: () => api.get<CrmDashboard>('/crm/reports/dashboard'),
  });
}

export function useLeadReport(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ['crm', 'report-leads', ...scopeKey(), filters],
    queryFn: () => api.get<LeadReportData>(`/crm/reports/leads${toQueryString(filters ?? {})}`),
  });
}

export function useDealReport(filters?: { from?: string; to?: string; pipeline_id?: string }) {
  return useQuery({
    queryKey: ['crm', 'report-deals', ...scopeKey(), filters],
    queryFn: () => api.get<DealReportData>(`/crm/reports/deals${toQueryString(filters ?? {})}`),
  });
}

export function useRepPerformance(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ['crm', 'report-performance', ...scopeKey(), filters],
    queryFn: () => api.get<RepPerformance[]>(`/crm/reports/performance${toQueryString(filters ?? {})}`),
  });
}

export function useSalesVelocity() {
  return useQuery({
    queryKey: ['crm', 'velocity', ...scopeKey()],
    queryFn: () => api.get<SalesVelocity>('/crm/reports/velocity'),
  });
}

export function useFunnelReport(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ['crm', 'funnel', ...scopeKey(), filters],
    queryFn: () => api.get<FunnelData>(`/crm/reports/funnel${toQueryString(filters ?? {})}`),
  });
}

// ── CRM Executive Analytics (featureslist §4.1 Executive Analytics) ─────────────
export interface RevenueForecastBucket { total_deals: number; total_revenue: number }
export interface RevenueForecastData {
  pipeline: RevenueForecastBucket;
  best_case: RevenueForecastBucket;
  committed: RevenueForecastBucket;
  closed: RevenueForecastBucket;
  historical_accuracy: number;
}

export interface RottingDeal {
  id: string; code: string; name: string; stage_name: string; owner_name: string | null;
  expected_revenue: number; currency: string; days_in_stage: number; last_activity_at: string | null;
}

export interface CohortRow {
  cohort: string; cohort_size: number; order_period: string | null;
  active_customers: number; period_revenue: number;
}
export interface CohortData { granularity: 'month' | 'quarter'; cohorts: CohortRow[] }

export function useRevenueForecast(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ['crm', 'revenue-forecast', ...scopeKey(), filters],
    queryFn: () => api.get<RevenueForecastData>(`/crm/reports/forecast${toQueryString(filters ?? {})}`),
  });
}

export function useRottingDeals(daysThreshold?: number) {
  return useQuery({
    queryKey: ['crm', 'rotting-deals', ...scopeKey(), daysThreshold],
    queryFn: () => api.get<RottingDeal[]>(`/crm/reports/rotting-deals${toQueryString({ days_threshold: daysThreshold })}`),
  });
}

export function useCohortReport(filters?: { from?: string; to?: string; granularity?: 'month' | 'quarter' }) {
  return useQuery({
    queryKey: ['crm', 'cohort', ...scopeKey(), filters],
    queryFn: () => api.get<CohortData>(`/crm/reports/cohort${toQueryString(filters ?? {})}`),
  });
}

// ── Web Forms ────────────────────────────────────────────────────────────────────────
export interface WebForm {
  id: string;
  name: string;
  slug: string;
  /** The secret part of the public link (/form/<tenant>/<token>). */
  form_token?: string;
  honeypot_field?: string | null;
  fields: WebFormField[];
  campaign_tag: string | null;
  source_id: string | null;
  owner_id: string | null;
  captcha: 'none' | 'turnstile';
  redirect_url: string | null;
  thank_you: string | null;
  is_active: boolean;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface WebFormField {
  name: string;
  label: string;
  type: 'text' | 'email' | 'phone' | 'textarea' | 'select';
  required: boolean;
  options?: string[];
  map_to?: string;
}

export function useWebForms() {
  return useQuery({
    queryKey: ['crm', 'web-forms', ...scopeKey()],
    queryFn: () => api.get<WebForm[]>('/crm/web-forms'),
  });
}

export function useWebForm(id: string | undefined) {
  return useQuery({ queryKey: ['crm', 'web-form', id], queryFn: () => api.get<WebForm>(`/crm/web-forms/${id}`), enabled: !!id });
}

export function useSaveWebForm() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: Partial<WebForm> }) =>
      id ? api.patch<WebForm>(`/crm/web-forms/${id}`, input) : api.post<WebForm>('/crm/web-forms', input),
    onSuccess: invalidate,
  });
}

// ── CRM Customers (enriched contacts with CRM data) ────────────────────────────────
export interface CrmCustomer {
  id: string;
  name: string;
  contact_type: string;
  email: string | null;
  phone: string | null;
  tin: string | null;
  account_manager_id: string | null;
  account_manager_name: string | null;
  category_id: string | null;
  category_name: string | null;
  region: string | null;
  is_active: boolean;
  open_deals: number;
  pipeline_value: number;
  last_activity_at: string | null;
  activity_count: number;
}

export interface CrmCustomerDetail extends CrmCustomer {
  mobile: string | null;
  vat_number: string | null;
  industry: string | null;
  street: string | null;
  subcity: string | null;
  city: string | null;
  woreda: string | null;
  country: string | null;
  notes: string | null;
  deals: { id: string; code: string; name: string; status: string; expected_revenue: number; currency: string; expected_close_date: string | null; stage_name: string; pipeline_name: string }[];
  related: { id: string; relationship: string; notes: string | null; related_id: string; related_name: string; related_type: string }[];
  stats: { open_deals: number; won_deals: number; pipeline_value: number; won_revenue: number; last_activity_at: string | null; total_activities: number };
}

export interface RelatedCompanyInput { related_contact_id: string; relationship?: string; notes?: string }

export function useInfiniteCustomers(filters: { search?: string; category_id?: string }) {
  return useInfiniteList<CrmCustomer>(['crm', 'customers', ...scopeKey(), filters], (page, limit) =>
    api.get<{ items: CrmCustomer[]; total: number; page: number; limit: number }>(`/crm/customers${toQueryString({ ...filters, page, limit })}`).then((r) => ({ data: r.items, meta: { page: r.page, limit: r.limit, total: r.total } })),
  );
}

export function useCustomer(id: string | undefined) {
  return useQuery({ queryKey: ['crm', 'customer', id, ...scopeKey()], queryFn: () => api.get<CrmCustomerDetail>(`/crm/customers/${id}`), enabled: !!id });
}

export function useAddRelatedCompany() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ contactId, input }: { contactId: string; input: RelatedCompanyInput }) =>
      api.post(`/crm/customers/${contactId}/related`, input),
    onSuccess: invalidate,
  });
}

export function useRemoveRelatedCompany() {
  const invalidate = useCrmInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/crm/customers/related/${id}`), onSuccess: invalidate });
}

export function useCustomerMerge() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ keep_id, merge_id }: { keep_id: string; merge_id: string }) =>
      api.post('/crm/customers/merge', { keep_id, merge_id }),
    onSuccess: invalidate,
  });
}

// ── CRM Feedback ────────────────────────────────────────────────────────────────────
export type FeedbackType = 'general' | 'nps' | 'csat' | 'post_resolution';

export const FEEDBACK_TYPE_LABEL: Record<FeedbackType, string> = {
  general: 'General', nps: 'NPS', csat: 'CSAT', post_resolution: 'Post-Resolution',
};

export interface Feedback {
  id: string;
  contact_id: string | null;
  contact_name: string | null;
  complaint_id: string | null;
  feedback_type: FeedbackType;
  score: number | null;
  comment: string | null;
  submitted_by_name: string | null;
  submitted_by_email: string | null;
  created_at: string;
}

export interface FeedbackSummary {
  byType: { type: string; total: number; avg_score: number; promoters: number; detractors: number }[];
  overall: { total: number; avg_score: number; scored: number; promoters: number; passives: number; detractors: number; nps: number | null };
}

export interface FeedbackFilters {
  feedback_type?: string;
  contact_id?: string;
  from?: string;
  to?: string;
}

export function useInfiniteFeedback(filters: FeedbackFilters) {
  return useInfiniteList<Feedback>(['crm', 'feedback', ...scopeKey(), filters], (page, limit) =>
    api.get<{ items: Feedback[]; total: number; page: number; limit: number }>(`/crm/feedback${toQueryString({ ...filters, page, limit })}`).then((r) => ({ data: r.items, meta: { page: r.page, limit: r.limit, total: r.total } })),
  );
}

export function useFeedbackSummary(filters?: { from?: string; to?: string }) {
  return useQuery({
    queryKey: ['crm', 'feedback-summary', ...scopeKey(), filters],
    queryFn: () => api.get<FeedbackSummary>(`/crm/feedback/summary${toQueryString(filters ?? {})}`),
  });
}

export function useSubmitFeedback() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: (input: { contact_id?: string; complaint_id?: string; feedback_type?: string; score?: number; comment?: string; submitted_by_name?: string; submitted_by_email?: string }) =>
      api.post('/crm/feedback', input),
    onSuccess: invalidate,
  });
}

export function useDeleteFeedback() {
  const invalidate = useCrmInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/crm/feedback/${id}`), onSuccess: invalidate });
}

// ── CSV exports ───────────────────────────────────────────────────────────────────────
export async function downloadCrmCsv(kind: 'leads' | 'opportunities' | 'complaints', filters: Record<string, string | undefined>) {
  const path = kind === 'complaints' ? `/crm/complaints/export.csv` : `/crm/${kind}/export.csv`;
  const res = await fetch(`${API_BASE_URL}${path}${toQueryString(filters)}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `${kind}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
// ── Duplicate detection ───────────────────────────────────────────────────────
export interface CustomerDuplicateMatch {
  id: string; code: string; name: string; tin: string | null; phone: string | null; mobile: string | null;
  email: string | null; contact_type: string; reason: string; confidence: number;
}
export function useFindDuplicates(contactId: string | undefined) {
  return useQuery({
    queryKey: ['crm', 'duplicates', contactId, ...scopeKey()],
    queryFn: () => api.get<CustomerDuplicateMatch[]>(`/crm/customers/duplicates/${contactId}`),
    enabled: !!contactId,
  });
}

// ── Company hierarchy ─────────────────────────────────────────────────────────
export interface HierarchyNode {
  id: string; code: string; name: string; contact_type: string; parent_id: string | null;
  depth: number; children_count: number; children: HierarchyNode[];
}
export function useContactHierarchy(contactId: string | undefined) {
  return useQuery({
    queryKey: ['crm', 'hierarchy', contactId, ...scopeKey()],
    queryFn: () => api.get<HierarchyNode>(`/crm/customers/hierarchy/${contactId}`),
    enabled: !!contactId,
  });
}
export function useContactChildren(parentId: string | undefined) {
  return useQuery({
    queryKey: ['crm', 'children', parentId, ...scopeKey()],
    queryFn: () => api.get<Array<{ id: string; code: string; name: string; contact_type: string; children_count: number }>>(`/crm/customers/children/${parentId}`),
    enabled: !!parentId,
  });
}

// ── Customer health score ─────────────────────────────────────────────────────
export interface HealthFactor { name: string; score: number; weight: number; explanation: string; }
export interface HealthScore {
  contact_id: string; contact_name: string; contact_code?: string;
  overall_score: number; risk_level: 'low' | 'medium' | 'high' | 'critical';
  score_trend: 'up' | 'down' | 'stable' | null; factors: HealthFactor[];
  phone?: string; email?: string; calculated_at?: string;
}
export function useHealthScore(contactId: string | undefined) {
  return useQuery({
    queryKey: ['crm', 'health-score', contactId, ...scopeKey()],
    queryFn: () => api.get<HealthScore | null>(`/crm/customers/health-scores/${contactId}`),
    enabled: !!contactId,
  });
}
export function useHealthScores(filters?: { risk_level?: string; min_score?: number; max_score?: number }) {
  return useInfiniteList<HealthScore>(['crm', 'health-scores', ...scopeKey(), filters], (page, limit) =>
    api.get<{ items: HealthScore[]; page: number; limit: number; total: number }>(`/crm/customers/health-scores${toQueryString({ ...filters, page, limit })}`)
      .then((r) => ({ data: r.items, meta: { page: r.page, limit: r.limit, total: r.total } })),
  );
}
export function useCalculateHealthScore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (contactId: string) => api.post<HealthScore>(`/crm/customers/health-scores/${contactId}/calculate`),
    onSuccess: (_data, contactId) => {
      qc.invalidateQueries({ queryKey: ['crm', 'health-score', contactId] });
      qc.invalidateQueries({ queryKey: ['crm', 'health-scores'] });
    },
  });
}

// ── Discount approval ─────────────────────────────────────────────────────────
export function useRequestDiscountApproval() {
  const invalidate = useCrmInvalidate();
  return useMutation({
    mutationFn: ({ opportunityId, input }: { opportunityId: string; input: { discount_percent: number; reason?: string } }) =>
      api.post(`/crm/opportunities/${opportunityId}/discount-approval`, input),
    onSuccess: invalidate,
  });
}
export interface DiscountApprovalStatus { id: string; discount_percent: number; reason: string | null; status: string; created_at: string }
export function useDiscountApprovalStatus(opportunityId: string | undefined) {
  return useQuery({
    queryKey: ['crm', 'discount-approval', opportunityId, ...scopeKey()],
    queryFn: () => api.get<DiscountApprovalStatus>(`/crm/opportunities/${opportunityId}/discount-approvals`),
    enabled: !!opportunityId,
  });
}

// ── Click-to-call & SMS ───────────────────────────────────────────────────────
export function useSendSms() {
  return useMutation({
    mutationFn: ({ type, id, message, to_number }: { type: 'contact' | 'lead'; id: string; message: string; to_number?: string }) =>
      api.post(type === 'lead' ? `/crm/leads/${id}/sms` : `/crm/customers/${id}/sms`, { message, to_number }),
  });
}


