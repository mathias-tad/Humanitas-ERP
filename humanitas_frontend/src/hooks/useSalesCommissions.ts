import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAuthHeaders } from '@/context/AuthContext';
import API_BASE_URL, { api } from '@/lib/api';

export type CommissionBasis = 'invoiced_revenue' | 'paid_revenue' | 'gross_margin';
export type CommissionPeriodType = 'monthly' | 'quarterly';

export interface CommissionTier {
  min_amount: number;
  max_amount: number | null;
  rate_percent: number;
}

export interface CategoryAccelerator {
  category_id: string;
  category_name?: string;
  multiplier: number;
}

export interface CommissionAssignment {
  id: string;
  plan_id: string;
  user_id: string;
  user_name?: string;
  quota_amount: number;
  effective_from?: string | null;
  effective_to?: string | null;
}

export interface CommissionPlan {
  id: string;
  name: string;
  basis: CommissionBasis;
  period_type: CommissionPeriodType;
  tiers: CommissionTier[];
  category_accelerators: CategoryAccelerator[];
  active_from?: string | null;
  active_to?: string | null;
  is_active: boolean;
  assignments: CommissionAssignment[];
}

export interface OrderCommissionSplit {
  id?: string;
  order_id: string;
  user_id: string;
  user_name?: string;
  role_label: string;
  split_percent: number;
}

export interface CommissionPeriod {
  id: string;
  period_key: string;
  period_type: CommissionPeriodType;
  start_date: string;
  end_date: string;
  status: 'open' | 'closed';
  total_commission?: number;
}

export interface CommissionLine {
  id: string;
  user_id: string;
  user_name?: string;
  order_name?: string;
  invoice_name?: string;
  source_type: string;
  split_percent: number;
  base_amount: number;
  margin_amount?: number | null;
  accelerator_multiplier: number;
  rate_percent: number;
  commission_amount: number;
}

export interface CommissionPayout {
  id: string;
  period_id: string;
  user_id: string;
  user_name?: string;
  total_base: number;
  total_margin: number;
  quota_amount: number;
  quota_attainment_percent: number;
  commission_amount: number;
  status: 'to_pay' | 'paid';
  paid_date?: string | null;
  payment_reference?: string | null;
}

export interface CommissionPeriodDetail {
  period: CommissionPeriod;
  lines: CommissionLine[];
  payouts: CommissionPayout[];
}

export interface LeaderboardEntry {
  user_id: string;
  user_name: string;
  revenue: number;
  margin: number;
  quota_amount: number;
  quota_attainment_percent: number;
  commission_earned: number;
  payout_status?: string;
  rank: number;
}

export interface LeaderboardResponse {
  period_key: string;
  period_type: CommissionPeriodType;
  sees_all: boolean;
  entries: LeaderboardEntry[];
}

export interface CommissionPerson {
  id: string;
  name: string;
  email: string;
}

export function buildLeaderboardQuery(periodKey: string, periodType: CommissionPeriodType, branchId?: string): string {
  const qs = new URLSearchParams();
  if (periodKey) qs.set('period_key', periodKey);
  qs.set('period_type', periodType);
  if (branchId) qs.set('branch_id', branchId);
  return qs.toString();
}

export function commissionPeriodCsvUrl(periodId: string): string {
  return `${API_BASE_URL}/sales/commissions/periods/${periodId}/export.csv`;
}

export function useCommissionPeople(enabled = true) {
  return useQuery<CommissionPerson[]>({
    queryKey: ['sales-commissions', 'people'],
    queryFn: () => api.get('/sales/commissions/people'),
    enabled,
  });
}

export function useCommissionPlans(enabled = true) {
  return useQuery<CommissionPlan[]>({
    queryKey: ['sales-commissions', 'plans'],
    queryFn: () => api.get('/sales/commissions/plans'),
    enabled,
  });
}

export function useCommissionPeriods(enabled = true) {
  return useQuery<CommissionPeriod[]>({
    queryKey: ['sales-commissions', 'periods'],
    queryFn: () => api.get('/sales/commissions/periods'),
    enabled,
  });
}

export function useCommissionPeriodDetail(periodId?: string) {
  return useQuery<CommissionPeriodDetail>({
    queryKey: ['sales-commissions', 'period-detail', periodId],
    queryFn: () => api.get(`/sales/commissions/periods/${periodId}`),
    enabled: Boolean(periodId),
  });
}

export function useCommissionLeaderboard(periodKey: string, periodType: CommissionPeriodType, branchId?: string, enabled = true) {
  const qs = buildLeaderboardQuery(periodKey, periodType, branchId);
  return useQuery<LeaderboardResponse>({
    queryKey: ['sales-commissions', 'leaderboard', qs],
    queryFn: () => api.get(`/sales/commissions/leaderboard?${qs}`),
    enabled,
  });
}

export function useOrderCommissionSplits(orderId?: string) {
  return useQuery<OrderCommissionSplit[]>({
    queryKey: ['sales-commissions', 'order-splits', orderId],
    queryFn: () => api.get(`/sales/commissions/orders/${orderId}/splits`),
    enabled: Boolean(orderId),
  });
}

export function useCommissionMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['sales-commissions'] });

  const createPlan = useMutation({
    mutationFn: (body: Partial<CommissionPlan>) => api.post('/sales/commissions/plans', body),
    onSuccess: invalidate,
  });

  const deletePlan = useMutation({
    mutationFn: (id: string) => api.delete(`/sales/commissions/plans/${id}`),
    onSuccess: invalidate,
  });

  const assignUser = useMutation({
    mutationFn: ({ planId, user_id, quota_amount }: { planId: string; user_id: string; quota_amount: number }) =>
      api.post(`/sales/commissions/plans/${planId}/assign`, { user_id, quota_amount }),
    onSuccess: invalidate,
  });

  const computePeriod = useMutation({
    mutationFn: (body: { period_key: string; period_type: CommissionPeriodType; branch_id?: string }) =>
      api.post<CommissionPeriodDetail>('/sales/commissions/periods/compute', body),
    onSuccess: invalidate,
  });

  const closePeriod = useMutation({
    mutationFn: (id: string) => api.post(`/sales/commissions/periods/${id}/close`, {}),
    onSuccess: invalidate,
  });

  const markPayoutPaid = useMutation({
    mutationFn: ({ id, paid_date, payment_reference }: { id: string; paid_date?: string; payment_reference?: string }) =>
      api.post(`/sales/commissions/payouts/${id}/pay`, { paid_date, payment_reference }),
    onSuccess: invalidate,
  });

  const saveOrderSplits = useMutation({
    mutationFn: ({ orderId, splits }: { orderId: string; splits: Array<{ user_id: string; role_label: string; split_percent: number }> }) =>
      api.put<OrderCommissionSplit[]>(`/sales/commissions/orders/${orderId}/splits`, { splits }),
    onSuccess: invalidate,
  });

  return { createPlan, deletePlan, assignUser, computePeriod, closePeriod, markPayoutPaid, saveOrderSplits };
}

export async function downloadCommissionCsv(periodId: string) {
  const res = await fetch(commissionPeriodCsvUrl(periodId), {
    headers: { ...getAuthHeaders() },
  });
  if (!res.ok) throw new Error('Failed to export commission CSV');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sales-commissions-${periodId}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
