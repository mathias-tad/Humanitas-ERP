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
export const TRANSACTION_TYPES = ['B2C', 'B2B', 'B2G', 'G2C', 'G2B', 'G2G', 'EXP'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];
export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  B2C: 'B2C · consumer', B2B: 'B2B · business', B2G: 'B2G · government buyer (half the VAT withheld)',
  G2C: 'G2C · government seller to consumer (zero-rated)', G2B: 'G2B · government seller to business (zero-rated)',
  G2G: 'G2G · government to government', EXP: 'EXP · export (zero-rated)',
};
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
  company_id: string | null;
  branch_id: string | null;
  warnings?: string[];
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
}

export interface SalesSettings {
  quotation_validity_days: number;
  credit_limit_check: 'off' | 'warn' | 'block';
  lock_confirmed_orders: boolean;
  default_terms: string | null;
  invoice_policy: InvoicePolicy;
}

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
export function money(v: string | number | null | undefined, currency?: string): string {
  const n = Number(v ?? 0);
  const s = (Number.isFinite(n) ? n : 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency ? `${s} ${currency}` : s;
}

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
  lines: { line_id: string; product_id: string; quantity: number; qty_delivered: number; to_deliver: number; on_hand: number }[];
  can_create: boolean;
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
