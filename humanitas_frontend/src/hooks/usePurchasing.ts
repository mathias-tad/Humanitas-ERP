import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { API_BASE_URL } from '@/config/api.config';
import { getAuthHeaders } from '@/context/AuthContext';
import { scopeKey, toQueryString } from '@/hooks/useProducts';
import { useInfiniteList } from '@/components/platform/InfiniteList';
import type { PrintSeller } from '@/lib/printFormat';
export { money } from '@/lib/printFormat';

// ── Types (mirror /purchasing/orders, featureslist §3) ─────────────────────────────────
export const PURCHASE_STATES = ['draft', 'sent', 'to_approve', 'purchase', 'done', 'cancel'] as const;
export type PurchaseState = (typeof PURCHASE_STATES)[number];
export const PURCHASE_STATE_LABELS: Record<PurchaseState, string> = {
  draft: 'Request for quotation', sent: 'Request sent', to_approve: 'To approve', purchase: 'Purchase order', done: 'Locked', cancel: 'Cancelled',
};

export type ReceiptStatus = 'none' | 'nothing' | 'partial' | 'full';
export const RECEIPT_LABELS: Record<ReceiptStatus, string> = { none: '', nothing: 'Nothing received', partial: 'Partly received', full: 'Fully received' };

/** What the vendor charges on top of the price: Ethiopian VAT and turnover tax (the same table as the API). */
export const PURCHASE_TAX_RATES = { VAT15: 15, VAT0: 0, VATEX: 0, TOT2: 2, TOT10: 10 } as const;
export type PurchaseTaxCode = keyof typeof PURCHASE_TAX_RATES;
export const PURCHASE_TAX_CODES = Object.keys(PURCHASE_TAX_RATES) as PurchaseTaxCode[];
export const PURCHASE_TAX_LABELS: Record<PurchaseTaxCode, string> = {
  VAT15: 'VAT 15%', VAT0: 'VAT 0%', VATEX: 'VAT exempt', TOT2: 'TOT 2%', TOT10: 'TOT 10%',
};

export interface PurchaseRow {
  id: string;
  name: string;
  state: PurchaseState;
  vendor_id: string;
  vendor_name: string;
  vendor_reference: string | null;
  order_date: string;
  date_planned: string | null;
  confirmed_at: string | null;
  buyer_id: string | null;
  buyer_name: string | null;
  currency: string;
  amount_untaxed: string;
  amount_tax: string;
  amount_total: string;
  origin: string | null;
  receipt_status: ReceiptStatus;
}

export interface PurchaseLine {
  id?: string;
  display_type: 'section' | 'note' | null;
  product_id: string | null;
  product_name?: string | null;
  product_type?: string | null;
  sku?: string | null;
  name: string;
  vendor_product_code?: string | null;
  quantity: string | number;
  unit_price: string | number;
  price_source?: 'vendor' | 'cost' | 'manual';
  discount_percent: string | number;
  tax_code: PurchaseTaxCode | null;
  pre_tax_value?: string | number;
  tax_amount?: string | number;
  total?: string | number;
  date_planned?: string | null;
  qty_received?: string | number;
  uom_name?: string | null;
}

export type PurchaseAction = 'send' | 'confirm' | 'request_approval' | 'approve' | 'cancel' | 'draft' | 'lock' | 'unlock' | 'duplicate';

export interface PurchaseDetail extends PurchaseRow {
  vendor_tin: string | null;
  vendor_vat_number: string | null;
  vendor_phone?: string | null;
  vendor_email?: string | null;
  vendor_city?: string | null;
  warehouse_id: string | null;
  warehouse_name?: string | null;
  payment_terms_days: number;
  notes: string | null;
  terms: string | null;
  cancel_reason: string | null;
  approved_at: string | null;
  approved_by_name?: string | null;
  state_label: string;
  receipt_label: string;
  needs_approval: boolean;
  actions: string[];
  lines: PurchaseLine[];
  company_id: string | null;
  branch_id: string | null;
}

export interface PurchasePrintData extends PurchaseDetail {
  buyer: PrintSeller;
  vendor_address: { city: string | null; subcity: string | null; zone: string | null; woreda: string | null; kebele: string | null; house_number: string | null; region: string | null } | null;
  document_title: { am: string; en: string };
}

export interface PurchaseLineInput {
  id?: string;
  display_type?: 'section' | 'note';
  product_id?: string;
  name?: string;
  quantity?: number;
  unit_price?: number;
  discount_percent?: number;
  tax_code?: PurchaseTaxCode;
  date_planned?: string;
}

export interface PurchaseInput {
  vendor_id?: string;
  vendor_reference?: string;
  buyer_id?: string | null;
  warehouse_id?: string | null;
  date_planned?: string | null;
  origin?: string;
  payment_terms_days?: number;
  notes?: string;
  terms?: string;
  lines?: PurchaseLineInput[];
}

export interface PurchaseFilters {
  kind?: 'rfqs' | 'orders';
  state?: PurchaseState;
  /** to_receive: goods still to arrive (nothing or partly received). */
  receipt_status?: 'nothing' | 'partial' | 'full' | 'to_receive';
  vendor_id?: string;
  search?: string;
  from?: string;
  to?: string;
}

export interface PurchaseCounts {
  rfqs: number;
  to_approve: number;
  orders: number;
  to_receive: number;
  orders_total: string;
}

export interface PurchaseSettings {
  approval_amount: string | number | null;
  default_lead_days: number;
  lock_received_orders: boolean;
  default_terms: string | null;
}

export interface VendorPrice {
  id: string;
  product_id: string;
  product_name: string;
  sku: string | null;
  vendor_id: string;
  vendor_name: string;
  sequence: number;
  vendor_product_code: string | null;
  vendor_product_name: string | null;
  min_quantity: string | number;
  price: string | number;
  lead_days: number;
  valid_from: string | null;
  valid_to: string | null;
}

export interface VendorPriceInput {
  product_id: string;
  vendor_id: string;
  sequence?: number;
  vendor_product_code?: string;
  vendor_product_name?: string;
  min_quantity?: number;
  price: number;
  lead_days?: number;
  valid_from?: string | null;
  valid_to?: string | null;
}

export interface VendorQuote {
  source: 'vendor' | 'cost';
  unit_price: number;
  vendor_product_code: string | null;
  vendor_product_name: string | null;
  date_planned: string | null;
  min_quantity: number;
}

// ── Pure helpers (tested) ─────────────────────────────────────────────────────────────
export const isRfq = (state: PurchaseState | string) => state === 'draft' || state === 'sent';
export const isPurchaseConfirmed = (state: PurchaseState | string) => state === 'purchase' || state === 'done';

const r2 = (v: number) => Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;

/** The tax a vendor charges by default: VAT 15% from a VAT-registered vendor, else turnover tax (2% goods, 10% services). */
export function defaultPurchaseTax(vendorVatNumber: string | null | undefined, productType: string | null | undefined): PurchaseTaxCode {
  if (String(vendorVatNumber ?? '').trim()) return 'VAT15';
  return productType === 'service' ? 'TOT10' : 'TOT2';
}

/** A line's value before tax, its tax and its total (the API's rule, so the form shows the saved figures). */
export function purchaseLineAmounts(quantity: number | string, unitPrice: number | string, discountPercent: number | string, taxCode: string | null | undefined) {
  const preTax = r2(Number(quantity || 0) * Number(unitPrice || 0) * (1 - Number(discountPercent || 0) / 100));
  const rate = PURCHASE_TAX_RATES[(taxCode ?? 'VATEX') as PurchaseTaxCode] ?? 0;
  const tax = r2((preTax * rate) / 100);
  return { pre_tax_value: preTax, tax_amount: tax, total: r2(preTax + tax) };
}

/** Untaxed, tax per code and total of the product lines. */
export function purchaseTotals(lines: Pick<PurchaseLine, 'display_type' | 'quantity' | 'unit_price' | 'discount_percent' | 'tax_code'>[]) {
  let untaxed = 0;
  const byCode = new Map<string, number>();
  for (const l of lines) {
    if (l.display_type || !(Number(l.quantity) > 0)) continue;
    const a = purchaseLineAmounts(l.quantity, l.unit_price, l.discount_percent, l.tax_code);
    untaxed += a.pre_tax_value;
    if (l.tax_code) byCode.set(l.tax_code, r2((byCode.get(l.tax_code) ?? 0) + a.tax_amount));
  }
  const taxes = [...byCode.entries()].map(([code, amount]) => ({ code, amount }));
  const tax = r2(taxes.reduce((s, t) => s + t.amount, 0));
  return { untaxed: r2(untaxed), taxes, tax, total: r2(untaxed + tax) };
}

/** The lines the form holds, as the API takes them: empty rows dropped, an untouched price left to the vendor price list. */
export function toPurchaseLineInputs(lines: (Partial<PurchaseLine> & { price_typed?: boolean })[]): PurchaseLineInput[] {
  const out: PurchaseLineInput[] = [];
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
      ...(l.tax_code ? { tax_code: l.tax_code } : {}),
      ...(l.date_planned ? { date_planned: String(l.date_planned).slice(0, 10) } : {}),
    });
  }
  return out;
}

/** "3 of 10 received" for a line. */
export function receivedText(l: Pick<PurchaseLine, 'quantity' | 'qty_received'>): string {
  const q = Number(l.quantity);
  const d = Number(l.qty_received ?? 0);
  const fmt = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return d >= q ? `${fmt(q)} received` : `${fmt(d)} of ${fmt(q)} received`;
}

/** Status bar steps: Request -> Sent -> (To approve) -> Purchase order -> Received. */
export function purchaseProgress(state: PurchaseState, receipt: ReceiptStatus | null | undefined, needsApproval: boolean) {
  const steps = ['draft', 'sent', ...(needsApproval || state === 'to_approve' ? ['to_approve'] : []), 'purchase', ...(receipt && receipt !== 'none' ? ['received'] : [])];
  const order = ['draft', 'sent', 'to_approve', 'purchase', 'received'];
  const at = state === 'done' ? 'purchase' : state === 'cancel' ? null : state;
  const current = at === 'purchase' && receipt === 'full' ? 'received' : at;
  const idx = current ? order.indexOf(current) : -1;
  return { steps, current, done: steps.filter((s) => order.indexOf(s) <= idx) };
}

export const PROGRESS_LABELS: Record<string, string> = {
  draft: 'Request', sent: 'Request sent', to_approve: 'To approve', purchase: 'Purchase order', received: 'Received',
};

// ── Queries ───────────────────────────────────────────────────────────────────────────
const keys = {
  all: ['purchasing'] as const,
  list: (f: PurchaseFilters) => ['purchasing', 'orders', ...scopeKey(), f] as const,
  one: (id: string) => ['purchasing', 'order', ...scopeKey(), id] as const,
  settings: () => ['purchasing', 'settings', ...scopeKey()] as const,
  prices: (f: object) => ['purchasing', 'vendor-prices', ...scopeKey(), f] as const,
};

export function useInfinitePurchaseOrders(filters: PurchaseFilters) {
  return useInfiniteList<PurchaseRow>(keys.list(filters), (page, limit) =>
    api.get(`/purchasing/orders${toQueryString({ ...filters, page, limit })}`));
}

/** Tab counts (requests, to approve, orders, to receive) for the same search. */
export function usePurchaseCounts(filters: PurchaseFilters) {
  return useQuery({
    queryKey: ['purchasing', 'counts', ...scopeKey(), filters],
    queryFn: () => api.get<{ counts: PurchaseCounts }>(
      `/purchasing/orders${toQueryString({ ...filters, kind: undefined, state: undefined, receipt_status: undefined, page: 1, limit: 1 })}`).then((r) => r.counts),
  });
}

export function usePurchaseOrder(id: string | undefined) {
  return useQuery({ queryKey: keys.one(id ?? ''), queryFn: () => api.get<PurchaseDetail>(`/purchasing/orders/${id}`), enabled: !!id });
}

export function usePurchasePrint(id: string | undefined) {
  return useQuery({ queryKey: [...keys.one(id ?? ''), 'print'], queryFn: () => api.get<PurchasePrintData>(`/purchasing/orders/${id}/print`), enabled: !!id });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: keys.all });
}

export function useSavePurchaseOrder() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PurchaseInput }) =>
      id ? api.patch<PurchaseDetail>(`/purchasing/orders/${id}`, input) : api.post<PurchaseDetail>('/purchasing/orders', input),
    onSuccess: invalidate,
  });
}

/** Header actions. "Request approval" posts to confirm: the API sends a large order to approval. */
export function usePurchaseAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: PurchaseAction; body?: Record<string, unknown> }) =>
      api.post<PurchaseDetail>(`/purchasing/orders/${id}/${action === 'request_approval' ? 'confirm' : action}`, body ?? {}),
    onSuccess: invalidate,
  });
}

export function useDeletePurchaseOrder() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/purchasing/orders/${id}`), onSuccess: invalidate });
}

export async function downloadPurchaseCsv(filters: PurchaseFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/purchasing/orders/export.csv${toQueryString({ ...filters })}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filters.kind === 'rfqs' ? 'requests-for-quotation.csv' : 'purchase-orders.csv';
  a.click();
  URL.revokeObjectURL(url);
}

/** The price a line gets from this vendor for this quantity (vendor price list, else the product's cost). */
export function fetchVendorQuote(vendorId: string, productId: string, quantity: number) {
  return api.get<VendorQuote>(`/purchasing/vendor-prices/quote${toQueryString({ vendor_id: vendorId, product_id: productId, quantity })}`);
}

export function usePurchaseSettings() {
  return useQuery({ queryKey: keys.settings(), queryFn: () => api.get<PurchaseSettings>('/purchasing/settings') });
}

export function useSavePurchaseSettings() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: Partial<PurchaseSettings>) => api.put<PurchaseSettings>('/purchasing/settings', input), onSuccess: invalidate });
}

export function useVendorPrices(filters: { product_id?: string; vendor_id?: string; search?: string }) {
  return useQuery({ queryKey: keys.prices(filters), queryFn: () => api.get<VendorPrice[]>(`/purchasing/vendor-prices${toQueryString(filters)}`) });
}

export function useSaveVendorPrice() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: VendorPriceInput }) =>
      id ? api.put<VendorPrice>(`/purchasing/vendor-prices/${id}`, input) : api.post<VendorPrice>('/purchasing/vendor-prices', input),
    onSuccess: invalidate,
  });
}

export function useDeleteVendorPrice() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (id: string) => api.delete(`/purchasing/vendor-prices/${id}`), onSuccess: invalidate });
}

/** One request for quotation per preferred vendor for what replenishment needs. */
export interface RfqsFromNeedsResult {
  created: { id: string; name: string; vendor_name: string; lines: number }[];
  without_vendor: { product_id: string; name: string }[];
}

export function useRfqsFromNeeds() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (needs: { product_id: string; quantity: number; warehouse_id?: string }[]) =>
      api.post<RfqsFromNeedsResult>('/purchasing/orders/from-needs', { needs }),
    onSuccess: invalidate,
  });
}

// ── Receipts (Purchasing <-> Inventory bridge) ──────────────────────────────────────
export interface OrderReceipts {
  receipts: { id: string; name: string; state: string; transfer_type: string; scheduled_date: string | null; done_date: string | null;
    is_backorder: boolean; warehouse_name: string | null }[];
  lines: { line_id: string; product_id: string; quantity: number; qty_received: number; to_receive: number }[];
  can_create: boolean;
}

export function useOrderReceipts(orderId: string, enabled = true) {
  return useQuery({
    queryKey: ['purchasing', 'receipts', ...scopeKey(), orderId],
    queryFn: () => api.get<OrderReceipts>(`/purchasing/orders/${orderId}/receipts`),
    enabled,
  });
}

export function useCreateReceipt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, warehouse_id }: { orderId: string; warehouse_id?: string }) =>
      api.post<OrderReceipts>(`/purchasing/orders/${orderId}/receipts`, warehouse_id ? { warehouse_id } : {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['purchasing'] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
    },
  });
}

// ── Alternative requests for quotation (Odoo "Alternatives") ────────────────────────────

export interface PurchaseAlternative {
  id: string;
  name: string;
  vendor_id: string;
  vendor_name: string;
  state: PurchaseState;
  state_label: string;
  amount_untaxed: number;
  amount_total: number;
  currency: string;
  date_planned: string | null;
}

export interface CompareCell {
  orderId: string;
  quantity: number;
  unitPrice: number;
  netUnitPrice: number;
  subtotal: number;
  datePlanned: string | null;
  best: boolean;
}

export interface PurchaseComparison {
  orders: { orderId: string; name: string; vendorName: string; state: PurchaseState; currency: string; amountUntaxed: number; amountTotal: number;
    datePlanned: string | null; productsOffered: number; complete: boolean }[];
  rows: { key: string; productId: string | null; name: string; cells: Record<string, CompareCell | null> }[];
  cheapestOrderId: string | null;
  earliestOrderId: string | null;
}

export function usePurchaseAlternatives(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: [...keys.one(id ?? ''), 'alternatives'],
    queryFn: () => api.get<PurchaseAlternative[]>(`/purchasing/orders/${id}/alternatives`),
    enabled: !!id && enabled,
  });
}

export function usePurchaseComparison(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...keys.one(id ?? ''), 'compare'],
    queryFn: () => api.get<PurchaseComparison>(`/purchasing/orders/${id}/compare`),
    enabled: !!id && enabled,
  });
}

export function useAlternativeAction() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, action, vendorId }: { id: string; action: 'create' | 'choose' | 'unlink'; vendorId?: string }) =>
      action === 'create'
        ? api.post<PurchaseDetail>(`/purchasing/orders/${id}/alternatives`, { vendor_id: vendorId })
        : api.post<unknown>(`/purchasing/orders/${id}/${action === 'choose' ? 'choose' : 'unlink-alternative'}`, {}),
    onSuccess: invalidate,
  });
}
