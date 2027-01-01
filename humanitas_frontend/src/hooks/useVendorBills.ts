import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types (mirror /invoicing/bills, featureslist §3 and §5) ──────────────────────────────
export type BillState = 'draft' | 'posted' | 'cancel';
export type BillPaymentState = 'not_paid' | 'partial' | 'paid';
export type MatchState = 'no_order' | 'matched' | 'exception';

export const BILL_STATE_LABELS: Record<BillState, string> = { draft: 'Draft', posted: 'Posted', cancel: 'Cancelled' };
export const BILL_PAYMENT_LABELS: Record<BillPaymentState, string> = { not_paid: 'Not paid', partial: 'Partially paid', paid: 'Paid' };
export const MATCH_LABELS: Record<MatchState, string> = { no_order: 'No purchase order', matched: 'Matches the order', exception: 'Differences accepted' };
export const BILL_TAX_CODES = ['VAT15', 'VAT0', 'VATEX', 'TOT2', 'TOT10'] as const;
export const BILL_TAX_LABELS: Record<string, string> = { VAT15: 'VAT 15%', VAT0: 'VAT 0%', VATEX: 'VAT exempt', TOT2: 'Turnover tax 2%', TOT10: 'Turnover tax 10%' };
const BILL_TAX_RATES: Record<string, number> = { VAT15: 15, VAT0: 0, VATEX: 0, TOT2: 2, TOT10: 10 };
export const BILL_PAYMENT_MODES = ['Local Bank Transfer', 'CASH', 'CHEQUE', 'CPO', 'Telebirr', 'M-Pesa', 'SWIFT', 'Wire Transfer', 'Letter of Credit'] as const;

export type BillDocumentType = 'BILL' | 'CRE' | 'DEB';
export const BILL_DOCUMENT_LABELS: Record<BillDocumentType, string> = { BILL: 'Bill', CRE: 'Credit Note', DEB: 'Debit Note' };

export interface BillRow {
  id: string;
  name: string | null;
  state: BillState;
  payment_state: BillPaymentState;
  document_type?: BillDocumentType;
  reversed_bill_id?: string | null;
  reason?: string | null;
  vendor_id: string;
  vendor_name: string;
  vendor_reference: string | null;
  bill_date: string;
  due_date: string | null;
  origin: string | null;
  source_model: string | null;
  source_id: string | null;
  currency: string;
  exchange_rate: string;
  amount_untaxed: string | number;
  amount_tax: string | number;
  amount_total: string | number;
  amount_due: string | number;
  amount_residual: string | number;
  match_state: MatchState;
  days_overdue: number;
}

export interface BillLine {
  id?: string;
  display_type?: 'section' | 'note' | null;
  product_id?: string | null;
  product_name?: string | null;
  name: string;
  quantity: string | number;
  unit_price: string | number;
  discount_percent: string | number;
  tax_code: string | null;
  pre_tax_value?: string | number;
  tax_amount?: string | number;
  total?: string | number;
  source_line_id?: string | null;
}

export interface BillPayment {
  id: string;
  name: string;
  state: 'posted' | 'cancel';
  payment_date: string;
  amount: string | number;
  payment_mode: string;
  reference: string | null;
  bank_name: string | null;
  memo: string | null;
  cancel_reason: string | null;
}

export interface WithholdingRate {
  id: string;
  code: string;
  name: string;
  rate: number;
  goods_threshold: number;
  services_threshold: number;
  mor_type: string | null;
}

export interface BillDetail extends BillRow {
  vendor_tin: string | null;
  /** The IRN of the supplier's invoice at MoR, kept once a withholding certificate used it. */
  vendor_invoice_irn?: string | null;
  vendor_vat_number: string | null;
  payment_terms_days: number;
  amount_withholding: string | number;
  withholding_rate_id: string | null;
  withholding_rate: WithholdingRate | null;
  amount_paid: string | number;
  match_note: string | null;
  notes: string | null;
  cancel_reason: string | null;
  document_type: BillDocumentType;
  reversed_bill_id: string | null;
  reversed_bill_name: string | null;
  reason: string | null;
  document_label: string;
  linked_notes: { id: string; name: string; document_type: BillDocumentType; state: BillState; amount_total: string | number }[];
  lines: BillLine[];
  payments: BillPayment[];
  state_label: string;
  payment_state_label: string;
  match_label: string;
}

export interface BillCounts { drafts: number; to_pay: number; overdue: number; exceptions: number; payable: string | number; overdue_amount: string | number }

export type BillTab = 'to_pay' | 'overdue' | 'drafts' | 'exception' | 'all';
export interface BillFilters { tab: BillTab; search?: string; vendor_id?: string }

export interface BillInput {
  vendor_id?: string;
  vendor_reference?: string;
  bill_date?: string;
  payment_terms_days?: number;
  due_date?: string;
  amount_withholding?: number;
  withholding_rate_id?: string | null;
  notes?: string;
  lines?: {
    id?: string; display_type?: 'section' | 'note'; product_id?: string; name?: string; quantity?: number; unit_price?: number;
    discount_percent?: number; tax_code?: string; source_line_id?: string;
  }[];
}

// ── Pure helpers (the same figures as the API) ─────────────────────────────────────────

const r2 = (v: number) => Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
const num = (v: unknown) => Number(v ?? 0) || 0;

export function billLineAmounts(quantity: unknown, unitPrice: unknown, discount: unknown, taxCode: string | null | undefined) {
  const preTax = r2(num(quantity) * num(unitPrice) * (1 - num(discount) / 100));
  const tax = r2((preTax * (BILL_TAX_RATES[String(taxCode ?? 'VATEX')] ?? 0)) / 100);
  return { pre_tax_value: preTax, tax_amount: tax, total: r2(preTax + tax) };
}

export function billFormTotals(lines: Pick<BillLine, 'display_type' | 'quantity' | 'unit_price' | 'discount_percent' | 'tax_code'>[], withholding: unknown = 0) {
  let untaxed = 0;
  let tax = 0;
  for (const l of lines) {
    if (l.display_type) continue;
    const a = billLineAmounts(l.quantity, l.unit_price, l.discount_percent, l.tax_code);
    untaxed += a.pre_tax_value;
    tax += a.tax_amount;
  }
  const total = r2(untaxed + tax);
  return { untaxed: r2(untaxed), tax: r2(tax), total, due: r2(Math.max(0, total - num(withholding))) };
}

/** VAT 15% from a VAT-registered vendor, else turnover tax 2% on goods and 10% on services. */
export function defaultBillTax(vendorVat: string | null | undefined, productType: string | null | undefined): string {
  if (String(vendorVat ?? '').trim()) return 'VAT15';
  return productType === 'service' ? 'TOT10' : 'TOT2';
}

export const billTitle = (b: Pick<BillRow, 'name'>) => b.name ?? 'Draft bill';

/** What the bill's buttons are for its state and the person's permissions. */
export function billActions(
  b: Pick<BillDetail, 'state' | 'amount_paid' | 'payment_state' | 'name'> & { document_type?: string | null },
  can: (p: string) => boolean,
): string[] {
  const note = b.document_type === 'CRE' || b.document_type === 'DEB';
  const out: string[] = [];
  if (b.state === 'draft') {
    if (can('post_vendor_bills')) out.push('post');
    if (can('cancel_vendor_bills')) out.push('cancel');
    if (!b.name && can('delete_vendor_bills')) out.push('delete');
  }
  if (b.state === 'posted') {
    // A credit note is money owed to us, never a payment to make; notes get no notes of their own.
    if (b.document_type !== 'CRE' && b.payment_state !== 'paid' && can('register_bill_payments')) out.push('pay');
    if (!note && can('create_vendor_credit_notes')) out.push('credit_note');
    if (!note && can('create_vendor_debit_notes')) out.push('debit_note');
    if (b.document_type !== 'CRE' && num(b.amount_paid) === 0 && can('reset_vendor_bills')) out.push('draft');
    if (num(b.amount_paid) === 0 && can('cancel_vendor_bills')) out.push('cancel');
  }
  if (b.state === 'cancel' && can('edit_vendor_bills')) out.push('set_draft');
  return out;
}

function tabQuery(f: BillFilters): Record<string, string | undefined> {
  return {
    search: f.search || undefined,
    vendor_id: f.vendor_id,
    ...(f.tab === 'to_pay' ? { filter: 'to_pay' } : f.tab === 'overdue' ? { filter: 'overdue' } : f.tab === 'exception' ? { filter: 'exception' }
      : f.tab === 'drafts' ? { state: 'draft' } : {}),
  };
}

// ── Queries ────────────────────────────────────────────────────────────────────────────

const keys = {
  all: ['vendor-bills'] as const,
  list: (f: BillFilters) => ['vendor-bills', 'list', ...scopeKey(), f] as const,
  one: (id: string) => ['vendor-bills', 'one', ...scopeKey(), id] as const,
};

export function useInfiniteBills(filters: BillFilters) {
  return useInfiniteList<BillRow>(keys.list(filters), (page, limit) => api.get(`/invoicing/bills${toQueryString({ ...tabQuery(filters), page, limit })}`));
}

export function useBillCounts() {
  return useQuery({
    queryKey: ['vendor-bills', 'counts', ...scopeKey()],
    queryFn: () => api.get<{ counts: BillCounts }>(`/invoicing/bills${toQueryString({ page: 1, limit: 1 })}`).then((r) => r.counts),
  });
}

export function useBill(id: string | undefined) {
  return useQuery({ queryKey: keys.one(id ?? ''), queryFn: () => api.get<BillDetail>(`/invoicing/bills/${id}`), enabled: !!id });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: keys.all }), qc.invalidateQueries({ queryKey: ['purchasing'] })]);
}

export function useSaveBill() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: BillInput }) =>
      id ? api.patch<BillDetail>(`/invoicing/bills/${id}`, input) : api.post<BillDetail>('/invoicing/bills', input),
    onSuccess: invalidate,
  });
}

/** post (body { accept_differences }), draft, cancel, set-draft. */
export function useBillAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'post' | 'draft' | 'cancel' | 'set-draft'; body?: Record<string, unknown> }) =>
      api.post<BillDetail>(`/invoicing/bills/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

export function useDeleteBill() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/invoicing/bills/${id}`), onSuccess: invalidate });
}

export function useRegisterBillPayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: { amount: number; payment_date?: string; payment_mode?: string; reference?: string; bank_name?: string; memo?: string } }) =>
      api.post<BillDetail>(`/invoicing/bills/${id}/payments`, input),
    onSuccess: invalidate,
  });
}

export function useCancelBillPayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => api.post<BillDetail>(`/invoicing/bill-payments/${id}/cancel`, { reason }),
    onSuccess: invalidate,
  });
}

export function useWithholdingRates(enabled = true) {
  return useQuery({
    queryKey: ['withholding-rates', ...scopeKey()],
    queryFn: () => api.get<WithholdingRate[] | { data: WithholdingRate[] }>('/invoicing/withholding-certificates/rates').then((r): WithholdingRate[] => (Array.isArray(r) ? r : r.data ?? [])),
    enabled,
  });
}

export function useCreateVendorCreditNote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ billId, reason }: { billId: string; reason: string }) =>
      api.post<BillDetail>(`/invoicing/bills/${billId}/credit-note`, { reason }),
    onSuccess: invalidate,
  });
}

export function useCreateVendorDebitNote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ billId, reason, copy_lines }: { billId: string; reason: string; copy_lines?: boolean }) =>
      api.post<BillDetail>(`/invoicing/bills/${billId}/debit-note`, { reason, copy_lines }),
    onSuccess: invalidate,
  });
}

export async function downloadBillsCsv(filters: BillFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/invoicing/bills/export.csv${toQueryString(tabQuery(filters))}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vendor-bills.csv';
  a.click();
  URL.revokeObjectURL(url);
}
