import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types (mirror /accounting, featureslist §6) ───────────────────────────────────────

export const ACCOUNT_TYPES = [
  'asset_cash', 'asset_receivable', 'asset_current', 'asset_prepayments', 'asset_non_current', 'asset_fixed',
  'liability_payable', 'liability_credit_card', 'liability_current', 'liability_non_current',
  'equity', 'equity_unaffected', 'income', 'income_other', 'expense', 'expense_direct_cost',
  'expense_depreciation', 'off_balance',
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  asset_cash: 'Bank and cash',
  asset_receivable: 'Receivable',
  asset_current: 'Current assets',
  asset_prepayments: 'Prepayments',
  asset_non_current: 'Non-current assets',
  asset_fixed: 'Fixed assets',
  liability_payable: 'Payable',
  liability_credit_card: 'Credit card',
  liability_current: 'Current liabilities',
  liability_non_current: 'Non-current liabilities',
  equity: 'Equity',
  equity_unaffected: 'Current year earnings',
  income: 'Income',
  income_other: 'Other income',
  expense: 'Expenses',
  expense_direct_cost: 'Cost of revenue',
  expense_depreciation: 'Depreciation',
  off_balance: 'Off-balance sheet',
};

export const JOURNAL_TYPES = ['sale', 'purchase', 'cash', 'bank', 'general'] as const;
export type JournalType = (typeof JOURNAL_TYPES)[number];

export const JOURNAL_TYPE_LABELS: Record<JournalType, string> = {
  sale: 'Sales',
  purchase: 'Purchases',
  cash: 'Cash',
  bank: 'Bank',
  general: 'Miscellaneous',
};

export const DEFAULT_ACCOUNT_LABELS: Record<string, string> = {
  receivable: 'Accounts Receivable',
  payable: 'Accounts Payable',
  income: 'Sales Income',
  expense: 'Purchases / Expense',
  vat_output: 'Output VAT Payable',
  vat_input: 'Input VAT Receivable',
  tot_payable: 'Turnover Tax (TOT) Payable',
  excise_payable: 'Excise Tax Payable',
  vat_withheld_receivable: 'B2G VAT Withholding Receivable',
  withholding_payable: 'Withholding Tax Payable',
  cash: 'Cash on Hand',
  bank: 'Bank Account',
  mobile_money: 'Mobile Money (Telebirr / M-Pesa)',
  store_credit: 'Customer Store Credit Liability',
  customer_credit: 'Customer Advances and Store Credit',
  income_tax_withheld_receivable: 'Income Tax Withheld by Customers',
  suspense: 'Suspense',
  retained_earnings: 'Retained Earnings',
  current_year_earnings: 'Current Year Earnings',
  stock_valuation: 'Inventory (stock valuation)',
  stock_input: 'Goods Received Not Yet Billed',
  cogs: 'Cost of Goods Sold',
  stock_adjustment: 'Inventory Adjustments and Scrap',
  price_difference: 'Purchase Price Differences',
};

export interface AccountingDefaultItem {
  key: string;
  account_id: string;
  code: string;
  name: string;
}

export interface AccountingSettings {
  configured: boolean;
  company_id: string | null;
  start_date?: string;
  lock_date?: string | null;
  fiscal_year_end_month?: number;
  fiscal_year_end_day?: number;
  auto_post?: boolean;
  inventory_valuation?: 'manual' | 'perpetual';
  inventory_valuation_start?: string | null;
  pos_daily_summary?: boolean;
  chart_company_id?: string | null;
  defaults?: AccountingDefaultItem[];
}

export interface AccountRow {
  id: string;
  code: string;
  name: string;
  account_type: AccountType;
  account_type_label: string;
  reconcile: boolean;
  is_active: boolean;
  note?: string | null;
  company_id?: string | null;
  parent_id?: string | null;
  debit: string;
  credit: string;
}

export interface JournalRow {
  id: string;
  code: string;
  name: string;
  journal_type: JournalType;
  default_account_id: string | null;
  default_account_code: string | null;
  default_account_name: string | null;
  is_active: boolean;
  company_id?: string | null;
}

export interface JournalEntryRow {
  id: string;
  name: string | null;
  journal_id: string;
  journal_code: string;
  journal_name: string;
  entry_date: string;
  state: 'draft' | 'posted';
  ref: string | null;
  partner_id: string | null;
  partner_name: string | null;
  source_model: string | null;
  source_id: string | null;
  reversed_entry_id: string | null;
  reversed_by_id: string | null;
  amount_total: string;
  company_id?: string | null;
  branch_id?: string | null;
}

export interface JournalEntryItem {
  id: string;
  sequence: number;
  account_id: string;
  account_code: string;
  account_name: string;
  partner_id: string | null;
  partner_name: string | null;
  label: string | null;
  debit: string;
  credit: string;
  currency: string | null;
  amount_currency: string | null;
}

export interface JournalEntryDetail extends JournalEntryRow {
  items: JournalEntryItem[];
}

export interface EntryLineInput {
  account_id: string;
  debit?: number;
  credit?: number;
  label?: string;
  partner_id?: string;
}

export interface EntryFilters {
  state?: 'draft' | 'posted' | '';
  journal_id?: string;
  partner_id?: string;
  account_id?: string;
  from?: string;
  to?: string;
  source_model?: string;
  source_id?: string;
  q?: string;
}

export interface TrialBalanceLine {
  account_id: string | null;
  code: string;
  name: string;
  account_type: string;
  account_type_label: string;
  opening: string;
  debit: string;
  credit: string;
  closing: string;
}

export interface TrialBalanceReport {
  from: string;
  to: string;
  fiscal_year_start: string;
  lines: TrialBalanceLine[];
  totals: { opening: string; debit: string; credit: string; closing: string };
  balanced: boolean;
}

export interface GeneralLedgerLine {
  id: string;
  entry_id: string;
  entry_name: string | null;
  entry_date: string;
  ref: string | null;
  journal_code: string;
  label: string | null;
  debit: string;
  credit: string;
  balance: string;
  partner_id: string | null;
  partner_name: string | null;
  source_model: string | null;
  source_id: string | null;
}

export interface GeneralLedgerReport {
  account: { id: string; code: string; name: string; account_type: string };
  from: string;
  to: string;
  opening: string;
  debit: string;
  credit: string;
  closing: string;
  data: GeneralLedgerLine[];
  meta: { total: number; page: number; limit: number };
}

export interface PartnerBalanceRow {
  partner_id: string | null;
  partner_name: string;
  balance: string;
}

export interface PartnerBalancesReport {
  kind: 'receivable' | 'payable';
  as_of: string;
  data: PartnerBalanceRow[];
  total: string;
}

export interface SyncStatus {
  sources: { model: string; label: string }[];
  pending: Record<string, { to_post: number; to_reverse: number }>;
}

export interface SyncRunResult {
  posted: number;
  reversed: number;
  pending: Record<string, { to_post: number; to_reverse: number }>;
  problems: { model: string; id: string; name: string | null; problem: string }[];
}

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────

export function toCents(v: string | number | null | undefined): number {
  const n = typeof v === 'string' ? Number(v) : (v ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100 + (n >= 0 ? 1e-7 : -1e-7));
}

export function fromCents(c: number): string {
  return (c / 100).toFixed(2);
}

/** Formats amounts with thousands separators and ETB (e.g. "1,234.50 ETB"). */
export function formatEtb(v: string | number | null | undefined, withCurrency = true): string {
  const n = typeof v === 'string' ? Number(v) : (v ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
  return withCurrency ? `${formatted} ETB` : formatted;
}

export function normalSide(accountType: string): 'debit' | 'credit' {
  return accountType.startsWith('asset') || accountType.startsWith('expense') || accountType === 'off_balance'
    ? 'debit'
    : 'credit';
}

/** Balance on the account's normal side: debit - credit for assets/expenses, credit - debit for others. */
export function accountNormalBalance(accountType: string, debit: string | number, credit: string | number): string {
  const d = toCents(debit);
  const c = toCents(credit);
  const bal = normalSide(accountType) === 'debit' ? d - c : c - d;
  return fromCents(bal);
}

export interface GridLineForBalance {
  account_id?: string | null;
  debit?: string | number | null;
  credit?: string | number | null;
}

export interface EntryGridBalance {
  totalDebit: string;
  totalCredit: string;
  difference: string;
  balanced: boolean;
  problem: string | null;
}

/** Live balance check for the manual journal entry grid. */
export function checkEntryGridBalance(lines: GridLineForBalance[]): EntryGridBalance {
  let debitCents = 0;
  let creditCents = 0;
  let activeLines = 0;
  let lineProblem: string | null = null;

  for (const l of lines) {
    const d = toCents(l.debit);
    const c = toCents(l.credit);
    if (d === 0 && c === 0) continue;
    activeLines += 1;
    if (!l.account_id) {
      lineProblem ??= 'Every line with an amount needs an account';
    }
    if (d < 0 || c < 0) {
      lineProblem ??= 'Debits and credits cannot be negative';
    }
    if (d > 0 && c > 0) {
      lineProblem ??= 'A line can have either a debit or a credit, not both';
    }
    debitCents += d;
    creditCents += c;
  }

  const diffCents = debitCents - creditCents;
  if (!lineProblem) {
    if (activeLines < 2) lineProblem = 'An entry needs at least two lines';
    else if (debitCents === 0) lineProblem = 'The entry has no amount';
    else if (diffCents !== 0) {
      lineProblem = `Out of balance by ${formatEtb(fromCents(Math.abs(diffCents)))}`;
    }
  }

  return {
    totalDebit: fromCents(debitCents),
    totalCredit: fromCents(creditCents),
    difference: fromCents(Math.abs(diffCents)),
    balanced: lineProblem === null,
    problem: lineProblem,
  };
}

/** Default report range: Jan 1 of current year through today. */
export function defaultReportRange(today = new Date().toISOString().slice(0, 10)): { from: string; to: string } {
  const to = today.slice(0, 10);
  return { from: `${to.slice(0, 4)}-01-01`, to };
}

export function validateReportRange(from: string, to: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return 'Dates must be YYYY-MM-DD';
  }
  if (from > to) return 'Start date cannot be after end date';
  return null;
}

/** Route to the originating Invoicing document for a journal entry or sync problem. */
export function accountingSourceLink(sourceModel: string | null | undefined, sourceId: string | null | undefined): string | null {
  if (!sourceModel || !sourceId) return null;
  if (sourceModel === 'invoice') return `/invoicing/invoices/${sourceId}`;
  if (sourceModel === 'vendor_bill') return `/invoicing/bills/${sourceId}`;
  if (sourceModel === 'invoice_payment') return `/invoicing/invoices`;
  if (sourceModel === 'vendor_bill_payment') return `/invoicing/bills`;
  return null;
}

export function accountingSourceLabel(sourceModel: string | null | undefined): string {
  switch (sourceModel) {
    case 'invoice': return 'Invoice / Credit note';
    case 'invoice_payment': return 'Customer payment';
    case 'vendor_bill': return 'Vendor bill';
    case 'vendor_bill_payment': return 'Vendor payment';
    default: return sourceModel ?? 'Source document';
  }
}


// ── Financial statements (IAS 1) ────────────────────────────────────────────────────────
export interface StatementLine { account_id: string | null; code: string; name: string; amount: string; compare?: string; key?: string }
export interface StatementSection { key: string; label: string; lines: StatementLine[]; total: string; compare_total?: string }
export interface StatementTotal { key: string; label: string; amount: string; compare?: string }
export interface ProfitLossReport {
  from: string;
  to: string;
  compare: { from: string; to: string } | null;
  sections: StatementSection[];
  totals: StatementTotal[];
  consistent: boolean;
}
export interface BalanceSheetReport {
  as_of: string;
  compare_as_of: string | null;
  fiscal_year_start: string;
  sections: StatementSection[];
  totals: StatementTotal[];
  balanced: boolean;
  difference: string;
}
export type PlComparison = 'none' | 'previous_period' | 'previous_year';

const shiftYear = (d: string, years: number) => {
  const y = Number(d.slice(0, 4)) + years;
  const md = d.slice(5);
  // 29 Feb in a year without it becomes 28 Feb.
  if (md === '02-29' && !((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0)) return `${y}-02-28`;
  return `${y}-${md}`;
};
const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** The comparison period for a profit and loss: the same number of days just before, or the same dates a year earlier. */
export function comparisonRange(range: { from: string; to: string }, mode: PlComparison): { from: string; to: string } | null {
  if (mode === 'none' || validateReportRange(range.from, range.to)) return null;
  if (mode === 'previous_year') return { from: shiftYear(range.from, -1), to: shiftYear(range.to, -1) };
  const days = Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86_400_000);
  const to = addDays(range.from, -1);
  return { from: addDays(to, -days), to };
}

/** The same date one year earlier, for the balance sheet comparison. */
export const oneYearEarlier = (d: string) => shiftYear(d, -1);

// ── Inventory valuation in the ledger (stock_account bridge) ───────────────────────────
export interface StockAccountingStatus {
  configured: boolean;
  company_id?: string | null;
  inventory_valuation?: 'manual' | 'perpetual';
  inventory_valuation_start?: string | null;
  /** Stock has been posted: the start date can no longer change. */
  start_locked?: boolean;
  sources?: { model: string; label: string }[];
  pending?: Record<string, { to_post: number; to_reverse: number }>;
  waiting_valuation?: number;
  opening?: { start: string; value: string; entry_id: string | null; entry_name: string | null; up_to_date: boolean } | null;
  check?: { ledger: string; stock: string; difference: string; matches: boolean } | null;
}
export interface StockSyncRunResult {
  posted: number;
  reversed: number;
  waiting_valuation: number;
  pending: Record<string, { to_post: number; to_reverse: number }>;
  problems: { model: string; id: string; name: string | null; problem: string }[];
}

// ── Queries & Mutations ───────────────────────────────────────────────────────────────

function useInvalidateAccounting() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['accounting'] });
}

export function useAccountingSettings(companyId?: string | null) {
  return useQuery({
    queryKey: ['accounting', 'settings', ...scopeKey(), companyId ?? ''],
    queryFn: () => api.get<AccountingSettings>(`/accounting/settings${toQueryString({ company_id: companyId || undefined })}`),
  });
}

export function useSetupAccounting() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: { company_id?: string; start_date?: string }) => api.post<AccountingSettings>('/accounting/setup', body),
    onSuccess: invalidate,
  });
}

export function useUpdateAccountingSettings() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: {
      company_id?: string;
      start_date?: string;
      lock_date?: string | null;
      fiscal_year_end_month?: number;
      fiscal_year_end_day?: number;
      auto_post?: boolean;
      inventory_valuation?: 'manual' | 'perpetual';
      inventory_valuation_start?: string;
      pos_daily_summary?: boolean;
    }) => api.patch<AccountingSettings>('/accounting/settings', body),
    onSuccess: invalidate,
  });
}

export function useUpdateAccountingDefaults() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: { company_id?: string; defaults: Record<string, string> }) =>
      api.put<AccountingSettings>('/accounting/settings/defaults', body),
    onSuccess: invalidate,
  });
}

export function useAccountingAccounts(filters: { q?: string; account_type?: string; active?: 'active' | 'archived' | 'all' } = {}) {
  return useQuery({
    queryKey: ['accounting', 'accounts', ...scopeKey(), filters],
    queryFn: () => api.get<{ data: AccountRow[]; types: Record<string, string> }>(`/accounting/accounts${toQueryString(filters)}`),
  });
}

export function useSaveAccount() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: {
      id?: string;
      body: { code?: string; name?: string; account_type?: AccountType; reconcile?: boolean; note?: string; is_active?: boolean; company_id?: string; parent_id?: string | null };
    }) => (id ? api.patch<AccountRow>(`/accounting/accounts/${id}`, body) : api.post<AccountRow>('/accounting/accounts', body)),
    onSuccess: invalidate,
  });
}

export function useAccountingJournals() {
  return useQuery({
    queryKey: ['accounting', 'journals', ...scopeKey()],
    queryFn: () => api.get<JournalRow[]>('/accounting/journals'),
  });
}

export function useSaveJournal() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: {
      id?: string;
      body: { code?: string; name?: string; journal_type?: JournalType; default_account_id?: string; is_active?: boolean; company_id?: string };
    }) => (id ? api.patch<JournalRow>(`/accounting/journals/${id}`, body) : api.post<JournalRow>('/accounting/journals', body)),
    onSuccess: invalidate,
  });
}

export function useInfiniteJournalEntries(filters: EntryFilters) {
  return useInfiniteList<JournalEntryRow>(
    ['accounting', 'entries', ...scopeKey(), filters] as const,
    (page, limit) => api.get(`/accounting/entries${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useJournalEntry(id: string | undefined) {
  return useQuery({
    queryKey: ['accounting', 'entry', ...scopeKey(), id ?? ''],
    queryFn: () => api.get<JournalEntryDetail>(`/accounting/entries/${id}`),
    enabled: !!id,
  });
}

export function useJournalEntriesBySource(sourceModel: string | undefined, sourceId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'by-source', ...scopeKey(), sourceModel ?? '', sourceId ?? ''],
    queryFn: () =>
      api.get<{ data: JournalEntryRow[] }>(`/accounting/entries${toQueryString({ source_model: sourceModel, source_id: sourceId, limit: 10 })}`),
    enabled: enabled && !!sourceModel && !!sourceId,
  });
}

export function useCreateJournalEntry() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: { journal_id: string; entry_date: string; ref?: string; partner_id?: string; lines: EntryLineInput[] }) =>
      api.post<JournalEntryDetail>('/accounting/entries', body),
    onSuccess: invalidate,
  });
}

export function useUpdateJournalEntry() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: { entry_date?: string; ref?: string; partner_id?: string; lines?: EntryLineInput[] } }) =>
      api.patch<JournalEntryDetail>(`/accounting/entries/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useDeleteJournalEntry() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/entries/${id}`),
    onSuccess: invalidate,
  });
}

export function usePostJournalEntry() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (id: string) => api.post<JournalEntryDetail>(`/accounting/entries/${id}/post`, {}),
    onSuccess: invalidate,
  });
}

export function useReverseJournalEntry() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, date, reason }: { id: string; date?: string; reason?: string }) =>
      api.post<JournalEntryDetail>(`/accounting/entries/${id}/reverse`, {
        ...(date ? { date } : {}),
        ...(reason ? { reason } : {}),
      }),
    onSuccess: invalidate,
  });
}

export function useTrialBalance(params: { from: string; to: string; hide_zero: boolean }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'trial-balance', ...scopeKey(), params],
    queryFn: () =>
      api.get<TrialBalanceReport>(
        `/accounting/reports/trial-balance${toQueryString({ from: params.from, to: params.to, hide_zero: String(params.hide_zero) })}`,
      ),
    enabled: enabled && !validateReportRange(params.from, params.to),
  });
}

export function useGeneralLedger(
  accountId: string | undefined,
  params: { from: string; to: string; partner_id?: string; page?: number; limit?: number },
  enabled = true,
) {
  return useQuery({
    queryKey: ['accounting', 'general-ledger', ...scopeKey(), accountId ?? '', params],
    queryFn: () =>
      api.get<GeneralLedgerReport>(
        `/accounting/reports/general-ledger/${accountId}${toQueryString({
          from: params.from,
          to: params.to,
          partner_id: params.partner_id || undefined,
          page: params.page ?? 1,
          limit: params.limit ?? 100,
        })}`,
      ),
    enabled: enabled && !!accountId && !validateReportRange(params.from, params.to),
  });
}

export function usePartnerBalances(params: { kind: 'receivable' | 'payable'; as_of: string }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'partner-balances', ...scopeKey(), params],
    queryFn: () => api.get<PartnerBalancesReport>(`/accounting/reports/partner-balances${toQueryString(params)}`),
    enabled: enabled && /^\d{4}-\d{2}-\d{2}$/.test(params.as_of),
  });
}

export function useProfitAndLoss(params: { from: string; to: string; compare?: { from: string; to: string } | null; hide_zero: boolean }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'profit-loss', ...scopeKey(), params],
    queryFn: () =>
      api.get<ProfitLossReport>(
        `/accounting/reports/profit-loss${toQueryString({
          from: params.from, to: params.to, compare_from: params.compare?.from, compare_to: params.compare?.to, hide_zero: String(params.hide_zero),
        })}`,
      ),
    enabled: enabled && !validateReportRange(params.from, params.to),
  });
}

export function useBalanceSheet(params: { as_of: string; compare_as_of?: string | null; hide_zero: boolean }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'balance-sheet', ...scopeKey(), params],
    queryFn: () =>
      api.get<BalanceSheetReport>(
        `/accounting/reports/balance-sheet${toQueryString({ as_of: params.as_of, compare_as_of: params.compare_as_of || undefined, hide_zero: String(params.hide_zero) })}`,
      ),
    enabled: enabled && /^\d{4}-\d{2}-\d{2}$/.test(params.as_of),
  });
}

export function useAccountingSyncStatus(enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'sync-status', ...scopeKey()],
    queryFn: () => api.get<SyncStatus>('/accounting/sync/status'),
    enabled,
  });
}

export function useRunAccountingSync() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: () => api.post<SyncRunResult>('/accounting/sync', {}),
    onSuccess: invalidate,
  });
}

export async function downloadCsv(path: string, filename: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadTrialBalanceCsv(params: { from: string; to: string }) {
  return downloadCsv(`/accounting/reports/trial-balance/export.csv${toQueryString(params)}`, 'trial-balance.csv');
}

export function downloadGeneralLedgerCsv(accountId: string, params: { from: string; to: string; partner_id?: string }) {
  return downloadCsv(`/accounting/reports/general-ledger/${accountId}/export.csv${toQueryString(params)}`, 'general-ledger.csv');
}

export function downloadProfitAndLossCsv(params: { from: string; to: string; compare?: { from: string; to: string } | null }) {
  return downloadCsv(
    `/accounting/reports/profit-loss/export.csv${toQueryString({ from: params.from, to: params.to, compare_from: params.compare?.from, compare_to: params.compare?.to })}`,
    'profit-and-loss.csv',
  );
}

export function downloadBalanceSheetCsv(params: { as_of: string; compare_as_of?: string | null }) {
  return downloadCsv(`/accounting/reports/balance-sheet/export.csv${toQueryString({ as_of: params.as_of, compare_as_of: params.compare_as_of || undefined })}`, 'balance-sheet.csv');
}

export function useStockAccountingStatus(enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'stock-status', ...scopeKey()],
    queryFn: () => api.get<StockAccountingStatus>('/accounting/stock/status'),
    enabled,
  });
}

export function useRunStockSync() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: () => api.post<StockSyncRunResult>('/accounting/stock/sync', {}),
    onSuccess: invalidate,
  });
}

export function usePostOpeningStock() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: { counterpart_account_id?: string }) =>
      api.post<{ entry_id: string | null; value: string; posted: boolean }>('/accounting/stock/opening', body),
    onSuccess: invalidate,
  });
}

// ── Fiscal Periods ──────────────────────────────────────────────────────────────────────

export interface FiscalPeriod {
  id: string; name: string; date_from: string; date_to: string;
  state: 'open' | 'closed'; company_id: string | null; created_at: string;
}

export function useFiscalPeriods(params: { state?: string; company_id?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'fiscal-periods', ...scopeKey(), params],
    queryFn: () => api.get<FiscalPeriod[]>(`/accounting/fiscal-periods${toQueryString(params)}`),
  });
}

export function useCreateFiscalPeriod() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: { name: string; date_from: string; date_to: string; company_id?: string }) =>
      api.post<FiscalPeriod>('/accounting/fiscal-periods', body),
    onSuccess: invalidate,
  });
}

export function useCloseFiscalPeriod() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (id: string) => api.post<FiscalPeriod>(`/accounting/fiscal-periods/${id}/close`, {}),
    onSuccess: invalidate,
  });
}

export function useReopenFiscalPeriod() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (id: string) => api.post<FiscalPeriod>(`/accounting/fiscal-periods/${id}/reopen`, {}),
    onSuccess: invalidate,
  });
}

// ── Recurring Entries ───────────────────────────────────────────────────────────────────

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export interface RecurringEntryLine {
  account_id: string; debit?: number; credit?: number; label?: string; partner_id?: string;
}

export interface RecurringEntry {
  id: string; name: string; journal_id: string; journal_code?: string; journal_name?: string;
  ref: string | null; partner_id: string | null; partner_name?: string | null;
  frequency: RecurringFrequency; next_date: string; end_date: string | null;
  remaining: number | null; is_active: boolean;
  lines: RecurringEntryLine[]; company_id: string | null; created_at: string;
}

export function useInfiniteRecurringEntries(filters: { active?: string; q?: string } = {}) {
  return useInfiniteList<RecurringEntry>(
    ['accounting', 'recurring', ...scopeKey(), filters] as const,
    (page, limit) => api.get(`/accounting/recurring${toQueryString({ ...filters, page, limit })}`),
  );
}

export function useRecurringEntry(id: string | undefined) {
  return useQuery({
    queryKey: ['accounting', 'recurring', ...scopeKey(), id ?? ''],
    queryFn: () => api.get<RecurringEntry>(`/accounting/recurring/${id}`),
    enabled: !!id,
  });
}

export function useCreateRecurringEntry() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: {
      name: string; journal_id: string; ref?: string; partner_id?: string;
      frequency: RecurringFrequency; next_date: string; end_date?: string;
      remaining?: number; lines: RecurringEntryLine[];
    }) => api.post<RecurringEntry>('/accounting/recurring', body),
    onSuccess: invalidate,
  });
}

export function useUpdateRecurringEntry() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: {
      id: string;
      body: Partial<{
        name: string; journal_id: string; ref: string; partner_id: string;
        frequency: RecurringFrequency; next_date: string; end_date: string | null;
        remaining: number | null; is_active: boolean; lines: RecurringEntryLine[];
      }>;
    }) => api.patch<RecurringEntry>(`/accounting/recurring/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useDeleteRecurringEntry() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/recurring/${id}`),
    onSuccess: invalidate,
  });
}

// ── Audit Log ───────────────────────────────────────────────────────────────────────────

export interface AuditLogEntry {
  id: string; action: string; entity_type: string; entity_id: string | null;
  details: Record<string, unknown> | null; user_id: string | null; user_name: string | null;
  created_at: string;
}

export function useInfiniteAuditLog(filters: { from?: string; to?: string; action?: string } = {}) {
  return useInfiniteList<AuditLogEntry>(
    ['accounting', 'audit-log', ...scopeKey(), filters] as const,
    (page, limit) => api.get(`/accounting/audit-log${toQueryString({ ...filters, page, limit })}`),
  );
}

// ── Payment Terms ───────────────────────────────────────────────────────────────────────

export interface PaymentTerm {
  id: string; name: string; due_days: number;
  discount_days: number | null; discount_percent: number | null;
  is_active: boolean; company_id: string | null;
}

export function usePaymentTerms(params: { active?: string; q?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'payment-terms', ...scopeKey(), params],
    queryFn: () => api.get<PaymentTerm[]>(`/accounting/payment-terms${toQueryString(params)}`),
  });
}

export function useCreatePaymentTerm() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: { name: string; due_days: number; discount_days?: number; discount_percent?: number; is_active?: boolean }) =>
      api.post<PaymentTerm>('/accounting/payment-terms', body),
    onSuccess: invalidate,
  });
}

export function useUpdatePaymentTerm() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: {
      id: string;
      body: Partial<{ name: string; due_days: number; discount_days: number | null; discount_percent: number | null; is_active: boolean }>;
    }) => api.patch<PaymentTerm>(`/accounting/payment-terms/${id}`, body),
    onSuccess: invalidate,
  });
}

// ── FX Revaluations ─────────────────────────────────────────────────────────────────────

export interface FxRevaluation {
  id: string; date: string; rate_date: string; entry_id: string | null;
  entry_name: string | null; total_gain_loss: string;
  details: { account_id: string; currency: string; original: string; revalued: string; difference: string }[];
  created_at: string;
}

export function useInfiniteFxRevaluations() {
  return useInfiniteList<FxRevaluation>(
    ['accounting', 'fx-revaluations', ...scopeKey()] as const,
    (page, limit) => api.get(`/accounting/fx-revaluations${toQueryString({ page, limit })}`),
  );
}

export function useCreateFxRevaluation() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: { date: string; rate_date: string }) =>
      api.post<FxRevaluation>('/accounting/fx-revaluations', body),
    onSuccess: invalidate,
  });
}

// ── Payroll Bridge ──────────────────────────────────────────────────────────────────────

export interface PayrollMapping {
  id: string; component_key: string; component_label: string;
  debit_account_id: string; credit_account_id: string; journal_code: string | null;
  is_active: boolean; company_id: string | null;
}

export function usePayrollMappings(params: { active?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'payroll-bridge', ...scopeKey(), params],
    queryFn: () => api.get<PayrollMapping[]>(`/accounting/payroll-bridge${toQueryString(params)}`),
  });
}

export function useCreatePayrollMapping() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: {
      component_key: string; component_label: string;
      debit_account_id: string; credit_account_id: string; journal_code?: string;
    }) => api.post<PayrollMapping>('/accounting/payroll-bridge', body),
    onSuccess: invalidate,
  });
}

export function useUpdatePayrollMapping() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: {
      id: string;
      body: Partial<{
        component_key: string; component_label: string;
        debit_account_id: string; credit_account_id: string; journal_code: string | null; is_active: boolean;
      }>;
    }) => api.patch<PayrollMapping>(`/accounting/payroll-bridge/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useDeletePayrollMapping() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/payroll-bridge/${id}`),
    onSuccess: invalidate,
  });
}

// ── Fleet Bridge ───────────────────────────────────────────────────────────────────────

export interface FleetMapping {
  id: string; cost_type: string; debit_account_id: string | null; credit_account_id: string | null;
  is_active: boolean; company_id: string | null;
}

export function useFleetMappings(params: { active?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'fleet-bridge', ...scopeKey(), params],
    queryFn: () => api.get<FleetMapping[]>(`/accounting/fleet-bridge${toQueryString(params)}`),
  });
}

export function useCreateFleetMapping() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: {
      cost_type: string; debit_account_id?: string; credit_account_id?: string;
    }) => api.post<FleetMapping>('/accounting/fleet-bridge', body),
    onSuccess: invalidate,
  });
}

export function useUpdateFleetMapping() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: {
      id: string;
      body: Partial<{
        cost_type: string; debit_account_id: string | null; credit_account_id: string | null; is_active: boolean;
      }>;
    }) => api.patch<FleetMapping>(`/accounting/fleet-bridge/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useDeleteFleetMapping() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/fleet-bridge/${id}`),
    onSuccess: invalidate,
  });
}

// ── Entry Attachments ──────────────────────────────────────────────────────────────────

export interface EntryAttachment {
  id: string; entry_id: string; file_name: string;
  file_size: number; mime_type: string; created_at: string; uploaded_by_name?: string | null;
}

export function useEntryAttachments(entryId: string | undefined) {
  return useQuery({
    queryKey: ['accounting', 'entry-attachments', entryId ?? ''],
    queryFn: () => api.get<EntryAttachment[]>(`/accounting/entries/${entryId}/attachments`),
    enabled: !!entryId,
  });
}

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

/** Uploads a supporting document to a journal entry (multipart; the server checks what the file really is). */
export function useAddEntryAttachment() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: async ({ entryId, file }: { entryId: string; file: File }) => {
      if (file.size > MAX_ATTACHMENT_BYTES) throw new Error(`${file.name} is larger than 5 MB`);
      const form = new FormData();
      form.append('file', file);
      const headers = { ...getAuthHeaders() } as Record<string, string>;
      delete headers['Content-Type'];
      const res = await fetch(`${API_BASE_URL}/accounting/entries/${entryId}/attachments`, { method: 'POST', credentials: 'include', headers, body: form });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Upload failed (${res.status})`);
      return (await res.json()) as EntryAttachment;
    },
    onSuccess: invalidate,
  });
}

/** Downloads an attachment through the API (the files are never served publicly). */
export async function downloadEntryAttachment(a: Pick<EntryAttachment, 'id' | 'file_name'>): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/accounting/attachments/${a.id}/file`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Download failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = a.file_name;
  link.click();
  URL.revokeObjectURL(url);
}

export function useRemoveEntryAttachment() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/attachments/${id}`),
    onSuccess: invalidate,
  });
}

// ── Financial Reports (Python calculation service) ──────────────────────────────────────

export function useEbitdaReport(params: { date_from: string; date_to: string; depreciation_account_codes?: string }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'reports', 'ebitda', ...scopeKey(), params],
    queryFn: () => api.get<Record<string, unknown>>(`/accounting/reports/financial/ebitda${toQueryString(params)}`),
    enabled: enabled && !validateReportRange(params.date_from, params.date_to),
  });
}

export function useCashFlowReport(params: { date_from: string; date_to: string }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'reports', 'cash-flow', ...scopeKey(), params],
    queryFn: () => api.get<Record<string, unknown>>(`/accounting/reports/financial/cash-flow${toQueryString(params)}`),
    enabled: enabled && !validateReportRange(params.date_from, params.date_to),
  });
}

export function useConsolidatedReport(params: { date_to: string }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'reports', 'consolidated', ...scopeKey(), params],
    queryFn: () => api.get<Record<string, unknown>>(`/accounting/reports/financial/consolidated${toQueryString(params)}`),
    enabled: enabled && /^\d{4}-\d{2}-\d{2}$/.test(params.date_to),
  });
}

export function useIntercompanyEliminations(params: { date_from: string; date_to: string }, enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'reports', 'intercompany', ...scopeKey(), params],
    queryFn: () => api.get<Record<string, unknown>>(`/accounting/reports/financial/intercompany-eliminations${toQueryString(params)}`),
    enabled: enabled && !validateReportRange(params.date_from, params.date_to),
  });
}

// ── Bank Reconciliation Rules ───────────────────────────────────────────────────────────

export interface ReconciliationRule {
  id: string; name: string; journal_id: string | null;
  match_label: string | null; match_ref: string | null; match_partner: string | null;
  match_amount_min: number | null; match_amount_max: number | null;
  account_id: string; label: string | null; is_write_off: boolean; is_active: boolean;
}

export function useReconciliationRules(params: { journal_id?: string; active?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'reconciliation-rules', ...scopeKey(), params],
    queryFn: () => api.get<ReconciliationRule[]>(`/accounting/bank/reconciliation-rules${toQueryString(params)}`),
  });
}

export function useCreateReconciliationRule() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (body: {
      name: string; journal_id?: string; match_label?: string; match_ref?: string; match_partner?: string;
      match_amount_min?: number; match_amount_max?: number; account_id: string; label?: string;
      is_write_off?: boolean;
    }) => api.post<ReconciliationRule>('/accounting/bank/reconciliation-rules', body),
    onSuccess: invalidate,
  });
}

export function useUpdateReconciliationRule() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: {
      id: string;
      body: Partial<{
        name: string; journal_id: string | null; match_label: string | null; match_ref: string | null;
        match_partner: string | null; match_amount_min: number | null; match_amount_max: number | null;
        account_id: string; label: string | null; is_write_off: boolean; is_active: boolean;
      }>;
    }) => api.patch<ReconciliationRule>(`/accounting/bank/reconciliation-rules/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useDeleteReconciliationRule() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/bank/reconciliation-rules/${id}`),
    onSuccess: invalidate,
  });
}

// ── Bank OFX / CAMT Import ──────────────────────────────────────────────────────────────

export function useImportOfx() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ statementId, body }: { statementId: string; body: { ofx: string; update_end_balance?: boolean } }) =>
      api.post<{ imported: number; skipped: number }>(`/accounting/bank/statements/${statementId}/import-ofx`, body),
    onSuccess: invalidate,
  });
}

export function useImportCamt() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ statementId, body }: { statementId: string; body: { xml: string; update_end_balance?: boolean } }) =>
      api.post<{ imported: number; skipped: number }>(`/accounting/bank/statements/${statementId}/import-camt`, body),
    onSuccess: invalidate,
  });
}

// ── Fixed Asset Enhancements ────────────────────────────────────────────────────────────

export interface AssetRevaluation {
  id: string; asset_id: string; date: string; previous_cost: string; new_cost: string;
  previous_salvage: string | null; new_salvage: string | null;
  kind: 'revaluation' | 'impairment'; reason: string | null; entry_id: string | null; created_at: string;
}

export interface MaintenanceRecord {
  id: string; asset_id: string; date: string; description: string; cost: string | null;
  vendor: string | null; kind: 'preventive' | 'corrective' | 'upgrade';
  next_date: string | null; notes: string | null; created_at: string;
}

export function useRevalueAsset() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: { date: string; new_cost: string; new_salvage?: string; kind?: 'revaluation' | 'impairment'; reason?: string } }) =>
      api.post<AssetRevaluation>(`/accounting/assets/${id}/revalue`, body),
    onSuccess: invalidate,
  });
}

export function useRecordAssetUnits() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: { units: number; date?: string } }) =>
      api.post<Record<string, unknown>>(`/accounting/assets/${id}/record-units`, body),
    onSuccess: invalidate,
  });
}

export function useAssetMaintenance(assetId: string | undefined, params: { page?: number; limit?: number } = {}) {
  return useQuery({
    queryKey: ['accounting', 'asset-maintenance', ...scopeKey(), assetId ?? '', params],
    queryFn: () => api.get<{ data: MaintenanceRecord[]; meta: { total: number } }>(
      `/accounting/assets/${assetId}/maintenance${toQueryString({ page: params.page ?? 1, limit: params.limit ?? 40 })}`,
    ),
    enabled: !!assetId,
  });
}

export function useCreateAssetMaintenance() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ assetId, body }: {
      assetId: string;
      body: { date: string; description: string; cost?: string; vendor?: string; kind: 'preventive' | 'corrective' | 'upgrade'; next_date?: string; notes?: string };
    }) => api.post<MaintenanceRecord>(`/accounting/assets/${assetId}/maintenance`, body),
    onSuccess: invalidate,
  });
}

export function useAssetRevaluations(assetId: string | undefined) {
  return useQuery({
    queryKey: ['accounting', 'asset-revaluations', ...scopeKey(), assetId ?? ''],
    queryFn: () => api.get<AssetRevaluation[]>(`/accounting/assets/${assetId}/revaluations`),
    enabled: !!assetId,
  });
}

// ── Convenience wrappers (pages use combined save pattern) ────────────────────────────────

export function useRecurringEntries(filters: { active?: string; q?: string } = {}) {
  return useQuery({
    queryKey: ['accounting', 'recurring', ...scopeKey(), filters],
    queryFn: () => api.get<RecurringEntry[]>(`/accounting/recurring${toQueryString(filters)}`),
  });
}

export function useSaveRecurringEntry() {
  const create = useCreateRecurringEntry();
  const update = useUpdateRecurringEntry();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id
        ? api.patch<RecurringEntry>(`/accounting/recurring/${id}`, body)
        : api.post<RecurringEntry>('/accounting/recurring', body),
    onSuccess: () => { create.reset(); update.reset(); },
  });
}

export function useSavePaymentTerm() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: Record<string, unknown> }) =>
      id
        ? api.patch<PaymentTerm>(`/accounting/payment-terms/${id}`, body)
        : api.post<PaymentTerm>('/accounting/payment-terms', body),
    onSuccess: invalidate,
  });
}

export function useFxRevaluations() {
  return useQuery({
    queryKey: ['accounting', 'fx-revaluations', ...scopeKey()],
    queryFn: () => api.get<FxRevaluation[]>(`/accounting/fx-revaluations`),
  });
}

export { useCreateFxRevaluation as useRunFxRevaluation };

// ── Round 5: salary bank payments, POS daily summary toggle ──────────────────

export interface SalaryPaymentRun {
  id: string; month: number; year: number; total_employees: number | null; total_net: string | number | null;
  salary_payment_status: 'paid' | 'unpaid'; salary_payment_date: string | null;
  salary_payment_bank_account_id: string | null; bank_account_code: string | null; bank_account_name: string | null;
}

/** Completed payroll runs with whether their salaries were paid from the bank. */
export function useSalaryPayments(enabled = true) {
  return useQuery({
    queryKey: ['accounting', 'salary-payments', ...scopeKey()],
    queryFn: () => api.get<SalaryPaymentRun[]>('/accounting/salary-payment'),
    enabled,
  });
}

export function useConfirmSalaryPayment() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: ({ runId, date, bank_account_id }: { runId: string; date: string; bank_account_id?: string }) =>
      api.post<{ confirmed: boolean; run_id: string; payment_date: string }>(`/accounting/salary-payment/${runId}/confirm`, { date, bank_account_id }),
    onSuccess: invalidate,
  });
}

export function useRevertSalaryPayment() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (runId: string) => api.post(`/accounting/salary-payment/${runId}/revert`),
    onSuccess: invalidate,
  });
}

export function useUpdatePosDailySummary() {
  const invalidate = useInvalidateAccounting();
  return useMutation({
    mutationFn: (pos_daily_summary: boolean) =>
      api.patch('/accounting/settings', { pos_daily_summary }),
    onSuccess: invalidate,
  });
}
