/**
 * How POS orders become journal entries (POS <-> Accounting bridge, pos_account; featureslist §6).
 * Posts paid POS orders that have NOT been invoiced (the invoicing-account bridge handles those),
 * so revenue is never double-counted.
 *
 *   Dr Cash / Bank / Mobile money   payment amount per method
 *   Cr Revenue                      order subtotal (amount_total − amount_tax)
 *   Cr VAT payable                  VAT on the order (when > 0)
 *
 * Refund orders flip the sides.
 */
import { cents, type EntryLine } from '../accounting/accounting.rules';
import type { DefaultAccountKey } from '../accounting/chart-template';

export type PosAccounts = Pick<Record<DefaultAccountKey, string>,
  'income' | 'vat_output' | 'tot_payable' | 'excise_payable' | 'receivable' | 'cash' | 'bank' | 'mobile_money' | 'suspense'>;

export interface PosOrderForPosting {
  name: string;
  amount_total: number | string;
  amount_tax: number | string;
  amount_vat?: number | string | null;
  amount_tot?: number | string | null;
  amount_excise?: number | string | null;
  /** Change given back in cash. */
  amount_return?: number | string | null;
  is_refund?: boolean;
}

export interface PosPayment {
  type: string;
  amount: number | string;
}

export function paymentAccount(type: string, a: PosAccounts): string {
  switch (type) {
    case 'cash': return a.cash;
    case 'bank_transfer':
    case 'card': return a.bank;
    case 'telebirr':
    case 'mobile_money': return a.mobile_money;
    // Sold on the customer's account: they owe it.
    case 'customer_account': return a.receivable;
    default: return a.suspense;
  }
}

function line(account: string, amountCents: number, label: string, partner: string | null): EntryLine {
  return amountCents >= 0
    ? { account_id: account, debit: amountCents / 100, credit: 0, label, partner_id: partner }
    : { account_id: account, debit: 0, credit: -amountCents / 100, label, partner_id: partner };
}

/**
 *   Dr Cash / Bank / Mobile money / Receivable   what was paid by each method (cash net of change)
 *   Cr Revenue                                    order total less its taxes
 *   Cr VAT / TOT / Excise payable                 each tax on the order
 * Refunds flip the sides. Payments that do not add up to the total leave the gap on suspense, so
 * the entry always balances and the difference is visible.
 */
export function posOrderLines(order: PosOrderForPosting, payments: PosPayment[], a: PosAccounts): EntryLine[] {
  const sign = order.is_refund ? -1 : 1;
  const totalCents = cents(order.amount_total) * sign;
  if (totalCents === 0) return [];
  const vat = cents(order.amount_vat ?? 0) * sign;
  const tot = cents(order.amount_tot ?? 0) * sign;
  const excise = cents(order.amount_excise ?? 0) * sign;
  const split = order.amount_vat != null || order.amount_tot != null || order.amount_excise != null;
  const taxCents = split ? vat + tot + excise : cents(order.amount_tax) * sign;
  const revenueCents = totalCents - taxCents;
  const label = order.name;
  const lines: EntryLine[] = [];

  let changeCents = cents(order.amount_return ?? 0) * sign;
  let paidCents = 0;
  for (const p of payments) {
    let pCents = cents(p.amount) * sign;
    if (p.type === 'cash' && changeCents) {
      const take = Math.sign(pCents) === Math.sign(changeCents) ? Math.min(Math.abs(pCents), Math.abs(changeCents)) * Math.sign(changeCents) : 0;
      pCents -= take; changeCents -= take;
    }
    if (pCents === 0) continue;
    paidCents += pCents;
    lines.push(line(paymentAccount(p.type, a), pCents, label, null));
  }
  if (paidCents !== totalCents) lines.push(line(a.suspense, totalCents - paidCents, `${label} (payments differ from the total)`, null));

  if (revenueCents !== 0) lines.push(line(a.income, -revenueCents, label, null));
  if (split) {
    if (vat) lines.push(line(a.vat_output, -vat, `${label} VAT`, null));
    if (tot) lines.push(line(a.tot_payable, -tot, `${label} TOT`, null));
    if (excise) lines.push(line(a.excise_payable, -excise, `${label} excise`, null));
  } else if (taxCents) {
    lines.push(line(a.vat_output, -taxCents, label, null));
  }
  return lines;
}

export interface PosDailyAggregate {
  name: string;
  sales_total: number;
  sales_tax: number;
  sales_vat: number;
  sales_tot: number;
  sales_excise: number;
  refund_total: number;
  refund_tax: number;
  refund_vat: number;
  refund_tot: number;
  refund_excise: number;
  order_count: number;
  refund_count: number;
}

/**
 * One order's payments with the change given taken off its cash, exactly as posOrderLines does.
 * Used to add up a day's payments per method for the daily summary.
 */
export function netOrderPayments(payments: PosPayment[], amountReturn: number | string | null | undefined): PosPayment[] {
  let change = cents(amountReturn ?? 0);
  const out: PosPayment[] = [];
  for (const p of payments) {
    let pc = cents(p.amount);
    if (p.type === 'cash' && change) {
      const take = Math.sign(pc) === Math.sign(change) ? Math.min(Math.abs(pc), Math.abs(change)) * Math.sign(change) : 0;
      pc -= take; change -= take;
    }
    out.push({ type: p.type, amount: pc / 100 });
  }
  return out;
}

/** Adds up payments per method (in cents, so the sums are exact). */
export function sumPaymentsByType(rows: PosPayment[]): PosPayment[] {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.type, (by.get(r.type) ?? 0) + cents(r.amount));
  return [...by.entries()].map(([type, c]) => ({ type, amount: c / 100 }));
}

export function posDailySummaryLines(agg: PosDailyAggregate, salesPayments: PosPayment[], refundPayments: PosPayment[], a: PosAccounts): EntryLine[] {
  const lines: EntryLine[] = [];
  const label = agg.name;

  // Sales side.
  const salesVat = cents(agg.sales_vat);
  const salesTot = cents(agg.sales_tot);
  const salesExcise = cents(agg.sales_excise);
  const splitSales = salesVat > 0 || salesTot > 0 || salesExcise > 0;
  const salesTax = splitSales ? salesVat + salesTot + salesExcise : cents(agg.sales_tax);
  const salesRevenue = cents(agg.sales_total) - salesTax;

  let salesPaid = 0;
  for (const p of salesPayments) {
    const pc = cents(p.amount);
    if (pc === 0) continue;
    salesPaid += pc;
    lines.push(line(paymentAccount(p.type, a), pc, `${label} sales`, null));
  }
  if (salesPaid !== cents(agg.sales_total) && cents(agg.sales_total) !== 0) {
    lines.push(line(a.suspense, cents(agg.sales_total) - salesPaid, `${label} (payments differ)`, null));
  }
  if (salesRevenue !== 0) lines.push(line(a.income, -salesRevenue, `${label} revenue`, null));
  if (splitSales) {
    if (salesVat) lines.push(line(a.vat_output, -salesVat, `${label} VAT`, null));
    if (salesTot) lines.push(line(a.tot_payable, -salesTot, `${label} TOT`, null));
    if (salesExcise) lines.push(line(a.excise_payable, -salesExcise, `${label} excise`, null));
  } else if (salesTax) {
    lines.push(line(a.vat_output, -salesTax, `${label} tax`, null));
  }

  // Refund side (flipped).
  const refundVat = cents(agg.refund_vat);
  const refundTot = cents(agg.refund_tot);
  const refundExcise = cents(agg.refund_excise);
  const splitRefunds = refundVat > 0 || refundTot > 0 || refundExcise > 0;
  const refundTax = splitRefunds ? refundVat + refundTot + refundExcise : cents(agg.refund_tax);
  const refundRevenue = cents(agg.refund_total) - refundTax;

  let refundPaid = 0;
  for (const p of refundPayments) {
    const pc = cents(p.amount);
    if (pc === 0) continue;
    refundPaid += pc;
    lines.push(line(paymentAccount(p.type, a), -pc, `${label} refunds`, null));
  }
  if (refundPaid !== cents(agg.refund_total) && cents(agg.refund_total) !== 0) {
    lines.push(line(a.suspense, -(cents(agg.refund_total) - refundPaid), `${label} refunds (payments differ)`, null));
  }
  if (refundRevenue !== 0) lines.push(line(a.income, refundRevenue, `${label} refund revenue`, null));
  if (splitRefunds) {
    if (refundVat) lines.push(line(a.vat_output, refundVat, `${label} refund VAT`, null));
    if (refundTot) lines.push(line(a.tot_payable, refundTot, `${label} refund TOT`, null));
    if (refundExcise) lines.push(line(a.excise_payable, refundExcise, `${label} refund excise`, null));
  } else if (refundTax) {
    lines.push(line(a.vat_output, refundTax, `${label} refund tax`, null));
  }

  return lines;
}
