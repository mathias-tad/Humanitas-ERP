import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

export interface AnalyticPlan {
  id: string; name: string; description: string | null;
  is_active: boolean; company_id: string | null; created_at: string;
}

export interface AnalyticAccount {
  id: string; plan_id: string; plan_name?: string;
  code: string; name: string; description: string | null;
  is_active: boolean; company_id: string | null; created_at: string;
}

export interface BudgetLine {
  id: string; budget_id: string;
  analytic_account_id: string; analytic_account_name?: string;
  account_id: string | null; account_code?: string; account_name?: string;
  date_from: string; date_to: string;
  planned_amount: string; practical_amount?: string;
}

export interface AnalyticBudget {
  id: string; name: string; date_from: string; date_to: string;
  state: 'draft' | 'confirmed' | 'done' | 'cancelled';
  company_id: string | null; lines: BudgetLine[];
  created_at: string;
}

export interface BudgetVsActualRow {
  analytic_account_id: string; analytic_account_name: string;
  account_id: string | null; account_code: string | null; account_name: string | null;
  planned: string; actual: string; variance: string; variance_pct: string | null;
}

function useInvalidateAnalytic() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['accounting'] });
}

export function useAnalyticPlans() {
  return useQuery({
    queryKey: ['accounting', 'analytics', 'plans', ...scopeKey()],
    queryFn: () => api.get<AnalyticPlan[]>('/accounting/analytics/plans'),
  });
}

export function useCreateAnalyticPlan() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: (body: { name: string; description?: string }) =>
      api.post<AnalyticPlan>('/accounting/analytics/plans', body),
    onSuccess: invalidate,
  });
}

export function useUpdateAnalyticPlan() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<{ name: string; description: string | null; is_active: boolean }> }) =>
      api.patch<AnalyticPlan>(`/accounting/analytics/plans/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useAnalyticAccounts(params: { plan_id?: string; active?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'analytics', 'accounts', ...scopeKey(), params],
    queryFn: () => api.get<AnalyticAccount[]>(`/accounting/analytics/accounts${toQueryString(params)}`),
  });
}

export function useAnalyticAccount(id: string | undefined) {
  return useQuery({
    queryKey: ['accounting', 'analytics', 'account', ...scopeKey(), id ?? ''],
    queryFn: () => api.get<AnalyticAccount>(`/accounting/analytics/accounts/${id}`),
    enabled: !!id,
  });
}

export function useCreateAnalyticAccount() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: (body: { plan_id: string; code: string; name: string; description?: string }) =>
      api.post<AnalyticAccount>('/accounting/analytics/accounts', body),
    onSuccess: invalidate,
  });
}

export function useUpdateAnalyticAccount() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<{ plan_id: string; code: string; name: string; description: string | null; is_active: boolean }> }) =>
      api.patch<AnalyticAccount>(`/accounting/analytics/accounts/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useAnalyticBudgets(params: { state?: string; q?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'analytics', 'budgets', ...scopeKey(), params],
    queryFn: () => api.get<AnalyticBudget[]>(`/accounting/analytics/budgets${toQueryString(params)}`),
  });
}

export function useAnalyticBudget(id: string | undefined) {
  return useQuery({
    queryKey: ['accounting', 'analytics', 'budget', ...scopeKey(), id ?? ''],
    queryFn: () => api.get<AnalyticBudget>(`/accounting/analytics/budgets/${id}`),
    enabled: !!id,
  });
}

export function useCreateAnalyticBudget() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: (body: { name: string; date_from: string; date_to: string }) =>
      api.post<AnalyticBudget>('/accounting/analytics/budgets', body),
    onSuccess: invalidate,
  });
}

export function useUpdateAnalyticBudget() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<{ name: string; date_from: string; date_to: string; state: string }> }) =>
      api.patch<AnalyticBudget>(`/accounting/analytics/budgets/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useDeleteAnalyticBudget() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/analytics/budgets/${id}`),
    onSuccess: invalidate,
  });
}

export function useAddBudgetLines() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: ({ budgetId, lines }: {
      budgetId: string;
      lines: { analytic_account_id: string; account_id?: string; date_from: string; date_to: string; planned_amount: string }[];
    }) => api.post<BudgetLine[]>(`/accounting/analytics/budgets/${budgetId}/lines`, { lines }),
    onSuccess: invalidate,
  });
}

export function useBudgetVsActual(paramsOrId?: string | { budget_id?: string; date_from?: string; date_to?: string }, enabled = true) {
  const params = typeof paramsOrId === 'string' ? { budget_id: paramsOrId } : (paramsOrId ?? {});
  return useQuery({
    queryKey: ['accounting', 'analytics', 'budget-vs-actual', ...scopeKey(), params],
    queryFn: () => api.get<{ lines: BudgetVsActualRow[] }>(`/accounting/analytics/budget-vs-actual${toQueryString(params)}`),
    enabled: enabled && !!params.budget_id,
  });
}

// ── Convenience wrappers (pages use combined save pattern) ────────────────────────────────

export function useSaveAnalyticPlan() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id
        ? api.patch<AnalyticPlan>(`/accounting/analytics/plans/${id}`, body)
        : api.post<AnalyticPlan>('/accounting/analytics/plans', body),
    onSuccess: invalidate,
  });
}

export function useSaveAnalyticAccount() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id
        ? api.patch<AnalyticAccount>(`/accounting/analytics/accounts/${id}`, body)
        : api.post<AnalyticAccount>('/accounting/analytics/accounts', body),
    onSuccess: invalidate,
  });
}

export type Budget = AnalyticBudget & { analytic_account_id?: string | null; analytic_account_name?: string | null };

export function useBudgets(params: { state?: string; q?: string } = {}) {
  return useAnalyticBudgets(params);
}

export function useSaveBudget() {
  const invalidate = useInvalidateAnalytic();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id
        ? api.patch<AnalyticBudget>(`/accounting/analytics/budgets/${id}`, body)
        : api.post<AnalyticBudget>('/accounting/analytics/budgets', body),
    onSuccess: invalidate,
  });
}
