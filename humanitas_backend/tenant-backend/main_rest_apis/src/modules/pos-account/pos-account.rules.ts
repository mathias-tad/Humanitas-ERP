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
