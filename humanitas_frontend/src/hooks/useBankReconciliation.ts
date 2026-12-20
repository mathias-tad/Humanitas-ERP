import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

/** Bank reconciliation (featureslist §6): /accounting/bank/*. Amounts are strings with 2 decimals. */

export interface BankJournal {
  id: string;
  code: string;
  name: string;
  journal_type: 'bank' | 'cash';
  account_id: string;
  account_code: string | null;
  account_name: string | null;
  book_balance: string;
  last_statement_balance: string | null;
  last_statement_date: string | null;
  lines_to_reconcile: number;
}

export interface BankStatementSummary {
  id: string;
  name: string;
  date: string;
  balance_start: string;
  balance_end: string;
  state: 'open' | 'confirmed';
  journal_id: string;
  journal_code: string;
  journal_name: string;
  line_count: number;
  reconciled_count: number;
  lines_total: string;
  difference: string;
}

export interface BankStatementLine {
  id: string;
  date: string;
  label: string;
  ref: string | null;
  partner_name: string | null;
  partner_id: string | null;
  partner_display: string | null;
  amount: string;
  matched: string;
  match_count: number;
  reconciled: boolean;
  needs_review: boolean;
  write_off_entry_id: string | null;
}

export interface BankStatement extends Omit<BankStatementSummary, 'line_count' | 'reconciled_count'> {
  notes: string | null;
  account_id: string;
  lines: BankStatementLine[];
  computed_end: string;
  reconciled_count: number;
  problem: string | null;
}

export interface BankCandidate {
  id: string;
  date: string;
  amount: string;
  entry_name: string;
  entry_id: string;
  ref: string | null;
  label: string | null;
  partner_name: string | null;
  score: number;
  exact: boolean;
}

export interface BankReport {
  journal: { id: string; code: string; name: string; account_code: string | null; account_name: string | null };
  as_of: string;
  book_balance: string;
  bank_balance: string | null;
  statement: { id: string; name: string; date: string; state: string; balance_end: string } | null;
  outstanding: (BankCandidate & { entry_name: string })[];
  outstanding_total: string;
  unmatched_lines: { id: string; date: string; label: string; ref: string | null; amount: string; statement_id: string; statement_name: string }[];
  unmatched_total: string;
  adjusted_book_balance: string;
  unexplained: string | null;
}

export interface ImportResult {
  added: number;
  duplicates: number;
  errors: { row: number; message: string }[];
  statement: BankStatement;
}

const KEY = ['accounting', 'bank'];

function useInvalidateBank() {
  const qc = useQueryClient();
  // Matches and write-offs change the ledger too.
  return () => qc.invalidateQueries({ queryKey: ['accounting'] });
}

export function useBankJournals() {
  return useQuery({ queryKey: [...KEY, 'journals', ...scopeKey()], queryFn: () => api.get<BankJournal[]>('/accounting/bank/journals') });
}

export function useBankStatements(params: { journal_id?: string; state?: string }) {
  return useQuery({
    queryKey: [...KEY, 'statements', ...scopeKey(), params],
    queryFn: () => api.get<BankStatementSummary[]>(`/accounting/bank/statements${toQueryString(params)}`),
  });
}

export function useBankStatement(id: string | undefined) {
  return useQuery({
    queryKey: [...KEY, 'statement', id, ...scopeKey()],
    queryFn: () => api.get<BankStatement>(`/accounting/bank/statements/${id}`),
    enabled: !!id,
  });
}

export function useBankCandidates(lineId: string | null, q: string) {
  return useQuery({
    queryKey: [...KEY, 'candidates', lineId, q, ...scopeKey()],
    queryFn: () => api.get<{ candidates: BankCandidate[] }>(`/accounting/bank/lines/${lineId}/candidates${toQueryString({ q: q || undefined })}`),
    enabled: !!lineId,
  });
}

export function useBankReport(journalId: string | null, asOf: string) {
  return useQuery({
    queryKey: [...KEY, 'report', journalId, asOf, ...scopeKey()],
    queryFn: () => api.get<BankReport>(`/accounting/bank/journals/${journalId}/report${toQueryString({ as_of: asOf })}`),
    enabled: !!journalId && /^\d{4}-\d{2}-\d{2}$/.test(asOf),
  });
}

export function useCreateBankStatement() {
  const invalidate = useInvalidateBank();
  return useMutation({
    mutationFn: (body: { journal_id: string; date?: string; name?: string; balance_start?: number; balance_end?: number }) =>
      api.post<BankStatement>('/accounting/bank/statements', body),
    onSuccess: invalidate,
  });
}

export function useBankStatementActions(statementId: string) {
  const onSuccess = useInvalidateBank();
  const base = `/accounting/bank/statements/${statementId}`;
  const update = useMutation({ onSuccess, mutationFn: (b: { name?: string; date?: string; balance_start?: number; balance_end?: number }) => api.patch<BankStatement>(base, b) });
  const remove = useMutation({ onSuccess, mutationFn: () => api.delete<{ deleted: boolean }>(base) });
  const addLine = useMutation({ onSuccess, mutationFn: (b: { date: string; label: string; ref?: string; partner_name?: string; amount: number }) => api.post<BankStatement>(`${base}/lines`, b) });
  const importCsv = useMutation({ onSuccess, mutationFn: (b: { csv: string }) => api.post<ImportResult>(`${base}/import`, b) });
  const auto = useMutation({ onSuccess, mutationFn: () => api.post<{ matched: number; statement: BankStatement }>(`${base}/auto-reconcile`, {}) });
  const confirm = useMutation({ onSuccess, mutationFn: () => api.post<BankStatement>(`${base}/confirm`, {}) });
  const reopen = useMutation({ onSuccess, mutationFn: () => api.post<BankStatement>(`${base}/reopen`, {}) });
  const reconcile = useMutation({
    onSuccess,
    mutationFn: (b: { lineId: string; item_ids: string[]; write_off_account_id?: string; write_off_label?: string }) =>
      api.post<BankStatement>(`/accounting/bank/lines/${b.lineId}/reconcile`, { item_ids: b.item_ids, write_off_account_id: b.write_off_account_id, write_off_label: b.write_off_label }),
  });
  const unreconcile = useMutation({ onSuccess, mutationFn: (lineId: string) => api.post<BankStatement>(`/accounting/bank/lines/${lineId}/unreconcile`, {}) });
  const deleteLine = useMutation({ onSuccess, mutationFn: (lineId: string) => api.delete<BankStatement>(`/accounting/bank/lines/${lineId}`) });
  return { update, remove, addLine, importCsv, auto, confirm, reopen, reconcile, unreconcile, deleteLine };
}

/** Cents of a money string or number (no floating-point drift in sums). */
export const toCents = (v: string | number | null | undefined) => Math.round(Number(v ?? 0) * 100);

/** What the chosen items leave of a line, in cents (0 = the match is complete). */
export function remainderCents(lineAmount: string | number, chosen: { amount: string | number }[]): number {
  return toCents(lineAmount) - chosen.reduce((s, c) => s + toCents(c.amount), 0);
}
