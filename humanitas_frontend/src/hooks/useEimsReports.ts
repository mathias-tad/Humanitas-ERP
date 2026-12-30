import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { download } from '@/hooks/useEimsCertificates';

/**
 * E-invoice register and the daily X/Z summary (GET /invoicing/e-invoicing/reports/register and
 * /daily). Types are taken from the API's responses: numerics in the register come as strings
 * (Postgres NUMERIC), the daily summary's are numbers; MoR days are YYYY-MM-DD in Ethiopian time.
 */
export type RegisterStatus = 'registered' | 'ready' | 'pending' | 'queued' | 'refused' | 'cancelled';
export type RegisterDocumentType = 'INV' | 'CRE' | 'DEB';

export const REGISTER_STATUS_LABELS: Record<RegisterStatus, string> = {
  registered: 'Registered', ready: 'Waiting to be sent', pending: 'Sending', queued: 'In the WORM queue', refused: 'Refused by MoR', cancelled: 'Cancelled at MoR',
};
export const REGISTER_DOCUMENT_LABELS: Record<RegisterDocumentType, string> = { INV: 'Invoice', CRE: 'Credit note', DEB: 'Debit note' };

export interface RegisterRow {
  id: string;
  name: string;
  document_type: RegisterDocumentType;
  transaction_type: string;
  customer_name: string | null;
  customer_tin: string | null;
  currency: string;
  amount_untaxed: string;
  amount_tax: string;
  amount_total: string;
  irn: string | null;
  invoice_counter: number | null;
  eims_document_number: string | null;
  eims_system_number: string | null;
  eims_document_date: string | null;
  eims_ack_date: string | null;
  posted_at: string | null;
  eims_error_code: string | null;
  eims_error_message: string | null;
  eims_cancelled_at: string | null;
  status: RegisterStatus;
  has_qr: boolean;
  mor_day: string | null;
}

export interface RegisterPage {
  data: RegisterRow[];
  meta: { page: number; limit: number; total: number };
  totals: { untaxed: number; tax: number; total: number };
}

export interface RegisterFilters {
  from?: string;
  to?: string;
  status?: RegisterStatus;
  document_type?: RegisterDocumentType;
  system_number?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface DailyDocuments {
  document_type: RegisterDocumentType;
  label: string;
  registered: number;
  untaxed: number;
  tax: number;
  total: number;
  cancelled: number;
  cancelled_total: number;
  ready: number;
  queued: number;
  refused: number;
  first_counter: number | null;
  last_counter: number | null;
}

export interface DailySystem {
  system_number: string | null;
  documents: DailyDocuments[];
  taxes: { tax_code: string; base: number; tax: number }[];
  receipts: { payment_mode: string; registered: number; collected: number; waiting: number; refused: number }[];
  totals: { registered: number; net_untaxed: number; net_tax: number; net_total: number; cancelled: number; ready: number; queued: number; refused: number; collected: number };
  first: { name: string; irn: string; counter: number | null } | null;
  last: { name: string; irn: string; counter: number | null } | null;
}

export interface DailySummary {
  date: string;
  kind: 'X' | 'Z';
  closed: boolean;
  generated_at: string;
  systems: DailySystem[];
}

/** A number from the API (NUMERIC columns come as strings). */
export const amount = (v: string | number | null | undefined) => Number(v ?? 0);

export function useEimsRegister(f: RegisterFilters) {
  return useQuery({
    queryKey: ['invoicing', 'eims-register', ...scopeKey(), f],
    queryFn: () => api.get<RegisterPage>(`/invoicing/e-invoicing/reports/register${toQueryString({ ...f })}`),
  });
}

export function useEimsDaily(date: string | undefined, systemNumber?: string) {
  return useQuery({
    queryKey: ['invoicing', 'eims-daily', ...scopeKey(), date ?? 'today', systemNumber ?? ''],
    queryFn: () => api.get<DailySummary>(`/invoicing/e-invoicing/reports/daily${toQueryString({ date, system_number: systemNumber })}`),
  });
}

/** The register as CSV or Excel with the same filters (at most 10,000 documents). */
export const downloadEimsRegister = (format: 'csv' | 'xlsx', f: RegisterFilters) => {
  const { page: _p, limit: _l, ...rest } = f;
  return download(`/invoicing/e-invoicing/reports/register/export.${format}${toQueryString({ ...rest })}`, `e-invoice-register.${format}`);
};

// ── MoR codes (E-invoicing settings -> MoR codes) ─────────────────────────────────────
export interface EimsCode { code: string; name: string; rate: number | null; sort_order: number; is_active: boolean; used_by: number }
export interface EimsCodeList { list_name: string; label: string; editable: boolean; hint: string | null; codes: EimsCode[] }

export function useEimsCodes() {
  return useQuery({
    queryKey: ['invoicing', 'eims-codes', ...scopeKey()],
    queryFn: () => api.get<EimsCodeList[]>('/invoicing/e-invoicing/codes'),
  });
}

export function useEimsCodeActions() {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: ['invoicing', 'eims-codes'] });
    // Unit and region pickers elsewhere read the same codes.
    void qc.invalidateQueries({ queryKey: ['products'] });
  };
  return {
    add: useMutation({
      mutationFn: (b: { list_name: 'unit' | 'region'; code: string; name: string }) => api.post<{ code: string }>('/invoicing/e-invoicing/codes', b),
      onSuccess: done,
    }),
    update: useMutation({
      mutationFn: ({ list, code, ...b }: { list: string; code: string; name?: string; is_active?: boolean }) =>
        api.patch(`/invoicing/e-invoicing/codes/${encodeURIComponent(list)}/${encodeURIComponent(code)}`, b),
      onSuccess: done,
    }),
  };
}

// ── MoR fields of many products (featureslist §39) ─────────────────────────────────────
export const MOR_TAX_CODES = ['VAT15', 'VAT0', 'VATEX', 'TOT2', 'TOT10'] as const;
export const MOR_TAX_LABELS: Record<string, string> = { VAT15: 'VAT 15%', VAT0: 'VAT 0%', VATEX: 'VAT exempt', TOT2: 'Turnover tax 2%', TOT10: 'Turnover tax 10%' };

export interface ProductMorBulkChange {
  ids: string[];
  tax_code?: string;
  /** null clears it. */
  harmonization_code?: string | null;
  /** null = the category's rate. */
  excise_rate?: number | null;
}
export interface ProductMorImportRow { row: number; key: string; product: string | null; changes: string[]; problems: string[] }
export interface ProductMorImportResult {
  rows: number;
  to_change: number;
  unchanged: number;
  errors: number;
  ignored_columns: string[];
  saved: boolean;
  updated?: number;
  results: ProductMorImportRow[];
}

export function useProductMorFields() {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: ['products'] });
  return {
    bulk: useMutation({ mutationFn: (b: ProductMorBulkChange) => api.patch<{ updated: number }>('/products/mor-fields/bulk', b), onSuccess: done }),
    importCsv: useMutation({
      mutationFn: (b: { csv: string; dry_run: boolean }) => api.post<ProductMorImportResult>('/products/mor-fields/import', b),
      onSuccess: (r) => { if (r.saved) done(); },
    }),
  };
}

// ── MoR source systems per branch or POS terminal (featureslist §39) ────────────────────
export type EimsSystemType = 'ERP' | 'POS' | 'SPOS' | 'CRM';
export interface EimsSourceSystem {
  id: string;
  name: string;
  system_type: EimsSystemType;
  system_number: string;
  branch_id: string | null;
  branch_name: string | null;
  pos_config_id: string | null;
  pos_config_name: string | null;
  is_active: boolean;
  invoice_counter: number;
  receipt_counter: number;
  last_irn: string | null;
  last_used_at: string | null;
  created_at: string;
}
export interface EimsSystemsList {
  branches: { id: string; name: string }[];
  terminals: { id: string; name: string; branch_id: string | null }[];
  main: { system_number: string; system_type: string; invoice_counter: number; receipt_counter: number; last_irn: string | null; last_used_at: string | null } | null;
  systems: EimsSourceSystem[];
}
export interface EimsSystemInput {
  name?: string;
  system_type?: EimsSystemType;
  system_number?: string;
  branch_id?: string | null;
  pos_config_id?: string | null;
  is_active?: boolean;
}

export function useEimsSystems() {
  return useQuery({
    queryKey: ['invoicing', 'eims-systems', ...scopeKey()],
    queryFn: () => api.get<EimsSystemsList>('/invoicing/e-invoicing/systems'),
  });
}

export function useEimsSystemActions() {
  const qc = useQueryClient();
  const done = () => void qc.invalidateQueries({ queryKey: ['invoicing', 'eims-systems'] });
  return {
    add: useMutation({ mutationFn: (b: EimsSystemInput) => api.post<EimsSourceSystem>('/invoicing/e-invoicing/systems', b), onSuccess: done }),
    update: useMutation({
      mutationFn: ({ id, ...b }: EimsSystemInput & { id: string }) => api.patch<EimsSourceSystem>(`/invoicing/e-invoicing/systems/${id}`, b),
      onSuccess: done,
    }),
    test: useMutation({ mutationFn: (id: string) => api.post<{ ok: boolean; message: string }>(`/invoicing/e-invoicing/systems/${id}/test`, {}) }),
  };
}

// ── E-invoicing per branch (featureslist §39) ─────────────────────────────────────────────
export const EIMS_BRANCH_FIELDS = [
  'seller_sub_tin', 'seller_trade_name', 'seller_region', 'seller_city', 'seller_zone', 'seller_subcity', 'seller_wereda',
  'seller_kebele', 'seller_house_number', 'seller_locality', 'seller_phone', 'seller_email', 'tax_center',
] as const;
export type EimsBranchField = (typeof EIMS_BRANCH_FIELDS)[number];
export type EimsBranchValues = Record<EimsBranchField, string | null> & { auto_send_pos: boolean | null };
export interface EimsBranchRow {
  branch_id: string;
  branch_name: string;
  own: EimsBranchValues | null;
  effective: EimsBranchValues | null;
  updated_at: string | null;
}
export interface EimsBranchesList {
  company: (EimsBranchValues & { seller_tin: string | null; seller_legal_name: string | null }) | null;
  branches: EimsBranchRow[];
}

export function useEimsBranches() {
  return useQuery({
    queryKey: ['invoicing', 'eims-branches', ...scopeKey()],
    queryFn: () => api.get<EimsBranchesList>('/invoicing/e-invoicing/branches'),
  });
}

export function useEimsBranchActions() {
  const qc = useQueryClient();
  const done = (data: EimsBranchesList) => qc.setQueryData(['invoicing', 'eims-branches', ...scopeKey()], data);
  return {
    save: useMutation({
      mutationFn: ({ branchId, ...b }: Partial<EimsBranchValues> & { branchId: string }) => api.put<EimsBranchesList>(`/invoicing/e-invoicing/branches/${branchId}`, b),
      onSuccess: done,
    }),
    clear: useMutation({ mutationFn: (branchId: string) => api.delete<EimsBranchesList>(`/invoicing/e-invoicing/branches/${branchId}`), onSuccess: done }),
  };
}
