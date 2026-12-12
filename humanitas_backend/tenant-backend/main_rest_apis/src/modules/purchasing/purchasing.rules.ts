/**
 * Purchasing rules (featureslist §3): pure, shared by the service, the Purchasing <-> Inventory
 * bridge and the tests.
 */

export type PurchaseState = 'draft' | 'sent' | 'to_approve' | 'purchase' | 'done' | 'cancel';
export type PurchaseTaxCode = 'VAT15' | 'VAT0' | 'VATEX' | 'TOT2' | 'TOT10';

export const PURCHASE_STATE_LABELS: Record<PurchaseState, string> = {
  draft: 'Request for quotation',
  sent: 'Request sent',
  to_approve: 'To approve',
  purchase: 'Purchase order',
  done: 'Locked',
  cancel: 'Cancelled',
};

/** What the vendor charges on top of the price (Ethiopian VAT and turnover tax). */
export const PURCHASE_TAX_RATES: Record<PurchaseTaxCode, number> = { VAT15: 15, VAT0: 0, VATEX: 0, TOT2: 2, TOT10: 10 };
export const PURCHASE_TAX_CODES = Object.keys(PURCHASE_TAX_RATES) as PurchaseTaxCode[];

export const isRfq = (state: string) => state === 'draft' || state === 'sent';
export const isConfirmed = (state: string) => state === 'purchase' || state === 'done';

const r2 = (v: number) => Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
const r4 = (v: number) => Math.round(v * 10_000) / 10_000;

/**
 * The tax a vendor charges by default: VAT 15% from a VAT-registered vendor, else turnover tax
 * (2% on goods, 10% on services). The buyer can change it on the line.
 */
export function defaultPurchaseTax(vendorVatNumber: string | null | undefined, productType: string | null | undefined): PurchaseTaxCode {
  if (String(vendorVatNumber ?? '').trim()) return 'VAT15';
  return productType === 'service' ? 'TOT10' : 'TOT2';
}

/** A line's value before tax, its tax and its total. */
export function lineAmounts(quantity: number | string, unitPrice: number | string, discountPercent: number | string, taxCode: PurchaseTaxCode | string | null) {
  const gross = Number(quantity) * Number(unitPrice);
  const preTax = r2(gross * (1 - Number(discountPercent || 0) / 100));
  const rate = PURCHASE_TAX_RATES[(taxCode ?? 'VATEX') as PurchaseTaxCode] ?? 0;
  const tax = r2((preTax * rate) / 100);
  return { pre_tax_value: preTax, tax_amount: tax, total: r2(preTax + tax) };
}

/** The order's totals from its product lines. */
export function orderTotals(lines: { display_type?: string | null; pre_tax_value: number | string; tax_amount: number | string }[]) {
  let untaxed = 0;
  let tax = 0;
  for (const l of lines) {
    if (l.display_type) continue;
    untaxed += Number(l.pre_tax_value);
    tax += Number(l.tax_amount);
  }
  return { amount_untaxed: r2(untaxed), amount_tax: r2(tax), amount_total: r2(untaxed + tax) };
}

export interface VendorPrice {
  id?: string;
  vendor_id: string;
  product_id: string;
  sequence: number;
  min_quantity: number | string;
  price: number | string;
  lead_days: number | string;
  valid_from?: string | null;
  valid_to?: string | null;
  vendor_product_code?: string | null;
  vendor_product_name?: string | null;
}

const day = (v: string | Date | null | undefined) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

/**
 * The vendor price for a quantity on a day (Odoo's supplierinfo choice): rows of that vendor and
 * product that are valid on the day and whose minimum quantity is reached; the first by sequence,
 * then the highest minimum quantity (the best volume price). Null when none applies.
 */
export function pickVendorPrice(rows: VendorPrice[], vendorId: string, productId: string, quantity: number, onDay: string): VendorPrice | null {
  const ok = rows.filter((r) => r.vendor_id === vendorId && r.product_id === productId
    && Number(r.min_quantity) <= quantity
    && (!r.valid_from || day(r.valid_from)! <= onDay)
    && (!r.valid_to || day(r.valid_to)! >= onDay));
  ok.sort((a, b) => a.sequence - b.sequence || Number(b.min_quantity) - Number(a.min_quantity));
  return ok[0] ?? null;
}

/** The preferred vendor of a product: the first valid vendor price row by sequence (for replenishment). */
export function preferredVendor(rows: VendorPrice[], productId: string, onDay: string): VendorPrice | null {
  const ok = rows.filter((r) => r.product_id === productId && (!r.valid_from || day(r.valid_from)! <= onDay) && (!r.valid_to || day(r.valid_to)! >= onDay));
  ok.sort((a, b) => a.sequence - b.sequence || Number(a.price) - Number(b.price));
  return ok[0] ?? null;
}

/** Today plus a number of days (YYYY-MM-DD). */
export function addDays(onDay: string, days: number): string {
  const d = new Date(`${onDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.round(days)));
  return d.toISOString().slice(0, 10);
}

/** Whether confirming this order needs a second person (approve_purchase_orders). */
export function needsApproval(amountUntaxed: number | string, approvalAmount: number | string | null | undefined): boolean {
  if (approvalAmount === null || approvalAmount === undefined || approvalAmount === '') return false;
  return Number(amountUntaxed) >= Number(approvalAmount);
}

export type ReceiptStatus = 'nothing' | 'partial' | 'full';
export const RECEIPT_LABELS: Record<ReceiptStatus, string> = { nothing: 'Not received', partial: 'Partly received', full: 'Received' };

/** How much of the goods arrived (services are not received). */
export function receiptStatus(lines: { display_type?: string | null; product_type?: string | null; quantity: number | string; qty_received: number | string }[]): ReceiptStatus {
  const goods = lines.filter((l) => !l.display_type && l.product_type !== 'service');
  if (!goods.length) return 'nothing';
  const got = goods.reduce((s, l) => s + Math.min(Number(l.qty_received), Number(l.quantity)), 0);
  const want = goods.reduce((s, l) => s + Number(l.quantity), 0);
  if (got <= 0) return 'nothing';
  return got + 1e-9 >= want ? 'full' : 'partial';
}

/** The buttons an order offers for its state and the person's permissions (web and mobile follow it). */
export function purchaseActions(state: string, can: (p: string) => boolean, opts: { needsApproval?: boolean } = {}): string[] {
  const out: string[] = [];
  if (isRfq(state)) {
    if (can('edit_purchase_orders')) out.push('send');
    if (can('confirm_purchase_orders')) out.push(opts.needsApproval && !can('approve_purchase_orders') ? 'request_approval' : 'confirm');
  }
  if (state === 'to_approve' && can('approve_purchase_orders')) out.push('approve');
  if (state === 'purchase' && can('lock_purchase_orders')) out.push('lock');
  if (state === 'done' && can('lock_purchase_orders')) out.push('unlock');
  if (state === 'cancel' && can('edit_purchase_orders')) out.push('draft');
  if (!['cancel', 'done'].includes(state) && can('cancel_purchase_orders')) out.push('cancel');
  return out;
}

/** Spread what was received of each product over the order's lines of that product, in line order. */
export function allocateReceived(lines: { id: string; product_id: string; quantity: number | string }[], receivedByProduct: Record<string, number>): Record<string, number> {
  const left: Record<string, number> = { ...receivedByProduct };
  const out: Record<string, number> = {};
  for (const l of lines) {
    const take = Math.min(Number(l.quantity), Math.max(0, left[l.product_id] ?? 0));
    out[l.id] = r4(take);
    left[l.product_id] = r4((left[l.product_id] ?? 0) - take);
  }
  for (const [productId, extra] of Object.entries(left)) {
    if (extra <= 0) continue;
    const last = [...lines].reverse().find((l) => l.product_id === productId);
    if (last) out[last.id] = r4(out[last.id] + extra);
  }
  return out;
}

/** What has not arrived yet: one move per product (goods only), with the order's unit cost. */
export function remainingReceipts(lines: { product_id: string; quantity: number | string; qty_received: number | string; product_type?: string | null;
  unit_cost?: number }[]): { product_id: string; quantity: number; unit_cost?: number }[] {
  const byProduct = new Map<string, { quantity: number; cost: number; costQty: number }>();
  for (const l of lines) {
    if (l.product_type === 'service') continue;
    const rest = Number(l.quantity) - Number(l.qty_received);
    if (rest <= 0) continue;
    const cur = byProduct.get(l.product_id) ?? { quantity: 0, cost: 0, costQty: 0 };
    cur.quantity = r4(cur.quantity + rest);
    if (l.unit_cost !== undefined) { cur.cost += l.unit_cost * rest; cur.costQty += rest; }
    byProduct.set(l.product_id, cur);
  }
  return [...byProduct.entries()].map(([product_id, v]) => ({
    product_id, quantity: v.quantity, ...(v.costQty > 0 ? { unit_cost: r4(v.cost / v.costQty) } : {}),
  }));
}

/**
 * Turn replenishment needs into requests for quotation: one per vendor (the product's preferred
 * vendor), products without a vendor left out and named.
 */
export function groupNeedsByVendor(needs: { product_id: string; quantity: number; warehouse_id?: string | null }[], rows: VendorPrice[], onDay: string) {
  const byVendor = new Map<string, { product_id: string; quantity: number; warehouse_id?: string | null }[]>();
  const withoutVendor: string[] = [];
  for (const n of needs) {
    if (!(n.quantity > 0)) continue;
    const v = preferredVendor(rows, n.product_id, onDay);
    if (!v) { withoutVendor.push(n.product_id); continue; }
    const key = `${v.vendor_id}|${n.warehouse_id ?? ''}`;
    const list = byVendor.get(key) ?? [];
    const same = list.find((x) => x.product_id === n.product_id);
    if (same) same.quantity = r4(same.quantity + n.quantity);
    else list.push({ ...n });
    byVendor.set(key, list);
  }
  return {
    groups: [...byVendor.entries()].map(([key, lines]) => ({ vendor_id: key.split('|')[0], warehouse_id: key.split('|')[1] || null, lines })),
    withoutVendor,
  };
}

/** The order's line problems: products need a product and a quantity above zero. */
export function linesProblem(lines: { display_type?: string | null; product_id?: string | null; quantity?: number | string; name?: string | null }[]): string | null {
  if (lines.length > 999) return 'An order has at most 999 lines';
  for (const [i, l] of lines.entries()) {
    if (l.display_type) {
      if (!String(l.name ?? '').trim()) return `Line ${i + 1}: a ${l.display_type} needs a text`;
      continue;
    }
    if (!l.product_id) return `Line ${i + 1}: choose a product`;
    if (!(Number(l.quantity) > 0)) return `Line ${i + 1}: the quantity must be more than zero`;
  }
  return null;
}

/** P00001 from a prefix and number. */
export const formatOrderName = (prefix: string, n: number) => `${prefix}${String(n).padStart(5, '0')}`;
