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
export type EimsStatus = 'not_required' | 'ready' | 'pending' | 'queued' | 'registered' | 'refused' | 'failed' | 'cancelled';
export const TRANSACTION_TYPES = ['B2C', 'B2B', 'B2G', 'G2C', 'G2B', 'G2G', 'EXP'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];
export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  B2C: 'B2C · consumer',
  B2B: 'B2B · business',
  B2G: 'B2G · government buyer (half the VAT withheld)',
  G2C: 'G2C · government seller to consumer (zero-rated)',
  G2B: 'G2B · government seller to business (zero-rated)',
  G2G: 'G2G · government to government',
  EXP: 'EXP · export (zero-rated)',
};
/** Sold to the public: the printed invoice and MoR show no buyer TIN. */
export const RETAIL_TYPES: TransactionType[] = ['B2C', 'G2C', 'G2G'];

/**
 * What each transaction type needs from the buyer (mirrors BUYER_REQUIREMENTS in invoicing.rules.ts and
 * the app): shown under the customer on sales orders, invoices and POS, and filled in there.
 */
export type BuyerField = 'tin' | 'region' | 'city';
export const BUYER_REQUIREMENTS: Record<TransactionType, BuyerField[]> = {
  B2C: [], G2C: [], G2G: [],
  B2B: ['tin', 'region', 'city'], B2G: ['tin', 'region', 'city'], G2B: ['tin', 'region', 'city'],
  EXP: ['tin', 'city'],
};
export const BUYER_FIELD_LABELS: Record<BuyerField, string> = { tin: '10-digit TIN', region: 'region', city: 'city' };
export interface MorCode { list_name: string; code: string; name: string }

/** MoR's code for a region typed as a name or a code ("Addis Ababa" or "13"), else null. */
export function morRegionCode(region: string | null | undefined, codes: MorCode[]): string | null {
  const t = String(region ?? '').trim().toLowerCase();
  if (!t) return null;
  return codes.find((c) => c.code.toLowerCase() === t || c.name.toLowerCase() === t)?.code ?? null;
}

/**
 * The buyer fields this customer still lacks for the transaction type. A region MoR does not know
 * counts as missing; with no code list loaded, any region is accepted (the server checks again).
 */
export function buyerMissingFor(
  tt: TransactionType,
  c: { tin?: string | null; region?: string | null; city?: string | null } | null | undefined,
  regions: MorCode[] = [],
): BuyerField[] {
  if (!c) return [];
  return (BUYER_REQUIREMENTS[tt] ?? []).filter((f) =>
    f === 'tin' ? !/^\d{10}$/.test(String(c.tin ?? '').replace(/[\s-]/g, ''))
      : f === 'region' ? (regions.length ? !morRegionCode(c.region, regions) : !String(c.region ?? '').trim())
        : !String(c.city ?? '').trim());
}

/** "B2B needs the customer's 10-digit TIN, region and city." */
export function buyerNeedsText(tt: TransactionType, missing: BuyerField[]): string {
  const list = missing.map((f) => BUYER_FIELD_LABELS[f]);
  const words = list.length <= 1 ? (list[0] ?? '') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
  return `${tt} needs the customer's ${words}.`;
}

/** MoR regions for the region picker (from the product catalog's MoR code lists). */
export function useMorRegions(enabled = true) {
  return useQuery({
    queryKey: ['mor-codes', 'region'],
    queryFn: () => api.get<MorCode[]>('/products/eims-codes?list=region'),
    enabled, staleTime: 60 * 60 * 1000, retry: false,
  });
}

export const INVOICE_STATE_LABELS: Record<InvoiceState, string> = { draft: 'Draft', posted: 'Posted', cancel: 'Cancelled' };
export const DOCUMENT_LABELS: Record<DocumentType, string> = { INV: 'Invoice', CRE: 'Credit note', DEB: 'Debit note' };
export const PAYMENT_STATE_LABELS: Record<PaymentState, string> = { not_paid: 'Not paid', partial: 'Partially paid', paid: 'Paid', reversed: 'Reversed' };
export const EIMS_LABELS: Record<EimsStatus, string> = {
  not_required: '', ready: 'Waiting for MoR', pending: 'Sending to MoR', queued: 'In WORM queue (MoR did not answer)', registered: 'Registered with MoR', refused: 'MoR refused', failed: 'MoR refused', cancelled: 'Cancelled at MoR',
};
/** MoR payment modes (master data 'payment_mode'). */
export const PAYMENT_MODES = ['CASH', 'CHEQUE', 'CPO', 'Local Bank Transfer', 'Telebirr', 'M-Pesa', 'Store Credit', 'SWIFT', 'Wire Transfer', 'Letter of Credit', 'Card'] as const;
export const PAYMENT_MODE_LABELS: Record<string, string> = {
  CASH: 'Cash', CHEQUE: 'Cheque', CPO: 'CPO', 'Local Bank Transfer': 'Bank transfer',
  Telebirr: 'Telebirr', 'M-Pesa': 'M-Pesa', 'Store Credit': 'Store credit',
  SWIFT: 'SWIFT', 'Wire Transfer': 'Wire transfer',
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
  exchange_rate: string;
  amount_untaxed: string;
  amount_tax: string;
  amount_total: string;
  amount_due: string;
  amount_residual: string;
  amount_paid?: string;
  amount_credited?: string;
  eims_status: EimsStatus;
  irn: string | null;
  totals_stale: boolean;
  salesperson_name: string | null;
  days_overdue: number;
  /** The early-payment discount Register payment offers today (the payment then settles the rest). */
  early_discount?: { percent: number; until: string; amount: number } | null;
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
  nature_of_supply?: string | null;
  uom_name?: string | null;
  line_total?: string;
  discount_amount?: string;
  excise_amount?: string;
  pre_tax_value?: string;
  tax_amount?: string;
  /** A fixed discount as typed (discount_percent is then what it comes to). */
  discount_fixed?: string | number | null;
  /** A credit by amount (the goods stayed with the customer). */
  price_adjustment?: boolean;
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
  discount_amount?: string | number | null;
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
  eims_error_message: string | null;
  cancel_reason: string | null;
  payment_exchange_rate: string | null;
}

export interface InvoiceDetail extends InvoiceRow {
  /** The tenant has the E-invoicing (MoR EIMS) module. */
  einvoicing_subscribed?: boolean;
  /** E-invoicing is on for this company now (switched on, onboarding locked). */
  einvoicing_active?: boolean;
  /** A cancellation at MoR waiting for a second person's approval. */
  pending_cancel_request?: { id: string; number: string; created_at: string } | null;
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
  eims_signed_qr: string | null;
  eims_document_number: string | null;
  invoice_counter: number | null;
  eims_cancel_reason_code: number | null;
  eims_cancel_remark: string | null;
  customer_sub_tin: string | null;
  customer_zone: string | null;
  customer_subcity: string | null;
  customer_wereda: string | null;
  customer_kebele: string | null;
  customer_house_number: string | null;
  cashier_name: string | null;
  eims_system_number: string | null;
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
  /** A fixed discount on the line (instead of the percent). */
  discount_amount?: number;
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
  /** An early-payment discount settled with the payment (invoice.early_discount). */
  discount_amount?: number;
}

export interface InvoiceFilters {
  tab?: 'drafts' | 'to_pay' | 'overdue' | 'paid' | 'credit_notes' | 'debit_notes' | 'waiting_mor' | 'all';
  search?: string;
  customer_id?: string;
}

export interface InvoiceCounts { drafts: number; to_pay: number; overdue: number; waiting_mor?: number; receivable: string; overdue_amount: string; einvoicing_subscribed?: boolean }

export interface InvoicingSettings {
  default_payment_mode: string; default_terms: string | null; payment_instructions: string | null;
  /** How line discounts are typed: a percent, or a fixed amount (the percent shown). */
  discount_entry?: 'percent' | 'amount';
}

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
    // Fully paid invoices (Odoo's Paid filter); their payments are on the Payments page.
    case 'paid': return { ...base, state: 'posted', payment_state: 'paid', document_type: 'INV' };
    case 'credit_notes': return { ...base, document_type: 'CRE' };
    case 'debit_notes': return { ...base, document_type: 'DEB' };
    case 'waiting_mor': return { ...base, filter: 'waiting_mor' };
    default: return base;
  }
}

/** The document's title: its number, or "Draft invoice" / "Draft credit note". */
export function invoiceTitle(i: Pick<InvoiceRow, 'name' | 'document_type'>): string {
  return i.name ?? `Draft ${DOCUMENT_LABELS[i.document_type].toLowerCase()}`;
}

/** Which header buttons a document offers, given its state and the person's permissions. */
export function invoiceActions(i: Pick<InvoiceDetail, 'state' | 'document_type' | 'name' | 'irn' | 'eims_status' | 'amount_paid' | 'amount_credited' | 'amount_residual'> & Partial<Pick<InvoiceDetail, 'einvoicing_active'>>, can: (p: string) => boolean): string[] {
  const a: string[] = [];
  const registered = !!i.irn || i.eims_status === 'registered' || i.eims_status === 'queued' || i.eims_status === 'pending';
  if (i.state === 'draft' && can('post_invoices')) a.push('post');
  if (i.state === 'posted' && Number(i.amount_residual) > 0 && can('register_invoice_payments')) a.push('pay');
  if (i.state === 'posted' && i.document_type === 'INV' && can('create_credit_notes')) a.push('credit');
  // A debit note charges more on a posted invoice, paid or not (same permission as credit notes).
  if (i.state === 'posted' && i.document_type === 'INV' && can('create_credit_notes')) a.push('debit');
  if (i.state === 'posted' && !registered && Number(i.amount_paid) === 0 && Number(i.amount_credited) === 0 && can('reset_invoices')) a.push('draft');
  if ((i.state === 'draft' || (i.state === 'posted' && !registered && Number(i.amount_paid) === 0 && Number(i.amount_credited) === 0)) && can('cancel_invoices')) a.push('cancel');
  if (i.state === 'draft' && !i.name && can('delete_invoices')) a.push('delete');
  // A document posted before e-invoicing was switched on (not_required) can be sent once it is on.
  const sendable = i.eims_status === 'ready' || i.eims_status === 'refused' || (i.eims_status === 'not_required' && !!i.einvoicing_active && !i.irn);
  if (i.state === 'posted' && sendable && can('send_einvoices')) a.push('send');
  if (i.state === 'posted' && (i.eims_status === 'failed' || i.eims_status === 'queued') && can('retry_einvoices')) a.push('retry');
  if (i.state === 'posted' && i.eims_status === 'registered' && !!i.irn && Number(i.amount_paid) === 0 && Number(i.amount_credited) === 0 && can('cancel_einvoices')) a.push('cancel_mor');
  if (i.state !== 'draft') a.push('print');
  return a;
}

/** The colour of a payment state badge. */
export function paymentTone(s: PaymentState, overdue = 0): string {
  if (s === 'paid') return 'text-emerald-700';
  if (s === 'reversed') return 'text-muted-foreground';
  if (overdue > 0) return 'text-destructive';
  return s === 'partial' ? 'text-warning-foreground' : 'text-foreground';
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
      // A fixed discount goes as the amount typed; else the percent.
      ...(Number(l.discount_fixed || 0) > 0 ? { discount_amount: Number(l.discount_fixed) } : { discount_percent: Number(l.discount_percent || 0) }),
    });
  }
  return out;
}

/** The percent a fixed discount comes to on its line (quantity × price), for display. */
export function discountPercentOf(l: Partial<Pick<InvoiceLine, 'quantity' | 'unit_price' | 'discount_fixed'>>): number {
  const line = Number(l.quantity || 0) * Number(l.unit_price || 0);
  const fixed = Number(l.discount_fixed || 0);
  return line > 0 && fixed > 0 ? Math.round((fixed / line) * 100 * 100) / 100 : 0;
}

/** MoR cancellation reasons (master data 'cancellation_reason'); 4 needs a remark. */
export const CANCEL_REASONS: Record<number, string> = { 1: 'Duplicate', 2: 'Data entry mistake', 3: 'Order cancelled', 4: 'Other (give a remark)' };

export interface Seller {
  legal_name: string | null; trade_name: string | null; tin: string | null; sub_tin: string | null; vat_number: string | null;
  vat_registered_on: string | null; region: string | null; city: string | null; zone: string | null; subcity: string | null; wereda: string | null;
  kebele: string | null; house_number: string | null; phone: string | null; email: string | null; system_number: string | null;
  einvoicing: boolean; logo_url: string | null;
}
export interface InvoicePrint extends InvoiceDetail { seller: Seller; settings: { payment_instructions: string | null } }
export interface PaymentPrint { payment: InvoicePayment & { previously_paid: string; receipt_counter: number | null }; invoice: InvoiceDetail; seller: Seller }

export interface EimsSettings {
  enabled: boolean; environment: 'sandbox' | 'production'; base_url: string; sandbox_url: string | null; api_timeout_seconds: number;
  fx_max_deviation_pct?: number | string | null; retention_years?: number | null;
  seller_tin: string | null; seller_legal_name: string | null; seller_trade_name: string | null; seller_sub_tin: string | null; seller_vat_number: string | null;
  seller_vat_registered_on: string | null; seller_region: string | null; seller_city: string | null; seller_zone: string | null; seller_subcity: string | null;
  seller_wereda: string | null; seller_kebele: string | null; seller_house_number: string | null; seller_locality: string | null; seller_phone: string | null;
  seller_email: string | null; business_size: string | null; tax_account: 'VAT' | 'TOT'; seller_is_government: boolean; system_type: string;
  system_number: string | null; tax_center: string | null; certificate_subject: string | null; certificate_expires_at: string | null;
  onboarding_state: 'draft' | 'locked'; locked_at: string | null; last_test_at: string | null; last_test_ok: boolean | null; last_test_message: string | null;
  has_client_id: boolean; has_client_secret: boolean; has_api_key: boolean; has_private_key: boolean; has_certificate: boolean;
  certificate_days_left: number | null; certificate_expiring: boolean; certificate_expired?: boolean; missing_to_lock: string[]; active_url: string | null;
  auto_send_pos?: boolean;
  /** Cancellations at MoR need a second person's approval. */
  cancel_approval?: boolean;
}
export interface EimsQueue {
  counts: { queued: number; failed: number; registered: number };
  waiting: { id: string; name: string | null; document_type: DocumentType; eims_status: EimsStatus; eims_error_code: string | null; eims_error_message: string | null;
    posted_at: string; amount_total: string; customer_name: string; attempts: number | null; next_attempt_at: string | null; outbox_status: string | null }[];
  chain: { system_number: string; invoice_counter: number; receipt_counter: number; last_irn: string | null; updated_at: string } | null;
}
export interface EimsAuditRow {
  id: string; action: string; endpoint: string | null; invoice_id: string | null; payment_id: string | null; http_status: number | null; mor_status: string | null;
  mor_code: string | null; success: boolean; message: string | null; duration_ms: number | null; created_at: string;
}

/** The title MoR invoices print (from the sample documents). */
export function printTitle(i: Pick<InvoiceDetail, 'document_type' | 'payment_term'>): { am: string; en: string } {
  if (i.document_type === 'CRE') return { am: 'የዱቤ ማስታወሻ', en: 'Credit Note' };
  if (i.document_type === 'DEB') return { am: 'የዴቢት ማስታወሻ', en: 'Debit Note' };
  if (i.payment_term === 'CREDIT') return { am: 'የዱቤ ሽያጭ ደረሰኝ', en: 'Credit Sales Invoice' };
  return { am: 'የእጅ በእጅ ሽያጭ ደረሰኝ / ተ.እ.ታ / ኤክሳይዝ ታክስ', en: 'Cash sales invoice / VAT / Excise Tax' };
}

/** "N/A" for empty values, as the printed documents show them. */
export { na } from '@/lib/printFormat';

/** The printed totals block (MoR layout), from the stored figures. */
export function printTotals(i: Pick<InvoiceDetail, 'amount_total_lines' | 'amount_excise' | 'amount_discount' | 'amount_tax' | 'amount_income_withholding' | 'amount_vat_withheld' | 'amount_total' | 'lines' | 'transaction_type'>) {
  const zero = ['EXP', 'G2B', 'G2C'].includes(i.transaction_type);
  let taxable = 0;
  let other = 0;
  for (const l of i.lines) {
    if (l.display_type) continue;
    const pre = Number(l.pre_tax_value ?? 0);
    if (!zero && (l.tax_code ?? 'VAT15') === 'VAT15') taxable += pre; else other += pre;
  }
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    total_amount: Number(i.amount_total_lines), excise: Number(i.amount_excise), discount: Number(i.amount_discount), taxable_total: r(taxable),
    vat: Number(i.amount_tax), non_taxable_total: r(other), withheld_3: Number(i.amount_income_withholding), vat_withheld: Number(i.amount_vat_withheld),
    total_including_tax: r(Number(i.amount_total) - Number(i.amount_vat_withheld)),
  };
}

/** "PARTIAL PAYMENT - CASH" / "FULL PAYMENT - BANK" (the receipt's payment description). */
export function receiptDescription(p: Pick<InvoicePayment, 'coverage' | 'payment_mode'>): string {
  const mode = ['CHEQUE', 'CPO'].includes(p.payment_mode) ? 'CHEQUE' : p.payment_mode === 'CASH' ? 'CASH' : 'BANK';
  return `${p.coverage === 'FULL' ? 'FULL' : 'PARTIAL'} PAYMENT - ${mode}`;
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
    queryFn: () => api.get<{ counts: InvoiceCounts; einvoicing_subscribed?: boolean }>(`/invoicing/invoices${toQueryString({ page: 1, limit: 1 })}`)
      .then((r) => ({ ...r.counts, einvoicing_subscribed: r.einvoicing_subscribed === true })),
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

export type InvoiceAction = 'post' | 'draft' | 'cancel' | 'einvoice/send' | 'einvoice/retry' | 'einvoice/cancel';

export function useInvoiceAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: InvoiceAction; body?: Record<string, unknown> }) =>
      api.post<InvoiceDetail>(`/invoicing/invoices/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

/** The server's answer to bulk sending: documents go in posting order and stop at the first MoR refuses. */
export interface BulkSendResult {
  sent_count: number;
  total: number;
  sent_ids: string[];
  stopped_at: { id: string; name: string; code: string | null; message: string } | null;
}

export function useSendEinvoiceBulk() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (ids: string[]) => api.post<BulkSendResult>('/invoicing/invoices/einvoice/send-bulk', { ids }),
    onSuccess: invalidate,
  });
}

/** The toast after bulk sending. */
export function bulkSendMessage(r: BulkSendResult): { ok: boolean; text: string } {
  const sent = `Sent ${r.sent_count} of ${r.total} document${r.total === 1 ? '' : 's'} to MoR`;
  if (!r.stopped_at) return { ok: true, text: sent };
  return { ok: false, text: `${sent}; stopped at ${r.stopped_at.name}: ${r.stopped_at.message}${r.stopped_at.code ? ` (${r.stopped_at.code})` : ''}` };
}

/** A registered document MoR can still cancel: no payments and no credit notes on it. */
export function morCancellable(r: Pick<InvoiceRow, 'state' | 'eims_status' | 'irn' | 'amount_paid' | 'amount_credited'>): boolean {
  return r.state === 'posted' && r.eims_status === 'registered' && !!r.irn && Number(r.amount_paid ?? 0) === 0 && Number(r.amount_credited ?? 0) === 0;
}

export interface BulkCancelResult {
  cancelled: string[]; failed: { id: string; name: string; message: string }[];
  /** The company asks a second person: a cancellation request was made instead. */
  requested?: { id: string; number: string } | null;
}

export type CancelRequestState = 'pending' | 'approved' | 'rejected' | 'done' | 'partly_done' | 'failed' | 'withdrawn';
export interface CancelRequest {
  id: string; number: string; state: CancelRequestState; reason_code: number; reason_label: string | null; remark: string | null;
  requested_by: string | null; requested_by_name: string | null; decided_by_name: string | null; decided_at: string | null; decision_note: string | null;
  created_at: string;
  documents: { id: string; name: string; customer_name: string | null; amount_total: string; currency: string; irn: string | null; state: string; eims_status: string }[] | null;
  result: BulkCancelResult | null;
}

/** Cancellations at MoR waiting for (or decided by) a second person. */
export function useCancelRequests(state?: CancelRequestState, enabled = true) {
  return useQuery({
    queryKey: ['invoicing', 'cancel-requests', ...scopeKey(), state ?? 'all'],
    enabled,
    queryFn: () => api.get<CancelRequest[]>(`/invoicing/invoices/einvoice/cancel-requests${state ? `?state=${state}` : ''}`),
  });
}

export function useDecideCancelRequest() {
  const invalidate = useInvalidate();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: 'approve' | 'reject' | 'withdraw'; note?: string }) =>
      api.post<BulkCancelResult & { state: CancelRequestState; number: string }>(`/invoicing/invoices/einvoice/cancel-requests/${id}/${action}`, action === 'withdraw' ? {} : { note }),
    onSuccess: () => { invalidate(); void qc.invalidateQueries({ queryKey: ['invoicing', 'cancel-requests'] }); },
  });
}

export function useCancelAtMorBulk() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { ids: string[]; reason_code: number; remark?: string }) => api.post<BulkCancelResult>('/invoicing/invoices/einvoice/cancel-bulk', input),
    onSuccess: invalidate,
  });
}

/** What MoR holds for an IRN, compared with ours. */
export interface MorVerifyResult {
  registered: boolean; message: string; document_type: string | null; document_number: string | null; document_date: string | null;
  transaction_type: string | null; buyer_tin: string | null; total: number | null; tax: number | null;
  differences: { field: string; ours: string; mor: string }[];
}

export function useVerifyAtMor() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.post<MorVerifyResult>(`/invoicing/invoices/${id}/einvoice/verify`, {}),
    onSuccess: invalidate,
  });
}

export function useSendPaymentEinvoice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (paymentId: string) => api.post<InvoiceDetail>(`/invoicing/payments/${paymentId}/einvoice/send`, {}),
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

/** One line of a credit note: units back, or an amount before VAT (price adjustment). */
export type CreditLineRequest = { line_id: string; quantity: number } | { line_id: string; amount: number };

/**
 * VAT a credit of `amount` before VAT carries on a line: the line's own VAT rate (tax over value
 * before VAT), so the credit's tax matches the invoice's.
 */
export function creditAmountWithVat(line: Pick<InvoiceLine, 'pre_tax_value' | 'tax_amount'>, amount: number): number {
  const pre = Number(line.pre_tax_value ?? 0);
  const rate = pre > 0 ? Number(line.tax_amount ?? 0) / pre : 0;
  return Math.round(amount * (1 + rate) * 100) / 100;
}

/**
 * Credit by new price: what to give back on a line, before VAT, when its price should have been
 * `newPrice`: (invoice price − new price) × quantity, less the line's discount. Null when the new
 * price is not below the invoice price.
 */
export function newPriceCredit(line: Pick<InvoiceLine, 'quantity' | 'unit_price' | 'discount_percent'>, newPrice: number): number | null {
  const price = Number(line.unit_price ?? 0);
  const qty = Number(line.quantity ?? 0);
  if (!Number.isFinite(newPrice) || newPrice < 0 || newPrice >= price || qty <= 0) return null;
  const off = 1 - Number(line.discount_percent ?? 0) / 100;
  return Math.round((price - newPrice) * qty * off * 100) / 100;
}

/**
 * One amount (before VAT) spread over lines in proportion to their value before VAT, in cents; the
 * last line takes the rounding so the parts add up to the amount exactly.
 */
export function spreadAmount(lines: { id: string; value: number }[], total: number): Map<string, number> {
  const out = new Map<string, number>();
  const cents = Math.round(total * 100);
  const used = lines.filter((l) => l.value > 0);
  const sum = used.reduce((s, l) => s + l.value, 0);
  if (cents <= 0 || sum <= 0) return out;
  let given = 0;
  used.forEach((l, i) => {
    const part = i === used.length - 1 ? cents - given : Math.round((cents * l.value) / sum);
    given += part;
    out.set(l.id, part / 100);
  });
  return out;
}

export function useCreditNote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason, lines }: { id: string; reason: string; lines?: CreditLineRequest[] }) =>
      api.post<InvoiceDetail>(`/invoicing/invoices/${id}/credit-note`, { reason, ...(lines ? { lines } : {}) }),
    onSuccess: invalidate,
  });
}

/** A draft debit note for a posted invoice; copy_lines starts it from the invoice's lines. */
export function useDebitNote() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, reason, copy_lines }: { id: string; reason: string; copy_lines: boolean }) =>
      api.post<InvoiceDetail>(`/invoicing/invoices/${id}/debit-note`, { reason, copy_lines }),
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
  a.download = filters.tab === 'credit_notes' ? 'credit-notes.csv' : filters.tab === 'debit_notes' ? 'debit-notes.csv' : 'invoices.csv';
  a.click();
  URL.revokeObjectURL(url);
}

/** Downloads a file from the API (ZIP exports), with the server's message when it refuses. */
async function downloadFrom(path: string, filename: string): Promise<void> {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const disposition = res.headers.get('content-disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? filename;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** The MoR auditor export for a period: registered documents, the exchange log, cancellations, counters. */
export function downloadEimsAuditExport(from: string, to: string) {
  return downloadFrom(`/invoicing/e-invoicing/exports/audit.zip${toQueryString({ from, to })}`, `mor-audit-${from}-to-${to}.zip`);
}

/** Every table of the account as CSV (secrets left out), for leaving or moving the data. */
export function downloadTaxpayerDataExport() {
  return downloadFrom('/invoicing/e-invoicing/exports/taxpayer-data.zip', 'data-export.zip');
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

// ── Printing ──────────────────────────────────────────────────────────────────────────
export function useInvoicePrint(id: string | undefined) {
  return useQuery({ queryKey: ['invoicing', 'print', ...scopeKey(), id ?? ''], queryFn: () => api.get<InvoicePrint>(`/invoicing/invoices/${id}/print`), enabled: !!id });
}

/** A row of the customer payments list (Accounting -> Customers -> Payments). */
export interface CustomerPaymentRow {
  id: string; name: string; state: 'posted' | 'cancelled'; payment_date: string; amount: string; currency: string; payment_mode: string;
  transaction_number: string | null; cheque_number: string | null; bank_name: string | null; memo: string | null;
  coverage: 'FULL' | 'PARTIAL'; remaining_amount: string; eims_status: string; rrn: string | null; eims_error_message: string | null;
  cancelled_at: string | null; cancel_reason: string | null; invoice_id: string; invoice_name: string | null; document_type: DocumentType;
  customer_id: string; customer_name: string; invoice_irn: string | null;
}

export type PaymentTab = 'posted' | 'cancelled' | 'mor';

export interface PaymentFilters {
  tab: PaymentTab;
  search?: string;
  payment_mode?: string;
  customer_id?: string;
  from?: string;
  to?: string;
}

export interface PaymentListMeta {
  received: string;
  counts: { posted: number; cancelled: number; mor_not_sent: number; received_this_month: string };
  einvoicing_subscribed: boolean;
}

/** The query for a tab: posted or cancelled payments, or posted receipts still to send to MoR. */
export function paymentQuery({ tab, ...rest }: PaymentFilters): Record<string, string | undefined> {
  return { ...rest, state: tab === 'cancelled' ? 'cancelled' : 'posted', mor: tab === 'mor' ? 'not_sent' : undefined };
}

/** A receipt can go to MoR when it is posted, its invoice has an IRN, it is not store credit and it is not sent yet. */
export function paymentSendable(p: Pick<CustomerPaymentRow, 'state' | 'eims_status' | 'payment_mode' | 'invoice_irn'>): boolean {
  return p.state === 'posted' && !!p.invoice_irn && p.payment_mode !== 'Store Credit' && ['ready', 'refused', 'failed'].includes(p.eims_status);
}

export function useInfinitePayments(filters: PaymentFilters) {
  const list = useInfiniteList<CustomerPaymentRow>(['invoicing', 'payments', ...scopeKey(), filters], (page, limit) =>
    api.get(`/invoicing/payments${toQueryString({ ...paymentQuery(filters), page, limit })}`));
  const first = list.data?.pages?.[0] as unknown as Partial<PaymentListMeta> | undefined;
  return { ...list, received: first?.received ?? '0', counts: first?.counts, einvoicingSubscribed: !!first?.einvoicing_subscribed };
}

export function usePaymentPrint(id: string | undefined) {
  return useQuery({ queryKey: ['invoicing', 'payment-print', ...scopeKey(), id ?? ''], queryFn: () => api.get<PaymentPrint>(`/invoicing/payments/${id}/print`), enabled: !!id });
}

// ── E-invoicing (MoR) ─────────────────────────────────────────────────────────────────
export function useEimsSettings() {
  return useQuery({ queryKey: ['invoicing', 'eims', ...scopeKey()], queryFn: () => api.get<EimsSettings>('/invoicing/e-invoicing/settings') });
}

export function useSaveEimsSettings() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (s: Record<string, unknown>) => api.patch<EimsSettings>('/invoicing/e-invoicing/settings', s), onSuccess: invalidate });
}

/** Sends a one-time code by email or SMS, needed to change MoR credentials already saved. */
export function useSendCredentialCode() {
  return useMutation({
    mutationFn: (channel: 'email' | 'sms') =>
      api.post<{ channel: 'email' | 'sms'; sent_to: string; expires_at: string }>('/invoicing/e-invoicing/settings/credential-code', { channel }),
  });
}

export function useEimsAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ action, body }: { action: 'lock' | 'reopen' | 'test'; body?: Record<string, unknown> }) =>
      api.post<EimsSettings & { ok?: boolean; message?: string }>(`/invoicing/e-invoicing/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

export function useEimsQueue(enabled = true) {
  return useQuery({ queryKey: ['invoicing', 'eims-queue', ...scopeKey()], queryFn: () => api.get<EimsQueue>('/invoicing/e-invoicing/queue'), enabled, refetchInterval: 30_000 });
}

export function useEimsAudit(invoiceId?: string, enabled = true) {
  return useQuery({
    queryKey: ['invoicing', 'eims-audit', ...scopeKey(), invoiceId ?? ''],
    queryFn: () => api.get<EimsAuditRow[]>(`/invoicing/e-invoicing/audit${toQueryString({ invoice_id: invoiceId, limit: 100 })}`),
    enabled,
  });
}

export interface CustomerStoreCredit {
  customer_id: string;
  balance: number;
  entries: Array<{ id: string; amount: number; source_type: string; reference?: string | null; note?: string | null; created_at: string }>;
}

export function useCustomerStoreCredit(customerId?: string | null, enabled = true) {
  return useQuery<CustomerStoreCredit>({
    queryKey: ['store-credit', ...scopeKey(), customerId ?? ''],
    queryFn: () => api.get<CustomerStoreCredit>(`/invoicing/store-credit/${customerId}`),
    enabled: Boolean(customerId) && enabled,
  });
}
