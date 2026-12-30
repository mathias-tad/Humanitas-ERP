import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

export type IfrsStatementType = 'financial_position' | 'profit_loss' | 'cash_flows' | 'changes_in_equity';

export interface IfrsFramework {
  company_id: string; standard: 'full_ifrs' | 'ifrs_sme';
  functional_currency: string; reporting_currency: string | null;
  first_adoption_date: string | null;
  updated_at: string;
}

export interface IfrsStatementLine {
  id: string; statement: IfrsStatementType; parent_id: string | null;
  code: string; label: string; sort_order: number;
  is_subtotal: boolean; sign: 1 | -1;
  company_id: string | null; created_at: string;
}

export interface IfrsMapping {
  id: string; statement_line_id: string; account_id: string;
  account_code?: string; account_name?: string;
}

export interface IfrsStatementRow {
  line_id: string; code: string; label: string;
  current_period: string; prior_period: string | null;
  is_subtotal: boolean;
}

export interface IfrsNote {
  id: string; statement: IfrsStatementType; note_number: string;
  title: string; body: string; period_from: string; period_to: string;
  company_id: string | null; created_at: string;
}

function useInvalidateIfrs() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['accounting'] });
}

export function useIfrsFramework(companyId: string | undefined) {
  return useQuery({
    queryKey: ['accounting', 'ifrs', 'framework', ...scopeKey(), companyId ?? ''],
    queryFn: () => api.get<IfrsFramework>(`/accounting/ifrs/framework/${companyId}`),
    enabled: !!companyId,
  });
}

export function useUpdateIfrsFramework() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: ({ companyId, body }: {
      companyId: string;
      body: Partial<{ standard: 'full_ifrs' | 'ifrs_sme'; functional_currency: string; reporting_currency: string | null; first_adoption_date: string | null }>;
    }) => api.put<IfrsFramework>(`/accounting/ifrs/framework/${companyId}`, body),
    onSuccess: invalidate,
  });
}

export function useIfrsStatementLines(params: { statement?: IfrsStatementType } = {}) {
  return useQuery({
    queryKey: ['accounting', 'ifrs', 'statement-lines', ...scopeKey(), params],
    queryFn: () => api.get<IfrsStatementLine[]>(`/accounting/ifrs/statement-lines${toQueryString(params)}`),
  });
}

export function useCreateIfrsStatementLine() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: (body: {
      statement: IfrsStatementType; parent_id?: string; code: string; label: string;
      sort_order?: number; is_subtotal?: boolean; sign?: 1 | -1;
    }) => api.post<IfrsStatementLine>('/accounting/ifrs/statement-lines', body),
    onSuccess: invalidate,
  });
}

export function useUpdateIfrsStatementLine() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: ({ id, body }: {
      id: string;
      body: Partial<{ parent_id: string | null; code: string; label: string; sort_order: number; is_subtotal: boolean; sign: 1 | -1 }>;
    }) => api.patch<IfrsStatementLine>(`/accounting/ifrs/statement-lines/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useDeleteIfrsStatementLine() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/ifrs/statement-lines/${id}`),
    onSuccess: invalidate,
  });
}

export function useIfrsMappings(params: { statement_line_id?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'ifrs', 'mappings', ...scopeKey(), params],
    queryFn: () => api.get<IfrsMapping[]>(`/accounting/ifrs/mappings${toQueryString(params)}`),
  });
}

export function useSaveIfrsMappings() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: ({ lineId, account_ids }: { lineId: string; account_ids: string[] }) =>
      api.post<IfrsMapping[]>(`/accounting/ifrs/mappings/${lineId}`, { account_ids }),
    onSuccess: invalidate,
  });
}

export function useIfrsStatements(params: { statement: IfrsStatementType; date_from: string; date_to: string }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'ifrs', 'statements', ...scopeKey(), params],
    queryFn: () => api.get<IfrsStatementRow[]>(`/accounting/ifrs/statements${toQueryString(params)}`),
    enabled,
  });
}

export function useIfrsNotes(params: { statement?: IfrsStatementType; period_from?: string; period_to?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'ifrs', 'notes', ...scopeKey(), params],
    queryFn: () => api.get<IfrsNote[]>(`/accounting/ifrs/notes${toQueryString(params)}`),
  });
}

export function useCreateIfrsNote() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: (body: {
      statement: IfrsStatementType; note_number: string; title: string; body: string;
      period_from: string; period_to: string;
    }) => api.post<IfrsNote>('/accounting/ifrs/notes', body),
    onSuccess: invalidate,
  });
}

export function useUpdateIfrsNote() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: ({ id, body }: {
      id: string;
      body: Partial<{ note_number: string; title: string; body: string; period_from: string; period_to: string }>;
    }) => api.patch<IfrsNote>(`/accounting/ifrs/notes/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useDeleteIfrsNote() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/ifrs/notes/${id}`),
    onSuccess: invalidate,
  });
}

// ── Constants & type aliases for IfrsReportingPage ────────────────────────────────────────

export const FRAMEWORKS = [
  { value: 'full_ifrs', label: 'Full IFRS' },
  { value: 'ifrs_sme', label: 'IFRS for SMEs' },
] as const;

export const STATEMENT_TYPES = [
  { value: 'financial_position', label: 'Statement of Financial Position' },
  { value: 'profit_loss', label: 'Profit or Loss' },
  { value: 'cash_flows', label: 'Cash Flows' },
  { value: 'changes_in_equity', label: 'Changes in Equity' },
] as const;

export type StatementLine = IfrsStatementLine & { sequence?: number };
export type StatementMapping = IfrsMapping & { line_code?: string; line_label?: string };
export type DisclosureNote = IfrsNote & { statement_type?: string; period?: string };
export interface GeneratedStatement { lines: { code: string; label: string; amount: number | string; is_total?: boolean; depth?: number }[] }

export function useCompanyFramework() {
  return useQuery({
    queryKey: ['accounting', 'ifrs', 'framework', ...scopeKey()],
    queryFn: () => api.get<{ framework: string }>('/accounting/ifrs/framework'),
  });
}

export function useSaveCompanyFramework() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: (body: { framework: string }) => api.put<IfrsFramework>('/accounting/ifrs/framework', body),
    onSuccess: invalidate,
  });
}

export function useStatementLines(statement?: string) {
  return useIfrsStatementLines({ statement: statement as IfrsStatementType | undefined });
}

export function useSaveStatementLine() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id
        ? api.patch<IfrsStatementLine>(`/accounting/ifrs/statement-lines/${id}`, body)
        : api.post<IfrsStatementLine>('/accounting/ifrs/statement-lines', body),
    onSuccess: invalidate,
  });
}

export { useDeleteIfrsStatementLine as useDeleteStatementLine };

export function useStatementMappings(_statement?: string) {
  return useIfrsMappings({ statement_line_id: undefined });
}

export function useSaveStatementMapping() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: (body: { statement_line_id: string; account_id: string }) =>
      api.post<IfrsMapping[]>(`/accounting/ifrs/mappings/${body.statement_line_id}`, { account_ids: [body.account_id] }),
    onSuccess: invalidate,
  });
}

export function useGenerateStatement() {
  return useMutation({
    mutationFn: (params: { statement_type: string; date_from: string; date_to: string }) =>
      api.get<GeneratedStatement>(`/accounting/ifrs/statements${toQueryString(params)}`),
  });
}

export function useDisclosureNotes(params: { statement?: string } = {}) {
  return useIfrsNotes(params as { statement?: IfrsStatementType });
}

export function useSaveDisclosureNote() {
  const invalidate = useInvalidateIfrs();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id
        ? api.patch<IfrsNote>(`/accounting/ifrs/notes/${id}`, body)
        : api.post<IfrsNote>('/accounting/ifrs/notes', body),
    onSuccess: invalidate,
  });
}

export { useDeleteIfrsNote as useDeleteDisclosureNote };
