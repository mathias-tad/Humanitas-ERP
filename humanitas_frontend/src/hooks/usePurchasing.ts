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

// ── Landed costs ─────────────────────────────────────────────────────────────────
export const ALLOCATION_METHODS = ['by_value', 'by_quantity', 'by_weight', 'by_volume', 'equal'] as const;
export type AllocationMethod = (typeof ALLOCATION_METHODS)[number];
export const ALLOCATION_METHOD_LABELS: Record<AllocationMethod, string> = {
  by_value: 'By value', by_quantity: 'By quantity', by_weight: 'By weight', by_volume: 'By volume', equal: 'Equal',
};
export const COST_TYPES = ['freight', 'insurance', 'customs_duty', 'clearing', 'other'] as const;
export type CostType = (typeof COST_TYPES)[number];
export const COST_TYPE_LABELS: Record<CostType, string> = {
  freight: 'Freight', insurance: 'Insurance', customs_duty: 'Customs duty', clearing: 'Clearing', other: 'Other',
};

export type LandedCostState = 'draft' | 'posted' | 'cancelled';
export const LANDED_COST_STATE_LABELS: Record<LandedCostState, string> = {
  draft: 'Draft', posted: 'Posted', cancelled: 'Cancelled',
};

export interface LandedCostRow {
  id: string;
  name: string | null;
  state: LandedCostState;
  vendor_bill_id: string | null;
  date: string;
  allocation_method: AllocationMethod;
  amount_total: string | number;
  company_id: string | null;
  branch_id: string | null;
  posted_at: string | null;
  cancelled_at: string | null;
  created_at: string;
}

export interface LandedCostLine {
  id: string;
  name: string;
  cost_type: CostType;
  amount: string | number;
  vendor_bill_line_id: string | null;
}

export interface LandedCostReceipt {
  id: string;
  transfer_id: string;
  transfer_name: string;
  transfer_state: string;
}

export interface LandedCostAdjustment {
  id: string;
  cost_line_id: string;
  move_id: string;
  product_id: string;
  product_name: string;
  original_value: string | number;
  additional_cost: string | number;
  new_cost: string | number;
}

export interface LandedCostDetail extends LandedCostRow {
  notes: string | null;
  cancel_reason: string | null;
  lines: LandedCostLine[];
  receipts: LandedCostReceipt[];
  adjustments: LandedCostAdjustment[];
}

export interface LandedCostLineInput {
  id?: string;
  name: string;
  cost_type: string;
  amount: number;
  vendor_bill_line_id?: string;
}

export interface LandedCostInput {
  vendor_bill_id?: string;
  date?: string;
  allocation_method?: string;
  notes?: string;
  company_id?: string;
  branch_id?: string;
  lines?: LandedCostLineInput[];
  receipt_ids?: string[];
}

export interface LandedCostFilters {
  state?: string;
  search?: string;
}

const lcKeys = {
  all: ['purchasing', 'landed-costs'] as const,
  list: (f: LandedCostFilters) => ['purchasing', 'landed-costs', ...scopeKey(), f] as const,
  one: (id: string) => ['purchasing', 'landed-cost', ...scopeKey(), id] as const,
};

export function useInfiniteLandedCosts(filters: LandedCostFilters) {
  return useInfiniteList<LandedCostRow>(lcKeys.list(filters), (page, limit) =>
    api.get(`/purchasing/landed-costs${toQueryString({ ...filters, page, limit })}`));
}

export function useLandedCost(id: string | undefined) {
  return useQuery({ queryKey: lcKeys.one(id ?? ''), queryFn: () => api.get<LandedCostDetail>(`/purchasing/landed-costs/${id}`), enabled: !!id });
}

export function useSaveLandedCost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: LandedCostInput }) =>
      id ? api.patch<LandedCostDetail>(`/purchasing/landed-costs/${id}`, input) : api.post<LandedCostDetail>('/purchasing/landed-costs', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: lcKeys.all }),
  });
}

export function useLandedCostAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'post' | 'cancel'; body?: Record<string, unknown> }) =>
      api.post<LandedCostDetail>(`/purchasing/landed-costs/${id}/${action}`, body ?? {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: lcKeys.all }),
  });
}

export function useDeleteLandedCost() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => api.delete(`/purchasing/landed-costs/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: lcKeys.all }) });
}

// ── Purchase requisitions ─────────────────────────────────────────────────────────
export const REQUISITION_STATES = ['draft', 'to_approve', 'approved', 'rejected', 'done', 'cancel'] as const;
export type RequisitionState = (typeof REQUISITION_STATES)[number];
export const REQUISITION_STATE_LABELS: Record<RequisitionState, string> = {
  draft: 'Draft', to_approve: 'To Approve', approved: 'Approved', rejected: 'Rejected', done: 'Done', cancel: 'Cancelled',
};

export interface RequisitionRow {
  id: string;
  name: string;
  state: RequisitionState;
  state_label: string;
  requester_id: string;
  requester_name: string;
  department: string | null;
  description: string | null;
  priority: string;
  required_date: string | null;
  amount_estimated: string | number;
  currency: string;
  approval_request_id: string | null;
  purchase_order_id: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejected_by: string | null;
  rejected_at: string | null;
  reject_reason: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  company_id: string | null;
  branch_id: string | null;
  created_at: string;
}

export interface RequisitionLine {
  id: string;
  product_id: string | null;
  product_name: string | null;
  sku: string | null;
  name: string;
  quantity: string | number;
  uom_id: string | null;
  uom_name: string | null;
  estimated_price: string | number;
  notes: string | null;
}

export interface RequisitionDetail extends RequisitionRow {
  notes: string | null;
  approved_by_name: string | null;
  rejected_by_name: string | null;
  lines: RequisitionLine[];
  approval: { id: string; status: string; current_step_order: number; total_steps: number; workflow_type: string } | null;
}

export interface RequisitionLineInput {
  id?: string;
  product_id?: string;
  name: string;
  quantity: number;
  uom_id?: string;
  estimated_price?: number;
  notes?: string;
}

export interface RequisitionInput {
  description?: string;
  department?: string;
  priority?: string;
  required_date?: string;
  notes?: string;
  company_id?: string;
  branch_id?: string;
  lines: RequisitionLineInput[];
}

export interface RequisitionFilters {
  state?: string;
  search?: string;
  requester_id?: string;
}

const prKeys = {
  all: ['purchasing', 'requisitions'] as const,
  list: (f: RequisitionFilters) => ['purchasing', 'requisitions', ...scopeKey(), f] as const,
  one: (id: string) => ['purchasing', 'requisition', ...scopeKey(), id] as const,
};

export function useInfiniteRequisitions(filters: RequisitionFilters) {
  return useInfiniteList<RequisitionRow>(prKeys.list(filters), (page, limit) =>
    api.get(`/purchasing/requisitions${toQueryString({ ...filters, page, limit })}`));
}

export function useRequisition(id: string | undefined) {
  return useQuery({ queryKey: prKeys.one(id ?? ''), queryFn: () => api.get<RequisitionDetail>(`/purchasing/requisitions/${id}`), enabled: !!id });
}

export function useSaveRequisition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: RequisitionInput }) =>
      id ? api.patch<RequisitionDetail>(`/purchasing/requisitions/${id}`, input) : api.post<RequisitionDetail>('/purchasing/requisitions', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: prKeys.all }),
  });
}

export function useRequisitionAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'submit' | 'approve' | 'reject' | 'cancel' | 'convert'; body?: Record<string, unknown> }) =>
      api.post<RequisitionDetail>(`/purchasing/requisitions/${id}/${action}`, body ?? {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: prKeys.all });
      qc.invalidateQueries({ queryKey: keys.all });
    },
  });
}

export function useDeleteRequisition() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => api.delete(`/purchasing/requisitions/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: prKeys.all }) });
}

export async function downloadRequisitionsCsv(filters: RequisitionFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/purchasing/requisitions/export.csv${toQueryString({ ...filters })}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'purchase-requisitions.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ── Purchase agreements (blanket orders & calls for tender) ──────────────────────
export type AgreementType = 'blanket' | 'tender';
export type AgreementState = 'draft' | 'confirmed' | 'closed' | 'cancel';
export const AGREEMENT_TYPE_LABELS: Record<AgreementType, string> = { blanket: 'Blanket Order', tender: 'Call for Tender' };
export const AGREEMENT_STATE_LABELS: Record<AgreementState, string> = { draft: 'Draft', confirmed: 'Confirmed', closed: 'Closed', cancel: 'Cancelled' };

export interface AgreementRow {
  id: string;
  name: string;
  agreement_type: AgreementType;
  state: AgreementState;
  vendor_id: string | null;
  vendor_name: string | null;
  buyer_id: string | null;
  buyer_name: string | null;
  start_date: string | null;
  end_date: string | null;
  amount_limit: string | number | null;
  amount_ordered: string | number;
  currency: string;
  line_count: number;
  created_at: string;
}

export interface AgreementLine {
  id: string;
  product_id: string | null;
  product_name: string | null;
  sku: string | null;
  name: string;
  quantity: string | number;
  ordered_qty: string | number;
  unit_price: string | number;
  uom_name: string | null;
  tax_code: PurchaseTaxCode | null;
}

export interface AgreementDetail extends AgreementRow {
  notes: string | null;
  terms: string | null;
  cancel_reason: string | null;
  state_label: string;
  actions: string[];
  lines: AgreementLine[];
  company_id: string | null;
  branch_id: string | null;
}

export interface AgreementLineInput {
  id?: string;
  product_id?: string;
  name?: string;
  quantity?: number;
  unit_price?: number;
  uom_id?: string;
  tax_code?: string;
  sequence?: number;
}

export interface AgreementInput {
  agreement_type?: AgreementType;
  vendor_id?: string;
  buyer_id?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  amount_limit?: number | null;
  currency?: string;
  notes?: string;
  terms?: string;
  lines?: AgreementLineInput[];
}

export interface AgreementFilters {
  search?: string;
  agreement_type?: AgreementType;
  state?: string;
  vendor_id?: string;
}

const agKeys = {
  all: ['purchasing', 'agreements'] as const,
  list: (f: AgreementFilters) => ['purchasing', 'agreements', ...scopeKey(), f] as const,
  one: (id: string) => ['purchasing', 'agreement', ...scopeKey(), id] as const,
};

export function useAgreementList(filters: AgreementFilters) {
  return useInfiniteList<AgreementRow>(agKeys.list(filters), (page, limit) =>
    api.get(`/purchasing/agreements${toQueryString({ ...filters, page, limit })}`));
}

export function useAgreement(id: string | undefined) {
  return useQuery({ queryKey: agKeys.one(id ?? ''), queryFn: () => api.get<AgreementDetail>(`/purchasing/agreements/${id}`), enabled: !!id });
}

export function useSaveAgreement() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: AgreementInput }) =>
      id ? api.patch<AgreementDetail>(`/purchasing/agreements/${id}`, input) : api.post<AgreementDetail>('/purchasing/agreements', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: agKeys.all }),
  });
}

export function useAgreementAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'confirm' | 'close' | 'cancel' | 'draft' | 'new-order'; body?: Record<string, unknown> }) =>
      api.post<AgreementDetail>(`/purchasing/agreements/${id}/${action}`, body ?? {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: agKeys.all });
      qc.invalidateQueries({ queryKey: keys.all });
    },
  });
}

export function useDeleteAgreement() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => api.delete(`/purchasing/agreements/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: agKeys.all }) });
}

export async function downloadAgreementsCsv(filters: AgreementFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/purchasing/agreements/export.csv${toQueryString({ ...filters })}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'purchase-agreements.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ── Vendor scorecards & directory ────────────────────────────────────────────────
export interface VendorScorecard {
  id: string;
  vendor_name: string;
  vendor_tin: string | null;
  on_time_score: number | null;
  price_score: number | null;
  quality_score: number | null;
  responsiveness_score: number | null;
  overall_score: number | null;
  total_orders: number;
  total_returns: number;
  last_calculated_at: string | null;
}

export interface VendorScorecardDetail {
  vendor_name: string;
  vendor_tin: string | null;
  vendor_phone: string | null;
  vendor_email: string | null;
  on_time_score: number | null;
  price_score: number | null;
  quality_score: number | null;
  responsiveness_score: number | null;
  overall_score: number | null;
  total_orders: number;
  total_returns: number;
  last_calculated_at: string | null;
  order_history: { id: string; name: string; amount_total: string | number; date: string; on_time: boolean }[];
  return_history: { id: string; name: string; amount: string | number; date: string }[];
}

const vsKeys = {
  all: ['purchasing', 'vendor-scorecards'] as const,
  list: (f: { search?: string }) => ['purchasing', 'vendor-scorecards', ...scopeKey(), f] as const,
  one: (id: string) => ['purchasing', 'vendor-scorecard', ...scopeKey(), id] as const,
};

export function useVendorScorecardList(filters: { search?: string; page?: number; limit?: number } = {}) {
  return useInfiniteList<VendorScorecard>(vsKeys.list({ search: filters.search }), (page, limit) =>
    api.get(`/purchasing/vendors${toQueryString({ search: filters.search, page, limit })}`));
}

export function useVendorScorecard(id: string | undefined) {
  return useQuery({ queryKey: vsKeys.one(id ?? ''), queryFn: () => api.get<VendorScorecardDetail>(`/purchasing/vendors/${id}`), enabled: !!id });
}

export function useCalculateScorecard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, period }: { id: string; period: string }) => api.post(`/purchasing/vendors/${id}/scorecard`, { period }),
    onSuccess: () => qc.invalidateQueries({ queryKey: vsKeys.all }),
  });
}

export async function downloadVendorScorecardsCsv(): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/purchasing/vendors/export.csv`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vendor-scorecards.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ── Purchasing reports ───────────────────────────────────────────────────────────
export interface PurchaseSummary {
  total_orders: number;
  total_value: string | number;
  avg_order_value: string | number;
  total_returns: number;
  return_rate: number;
  pending_orders: number;
  overdue_orders: number;
}

export interface SpendByVendor {
  vendor_id: string;
  vendor_name: string;
  total: string | number;
  order_count: number;
  percentage: number;
}

export interface SpendByCategory {
  category_id: string | null;
  category_name: string;
  total: string | number;
  percentage: number;
}

export interface SpendOverTime {
  period: string;
  total: string | number;
  order_count: number;
}

export interface OrderCycleTime {
  avg_days_to_confirm: number;
  avg_days_to_receive: number;
  avg_lead_time: number;
}

type ReportRange = { from?: string; to?: string };
const rpKeys = {
  all: ['purchasing', 'reports'] as const,
  dashboard: (r: ReportRange) => ['purchasing', 'reports', 'dashboard', ...scopeKey(), r] as const,
};

export interface PurchasingDashboard {
  orders: PurchaseSummary;
  requisitions: Record<string, number>;
  agreements: Record<string, number>;
  returns: Record<string, number>;
  top_vendors: SpendByVendor[];
  top_products: { id: string; name: string; sku: string | null; total_qty: string | number; total_value: string | number }[];
  monthly_spend: SpendOverTime[];
}

export function usePurchasingDashboard(range: ReportRange = {}) {
  return useQuery({ queryKey: rpKeys.dashboard(range), queryFn: () => api.get<PurchasingDashboard>(`/purchasing/reports${toQueryString(range)}`) });
}

export async function downloadPurchaseReportCsv(range: ReportRange = {}): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/purchasing/reports/export.csv${toQueryString(range)}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'purchasing-report.csv';
  a.click();
  URL.revokeObjectURL(url);
}

// ── Purchase returns (full workflow) ─────────────────────────────────────────────
export const PURCHASE_RETURN_STATES = ['draft', 'approved', 'received', 'inspected', 'done', 'cancel'] as const;
export type PurchaseReturnState = (typeof PURCHASE_RETURN_STATES)[number];
export const PURCHASE_RETURN_STATE_LABELS: Record<PurchaseReturnState, string> = {
  draft: 'Draft', approved: 'Approved', received: 'Received', inspected: 'Inspected', done: 'Done', cancel: 'Cancelled',
};

export interface PurchaseReturnReason {
  id: string;
  name: string;
  description: string | null;
  requires_inspection: boolean;
  is_active: boolean;
}

export interface PurchaseReturnRow {
  id: string;
  name: string;
  state: PurchaseReturnState;
  vendor_id: string;
  vendor_name: string;
  order_id: string | null;
  order_name: string | null;
  reason_id: string | null;
  reason_name: string | null;
  reason_notes: string | null;
  line_count: number;
  amount_total: string | number;
  credit_note_id: string | null;
  credit_note_name: string | null;
  transfer_id?: string | null;
  transfer_name?: string | null;
  transfer_state?: string | null;
  created_at: string;
}

export interface PurchaseReturnLine {
  id: string;
  product_id: string | null;
  product_name: string | null;
  sku: string | null;
  name: string;
  quantity: string | number;
  unit_price: string | number;
  uom_name: string | null;
  tax_code: PurchaseTaxCode | null;
  received_qty: string | number | null;
  restock_qty: string | number | null;
  scrap_qty: string | number | null;
}

export interface PurchaseReturnDetail extends PurchaseReturnRow {
  inspection_notes: string | null;
  state_label: string;
  actions: string[];
  lines: PurchaseReturnLine[];
  company_id: string | null;
  branch_id: string | null;
}

export interface PurchaseReturnLineInput {
  id?: string;
  product_id?: string;
  name?: string;
  quantity: number;
  unit_price?: number;
  uom_id?: string;
  tax_code?: string;
  sequence?: number;
}

export interface PurchaseReturnInput {
  order_id?: string;
  vendor_id: string;
  reason_id?: string;
  reason_notes?: string;
  lines: PurchaseReturnLineInput[];
}

export interface PurchaseReturnFilters {
  search?: string;
  state?: string;
  vendor_id?: string;
}

const retKeys = {
  all: ['purchasing', 'returns'] as const,
  list: (f: PurchaseReturnFilters) => ['purchasing', 'returns', ...scopeKey(), f] as const,
  one: (id: string) => ['purchasing', 'return', ...scopeKey(), id] as const,
  reasons: ['purchasing', 'return-reasons'] as const,
};

export function usePurchaseReturnList(filters: PurchaseReturnFilters) {
  return useInfiniteList<PurchaseReturnRow>(retKeys.list(filters), (page, limit) =>
    api.get(`/purchasing/returns${toQueryString({ ...filters, page, limit })}`));
}

export function usePurchaseReturn(id: string | undefined) {
  return useQuery({ queryKey: retKeys.one(id ?? ''), queryFn: () => api.get<PurchaseReturnDetail>(`/purchasing/returns/${id}`), enabled: !!id });
}

export function useSavePurchaseReturn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PurchaseReturnInput }) =>
      id ? api.patch<PurchaseReturnDetail>(`/purchasing/returns/${id}`, input) : api.post<PurchaseReturnDetail>('/purchasing/returns', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: retKeys.all }),
  });
}

export function usePurchaseReturnAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'approve' | 'receive' | 'inspect' | 'complete' | 'cancel' | 'draft'; body?: Record<string, unknown> }) =>
      api.post<PurchaseReturnDetail>(`/purchasing/returns/${id}/${action}`, body ?? {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: retKeys.all }),
  });
}

export function useDeletePurchaseReturn() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => api.delete(`/purchasing/returns/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: retKeys.all }) });
}

export function usePurchaseReturnReasons() {
  return useQuery({ queryKey: retKeys.reasons, queryFn: () => api.get<PurchaseReturnReason[]>('/purchasing/returns/reasons') });
}

export async function downloadPurchaseReturnsCsv(filters: PurchaseReturnFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/purchasing/returns/export.csv${toQueryString({ ...filters })}`, { headers: getAuthHeaders(), credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = 'purchase-returns.csv';
  a.click();
  URL.revokeObjectURL(url);
}
