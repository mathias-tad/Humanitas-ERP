/**
 * Purchasing <-> Invoicing bridge rules (featureslist §3 "3-way match"; Odoo purchase bill
 * control): what can be billed, the order's billing status, and how a bill differs from its order
 * and receipts.
 */

/** received = goods are billed as they arrive (the order has receipts); ordered = no receipts (no Inventory), bill what was ordered. */
export type BillControl = 'received' | 'ordered';
export type BillingStatus = 'nothing' | 'to_bill' | 'billed';
export const BILLING_LABELS: Record<BillingStatus, string> = { nothing: 'Nothing to bill', to_bill: 'Waiting bills', billed: 'Fully billed' };

export interface OrderLineForBill {
  id: string;
  display_type?: string | null;
  product_type?: string | null;
  quantity: number | string;
  qty_received: number | string;
  qty_billed: number | string;
}

const n = (v: unknown) => Number(v ?? 0) || 0;
const r4 = (v: number) => Math.round(v * 10_000) / 10_000;

/** What the vendor may bill for a line: services and orders without receipts as ordered, goods as received. */
export function billableQty(l: OrderLineForBill, control: BillControl): number {
  if (l.product_type === 'service' || control === 'ordered') return n(l.quantity);
  return n(l.qty_received);
}

export function toBill(l: OrderLineForBill, control: BillControl): number {
  return Math.max(0, r4(billableQty(l, control) - n(l.qty_billed)));
}

export function billingStatus(orderState: string, lines: OrderLineForBill[], control: BillControl): BillingStatus {
  if (!['purchase', 'done'].includes(orderState)) return 'nothing';
  const products = lines.filter((l) => !l.display_type);
  if (!products.length) return 'nothing';
  if (products.every((l) => n(l.qty_billed) + 1e-9 >= n(l.quantity))) return 'billed';
  return products.some((l) => toBill(l, control) > 0) ? 'to_bill' : 'nothing';
}

export interface BillLineForMatch {
  name: string;
  source_line_id: string | null;
  quantity: number;
  unit_price: number;
  discount_percent: number;
}

/** An order line with what other (not cancelled) bills of the order already bill. */
export interface OrderLineForMatch extends OrderLineForBill {
  name: string;
  unit_price: number | string;
  discount_percent: number | string;
  billed_elsewhere: number | string;
}

const net = (price: number | string, discount: number | string) => n(price) * (1 - n(discount) / 100);
const fmt = (v: number) => (Math.round(v * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (v: number) => String(r4(v));

/**
 * The 3-way match: each bill line against its order line (price after discount) and what arrived
 * (quantity, with what other bills already bill). Returns one sentence per difference; none = matched.
 */
export function matchDifferences(bill: BillLineForMatch[], order: OrderLineForMatch[], control: BillControl, orderName: string): string[] {
  const out: string[] = [];
  const byId = new Map(order.map((l) => [l.id, l]));
  const billedHere = new Map<string, number>();
  for (const b of bill) {
    if (!b.source_line_id) {
      out.push(`${b.name || 'A line'} is not on ${orderName}`);
      continue;
    }
    const o = byId.get(b.source_line_id);
    if (!o) {
      out.push(`${b.name || 'A line'} is no longer on ${orderName}`);
      continue;
    }
    billedHere.set(o.id, (billedHere.get(o.id) ?? 0) + b.quantity);
    const billNet = net(b.unit_price, b.discount_percent);
    const orderNet = net(o.unit_price, o.discount_percent);
    if (Math.abs(billNet - orderNet) > 0.005) {
      const pct = orderNet > 0 ? ` (${billNet > orderNet ? '+' : ''}${(Math.round(((billNet - orderNet) / orderNet) * 1000) / 10).toFixed(1)}%)` : '';
      out.push(`${o.name}: price ${fmt(billNet)} on the bill, ${fmt(orderNet)} on the order${pct}`);
    }
  }
  for (const [id, here] of billedHere) {
    const o = byId.get(id)!;
    const allowed = billableQty(o, control);
    const total = r4(here + n(o.billed_elsewhere));
    if (total > allowed + 1e-9) {
      const what = o.product_type === 'service' || control === 'ordered' ? 'ordered' : 'received';
      out.push(`${o.name}: ${qty(total)} billed${n(o.billed_elsewhere) > 0 ? ` (with other bills)` : ''}, only ${qty(allowed)} ${what}`);
    }
  }
  return out;
}
