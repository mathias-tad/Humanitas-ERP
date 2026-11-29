import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types (mirror /invoicing, featureslist §4 and §39) ─────────────────────────────────
export type InvoiceState = 'draft' | 'posted' | 'cancel';
export type DocumentType = 'INV' | 'CRE' | 'DEB';
export type PaymentState = 'not_paid' | 'partial' | 'paid' | 'reversed';
export type EimsStatus = 'not_required' | 'pending' | 'queued' | 'registered' | 'failed' | 'cancelled';
export type TransactionType = 'B2C' | 'B2B' | 'B2G';

export const INVOICE_STATE_LABELS: Record<InvoiceState, string> = { draft: 'Draft', posted: 'Posted', cancel: 'Cancelled' };
export const DOCUMENT_LABELS: Record<DocumentType, string> = { INV: 'Invoice', CRE: 'Credit note', DEB: 'Debit note' };
export const PAYMENT_STATE_LABELS: Record<PaymentState, string> = { not_paid: 'Not paid', partial: 'Partially paid', paid: 'Paid', reversed: 'Reversed' };
export const EIMS_LABELS: Record<EimsStatus, string> = {
  not_required: '', pending: 'Sending to MoR', queued: 'Waiting for MoR', registered: 'Registered with MoR', failed: 'MoR refused', cancelled: 'Cancelled at MoR',
};
/** MoR payment modes (master data 'payment_mode'). */
export const PAYMENT_MODES = ['CASH', 'CHEQUE', 'CPO', 'Local Bank Transfer', 'SWIFT', 'Wire Transfer', 'Letter of Credit', 'Card'] as const;
export const PAYMENT_MODE_LABELS: Record<string, string> = {
  CASH: 'Cash', CHEQUE: 'Cheque', CPO: 'CPO', 'Local Bank Transfer': 'Bank transfer', SWIFT: 'SWIFT', 'Wire Transfer': 'Wire transfer',
  'Letter of Credit': 'Letter of credit', Card: 'Card',
};

export interface InvoiceRow {
  id: string;
  name: string | null;
  document_type: DocumentType;
  state: InvoiceState;
  payment_state: PaymentState;
  customer_id: string;
  customer_name: string;
  invoice_date: string;
  due_date: string | null;
  origin: string | null;
  source_model: string | null;
  source_id: string | null;
  currency: string;
  amount_untaxed: string;
  amount_tax: string;
  amount_total: string;
  amount_due: string;
  amount_residual: string;
  eims_status: EimsStatus;
  irn: string | null;
  totals_stale: boolean;
  salesperson_name: string | null;
  days_overdue: number;
}

export interface InvoiceLine {
  id?: string;
  display_type: 'section' | 'note' | null;
  product_id: string | null;
  product_name?: string | null;
  sku?: string | null;
  name: string;
  quantity: string | number;
  unit_price: string | number;
  discount_percent: string | number;
  tax_code: string | null;
  unit_code?: string | null;
  uom_name?: string | null;
  line_total?: string;
  discount_amount?: string;
  excise_amount?: string;
  pre_tax_value?: string;
  tax_amount?: string;
  total?: string;
  source_line_id?: string | null;
  reversed_line_id?: string | null;
}

export interface InvoicePayment {
  id: string;
  name: string;
  state: 'posted' | 'cancelled';
  payment_date: string;
  amount: string;
  currency: string;
  payment_mode: string;
  transaction_number: string | null;
  cheque_number: string | null;
  bank_name: string | null;
  collector_name: string | null;
  memo: string | null;
  balance_before: string;
  remaining_amount: string;
  coverage: 'FULL' | 'PARTIAL';
  eims_status: string;
  rrn: string | null;
  cancel_reason: string | null;
}

export interface InvoiceDetail extends InvoiceRow {
  transaction_type: TransactionType;
  customer_tin: string | null;
  customer_vat_number: string | null;
  customer_region_code: string | null;
  customer_city: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  payment_terms_days: number;
  payment_mode: string;
  payment_term: 'IMMIDIATE' | 'CREDIT';
  customer_reference: string | null;
  contract_number: string | null;
  reason: string | null;
  reversed_invoice_id: string | null;
  reversed_invoice_name: string | null;
  notes: string | null;
  terms: string | null;
  amount_total_lines: string;
  amount_discount: string;
  amount_excise: string;
  amount_vat_withheld: string;
  amount_income_withholding: string;
  amount_paid: string;
  amount_credited: string;
  posted_at: string | null;
  cancel_reason: string | null;
  related_irn: string | null;
  eims_ack_date: string | null;
  eims_error_code: string | null;
  eims_error_message: string | null;
  state_label: string;
  document_label: string;
  payment_state_label: string;
  lines: InvoiceLine[];
  payments: InvoicePayment[];
  credit_notes: { id: string; name: string | null; document_type: DocumentType; state: InvoiceState; invoice_date: string; amount_total: string; reason: string | null; irn: string | null }[];
  company_id: string | null;
  branch_id: string | null;
}

export interface InvoiceLineInput {
  id?: string;
  display_type?: 'section' | 'note';
  product_id?: string;
  name?: string;
  quantity?: number;
  unit_price?: number;
  discount_percent?: number;
}

export interface InvoiceInput {
  customer_id?: string;
  transaction_type?: TransactionType;
  invoice_date?: string;
  payment_terms_days?: number;
  due_date?: string;
  payment_mode?: string;
  customer_reference?: string;
  notes?: string;
  terms?: string;
  lines?: InvoiceLineInput[];
}

export interface PaymentInput {
  amount: number;
  payment_date?: string;
  payment_mode?: string;
  transaction_number?: string;
  cheque_number?: string;
  bank_name?: string;
  collector_name?: string;
  memo?: string;
}

export interface InvoiceFilters {
  tab?: 'drafts' | 'to_pay' | 'overdue' | 'credit_notes' | 'all';
  search?: string;
  customer_id?: string;
}

export interface InvoiceCounts { drafts: number; to_pay: number; overdue: number; receivable: string; overdue_amount: string }

export interface InvoicingSettings { default_payment_mode: string; default_terms: string | null; payment_instructions: string | null }

export interface OrderInvoicing {
  invoice_policy: 'order' | 'delivery';
  invoice_status: 'no' | 'to_invoice' | 'invoiced';
  invoice_status_label: string;
  amount_invoiced: number;
  amount_paid: number;
  amount_due: number;
  invoices: { id: string; name: string | null; document_type: DocumentType; state: InvoiceState; payment_state: PaymentState; amount_total: string; amount_residual: string; eims_status: EimsStatus; irn: string | null }[];
  lines: { line_id: string; name: string; quantity: number; qty_delivered: number; qty_invoiced: number; to_invoice: number }[];
}

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
/** The list's tabs as API filters. */
export function tabQuery(f: InvoiceFilters): Record<string, string | undefined> {
  const base = { search: f.search || undefined, customer_id: f.customer_id };
  switch (f.tab) {
    case 'drafts': return { ...base, state: 'draft' };
    case 'to_pay': return { ...base, filter: 'to_pay', document_type: 'INV' };
    case 'overdue': return { ...base, filter: 'overdue', document_type: 'INV' };
    case 'credit_notes': return { ...base, document_type: 'CRE' };
    default: return base;
  }
}

/** The document's title: its number, or "Draft invoice" / "Draft credit note". */
export function invoiceTitle(i: Pick<InvoiceRow, 'name' | 'document_type'>): string {
  return i.name ?? `Draft ${DOCUMENT_LABELS[i.document_type].toLowerCase()}`;
}

/** Which header buttons a document offers, given its state and the person's permissions. */
export function invoiceActions(i: Pick<InvoiceDetail, 'state' | 'document_type' | 'name' | 'irn' | 'eims_status' | 'amount_paid' | 'amount_credited' | 'amount_residual'>, can: (p: string) => boolean): string[] {
  const a: string[] = [];
  const registered = !!i.irn || i.eims_status === 'registered' || i.eims_status === 'queued' || i.eims_status === 'pending';
  if (i.state === 'draft' && can('post_invoices')) a.push('post');
  if (i.state === 'posted' && Number(i.amount_residual) > 0 && can('register_invoice_payments')) a.push('pay');
  if (i.state === 'posted' && i.document_type === 'INV' && can('create_credit_notes')) a.push('credit');
  if (i.state === 'posted' && !registered && Number(i.amount_paid) === 0 && Number(i.amount_credited) === 0 && can('reset_invoices')) a.push('draft');
  if ((i.state === 'draft' || (i.state === 'posted' && !registered && Number(i.amount_paid) === 0 && Number(i.amount_credited) === 0)) && can('cancel_invoices')) a.push('cancel');
  if (i.state === 'draft' && !i.name && can('delete_invoices')) a.push('delete');
  return a;
}

/** The colour of a payment state badge. */
export function paymentTone(s: PaymentState, overdue = 0): string {
  if (s === 'paid') return 'text-emerald-700';
  if (s === 'reversed') return 'text-muted-foreground';
  if (overdue > 0) return 'text-destructive';
  return s === 'partial' ? 'text-amber-700' : 'text-foreground';
}

/** "Due in 5 days" / "Due today" / "12 days overdue". */
export function dueText(due: string | null | undefined, today: string, open: boolean): string {
  if (!due || !open) return '';
  const d = Math.round((Date.parse(`${due.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
  if (d === 0) return 'Due today';
  if (d > 0) return `Due in ${d} day${d === 1 ? '' : 's'}`;
  return `${-d} day${d === -1 ? '' : 's'} overdue`;
}

/** The lines the form holds, as the API takes them (empty rows dropped). */
export function toInvoiceLineInputs(lines: Partial<InvoiceLine>[]): InvoiceLineInput[] {
  const out: InvoiceLineInput[] = [];
  for (const l of lines) {
    if (l.display_type) {
      if (String(l.name ?? '').trim()) out.push({ ...(l.id ? { id: l.id } : {}), display_type: l.display_type, name: String(l.name).trim() });
      continue;
    }
    if (!l.product_id || !(Number(l.quantity) > 0)) continue;
    out.push({
      ...(l.id ? { id: l.id } : {}),
      product_id: l.product_id,
      ...(String(l.name ?? '').trim() ? { name: String(l.name).trim() } : {}),
      quantity: Number(l.quantity),
      ...(l.unit_price !== '' && l.unit_price !== undefined && l.unit_price !== null ? { unit_price: Number(l.unit_price) } : {}),
      discount_percent: Number(l.discount_percent || 0),
    });
  }
  return out;
}

// ── Queries ───────────────────────────────────────────────────────────────────────────
const keys = {
  list: (f: InvoiceFilters) => ['invoicing', 'invoices', ...scopeKey(), f] as const,
  one: (id: string) => ['invoicing', 'invoice', ...scopeKey(), id] as const,
  settings: () => ['invoicing', 'settings', ...scopeKey()] as const,
};

export function useInfiniteInvoices(filters: InvoiceFilters) {
  return useInfiniteList<InvoiceRow>(keys.list(filters), (page, limit) =>
    api.get(`/invoicing/invoices${toQueryString({ ...tabQuery(filters), page, limit })}`));
}

/** Tab counts and what is owed (receivable, overdue). */
export function useInvoiceCounts() {
  return useQuery({
    queryKey: ['invoicing', 'counts', ...scopeKey()],
    queryFn: () => api.get<{ counts: InvoiceCounts }>(`/invoicing/invoices${toQueryString({ page: 1, limit: 1 })}`).then((r) => r.counts),
  });
}

export function useInvoice(id: string | undefined) {
  return useQuery({ queryKey: keys.one(id ?? ''), queryFn: () => api.get<InvoiceDetail>(`/invoicing/invoices/${id}`), enabled: !!id });
}

/** Invoices change orders (invoiced quantities): refresh both. */
function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: ['invoicing'] }), qc.invalidateQueries({ queryKey: ['sales'] })]);
}

export function useSaveInvoice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: InvoiceInput }) =>
      id ? api.patch<InvoiceDetail>(`/invoicing/invoices/${id}`, input) : api.post<InvoiceDetail>('/invoicing/invoices', input),
    onSuccess: invalidate,
  });
}

export type InvoiceAction = 'post' | 'draft' | 'cancel';

export function useInvoiceAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: InvoiceAction; body?: Record<string, unknown> }) =>
      api.post<InvoiceDetail>(`/invoicing/invoices/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

export function useDeleteInvoice() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete<{ id: string }>(`/invoicing/invoices/${id}`), onSuccess: invalidate });
}

export function useRegisterPayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: PaymentInput }) => api.post<InvoiceDetail>(`/invoicing/invoices/${id}/payments`, input),
    onSuccess: invalidate,
  });
}

export function useCancelPayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason?: string }) =>
      api.post<InvoiceDetail>(`/invoicing/payments/${paymentId}/cancel`, reason ? { reason } : {}),
    onSuccess: invalidate,
  });
}

export function useCreditNote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason, lines }: { id: string; reason: string; lines?: { line_id: string; quantity: number }[] }) =>
      api.post<InvoiceDetail>(`/invoicing/invoices/${id}/credit-note`, { reason, ...(lines ? { lines } : {}) }),
    onSuccess: invalidate,
  });
}

export function useInvoicingSettings() {
  return useQuery({ queryKey: keys.settings(), queryFn: () => api.get<InvoicingSettings>('/invoicing/settings') });
}

export function useSaveInvoicingSettings() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (s: Partial<InvoicingSettings>) => api.patch<InvoicingSettings>('/invoicing/settings', s), onSuccess: invalidate });
}

export async function downloadInvoicesCsv(filters: InvoiceFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/invoicing/invoices/export.csv${toQueryString(tabQuery(filters))}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filters.tab === 'credit_notes' ? 'credit-notes.csv' : 'invoices.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ── A sales order's invoices (Sales builds on Invoicing) ──────────────────────────────
export function useOrderInvoicing(orderId: string, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'invoicing', ...scopeKey(), orderId],
    queryFn: () => api.get<OrderInvoicing>(`/sales/orders/${orderId}/invoices`),
    enabled,
  });
}

export function useCreateOrderInvoice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ orderId, lines }: { orderId: string; lines?: { line_id: string; quantity: number }[] }) =>
      api.post<InvoiceDetail>(`/sales/orders/${orderId}/invoices`, lines ? { lines } : {}),
    onSuccess: invalidate,
  });
}
