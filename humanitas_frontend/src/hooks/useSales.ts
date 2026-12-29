import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import type { Seller } from '@/hooks/useInvoicing';
import { useInfiniteList } from '@/components/platform/InfiniteList';

// ── Types (mirror /sales/orders, featureslist §4) ─────────────────────────────────────
export const ORDER_STATES = ['draft', 'sent', 'sale', 'done', 'cancel'] as const;
export type OrderState = (typeof ORDER_STATES)[number];
export const ORDER_STATE_LABELS: Record<OrderState, string> = {
  draft: 'Quotation', sent: 'Quotation sent', sale: 'Sales order', done: 'Locked', cancel: 'Cancelled',
};
/** MoR transaction types, the same in Sales, Invoicing and POS. */
import { TRANSACTION_TYPES, TRANSACTION_TYPE_LABELS, type TransactionType } from '@/hooks/useInvoicing';
export { TRANSACTION_TYPES, TRANSACTION_TYPE_LABELS, type TransactionType };
export { money } from '@/lib/printFormat';
export type DeliveryStatus = 'none' | 'nothing' | 'partial' | 'full';
export const DELIVERY_LABELS: Record<DeliveryStatus, string> = { none: '', nothing: 'Not delivered', partial: 'Partly delivered', full: 'Delivered' };
export type InvoiceStatus = 'no' | 'to_invoice' | 'invoiced';
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = { no: 'Nothing to invoice', to_invoice: 'To invoice', invoiced: 'Fully invoiced' };
export type InvoicePolicy = 'order' | 'delivery';
export const INVOICE_POLICY_LABELS: Record<InvoicePolicy, string> = { order: 'Ordered quantities', delivery: 'Delivered quantities' };

export interface OrderRow {
  id: string;
  name: string;
  state: OrderState;
  customer_id: string;
  customer_name: string;
  order_date: string;
  validity_date: string | null;
  commitment_date: string | null;
  confirmed_at: string | null;
  salesperson_id: string | null;
  salesperson_name: string | null;
  currency: string;
  amount_untaxed: string;
  amount_tax: string;
  amount_total: string;
  totals_stale: boolean;
  customer_reference: string | null;
  delivery_status: DeliveryStatus | null;
  invoice_status?: InvoiceStatus;
  invoice_policy?: InvoicePolicy;
}

export interface OrderLine {
  id?: string;
  display_type: 'section' | 'note' | null;
  product_id: string | null;
  product_name?: string | null;
  product_type?: string | null;
  sku?: string | null;
  name: string;
  quantity: string | number;
  unit_price: string | number;
  price_source?: 'rule' | 'base' | 'manual';
  discount_percent: string | number;
  tax_code: string | null;
  excise_rate?: string | number;
  uom_name?: string | null;
  line_total?: string;
  discount_amount?: string;
  excise_amount?: string;
  pre_tax_value?: string;
  tax_amount?: string;
  total?: string;
  qty_delivered?: string | number;
  /** Cost and margin from the product's cost, for people who may see margins (null: the product has no cost). */
  margin?: LineMargin | null;
}

export interface LineMargin {
  cost: number;
  margin: number;
  margin_percent: number | null;
}

export interface OrderMargin extends LineMargin {
  lines_without_cost: number;
}

/** An optional product offered on a quotation: outside the totals until the customer takes it. */
export interface OrderOption {
  id?: string;
  product_id: string | null;
  product_name?: string | null;
  sku?: string | null;
  name: string;
  quantity: string | number;
  unit_price?: string | number;
  price_source?: 'rule' | 'base' | 'manual';
  discount_percent: string | number;
  uom_name?: string | null;
}

export interface OptionInput {
  id?: string;
  product_id: string;
  name?: string;
  quantity: number;
  unit_price?: number;
  discount_percent?: number;
}

/** What the form sends for optional products: rows without a product or quantity are left out. */
export function toOptionInputs(options: (Partial<OrderOption> & { price_typed?: boolean })[]): OptionInput[] {
  const out: OptionInput[] = [];
  for (const o of options) {
    if (!o.product_id || !(Number(o.quantity) > 0)) continue;
    const typed = o.price_typed || o.price_source === 'manual';
    out.push({
      ...(o.id ? { id: o.id } : {}),
      product_id: o.product_id,
      ...(String(o.name ?? '').trim() ? { name: String(o.name).trim() } : {}),
      quantity: Number(o.quantity),
      ...(typed && o.unit_price !== '' && o.unit_price !== undefined ? { unit_price: Number(o.unit_price) } : {}),
      discount_percent: Number(o.discount_percent || 0),
    });
  }
  return out;
}

/** Value of an optional product before tax: quantity × price less the discount. */
export function optionAmount(o: { quantity: string | number; unit_price?: string | number; discount_percent?: string | number }): number | null {
  if (o.unit_price === undefined || o.unit_price === '') return null;
  const gross = Number(o.quantity) * Number(o.unit_price);
  return Math.round(gross * (1 - Number(o.discount_percent || 0) / 100) * 100) / 100;
}

/** "40.0%" or "—" when a product has no cost. */
export function marginText(m: { margin_percent: number | null } | null | undefined): string {
  return m && m.margin_percent !== null ? `${m.margin_percent.toFixed(1)}%` : '—';
}

export interface SmartButtons {
  deliveries: number;
  invoices: number;
  credit_notes: number;
  payments: number;
  down_payments: number;
}

export interface DownPaymentInfo {
  id: string;
  invoice_id: string;
  invoice_name: string;
  dp_type: 'fixed' | 'percentage';
  dp_value: number;
  dp_amount: number;
  invoice_state: string;
  payment_state: string;
  amount_paid: number;
}

export interface OrderDetail extends OrderRow {
  customer_tin: string | null;
  customer_vat_number: string | null;
  transaction_type: TransactionType;
  price_list_id: string | null;
  price_list_name: string | null;
  payment_terms_days: number;
  origin: string | null;
  notes: string | null;
  terms: string | null;
  amount_total_lines: string;
  amount_discount: string;
  amount_excise: string;
  amount_vat_withheld: string;
  amount_income_withholding: string;
  credit_limit: string | null;
  customer_phone: string | null;
  customer_email: string | null;
  cancel_reason: string | null;
  state_label: string;
  lines: OrderLine[];
  options?: OrderOption[];
  /** Only for people who may see margins. */
  margin?: OrderMargin | null;
  template_id?: string | null;
  company_id: string | null;
  branch_id: string | null;
  warnings?: string[];
  /** The customer's overdue invoices when Sales Settings warn or block (null when none or off). */
  overdue?: { count: number; amount: number; oldest_due_date: string | null; days: number; check: 'warn' | 'block' } | null;
  /** Smart button counts. */
  smart_buttons?: SmartButtons;
  /** Revision counter (incremented on changes after confirmation). */
  revision?: number;
  revised_at?: string | null;
}

/** What the form sends for a line: empty price = the price list's. */
export interface LineInput {
  id?: string;
  display_type?: 'section' | 'note';
  product_id?: string;
  name?: string;
  quantity?: number;
  unit_price?: number;
  discount_percent?: number;
}

export interface OrderInput {
  customer_id?: string;
  transaction_type?: TransactionType;
  price_list_id?: string;
  validity_date?: string;
  commitment_date?: string;
  salesperson_id?: string;
  customer_reference?: string;
  payment_terms_days?: number;
  invoice_policy?: InvoicePolicy;
  notes?: string;
  terms?: string;
  lines?: LineInput[];
  options?: OptionInput[];
  template_id?: string;
  company_id?: string;
  branch_id?: string;
}

export interface OrderTotals {
  total_amount: string;
  total_discount: string;
  total_excise: string;
  untaxed_amount: string;
  vat: string;
  turnover_tax: string;
  tax_amount: string;
  grand_total: string;
  vat_withheld: string;
  amount_due: string;
  income_withholding: string;
}

export interface PreviewResult {
  price_list_id: string;
  currency: string;
  transaction_type: TransactionType;
  totals_stale: boolean;
  lines: (OrderLine & { unit_price: number })[];
  totals: OrderTotals | null;
  margin?: OrderMargin;
}

export interface SalesSettings {
  quotation_validity_days: number;
  credit_limit_check: 'off' | 'warn' | 'block';
  lock_confirmed_orders: boolean;
  default_terms: string | null;
  invoice_policy: InvoicePolicy;
  /** Customers with overdue invoices: off, warn on the order, or block shipping their goods. */
  overdue_check?: 'off' | 'warn' | 'block';
  overdue_grace_days?: number;
  /** When an order's delivery is done: no invoice, a draft invoice, or a posted invoice. */
  invoice_on_delivery?: InvoiceOnDelivery;
  /** Days from delivery/invoice date a customer may request a return (0 = no limit). */
  return_window_days?: number;
  /** Whether a new RMA requires manager approval before creating the return transfer. */
  return_approval_required?: boolean;
}

export type InvoiceOnDelivery = 'off' | 'draft' | 'post';
export const INVOICE_ON_DELIVERY_LABELS: Record<InvoiceOnDelivery, string> = {
  off: 'Off (invoice by hand)', draft: 'Make a draft invoice', post: 'Make and post the invoice',
};

export const OVERDUE_CHECK_LABELS: Record<'off' | 'warn' | 'block', string> = {
  off: 'Off', warn: 'Warn on the order', block: 'Block shipping until paid',
};

export interface OrderFilters {
  kind?: 'quotations' | 'orders';
  state?: OrderState;
  search?: string;
  customer_id?: string;
  salesperson_id?: string;
  invoice_status?: InvoiceStatus;
  from?: string;
  to?: string;
}

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
/** Money as shown in Sales: 2 decimals and thousands separators. */
/** A quotation can still be edited; a confirmed order keeps its customer, prices and lines. */
export const isQuotation = (state: OrderState | string) => state === 'draft' || state === 'sent';

/** The lines the form holds, as the API takes them: empty rows dropped, an untouched price left to the price list. */
export function toLineInputs(lines: (Partial<OrderLine> & { price_typed?: boolean })[]): LineInput[] {
  const out: LineInput[] = [];
  for (const l of lines) {
    if (l.display_type) {
      if (String(l.name ?? '').trim()) out.push({ ...(l.id ? { id: l.id } : {}), display_type: l.display_type, name: String(l.name).trim() });
      continue;
    }
    if (!l.product_id || !(Number(l.quantity) > 0)) continue;
    const typed = l.price_typed || l.price_source === 'manual';
    out.push({
      ...(l.id ? { id: l.id } : {}),
      product_id: l.product_id,
      ...(String(l.name ?? '').trim() ? { name: String(l.name).trim() } : {}),
      quantity: Number(l.quantity),
      ...(typed && l.unit_price !== '' && l.unit_price !== undefined ? { unit_price: Number(l.unit_price) } : {}),
      discount_percent: Number(l.discount_percent || 0),
    });
  }
  return out;
}

/** Which header buttons an order offers, given its state and the person's permissions. */
export function orderActions(state: OrderState, can: (p: string) => boolean): string[] {
  const a: string[] = [];
  if (isQuotation(state) && can('edit_sales_orders')) a.push(state === 'draft' ? 'send' : 'resend');
  if (isQuotation(state) && can('confirm_sales_orders')) a.push('confirm');
  if (state === 'sale' && can('lock_sales_orders')) a.push('lock');
  if (state === 'done' && can('lock_sales_orders')) a.push('unlock');
  if (state === 'cancel' && can('edit_sales_orders')) a.push('draft');
  if (state !== 'cancel' && state !== 'done' && can('cancel_sales_orders')) a.push('cancel');
  if (can('create_sales_orders')) a.push('duplicate');
  return a;
}

/** "3 of 10 delivered" for a line. */
export function deliveredText(l: Pick<OrderLine, 'quantity' | 'qty_delivered'>): string {
  const q = Number(l.quantity);
  const d = Number(l.qty_delivered ?? 0);
  const fmt = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return d >= q ? `${fmt(q)} delivered` : `${fmt(d)} of ${fmt(q)} delivered`;
}

// ── Queries ───────────────────────────────────────────────────────────────────────────
const keys = {
  all: ['sales'] as const,
  list: (f: OrderFilters) => ['sales', 'orders', ...scopeKey(), f] as const,
  one: (id: string) => ['sales', 'order', ...scopeKey(), id] as const,
  settings: () => ['sales', 'settings', ...scopeKey()] as const,
};

export function useInfiniteOrders(filters: OrderFilters) {
  return useInfiniteList<OrderRow>(keys.list(filters), (page, limit) =>
    api.get(`/sales/orders${toQueryString({ ...filters, page, limit })}`));
}

/** The tab counts (quotations, orders, cancelled) for the same filters. */
export function useOrderCounts(filters: OrderFilters) {
  return useQuery({
    queryKey: ['sales', 'counts', ...scopeKey(), filters],
    queryFn: () => api.get<{ counts: { quotations: number; orders: number; cancelled: number; to_invoice: number; orders_total: string } }>(
      `/sales/orders${toQueryString({ ...filters, kind: undefined, state: undefined, invoice_status: undefined, page: 1, limit: 1 })}`).then((r) => r.counts),
  });
}

export interface OrderPrintData extends OrderDetail {
  customer_region?: string | null;
  customer_city?: string | null;
  customer_subcity?: string | null;
  customer_woreda?: string | null;
  customer_kebele?: string | null;
  customer_house_number?: string | null;
  customer_zone?: string | null;
  seller: Seller;
  document_title?: { am: string; en: string; label: string; cancelled: boolean };
}

export function orderDocumentTitle(state: OrderState | string, confirmedAt?: string | null) {
  const isOrder = state === 'sale' || state === 'done' || (state === 'cancel' && Boolean(confirmedAt));
  const am = isOrder ? 'የሽያጭ ትዕዛዝ' : 'ዋጋ ማቅረቢያ';
  const en = isOrder ? 'Sales Order' : 'Quotation';
  return { am, en, label: `${am} / ${en}`, cancelled: state === 'cancel' };
}

/** Group non-section/non-note line tax amounts by tax code, preserving appearance order. */
export function taxTotalsByCode(lines: Pick<OrderLine, 'display_type' | 'tax_code' | 'tax_amount'>[]): { code: string; amount: number }[] {
  const map = new Map<string, number>();
  for (const l of lines) {
    if (l.display_type) continue;
    const code = String(l.tax_code ?? '').trim();
    if (!code) continue;
    const prev = map.get(code) ?? 0;
    map.set(code, Math.round((prev + Number(l.tax_amount ?? 0)) * 100) / 100);
  }
  return Array.from(map.entries()).map(([code, amount]) => ({ code, amount }));
}

export function useOrder(id: string | undefined) {
  return useQuery({ queryKey: keys.one(id ?? ''), queryFn: () => api.get<OrderDetail>(`/sales/orders/${id}`), enabled: !!id });
}

export function useOrderPrint(id: string | undefined) {
  return useQuery({
    queryKey: [...keys.one(id ?? ''), 'print'],
    queryFn: () => api.get<OrderPrintData>(`/sales/orders/${id}/print`),
    enabled: !!id,
  });
}

export function previewOrder(input: { customer_id?: string; price_list_id?: string; transaction_type?: TransactionType; lines: LineInput[] }) {
  return api.post<PreviewResult>('/sales/orders/preview', input);
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: keys.all });
}

export function useSaveOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: OrderInput }) =>
      id ? api.patch<OrderDetail>(`/sales/orders/${id}`, input) : api.post<OrderDetail>('/sales/orders', input),
    onSuccess: invalidate,
  });
}

export type OrderAction = 'send' | 'confirm' | 'cancel' | 'draft' | 'lock' | 'unlock' | 'duplicate';

export function useOrderAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: OrderAction; body?: Record<string, unknown> }) =>
      api.post<OrderDetail>(`/sales/orders/${id}/${action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

/** The customer takes an optional product: it becomes a line of the quotation. */
export function useAddOption() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ orderId, optionId }: { orderId: string; optionId: string }) =>
      api.post<OrderDetail>(`/sales/orders/${orderId}/options/${optionId}/add`, {}),
    onSuccess: invalidate,
  });
}

// ── Quotation templates ─────────────────────────────────────────────────────────

export interface TemplateLine {
  id?: string;
  display_type: 'section' | 'note' | null;
  is_optional: boolean;
  product_id: string | null;
  product_name?: string | null;
  name: string | null;
  quantity: string | number;
  discount_percent: string | number;
}

export interface QuotationTemplateRow {
  id: string;
  name: string;
  validity_days: number | null;
  is_active: boolean;
  products: number;
  options: number;
  updated_at?: string;
}

export interface QuotationTemplate {
  id: string;
  name: string;
  validity_days: number | null;
  notes: string | null;
  terms: string | null;
  is_active: boolean;
  lines: TemplateLine[];
}

export interface TemplateInput {
  name: string;
  validity_days?: number | null;
  notes?: string;
  terms?: string;
  is_active?: boolean;
  lines: { display_type?: 'section' | 'note'; is_optional?: boolean; product_id?: string; name?: string; quantity?: number; discount_percent?: number }[];
}

/** What the template form sends: empty rows are left out, sections and notes keep only their text. */
export function toTemplateInput(t: { name: string; validity_days: string; notes: string; terms: string; is_active: boolean; lines: TemplateLine[] }): TemplateInput {
  return {
    name: t.name.trim(),
    validity_days: t.validity_days.trim() === '' ? null : Number(t.validity_days),
    notes: t.notes,
    terms: t.terms,
    is_active: t.is_active,
    lines: t.lines.flatMap((l): TemplateInput['lines'] => {
      if (l.display_type) return String(l.name ?? '').trim() ? [{ display_type: l.display_type, name: String(l.name).trim() }] : [];
      if (!l.product_id || !(Number(l.quantity) > 0)) return [];
      return [{ product_id: l.product_id, is_optional: l.is_optional, ...(String(l.name ?? '').trim() ? { name: String(l.name).trim() } : {}),
        quantity: Number(l.quantity), discount_percent: Number(l.discount_percent || 0) }];
    }),
  };
}

const templateKeys = {
  list: (archived: boolean) => ['sales', 'templates', ...scopeKey(), archived] as const,
  one: (id: string) => ['sales', 'template', ...scopeKey(), id] as const,
};

export function useQuotationTemplates(archived = false) {
  return useQuery({
    queryKey: templateKeys.list(archived),
    queryFn: () => api.get<QuotationTemplateRow[]>(`/sales/templates${archived ? '?archived=true' : ''}`),
  });
}

export function useQuotationTemplate(id: string | undefined) {
  return useQuery({ queryKey: templateKeys.one(id ?? ''), queryFn: () => api.get<QuotationTemplate>(`/sales/templates/${id}`), enabled: !!id });
}

export function fetchQuotationTemplate(id: string) {
  return api.get<QuotationTemplate>(`/sales/templates/${id}`);
}

export function useSaveQuotationTemplate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: TemplateInput }) =>
      id ? api.put<QuotationTemplate>(`/sales/templates/${id}`, input) : api.post<QuotationTemplate>('/sales/templates', input),
    onSuccess: invalidate,
  });
}

export function useDeleteQuotationTemplate() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ id: string; archived?: boolean; deleted?: boolean }>(`/sales/templates/${id}`),
    onSuccess: invalidate,
  });
}

export function useDeleteOrder() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete<{ id: string }>(`/sales/orders/${id}`), onSuccess: invalidate });
}

export function useSalesSettings() {
  return useQuery({ queryKey: keys.settings(), queryFn: () => api.get<SalesSettings>('/sales/settings') });
}

export function useSaveSalesSettings() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (s: Partial<SalesSettings>) => api.patch<SalesSettings>('/sales/settings', s), onSuccess: invalidate });
}

export async function downloadOrdersCsv(filters: OrderFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/sales/orders/export.csv${toQueryString({ ...filters })}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filters.kind === 'quotations' ? 'quotations.csv' : 'sales-orders.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ── Deliveries (Sales <-> Inventory bridge) ──────────────────────────────────────────
export interface OrderDeliveries {
  warehouse: { id: string; name: string | null } | null;
  deliveries: { id: string; name: string; state: string; step: string | null; transfer_type: string; scheduled_date: string | null;
    done_date: string | null; is_backorder: boolean; warehouse_name: string | null }[];
  lines: { line_id: string; product_id: string; quantity: number; qty_delivered: number; to_deliver: number; on_hand: number; free?: number; reserved?: number }[];
  can_create: boolean;
}

/** What the order's invoices add up to (Sales -> Invoicing): enough for the progress bar. */
export interface OrderPaymentSummary {
  invoice_status?: InvoiceStatus;
  amount_paid?: number;
  amount_due?: number;
  invoices?: { id: string }[];
}

export function useOrderPaymentSummary(orderId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'invoicing-summary', ...scopeKey(), orderId],
    queryFn: () => api.get<OrderPaymentSummary>(`/sales/orders/${orderId}/invoices`),
    enabled: !!orderId && enabled,
  });
}

export const PROGRESS_STEPS = ['quotation', 'order', 'picking', 'packed', 'shipped', 'invoiced', 'paid'] as const;
export type ProgressStep = (typeof PROGRESS_STEPS)[number];
export const PROGRESS_LABELS: Record<ProgressStep, string> = {
  quotation: 'Quotation', order: 'Sales order', picking: 'Picking', packed: 'Packed', shipped: 'Shipped', invoiced: 'Invoiced', paid: 'Paid',
};

/**
 * Where an order is (pure; tested): Quotation -> Sales order -> Picking -> Packed -> Shipped ->
 * Invoiced -> Paid. Steps an order skips (services do not ship; a one-step delivery has no Pack)
 * are left out; `done` lists the steps reached and `current` the furthest one.
 */
export function orderProgress(
  order: { state: OrderState; delivery_status?: DeliveryStatus | null; invoice_status?: InvoiceStatus },
  deliveries?: { state: string; step: string | null; transfer_type: string }[] | null,
  payment?: { amount_due?: number; amount_paid?: number; invoices?: unknown[] } | null,
): { steps: ProgressStep[]; done: ProgressStep[]; current: ProgressStep | null } {
  const ships = order.delivery_status !== 'none';
  const outgoing = (deliveries ?? []).filter((d) => d.transfer_type === 'delivery' && d.state !== 'cancelled');
  const hasPack = outgoing.some((d) => d.step === 'pack');
  const steps = PROGRESS_STEPS.filter((s) => (ships || !['picking', 'packed', 'shipped'].includes(s)) && (s !== 'packed' || hasPack));
  if (order.state === 'cancel') return { steps, done: [], current: null };
  const done: ProgressStep[] = ['quotation'];
  if (order.state === 'sale' || order.state === 'done') {
    done.push('order');
    if (ships) {
      const picked = outgoing.some((d) => (d.step === 'pick' && d.state === 'done') || (!d.step && d.state === 'done'));
      if (picked || outgoing.some((d) => ['in_progress', 'done'].includes(d.state)) || order.delivery_status === 'partial' || order.delivery_status === 'full') done.push('picking');
      if (hasPack && outgoing.some((d) => d.step === 'pack' && d.state === 'done')) done.push('packed');
      if (order.delivery_status === 'full') {
        if (!done.includes('picking')) done.push('picking');
        if (hasPack && !done.includes('packed')) done.push('packed');
        done.push('shipped');
      }
    }
    if (order.invoice_status === 'invoiced') {
      done.push('invoiced');
      if (payment && (payment.invoices?.length ?? 1) > 0 && Number(payment.amount_due ?? 1) <= 0) done.push('paid');
    }
  }
  const reached = steps.filter((s) => done.includes(s));
  return { steps, done: reached, current: reached[reached.length - 1] ?? null };
}

export function useOrderDeliveries(orderId: string, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'deliveries', ...scopeKey(), orderId],
    queryFn: () => api.get<OrderDeliveries>(`/sales/orders/${orderId}/deliveries`),
    enabled,
  });
}

export function useCreateDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, warehouse_id }: { orderId: string; warehouse_id?: string }) =>
      api.post<OrderDeliveries>(`/sales/orders/${orderId}/deliveries`, warehouse_id ? { warehouse_id } : {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
}

// --- Down payments ---

export interface CreateDownPaymentInput {
  dp_type: 'fixed' | 'percentage';
  dp_value: number;
  product_id?: string;
}

export function useCreateDownPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, ...body }: CreateDownPaymentInput & { orderId: string }) =>
      api.post<{ invoice_id: string; invoice_name: string }>(`/sales/orders/${orderId}/down-payments`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sales'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
    },
  });
}

// --- Tax rules (regional tax configuration) ---

export type TaxType = 'vat' | 'gst' | 'state' | 'excise' | 'service' | 'withholding' | 'compound' | 'group';
export const TAX_TYPE_LABELS: Record<TaxType, string> = {
  vat: 'VAT', gst: 'GST', state: 'State tax', excise: 'Excise', service: 'Service tax', withholding: 'Withholding', compound: 'Compound', group: 'Tax group',
};

export interface TaxRule {
  id: string;
  name: string;
  code: string;
  tax_type: TaxType;
  rate: number;
  region: string | null;
  country_code: string | null;
  applies_to: 'sale' | 'purchase' | 'both';
  is_compound: boolean;
  is_group: boolean;
  sequence: number;
  active: boolean;
  components?: TaxRuleComponent[];
}

export interface TaxRuleComponent {
  id: string;
  child_tax_id: string;
  child_name: string;
  child_code: string;
  child_rate: number;
  sequence: number;
}

export interface TaxRuleInput {
  name: string;
  code: string;
  tax_type: TaxType;
  rate: number;
  region?: string;
  country_code?: string;
  applies_to?: string;
  is_compound?: boolean;
  is_group?: boolean;
  sequence?: number;
  active?: boolean;
  child_tax_ids?: string[];
}

export function useTaxRules(filters?: { country_code?: string; region?: string; tax_type?: string; applies_to?: string; search?: string }) {
  const params = new URLSearchParams();
  if (filters?.country_code) params.set('country_code', filters.country_code);
  if (filters?.region) params.set('region', filters.region);
  if (filters?.tax_type) params.set('tax_type', filters.tax_type);
  if (filters?.applies_to) params.set('applies_to', filters.applies_to);
  if (filters?.search) params.set('search', filters.search);
  const qs = params.toString();
  return useQuery({
    queryKey: ['sales', 'tax-rules', ...scopeKey(), qs],
    queryFn: () => api.get<{ data: TaxRule[]; meta: { total: number; page: number; limit: number } }>(`/sales/tax-rules${qs ? `?${qs}` : ''}`),
  });
}

export function useTaxRule(id: string | undefined) {
  return useQuery({
    queryKey: ['sales', 'tax-rules', ...scopeKey(), id],
    queryFn: () => api.get<TaxRule>(`/sales/tax-rules/${id}`),
    enabled: !!id,
  });
}

export function useSaveTaxRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: TaxRuleInput & { id?: string }) =>
      id ? api.patch<TaxRule>(`/sales/tax-rules/${id}`, body) : api.post<TaxRule>('/sales/tax-rules', body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sales', 'tax-rules'] }); },
  });
}

export function useDeleteTaxRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/sales/tax-rules/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['sales', 'tax-rules'] }); },
  });
}

// ── Customer portal ─────────────────────────────────────────────────────────────

export interface PortalToken {
  id: string;
  token: string;
  expires_at: string;
  used_at: string | null;
  signer_name: string | null;
  created_at: string;
  portal_url?: string;
}

export function useGeneratePortalLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, expiry_days }: { orderId: string; expiry_days?: number }) =>
      api.post<PortalToken>(`/sales/orders/${orderId}/portal-link`, expiry_days ? { expiry_days } : {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sales'] }),
  });
}

export function usePortalTokens(orderId: string | undefined) {
  return useQuery({
    queryKey: ['sales', 'portal-tokens', ...scopeKey(), orderId],
    queryFn: () => api.get<PortalToken[]>(`/sales/orders/${orderId}/portal-tokens`),
    enabled: !!orderId,
  });
}

// ── Carriers ────────────────────────────────────────────────────────────────────

export interface CarrierRow {
  id: string;
  name: string;
  code: string;
  carrier_type: string;
  tracking_url_template: string | null;
  is_default: boolean;
  active: boolean;
}

export function useCarriers() {
  return useQuery({
    queryKey: ['sales', 'carriers', ...scopeKey()],
    queryFn: () => api.get<{ data: CarrierRow[]; meta: { total: number } }>('/sales/carriers'),
  });
}

export function useSaveCarrier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<CarrierRow> & { id?: string }) =>
      id ? api.patch<CarrierRow>(`/sales/carriers/${id}`, body) : api.post<CarrierRow>('/sales/carriers', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sales', 'carriers'] }),
  });
}

export function useDeleteCarrier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/sales/carriers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sales', 'carriers'] }),
  });
}

// ── Phone orders ────────────────────────────────────────────────────────────────

export type PhoneOrderState = 'draft' | 'confirmed' | 'converted' | 'cancelled';

export interface PhoneOrderRow {
  id: string;
  call_id: string | null;
  order_id: string | null;
  order_name: string | null;
  transcript: string | null;
  ai_draft: Record<string, unknown> | null;
  state: PhoneOrderState;
  notes: string | null;
  created_by_name: string | null;
  created_at: string;
}

export interface PhoneOrderFilters {
  page?: number;
  limit?: number;
  state?: PhoneOrderState;
  date_from?: string;
  date_to?: string;
  search?: string;
}

export function usePhoneOrders(filters: PhoneOrderFilters = {}) {
  return useQuery({
    queryKey: ['sales', 'phone-orders', ...scopeKey(), filters],
    queryFn: () => api.get<{ data: PhoneOrderRow[]; meta: { total: number; page: number; limit: number } }>(
      `/sales/phone-orders${toQueryString({ ...filters })}`),
  });
}

export function usePhoneOrder(id: string | undefined) {
  return useQuery({
    queryKey: ['sales', 'phone-order', ...scopeKey(), id],
    queryFn: () => api.get<PhoneOrderRow>(`/sales/phone-orders/${id}`),
    enabled: !!id,
  });
}

export function useSavePhoneOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id?: string; call_id?: string; transcript?: string; notes?: string; state?: PhoneOrderState }) =>
      id ? api.patch<PhoneOrderRow>(`/sales/phone-orders/${id}`, body) : api.post<PhoneOrderRow>('/sales/phone-orders', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sales', 'phone-orders'] }),
  });
}

export function useLinkPhoneOrderToSO() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, order_id }: { id: string; order_id: string }) =>
      api.post<{ linked: boolean; order_name: string }>(`/sales/phone-orders/${id}/link-order`, { order_id }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sales'] }),
  });
}

export function useRequestAiDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<{ requested: boolean }>(`/sales/phone-orders/${id}/ai-draft`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sales', 'phone-orders'] }),
  });
}

// ── Exchange rates ──────────────────────────────────────────────────────────────

export interface ExchangeRateRow {
  id: string;
  from_currency: string;
  to_currency: string;
  rate: number;
  rate_date: string;
  source: string;
}

export function useExchangeRates(filters: { from_currency?: string; to_currency?: string; page?: number; limit?: number } = {}) {
  return useQuery({
    queryKey: ['sales', 'exchange-rates', ...scopeKey(), filters],
    queryFn: () => api.get<{ data: ExchangeRateRow[]; meta: { total: number; page: number; limit: number } }>(
      `/sales/exchange-rates${toQueryString(filters)}`),
  });
}

export function useSetExchangeRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { from_currency: string; to_currency: string; rate: number; rate_date: string }) =>
      api.post<ExchangeRateRow>('/sales/exchange-rates', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['sales', 'exchange-rates'] }),
  });
}

// ── Enhanced reports ────────────────────────────────────────────────────────────

export interface QuoteConversionReport {
  from: string;
  to: string;
  total_quotes: number;
  confirmed: number;
  conversion_rate_pct: number;
  by_salesperson: { name: string; quotes: number; confirmed: number; rate: number }[];
  by_month: { month: string; quotes: number; confirmed: number; rate: number }[];
}

export interface OrderToDeliveryReport {
  from: string;
  to: string;
  avg_days: number | null;
  median_days: number | null;
  by_salesperson: { name: string; avg_days: number; order_count: number }[];
  by_month: { month: string; avg_days: number }[];
}

export interface OrderToCashReport {
  from: string;
  to: string;
  avg_days: number | null;
  median_days: number | null;
  by_salesperson: { name: string; avg_days: number }[];
  by_month: { month: string; avg_days: number }[];
}



