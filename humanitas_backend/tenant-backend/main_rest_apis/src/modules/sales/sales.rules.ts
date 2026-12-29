/**
 * Sales rules (featureslist §4): pure, so the service and the tests share them.
 *
 * A quotation and its sales order are one record (Odoo's sale.order):
 *   draft (quotation) -> sent -> sale (confirmed sales order) -> done (locked)
 *   draft / sent / sale -> cancel -> draft
 */
export const ORDER_STATES = ['draft', 'sent', 'sale', 'done', 'cancel'] as const;
export type OrderState = (typeof ORDER_STATES)[number];
// One list of MoR transaction types for Sales, Invoicing and POS (Sales builds on Invoicing).
export { TRANSACTION_TYPES, defaultTransactionType } from '../invoicing/invoicing.rules';
export type { TransactionType } from '../invoicing/invoicing.rules';
import type { TransactionType } from '../invoicing/invoicing.rules';
export const TAX_CODES = ['VAT15', 'VAT0', 'VATEX', 'TOT2', 'TOT10'] as const;
export const DISPLAY_TYPES = ['section', 'note'] as const;
export const CREDIT_CHECKS = ['off', 'warn', 'block'] as const;

export const STATE_LABELS: Record<OrderState, string> = {
  draft: 'Quotation', sent: 'Quotation sent', sale: 'Sales order', done: 'Locked', cancel: 'Cancelled',
};

const FLOW: Record<OrderState, OrderState[]> = {
  draft: ['sent', 'sale', 'cancel'],
  sent: ['sale', 'cancel', 'sent'],
  sale: ['done', 'cancel'],
  done: ['sale'],
  cancel: ['draft'],
};

/** Why an order cannot go from one state to another, or null. */
export function transitionProblem(from: string, to: OrderState): string | null {
  const allowed = FLOW[from as OrderState] ?? [];
  if (allowed.includes(to)) return null;
  const what = STATE_LABELS[from as OrderState] ?? from;
  if (to === 'sale' && (from === 'sale' || from === 'done')) return 'This order is already confirmed';
  if (to === 'cancel' && from === 'done') return 'A locked order cannot be cancelled; unlock it first';
  if (to === 'cancel' && from === 'cancel') return 'This order is already cancelled';
  return `A ${what.toLowerCase()} cannot be ${({ sent: 'sent', sale: 'confirmed', done: 'locked', cancel: 'cancelled', draft: 'set back to quotation' } as const)[to]}`;
}

/** Lines and customer can only change on a quotation. */
export const isQuotation = (state: string) => state === 'draft' || state === 'sent';

/** The quotations tab shows draft and sent; the orders tab shows confirmed and locked. */
export function statesOfKind(kind?: string): OrderState[] | null {
  if (kind === 'quotations') return ['draft', 'sent'];
  if (kind === 'orders') return ['sale', 'done'];
  return null;
}


/** A quotation's expiry: order day + the company's validity days (0 = no expiry). */
export function validityDate(orderDay: string, days: number): string | null {
  if (!days) return null;
  const d = new Date(`${orderDay.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export interface LineInput {
  display_type?: 'section' | 'note' | null;
  product_id?: string | null;
  name?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  discount_percent?: number | string | null;
}

/** What is wrong with the lines a person sent, or null. */
export function linesProblem(lines: LineInput[]): string | null {
  if (lines.length > 999) return 'An order has at most 999 lines (MoR limit)';
  for (const [i, l] of lines.entries()) {
    const n = i + 1;
    if (l.display_type) {
      if (!String(l.name ?? '').trim()) return `Line ${n}: a ${l.display_type} needs a text`;
      continue;
    }
    if (!l.product_id) return `Line ${n}: choose a product`;
    const qty = Number(l.quantity);
    if (!Number.isFinite(qty) || qty <= 0) return `Line ${n}: the quantity must be more than zero`;
    if (Math.round(qty * 10_000) !== qty * 10_000) return `Line ${n}: quantities have at most 4 decimals`;
    if (l.unit_price !== undefined && l.unit_price !== null && (Number(l.unit_price) < 0 || !Number.isFinite(Number(l.unit_price)))) {
      return `Line ${n}: the price cannot be negative`;
    }
    const pct = Number(l.discount_percent ?? 0);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return `Line ${n}: a discount is between 0 and 100%`;
  }
  return null;
}

/** Did the person change the price or give a discount (needs change_sales_prices)? */
export function changesPrice(line: LineInput, listPrice: number): boolean {
  const pct = Number(line.discount_percent ?? 0);
  if (pct > 0) return true;
  if (line.unit_price === undefined || line.unit_price === null || line.unit_price === '') return false;
  return Math.abs(Number(line.unit_price) - listPrice) >= 0.005;
}

/**
 * The credit check at confirmation (featureslist §4): the customer's open confirmed orders plus
 * this one against their credit limit. No limit = no check.
 */
export function creditProblem(limit: number | string | null | undefined, openOrders: number, thisOrder: number): string | null {
  if (limit === null || limit === undefined || limit === '') return null;
  const lim = Number(limit);
  const exposure = Math.round((openOrders + thisOrder) * 100) / 100;
  if (exposure <= lim) return null;
  const fmt = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `This order takes the customer to ${fmt(exposure)} in open orders, over their credit limit of ${fmt(lim)}`;
}

export const OVERDUE_CHECKS = ['off', 'warn', 'block'] as const;

export interface OverdueInfo {
  count: number;
  amount: number;
  oldest_due_date: string | null;
  days: number;
}

/**
 * Why goods should not ship to a customer with overdue invoices, or null (pure; tested). An invoice
 * counts when it is posted, not fully paid and its due date is more than the grace days ago.
 */
export function overdueProblem(info: OverdueInfo | null | undefined): string | null {
  if (!info || info.count <= 0 || info.amount <= 0) return null;
  const fmt = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `The customer has ${info.count} overdue invoice${info.count === 1 ? '' : 's'} (${fmt(info.amount)} due, the oldest ${info.days} day${info.days === 1 ? '' : 's'} overdue)`;
}

/** How much of an order is delivered: nothing, partly or fully (goods lines only; services do not ship). */
export function deliveryStatus(lines: { display_type?: string | null; product_type?: string | null; quantity: number | string; qty_delivered: number | string }[]): 'nothing' | 'partial' | 'full' | 'none' {
  const goods = lines.filter((l) => !l.display_type && l.product_type !== 'service');
  if (!goods.length) return 'none';
  const delivered = goods.reduce((s, l) => s + Number(l.qty_delivered ?? 0), 0);
  if (delivered <= 0) return 'nothing';
  return goods.every((l) => Number(l.qty_delivered ?? 0) >= Number(l.quantity)) ? 'full' : 'partial';
}

/** The figures the tax engine returns, as the order and line columns store them. */
export interface TaxResult {
  lines: { line_total: string; excise_amount: string; discount_amount: string; pre_tax_value: string; tax_amount: string; total: string; tax_code: string }[];
  totals: Record<string, string>;
}

export function orderAmounts(t: TaxResult['totals']) {
  return {
    amount_total_lines: t.total_amount ?? '0',
    amount_discount: t.total_discount ?? '0',
    amount_excise: t.total_excise ?? '0',
    amount_untaxed: t.untaxed_amount ?? '0',
    amount_tax: t.tax_amount ?? '0',
    amount_total: t.grand_total ?? '0',
    amount_vat_withheld: t.vat_withheld ?? '0',
    amount_income_withholding: t.income_withholding ?? '0',
  };
}

/** A line's text for MoR (ProductDescription 100). */
export const invoiceText = (name: string) => name.trim().slice(0, 100);

// ── Invoicing (Sales builds on Invoicing, rule 30) ────────────────────────────────

export const INVOICE_POLICIES = ['order', 'delivery'] as const;
export type InvoicePolicy = (typeof INVOICE_POLICIES)[number];
export type InvoiceStatus = 'no' | 'to_invoice' | 'invoiced';
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = { no: 'Nothing to invoice', to_invoice: 'To invoice', invoiced: 'Fully invoiced' };

const q4 = (v: number) => Math.round(v * 10_000) / 10_000;

/**
 * How much of a line can be invoiced now: what was ordered, or (delivery policy) what was
 * delivered, less what is already on an invoice. Services follow the ordered quantity (they do not
 * ship). Negative when more was invoiced than delivered (a return): a credit note is due.
 */
export function toInvoice(line: { product_type?: string | null; quantity: number | string; qty_delivered?: number | string | null; qty_invoiced?: number | string | null }, policy: string): number {
  const basis = policy === 'delivery' && line.product_type !== 'service' ? Number(line.qty_delivered ?? 0) : Number(line.quantity);
  return q4(basis - Number(line.qty_invoiced ?? 0));
}

/** Odoo's invoice status: To invoice when any line has something to bill, Fully invoiced when every line is. */
export function invoiceStatus(state: string, policy: string, lines: { display_type?: string | null; product_type?: string | null; quantity: number | string; qty_delivered?: number | string | null; qty_invoiced?: number | string | null }[]): InvoiceStatus {
  if (state !== 'sale' && state !== 'done') return 'no';
  const products = lines.filter((l) => !l.display_type);
  if (products.some((l) => toInvoice(l, policy) > 0)) return 'to_invoice';
  if (products.length && products.every((l) => Number(l.qty_invoiced ?? 0) >= Number(l.quantity))) return 'invoiced';
  return 'no';
}

/** Why an invoice cannot be made from an order now, or null. */
export function invoiceProblem(state: string, lines: { qty: number; left: number }[]): string | null {
  if (state !== 'sale' && state !== 'done') return 'Only a confirmed sales order can be invoiced';
  if (!lines.length) return 'There is nothing to invoice on this order yet';
  for (const l of lines) {
    if (!Number.isFinite(l.qty) || l.qty <= 0) return 'Quantities to invoice are more than zero';
    if (l.qty > l.left + 1e-9) return `At most ${l.left} can be invoiced on a line`;
  }
  return null;
}

export interface OrderDocumentTitle {
  am: string;
  en: string;
  label: string;
  cancelled: boolean;
}

/** Printed document title by order state (draft/sent = Quotation, sale/done = Sales Order, cancel = same + CANCELLED). */
export function orderDocumentTitle(state: string, confirmedAt?: unknown): OrderDocumentTitle {
  const isOrder = state === 'sale' || state === 'done' || (state === 'cancel' && Boolean(confirmedAt));
  const am = isOrder ? 'የሽያጭ ትዕዛዝ' : 'ዋጋ ማቅረቢያ';
  const en = isOrder ? 'Sales Order' : 'Quotation';
  return { am, en, label: `${am} / ${en}`, cancelled: state === 'cancel' };
}

// ── Margins, optional products and templates (featureslist §4) ─────────────────────

const r2 = (v: number) => Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;

/**
 * A line's cost and margin from the product's cost: null when the product has no cost (a cost of 0
 * would show a 100% margin that nobody earned).
 */
export function lineMargin(preTax: number | string, unitCost: number | string | null | undefined, quantity: number | string):
  { cost: number; margin: number; margin_percent: number | null } | null {
  const c = Number(unitCost ?? 0);
  if (!Number.isFinite(c) || c <= 0) return null;
  const cost = r2(c * Number(quantity));
  const value = Number(preTax);
  const margin = r2(value - cost);
  return { cost, margin, margin_percent: value > 0 ? r2((margin / value) * 100) : null };
}

/** The margin of the whole order: lines without a cost are left out of both sides. */
export function orderMargin(lines: { pre_tax_value?: number | string; margin?: { cost: number; margin: number } | null }[]):
  { cost: number; margin: number; margin_percent: number | null; lines_without_cost: number } {
  let cost = 0;
  let value = 0;
  let without = 0;
  for (const l of lines) {
    if (!l.margin) { if (l.pre_tax_value !== undefined) without += 1; continue; }
    cost += l.margin.cost;
    value += Number(l.pre_tax_value ?? 0);
  }
  const margin = r2(value - cost);
  return { cost: r2(cost), margin, margin_percent: value > 0 ? r2((margin / value) * 100) : null, lines_without_cost: without };
}

/** Optional products on a quotation: at most 50, each a product with a quantity above zero. */
export function optionsProblem(options: { product_id?: string | null; quantity?: number | string; discount_percent?: number | string }[]): string | null {
  if (options.length > 50) return 'A quotation has at most 50 optional products';
  for (const [i, o] of options.entries()) {
    if (!o.product_id) return `Optional product ${i + 1}: choose a product`;
    const q = Number(o.quantity ?? 1);
    if (!Number.isFinite(q) || q <= 0) return `Optional product ${i + 1}: the quantity must be more than zero`;
    const d = Number(o.discount_percent ?? 0);
    if (!Number.isFinite(d) || d < 0 || d > 100) return `Optional product ${i + 1}: the discount is between 0 and 100%`;
  }
  return null;
}

export interface TemplateLine {
  display_type: 'section' | 'note' | null;
  is_optional: boolean;
  product_id: string | null;
  name: string | null;
  quantity: number | string;
  discount_percent: number | string;
}

/** A template's lines as a new quotation's lines and optional products (prices from the price list). */
export function templateToOrder(lines: TemplateLine[]): {
  lines: { display_type?: 'section' | 'note'; product_id?: string; name?: string; quantity?: number; discount_percent?: number }[];
  options: { product_id: string; name?: string; quantity: number; discount_percent: number }[];
} {
  const out = { lines: [] as ReturnType<typeof templateToOrder>['lines'], options: [] as ReturnType<typeof templateToOrder>['options'] };
  for (const l of lines) {
    if (l.display_type) {
      if (String(l.name ?? '').trim()) out.lines.push({ display_type: l.display_type, name: String(l.name).trim() });
      continue;
    }
    if (!l.product_id) continue;
    const item = { product_id: l.product_id, ...(String(l.name ?? '').trim() ? { name: String(l.name).trim() } : {}),
      quantity: Number(l.quantity) > 0 ? Number(l.quantity) : 1, discount_percent: Number(l.discount_percent ?? 0) };
    if (l.is_optional) out.options.push(item);
    else out.lines.push(item);
  }
  return out;
}

// ── Down payments (featureslist §4 Odoo-parity) ─────────────────────────────────

export interface DownPaymentInput {
  dp_type: 'fixed' | 'percentage';
  dp_value: number;
  order_total: number;
}

/** The down payment amount for the invoice, or null with a reason. */
export function downPaymentAmount(input: DownPaymentInput): { amount: number } | { error: string } {
  const { dp_type, dp_value, order_total } = input;
  if (dp_value <= 0) return { error: 'The down payment amount must be more than zero' };
  if (dp_type === 'percentage') {
    if (dp_value > 100) return { error: 'A percentage down payment is at most 100%' };
    const amount = r2((order_total * dp_value) / 100);
    if (amount <= 0) return { error: 'The down payment comes to zero on this order' };
    return { amount };
  }
  if (dp_value > order_total) return { error: `The down payment (${r2(dp_value)}) is more than the order total (${r2(order_total)})` };
  return { amount: r2(dp_value) };
}

/** What to deduct on the final invoice: total of down payment invoices that are posted and not cancelled. */
export function downPaymentDeduction(downPayments: { dp_amount: number; invoice_state: string }[]): number {
  return r2(downPayments.filter((dp) => dp.invoice_state === 'posted').reduce((s, dp) => s + Number(dp.dp_amount), 0));
}

/** A template's lines: products need a product, sections and notes a text; at most 200. */
export function templateLinesProblem(lines: Partial<TemplateLine>[]): string | null {
  if (lines.length > 200) return 'A template has at most 200 lines';
  for (const [i, l] of lines.entries()) {
    if (l.display_type) {
      if (l.is_optional) return `Line ${i + 1}: sections and notes cannot be optional`;
      if (!String(l.name ?? '').trim()) return `Line ${i + 1}: a ${l.display_type} needs a text`;
      continue;
    }
    if (!l.product_id) return `Line ${i + 1}: choose a product`;
    const q = Number(l.quantity ?? 1);
    if (!Number.isFinite(q) || q <= 0) return `Line ${i + 1}: the quantity must be more than zero`;
    const d = Number(l.discount_percent ?? 0);
    if (!Number.isFinite(d) || d < 0 || d > 100) return `Line ${i + 1}: the discount is between 0 and 100%`;
  }
  return null;
}

