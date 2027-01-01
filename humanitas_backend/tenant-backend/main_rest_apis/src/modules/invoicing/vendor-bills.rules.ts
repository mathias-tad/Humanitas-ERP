/**
 * Vendor bills (featureslist §3 and §5; Odoo Accounting -> Vendors -> Bills): the pure rules, so
 * the service, the web and the phone agree on every figure.
 */

export const BILL_STATES = ['draft', 'posted', 'cancel'] as const;
export type BillState = (typeof BILL_STATES)[number];
export const BILL_PAYMENT_STATES = ['not_paid', 'partial', 'paid'] as const;
export type BillPaymentState = (typeof BILL_PAYMENT_STATES)[number];
export const BILL_DOCUMENT_TYPES = ['BILL', 'CRE', 'DEB'] as const;
export type BillDocumentType = (typeof BILL_DOCUMENT_TYPES)[number];
export const BILL_DOCUMENT_LABELS: Record<BillDocumentType, string> = { BILL: 'Bill', CRE: 'Credit note', DEB: 'Debit note' };

export const BILL_STATE_LABELS: Record<BillState, string> = { draft: 'Draft', posted: 'Posted', cancel: 'Cancelled' };
export const BILL_PAYMENT_STATE_LABELS: Record<BillPaymentState, string> = { not_paid: 'Not paid', partial: 'Partially paid', paid: 'Paid' };
export const MATCH_STATE_LABELS: Record<string, string> = { no_order: 'No purchase order', matched: 'Matches the order', exception: 'Differences accepted' };

/** What a vendor charges: VAT 15% / 0% / exempt, or turnover tax 2% (goods) / 10% (services). */
export const BILL_TAX_RATES: Record<string, number> = { VAT15: 15, VAT0: 0, VATEX: 0, TOT2: 2, TOT10: 10 };
export const BILL_TAX_CODES = Object.keys(BILL_TAX_RATES);

/** How a vendor is paid. */
export const BILL_PAYMENT_MODES = ['Local Bank Transfer', 'CASH', 'CHEQUE', 'CPO', 'Telebirr', 'M-Pesa', 'SWIFT', 'Wire Transfer', 'Letter of Credit'] as const;

const r2 = (v: number) => Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** The tax a vendor charges by default: VAT 15% from a VAT-registered vendor, else turnover tax. */
export function defaultBillTax(vendorVatNumber: string | null | undefined, productType: string | null | undefined): string {
  if (String(vendorVatNumber ?? '').trim()) return 'VAT15';
  return productType === 'service' ? 'TOT10' : 'TOT2';
}

/** A line's value before tax, its tax and its total. */
export function billLineAmounts(quantity: number | string, unitPrice: number | string, discountPercent: number | string, taxCode: string | null | undefined) {
  const preTax = r2(num(quantity) * num(unitPrice) * (1 - num(discountPercent) / 100));
  const rate = BILL_TAX_RATES[String(taxCode ?? 'VATEX')] ?? 0;
  const tax = r2((preTax * rate) / 100);
  return { pre_tax_value: preTax, tax_amount: tax, total: r2(preTax + tax) };
}

/** The bill's totals; what is paid to the vendor is the total less the tax withheld. */
export function billTotals(
  lines: { display_type?: string | null; pre_tax_value: number | string; tax_amount: number | string }[],
  withholding: number | string = 0,
) {
  let untaxed = 0;
  let tax = 0;
  for (const l of lines) {
    if (l.display_type) continue;
    untaxed += num(l.pre_tax_value);
    tax += num(l.tax_amount);
  }
  const total = r2(untaxed + tax);
  return { amount_untaxed: r2(untaxed), amount_tax: r2(tax), amount_total: total, amount_due: r2(Math.max(0, total - num(withholding))) };
}

export function billResidual(due: number | string, paid: number | string): number {
  return Math.max(0, r2(num(due) - num(paid)));
}

export function billPaymentState(due: number | string, paid: number | string): BillPaymentState {
  if (num(due) <= 0 || billResidual(due, paid) === 0) return 'paid';
  return num(paid) > 0 ? 'partial' : 'not_paid';
}

/** The due date: bill date + payment terms (days). */
export function billDueDate(billDate: string, days: number): string {
  const d = new Date(`${String(billDate).slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.trunc(days || 0)));
  return d.toISOString().slice(0, 10);
}

export interface BillLineInput {
  display_type?: 'section' | 'note' | null;
  product_id?: string | null;
  name?: string | null;
  quantity?: number | string;
  unit_price?: number | string;
  discount_percent?: number | string;
  tax_code?: string | null;
}

/** Why the lines a person typed cannot be saved. */
export function billLinesProblem(lines: BillLineInput[]): string | null {
  if (lines.length > 999) return 'A bill has at most 999 lines';
  for (const l of lines) {
    if (l.display_type) {
      if (!String(l.name ?? '').trim()) return 'A section or note needs a text';
      continue;
    }
    if (!l.product_id && !String(l.name ?? '').trim()) return 'Each line needs a product or a description';
    if (!(num(l.quantity) > 0)) return 'Each quantity is more than zero';
    if (l.unit_price === undefined || l.unit_price === null || l.unit_price === '') return 'Give a price on each line';
    if (num(l.unit_price) < 0) return 'A price is not negative';
    if (num(l.discount_percent) < 0 || num(l.discount_percent) > 100) return 'A discount is between 0 and 100%';
    if (l.tax_code && !BILL_TAX_CODES.includes(l.tax_code)) return `Unknown tax ${l.tax_code}`;
  }
  return null;
}

/** Why a bill cannot be posted. */
export function billPostProblem(bill: { state: string; vendor_reference?: string | null; amount_total: number | string; amount_withholding?: number | string }, productLines: number): string | null {
  if (bill.state !== 'draft') return 'Only a draft bill is posted';
  if (productLines === 0) return 'Add at least one line before posting';
  if (!String(bill.vendor_reference ?? '').trim()) return "Enter the vendor's invoice number (Bill reference) before posting";
  if (num(bill.amount_withholding) > num(bill.amount_total)) return 'The tax withheld is more than the bill';
  return null;
}

export function billResetProblem(bill: { state: string; amount_paid: number | string }): string | null {
  if (bill.state !== 'posted') return 'Only a posted bill goes back to draft';
  if (num(bill.amount_paid) > 0) return 'Cancel its payments first';
  return null;
}

export function billCancelProblem(bill: { state: string; amount_paid: number | string }): string | null {
  if (bill.state === 'cancel') return 'This bill is already cancelled';
  if (num(bill.amount_paid) > 0) return 'Cancel its payments first';
  return null;
}

/** Why a payment cannot be registered: more than zero, never more than what is left. */
export function billPaymentProblem(amount: number | string, open: number | string, state: string): string | null {
  if (state !== 'posted') return 'Only a posted bill is paid';
  const a = Number(amount);
  if (!Number.isFinite(a) || a <= 0) return 'A payment is more than zero';
  if (Math.abs(a * 100 - Math.round(a * 100)) > 1e-6) return 'A payment has at most 2 decimals';
  if (num(open) <= 0) return 'This bill is already paid';
  if (r2(a) > r2(num(open))) return `The payment is more than the ${r2(num(open)).toFixed(2)} still due`;
  return null;
}

/**
 * Withholding on a vendor bill (Proclamation 1395/2025): goods and services are each compared
 * against their own threshold; withholding applies only on the category that meets or exceeds it.
 * Returns the total withholding amount (round half-up, 2 decimals).
 */
export interface WithholdingRateInfo {
  rate: number;
  goods_threshold: number;
  services_threshold: number;
}
export interface WithholdingLineInput {
  display_type?: string | null;
  pre_tax_value: number | string;
  product_type?: string | null;
}
export function computeWithholding(rate: WithholdingRateInfo, lines: WithholdingLineInput[]): number {
  if (rate.rate <= 0) return 0;
  let goodsTotal = 0;
  let servicesTotal = 0;
  for (const l of lines) {
    if (l.display_type) continue;
    const v = num(l.pre_tax_value);
    if (l.product_type === 'service') servicesTotal += v;
    else goodsTotal += v;
  }
  let base = 0;
  if (r2(goodsTotal) >= rate.goods_threshold) base += goodsTotal;
  if (r2(servicesTotal) >= rate.services_threshold) base += servicesTotal;
  return r2((base * rate.rate) / 100);
}

/** Why a credit note cannot be created for a bill. */
export function billCreditNoteProblem(bill: { state: string; document_type?: string; amount_residual?: number | string }, reason: string | undefined): string | null {
  if (bill.state !== 'posted') return 'Only a posted bill gets a credit note';
  if (bill.document_type && bill.document_type !== 'BILL') return 'A credit note is only created from a bill, not from another note';
  if (!String(reason ?? '').trim()) return 'A reason is required for the credit note';
  return null;
}

/** Why a debit note cannot be created for a bill. */
export function billDebitNoteProblem(bill: { state: string; document_type?: string }, reason: string | undefined): string | null {
  if (bill.state !== 'posted') return 'Only a posted bill gets a debit note';
  if (bill.document_type && bill.document_type !== 'BILL') return 'A debit note is only created from a bill, not from another note';
  if (!String(reason ?? '').trim()) return 'A reason is required for the debit note';
  return null;
}

/** Days past the due date (0 when not due yet). */
export function billDaysOverdue(due: string | null | undefined, today: string): number {
  if (!due) return 0;
  const d = (Date.parse(`${today.slice(0, 10)}T00:00:00Z`) - Date.parse(`${String(due).slice(0, 10)}T00:00:00Z`)) / 86_400_000;
  return d > 0 ? Math.floor(d) : 0;
}
