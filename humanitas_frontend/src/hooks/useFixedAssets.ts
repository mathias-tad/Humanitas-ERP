import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

/** Fixed assets (featureslist §6): /accounting/assets/*. Amounts are numbers with 2 decimals. */

export type AssetMethod = 'linear' | 'degressive';
export type AssetState = 'draft' | 'running' | 'closed' | 'disposed' | 'cancelled';

export interface AssetCategory {
  id: string;
  name: string;
  method: AssetMethod;
  rate: string | null;
  life_months: number | null;
  asset_account_id: string;
  depreciation_account_id: string;
  expense_account_id: string;
  journal_id: string | null;
  journal_code: string | null;
  preset: string | null;
  is_active: boolean;
  asset_account_code: string;
  asset_account_name: string;
  depreciation_account_code: string;
  depreciation_account_name: string;
  expense_account_code: string;
  expense_account_name: string;
  asset_count: number;
}

export interface Asset {
  id: string;
  code: string;
  name: string;
  category_id: string;
  category_name: string;
  state: AssetState;
  acquisition_date: string;
  depreciation_start: string;
  cost: number;
  salvage_value: number;
  opening_depreciation: number;
  posted_depreciation: number;
  accumulated: number;
  book_value: number;
  method: AssetMethod;
  rate: number | null;
  life_months: number | null;
  quantity: number;
  serial_number: string | null;
  location: string | null;
  custodian_name: string | null;
  warranty_until: string | null;
  partner_name: string | null;
  vendor_bill_id: string | null;
  bill_name: string | null;
  counterpart_account_id: string | null;
  acquisition_entry_id: string | null;
  disposal_date: string | null;
  disposal_type: 'sale' | 'scrap' | null;
  sale_amount: number | null;
  disposal_entry_id: string | null;
  next_depreciation: string | null;
  notes: string | null;
}

export interface AssetLine {
  id: string;
  sequence: number;
  date: string;
  amount: number;
  cumulative: number;
  book_value: number;
  state: 'planned' | 'posted';
  entry_id: string | null;
  entry_name: string | null;
  entry_reversed: boolean;
}

export interface AssetDetail extends Asset {
  lines: AssetLine[];
  entries: { id: string; name: string; date: string; source_model: string; reversed: boolean }[];
  needs_review: boolean;
}

export interface AssetList {
  data: Asset[];
  meta: { total: number; page: number; limit: number; pages: number };
  totals: { cost: number; accumulated: number; book_value: number; drafts: number; due_lines: number };
}

export interface AssetBillLine {
  id: string;
  name: string;
  quantity: number;
  cost: number;
  bill_id: string;
  bill_name: string;
  bill_date: string;
  vendor_name: string | null;
  product_name: string | null;
}

export interface AssetReportRow {
  category_id: string;
  category_name: string;
  count: number;
  cost_open: number; additions: number; cost_disposed: number; cost_close: number;
  dep_open: number; dep_period: number; dep_disposed: number; dep_close: number;
  book_open: number; book_close: number;
}

export interface AssetReport {
  from: string;
  to: string;
  categories: AssetReportRow[];
  total: AssetReportRow;
  forecast: { month: string; category_name: string; amount: number }[];
  disposals: { id: string; code: string; name: string; category_name: string; date: string; type: 'sale' | 'scrap'; cost: string; accumulated: string; book_value: string; sale_amount: number | null; gain: number }[];
  ledger_check: {
    accounts: { id: string; code: string; name: string; balance: number }[];
    register_cost: number; ledger_cost: number; register_depreciation: number; ledger_depreciation: number;
    cost_difference: number; depreciation_difference: number;
  };
}

export interface AssetInput {
  name: string;
  category_id: string;
  acquisition_date: string;
  depreciation_start?: string | null;
  cost: number;
  salvage_value?: number | null;
  opening_depreciation?: number | null;
  method?: AssetMethod | null;
  rate?: number | null;
  life_months?: number | null;
  quantity?: number | null;
  serial_number?: string | null;
  location?: string | null;
  custodian_name?: string | null;
  warranty_until?: string | null;
  counterpart_account_id?: string | null;
  notes?: string | null;
}

export interface CategoryInput {
  name: string;
  method: AssetMethod;
  rate?: number | null;
  life_months?: number | null;
  asset_account_id: string;
  depreciation_account_id: string;
  expense_account_id: string;
  is_active?: boolean;
}

const KEY = ['accounting', 'assets'];

function useInvalidate() {
  const qc = useQueryClient();
  // Assets post to the ledger: every accounting view may change.
  return () => qc.invalidateQueries({ queryKey: ['accounting'] });
}

export function useAssetCategories() {
  return useQuery({ queryKey: [...KEY, 'categories', ...scopeKey()], queryFn: () => api.get<AssetCategory[]>('/accounting/assets/categories') });
}

export function useAssets(params: { state?: string; category_id?: string; q?: string; page?: number }) {
  return useQuery({
    queryKey: [...KEY, 'list', ...scopeKey(), params],
    queryFn: () => api.get<AssetList>(`/accounting/assets${toQueryString(params)}`),
  });
}

export function useAsset(id: string | undefined) {
  return useQuery({
    queryKey: [...KEY, 'one', id, ...scopeKey()],
    queryFn: () => api.get<AssetDetail>(`/accounting/assets/${id}`),
    enabled: !!id && id !== 'new',
  });
}

export function useAssetBillLines(q: string, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, 'bill-lines', q, ...scopeKey()],
    queryFn: () => api.get<AssetBillLine[]>(`/accounting/assets/bill-lines${toQueryString({ q: q || undefined })}`),
    enabled,
  });
}

export function useAssetReport(params: { from: string; to: string }, enabled = true) {
  return useQuery({
    queryKey: [...KEY, 'report', params, ...scopeKey()],
    queryFn: () => api.get<AssetReport>(`/accounting/assets/report${toQueryString(params)}`),
    enabled: enabled && /^\d{4}-\d{2}-\d{2}$/.test(params.from) && /^\d{4}-\d{2}-\d{2}$/.test(params.to),
  });
}

export function useAssetMutations() {
  const onSuccess = useInvalidate();
  const create = useMutation({ onSuccess, mutationFn: (b: AssetInput) => api.post<AssetDetail>('/accounting/assets', b) });
  const fromBillLine = useMutation({
    onSuccess,
    mutationFn: (b: { bill_line_id: string; category_id: string; name?: string; salvage_value?: number }) => api.post<AssetDetail>('/accounting/assets/from-bill-line', b),
  });
  const update = useMutation({ onSuccess, mutationFn: (b: { id: string; body: Partial<AssetInput> }) => api.patch<AssetDetail>(`/accounting/assets/${b.id}`, b.body) });
  const remove = useMutation({ onSuccess, mutationFn: (id: string) => api.delete<{ deleted: boolean }>(`/accounting/assets/${id}`) });
  const confirm = useMutation({ onSuccess, mutationFn: (id: string) => api.post<AssetDetail>(`/accounting/assets/${id}/confirm`, {}) });
  const toDraft = useMutation({ onSuccess, mutationFn: (id: string) => api.post<AssetDetail>(`/accounting/assets/${id}/draft`, {}) });
  const dispose = useMutation({
    onSuccess,
    mutationFn: (b: { id: string; date: string; type: 'sale' | 'scrap'; sale_amount?: number; proceeds_account_id?: string; notes?: string }) =>
      api.post<AssetDetail>(`/accounting/assets/${b.id}/dispose`, { date: b.date, type: b.type, sale_amount: b.sale_amount, proceeds_account_id: b.proceeds_account_id, notes: b.notes }),
  });
  const undoDisposal = useMutation({ onSuccess, mutationFn: (id: string) => api.post<AssetDetail>(`/accounting/assets/${id}/undo-disposal`, {}) });
  const postDepreciation = useMutation({
    onSuccess,
    mutationFn: (b: { up_to?: string; asset_ids?: string[] }) => api.post<{ posted: number; problems: { asset_id: string; code: string; problem: string }[] }>('/accounting/assets/depreciation', b),
  });
  const saveCategory = useMutation({
    onSuccess,
    mutationFn: (b: { id?: string; body: Partial<CategoryInput> }) =>
      b.id ? api.patch<AssetCategory>(`/accounting/assets/categories/${b.id}`, b.body) : api.post<AssetCategory>('/accounting/assets/categories', b.body),
  });
  return { create, fromBillLine, update, remove, confirm, toDraft, dispose, undoDisposal, postDepreciation, saveCategory };
}

export const ASSET_STATE_LABEL: Record<AssetState, string> = {
  draft: 'Draft', running: 'Depreciating', closed: 'Fully depreciated', disposed: 'Disposed', cancelled: 'Cancelled',
};

/** "15% a year, straight line" / "20% declining balance" / "36 months, straight line". */
export function methodLabel(a: { method: AssetMethod; rate: number | string | null; life_months: number | null }): string {
  const rate = a.rate === null || a.rate === undefined ? null : Number(a.rate);
  if (a.method === 'degressive') return `${rate}% declining balance${a.life_months ? ` over ${a.life_months} months` : ''}`;
  if (a.life_months) return `${a.life_months} months, straight line`;
  return `${rate}% a year, straight line`;
}

/** Last day of the previous month (the usual "post depreciation up to"), or today if earlier in a test. */
export function lastMonthEnd(today = new Date()): string {
  const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
  return d.toISOString().slice(0, 10);
}
