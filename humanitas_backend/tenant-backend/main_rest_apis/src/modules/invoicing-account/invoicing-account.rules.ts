/**
 * How Invoicing documents become journal entries (Invoicing <-> Accounting bridge, featureslist §6).
 *
 * Customer invoice (INV, DEB; a credit note CRE the other way round):
 *   Dr Receivable                 amount due (total less VAT a government buyer withholds)
 *   Dr VAT withheld by customers  VAT withheld (B2G)
 *   Cr Income                     lines after discount, before excise and tax
 *   Cr Excise payable             excise
 *   Cr VAT payable                VAT of VAT15 lines
 *   Cr Turnover tax payable       tax of TOT2 / TOT10 lines
 * Vendor bill:
 *   Dr Expense                    lines before tax, plus turnover tax (not recoverable)
 *   Dr Goods received not billed  instead of Expense for storable products, when inventory is
 *                                 valued perpetually (the receipt credited it; stock_account bridge)
 *   Dr Fixed asset account        instead of Expense for lines made into fixed assets (with any
 *                                 tax that is not recovered)
 *   Dr VAT receivable             VAT of VAT15 lines
 *   Cr Payable                    amount due (total less tax withheld at source)
 *   Cr Withholding tax payable    tax withheld at source
 * Payments: cash, bank or mobile money against the receivable or payable; store credit against
 * customer advances.
 *
 * Foreign currency: when the document is not in ETB, every amount is converted to ETB at the
 * invoice's exchange_rate. The receivable/payable line carries the original foreign amount in
 * `currency` / `amount_currency` for FX revaluation. Payment lines do the same and post any
 * realised FX difference to `fx_realised_gain` or `fx_realised_loss` (else `fx_gain` / `fx_loss`).
 */
import { cents, fromCents, type EntryLine } from '../accounting/accounting.rules';
import type { DefaultAccountKey } from '../accounting/chart-template';

export type Accounts = Record<DefaultAccountKey, string>;

export interface TaxGroup {
  tax_code: string | null;
  /** Bills: the lines are storable products and inventory is valued perpetually. */
  stock?: boolean;
  /** Bills: the lines are fixed assets; their value (and tax that is not recovered) goes to this asset account. */
  asset_account?: string | null;
  net: number | string;
  excise: number | string;
  tax: number | string;
}

export interface InvoiceDoc {
  name: string;
  document_type: string;
  customer_id: string | null;
  amount_due: number | string;
  amount_vat_withheld: number | string;
  amount_total: number | string;
}

export interface BillDoc {
  name: string;
  vendor_id: string | null;
  /** BILL, or a vendor credit note (CRE, booked the other way round) or debit note (DEB, booked like a bill). */
  document_type?: string | null;
  amount_due: number | string;
  amount_withholding: number | string;
  amount_total: number | string;
}

/** FX context for a foreign-currency document (NULL when the document is in ETB). */
export interface FxContext {
  currency: string;
  rate: number;
}

const TURNOVER = (code: string | null) => !!code && code.startsWith('TOT');

/** Debit (positive) or credit (negative) on an account, as an entry line. */
function line(account: string, amountCents: number, label: string, partner: string | null, tax?: string | null): EntryLine {
  return amountCents >= 0
    ? { account_id: account, debit: amountCents / 100, credit: 0, label, partner_id: partner, tax_code: tax ?? null }
    : { account_id: account, debit: 0, credit: -amountCents / 100, label, partner_id: partner, tax_code: tax ?? null };
}

/** Same as line() but with foreign-currency annotation. */
function fxLine(account: string, etbCents: number, label: string, partner: string | null, currency: string, foreignCents: number, tax?: string | null): EntryLine {
  const base = line(account, etbCents, label, partner, tax);
  base.currency = currency;
  base.amount_currency = foreignCents / 100;
  return base;
}

/** Convert a foreign-currency amount in cents to ETB cents, rounding half-up. */
function toEtb(foreignCents: number, rate: number): number {
  return Math.round(foreignCents * rate);
}

export class UnbalancedDocument extends Error {}

export function invoiceLines(doc: InvoiceDoc, groups: TaxGroup[], a: Accounts, fx?: FxContext | null): EntryLine[] {
  const sign = doc.document_type === 'CRE' ? -1 : 1;
  const p = doc.customer_id;
  const net = groups.reduce((s, g) => s + cents(g.net), 0);
  const excise = groups.reduce((s, g) => s + cents(g.excise), 0);
  const vat = groups.filter((g) => g.tax_code === 'VAT15').reduce((s, g) => s + cents(g.tax), 0);
  const tot = groups.filter((g) => TURNOVER(g.tax_code)).reduce((s, g) => s + cents(g.tax), 0);
  const due = cents(doc.amount_due);
  const withheld = cents(doc.amount_vat_withheld);
  if (due + withheld !== net + excise + vat + tot) {
    throw new UnbalancedDocument(
      `${doc.name}: total ${fromCents(due + withheld)} differs from its lines ${fromCents(net + excise + vat + tot)}`);
  }
  if (!fx) {
    return [
      line(a.receivable, sign * due, doc.name, p),
      line(a.vat_withheld_receivable, sign * withheld, `${doc.name} VAT withheld`, p),
      line(a.income, -sign * net, doc.name, p),
      line(a.excise_payable, -sign * excise, `${doc.name} excise`, p),
      line(a.vat_output, -sign * vat, `${doc.name} VAT 15%`, p, 'VAT15'),
      line(a.tot_payable, -sign * tot, `${doc.name} turnover tax`, p, 'TOT'),
    ].filter((l) => l.debit > 0 || l.credit > 0);
  }
  const r = fx.rate;
  const withheldEtb = toEtb(withheld, r);
  const netEtb = toEtb(net, r);
  const exciseEtb = toEtb(excise, r);
  const vatEtb = toEtb(vat, r);
  const totEtb = toEtb(tot, r);
  const dueEtb = netEtb + exciseEtb + vatEtb + totEtb - withheldEtb;
  return [
    fxLine(a.receivable, sign * dueEtb, doc.name, p, fx.currency, sign * due),
    line(a.vat_withheld_receivable, sign * withheldEtb, `${doc.name} VAT withheld`, p),
    line(a.income, -sign * netEtb, doc.name, p),
    line(a.excise_payable, -sign * exciseEtb, `${doc.name} excise`, p),
    line(a.vat_output, -sign * vatEtb, `${doc.name} VAT 15%`, p, 'VAT15'),
    line(a.tot_payable, -sign * totEtb, `${doc.name} turnover tax`, p, 'TOT'),
  ].filter((l) => l.debit > 0 || l.credit > 0);
}

/**
 * A vendor bill: Dr expense / goods received / assets / VAT input, Cr payable (and withholding).
 * A vendor credit note reduces what we owe, so it is booked the other way round.
 */
export function billLines(doc: BillDoc, groups: TaxGroup[], a: Accounts, fx?: FxContext | null): EntryLine[] {
  const lines = billLinesAsBill(doc, groups, a, fx);
  if (doc.document_type !== 'CRE') return lines;
  return lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
}

function billLinesAsBill(doc: BillDoc, groups: TaxGroup[], a: Accounts, fx?: FxContext | null): EntryLine[] {
  const p = doc.vendor_id;
  const net = groups.reduce((s, g) => s + cents(g.net), 0);
  const vat = groups.filter((g) => g.tax_code === 'VAT15').reduce((s, g) => s + cents(g.tax), 0);
  const otherTax = groups.filter((g) => g.tax_code !== 'VAT15').reduce((s, g) => s + cents(g.tax), 0);
  const due = cents(doc.amount_due);
  const withheld = cents(doc.amount_withholding);
  if (due + withheld !== net + vat + otherTax) {
    throw new UnbalancedDocument(
      `${doc.name}: total ${fromCents(due + withheld)} differs from its lines ${fromCents(net + vat + otherTax)}`);
  }
  const stock = groups.filter((g) => g.stock && !g.asset_account).reduce((s, g) => s + cents(g.net), 0);
  const assetTotals = new Map<string, number>();
  for (const g of groups.filter((x) => x.asset_account)) {
    const v = cents(g.net) + (g.tax_code !== 'VAT15' ? cents(g.tax) : 0);
    assetTotals.set(g.asset_account!, (assetTotals.get(g.asset_account!) ?? 0) + v);
  }
  const assetNet = groups.filter((g) => g.asset_account).reduce((s, g) => s + cents(g.net), 0);
  const assetOtherTax = groups.filter((g) => g.asset_account && g.tax_code !== 'VAT15').reduce((s, g) => s + cents(g.tax), 0);
  if (!fx) {
    return [
      line(a.stock_input, stock, `${doc.name} goods received`, p),
      ...[...assetTotals].map(([account, v]) => line(account, v, `${doc.name} fixed asset`, p)),
      line(a.expense, net - stock - assetNet + otherTax - assetOtherTax, doc.name, p),
      line(a.vat_input, vat, `${doc.name} VAT 15%`, p, 'VAT15'),
      line(a.payable, -due, doc.name, p),
      line(a.withholding_payable, -withheld, `${doc.name} tax withheld`, p),
    ].filter((l) => l.debit > 0 || l.credit > 0);
  }
  const r = fx.rate;
  const stockEtb = toEtb(stock, r);
  const assetEtbTotals = [...assetTotals].map(([account, v]) => [account, toEtb(v, r)] as const);
  const expenseEtb = toEtb(net - stock - assetNet + otherTax - assetOtherTax, r);
  const vatEtb = toEtb(vat, r);
  const withheldEtb = toEtb(withheld, r);
  const debitTotal = stockEtb + assetEtbTotals.reduce((s, [, v]) => s + v, 0) + expenseEtb + vatEtb;
  const dueEtb = debitTotal - withheldEtb;
  return [
    line(a.stock_input, stockEtb, `${doc.name} goods received`, p),
    ...assetEtbTotals.map(([account, v]) => line(account, v, `${doc.name} fixed asset`, p)),
    line(a.expense, expenseEtb, doc.name, p),
    line(a.vat_input, vatEtb, `${doc.name} VAT 15%`, p, 'VAT15'),
    fxLine(a.payable, -dueEtb, doc.name, p, fx.currency, -due),
    line(a.withholding_payable, -withheldEtb, `${doc.name} tax withheld`, p),
  ].filter((l) => l.debit > 0 || l.credit > 0);
}

/** Where the money of a payment goes: journal code and account key. */
export function paymentTarget(mode: string | null | undefined): { journal: string; account: DefaultAccountKey } {
  const m = String(mode ?? '').toLowerCase();
  if (m === 'cash') return { journal: 'CSH', account: 'cash' };
  if (m === 'telebirr' || m === 'm-pesa') return { journal: 'MOB', account: 'mobile_money' };
  if (m === 'store credit') return { journal: 'MISC', account: 'customer_credit' };
  return { journal: 'BNK', account: 'bank' };
}

export interface PaymentFx {
  currency: string;
  invoiceRate: number;
  paymentRate: number;
}

/** A customer pays an invoice (or the company refunds a credit note). */
export function customerPaymentLines(
  p: { name: string; amount: number | string; payment_mode: string | null; document_type: string; customer_id: string | null },
  a: Accounts,
  fx?: PaymentFx | null,
): EntryLine[] {
  const sign = p.document_type === 'CRE' ? -1 : 1;
  const foreignAmount = cents(p.amount);
  const t = paymentTarget(p.payment_mode);
  if (!fx) {
    const amount = foreignAmount * sign;
    return [line(a[t.account], amount, p.name, p.customer_id), line(a.receivable, -amount, p.name, p.customer_id)];
  }
  const bankEtb = toEtb(foreignAmount, fx.paymentRate) * sign;
  const receivableEtb = toEtb(foreignAmount, fx.invoiceRate) * sign;
  const diff = bankEtb - receivableEtb;
  const lines: EntryLine[] = [
    fxLine(a[t.account], bankEtb, p.name, p.customer_id, fx.currency, foreignAmount * sign),
    fxLine(a.receivable, -receivableEtb, p.name, p.customer_id, fx.currency, -foreignAmount * sign),
  ];
  if (diff > 0) {
    lines.push(line(a.fx_realised_gain ?? a.fx_gain, -diff, `${p.name} FX gain`, p.customer_id));
  } else if (diff < 0) {
    lines.push(line(a.fx_realised_loss ?? a.fx_loss, -diff, `${p.name} FX loss`, p.customer_id));
  }
  return lines.filter((l) => l.debit > 0 || l.credit > 0);
}

/** The company pays a vendor bill. */
export function vendorPaymentLines(
  p: { name: string; amount: number | string; payment_mode: string | null; vendor_id: string | null },
  a: Accounts,
  fx?: PaymentFx | null,
): EntryLine[] {
  const foreignAmount = cents(p.amount);
  const t = paymentTarget(p.payment_mode);
  if (!fx) {
    const amount = foreignAmount;
    return [line(a.payable, amount, p.name, p.vendor_id), line(a[t.account], -amount, p.name, p.vendor_id)];
  }
  const bankEtb = toEtb(foreignAmount, fx.paymentRate);
  const payableEtb = toEtb(foreignAmount, fx.invoiceRate);
  const diff = bankEtb - payableEtb;
  const lines: EntryLine[] = [
    fxLine(a.payable, payableEtb, p.name, p.vendor_id, fx.currency, foreignAmount),
    fxLine(a[t.account], -bankEtb, p.name, p.vendor_id, fx.currency, -foreignAmount),
  ];
  if (diff > 0) {
    lines.push(line(a.fx_realised_loss ?? a.fx_loss, diff, `${p.name} FX loss`, p.vendor_id));
  } else if (diff < 0) {
    lines.push(line(a.fx_realised_gain ?? a.fx_gain, diff, `${p.name} FX gain`, p.vendor_id));
  }
  return lines.filter((l) => l.debit > 0 || l.credit > 0);
}

// ── Early-payment discounts ──────────────────────────────────────────────────

export interface DiscountInfo {
  amount: number | string;
  isCustomer: boolean;
}

export function discountLines(d: DiscountInfo, a: Accounts, partnerId: string | null): EntryLine[] {
  const amt = cents(d.amount);
  if (amt <= 0) return [];
  if (d.isCustomer) {
    return [
      line(a.cash_discount_granted ?? a.expense, amt, 'Early-payment discount', partnerId),
      line(a.receivable, -amt, 'Early-payment discount', partnerId),
    ];
  }
  return [
    line(a.payable, amt, 'Early-payment discount', partnerId),
    line(a.cash_discount_received ?? a.income, -amt, 'Early-payment discount', partnerId),
  ];
}
