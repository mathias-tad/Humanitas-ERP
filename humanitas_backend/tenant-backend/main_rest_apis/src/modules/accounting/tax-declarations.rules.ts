/**
 * Tax declarations (featureslist §6): the monthly VAT return and withholding declaration, built
 * from posted documents in the same amounts the ledger was posted with (cents, no rounding drift).
 *
 * VAT return, grouped as on the MoR form:
 *   output  taxable sales at 15% (base and VAT), zero-rated sales (exports, VAT0), exempt sales
 *           (VATEX), credit notes reducing them; turnover-tax sales shown apart (not VAT);
 *   input   local purchases with VAT that can be claimed (a vendor VAT number on the bill),
 *           purchases with VAT that cannot (no vendor VAT number), imported inputs (customs
 *           declarations, typed in), purchases without VAT;
 *   credits VAT withheld by customers, credit brought forward from the last filed return;
 *   result  output VAT - claimable input VAT - credits: payable, or credit carried forward.
 * Withholding declaration: the certificates of the period (3% on goods of ETB 20,000 or more and
 * services of ETB 10,000 or more since 7 August 2025), bills with withholding but no certificate,
 * and bills over the thresholds with none (to check).
 */
import { cents, fromCents, type EntryLine } from './accounting.rules';

export const WHT_GOODS_THRESHOLD = 20000;
export const WHT_SERVICES_THRESHOLD = 10000;

export interface SalesGroup {
  /** INV, CRE (credit note), DEB. */
  document_type: string;
  tax_code: string | null;
  /** The transaction type is zero-rated (exports, G2B, G2C). */
  zero_rated: boolean;
  base: number | string;
  excise: number | string;
  tax: number | string;
  documents: number;
}

export interface PurchaseGroup {
  tax_code: string | null;
  /** The bill carries the vendor's VAT number, so its input VAT can be claimed. */
  claimable: boolean;
  base: number | string;
  tax: number | string;
  documents: number;
}

export interface VatAdjustments {
  import_base?: number | string | null;
  import_vat?: number | string | null;
  other_output_vat?: number | string | null;
  other_input_vat?: number | string | null;
}

export interface ReturnLine {
  key: string;
  label: string;
  base: number | null;
  tax: number | null;
  documents?: number;
  /** A typed-in line (adjustments), not computed from documents. */
  manual?: boolean;
}

export interface VatReturn {
  output: ReturnLine[];
  input: ReturnLine[];
  turnover: ReturnLine[];
  credits: ReturnLine[];
  totals: { output_vat: number; input_vat: number; credits: number; net: number; payable: number; credit_carried_forward: number };
}

const n = (c: number) => Number(fromCents(c));

const isVat15 = (r: { tax_code: string | null }) => (r.tax_code ?? 'VAT15') === 'VAT15';
const isTot = (r: { tax_code: string | null }) => String(r.tax_code ?? '').startsWith('TOT');

/**
 * Where a sales line goes, as MoR sees it (effectiveTaxCode): on a zero-rated transaction type
 * (exports, G2B, G2C) 15% and turnover tax become 0%; exempt stays exempt.
 */
export function salesKind(r: { tax_code: string | null; zero_rated: boolean }): 'taxable' | 'zero_rated' | 'exempt' | 'turnover' {
  if (r.tax_code === 'VATEX') return 'exempt';
  if (r.tax_code === 'VAT0' || r.zero_rated) return 'zero_rated';
  if (isTot(r)) return 'turnover';
  return 'taxable';
}

/** Where a purchase line goes: claimable 15% (vendor VAT number on the bill), not claimable, or no VAT. */
export function purchaseKind(r: { tax_code: string | null; claimable: boolean }): 'local_purchases' | 'unclaimable_purchases' | 'purchases_without_vat' {
  if (!isVat15(r)) return 'purchases_without_vat';
  return r.claimable ? 'local_purchases' : 'unclaimable_purchases';
}

/** Return lines whose documents can be listed, and which side they read. */
export const SALES_LINE_KEYS = ['taxable_sales', 'zero_rated_sales', 'exempt_sales', 'credit_notes', 'turnover_sales', 'vat_withheld_by_customers'] as const;
export const PURCHASE_LINE_KEYS = ['local_purchases', 'unclaimable_purchases', 'purchases_without_vat'] as const;

/** Whether a sales document line belongs to a return line (credit notes have their own line for 15% sales). */
export function salesLineMatches(key: string, r: { document_type: string; tax_code: string | null; zero_rated: boolean; vat_withheld?: number | string }): boolean {
  const k = salesKind(r);
  switch (key) {
    case 'taxable_sales': return k === 'taxable' && r.document_type !== 'CRE';
    case 'credit_notes': return k === 'taxable' && r.document_type === 'CRE';
    case 'zero_rated_sales': return k === 'zero_rated';
    case 'exempt_sales': return k === 'exempt';
    case 'turnover_sales': return k === 'turnover';
    case 'vat_withheld_by_customers': return cents(r.vat_withheld ?? 0) !== 0;
    default: return false;
  }
}

/** The VAT return of a period. Credit notes come with document_type CRE and positive amounts. */
export function vatReturn(o: {
  sales: SalesGroup[];
  purchases: PurchaseGroup[];
  withheld_by_customers: number | string;
  credit_brought_forward: number | string;
  adjustments?: VatAdjustments;
}): VatReturn {
  const sum = (rows: SalesGroup[], f: (r: SalesGroup) => number | string) => rows.reduce((s, r) => s + cents(f(r)), 0);
  const docs = (rows: { documents: number }[]) => rows.reduce((s, r) => s + Number(r.documents), 0);
  const sign = (r: SalesGroup) => (r.document_type === 'CRE' ? -1 : 1);
  const signed = (rows: SalesGroup[], f: (r: SalesGroup) => number | string) => rows.reduce((s, r) => s + sign(r) * cents(f(r)), 0);

  const inv = o.sales.filter((r) => r.document_type !== 'CRE');
  const cre = o.sales.filter((r) => r.document_type === 'CRE');
  // The VAT base includes excise (VAT is charged on the price with excise).
  const vatBase = (r: SalesGroup) => cents(r.base) + cents(r.excise);
  const taxable = (rows: SalesGroup[]) => rows.filter((r) => salesKind(r) === 'taxable');
  const zero = (rows: SalesGroup[]) => rows.filter((r) => salesKind(r) === 'zero_rated');
  const exempt = (rows: SalesGroup[]) => rows.filter((r) => salesKind(r) === 'exempt');

  const t = taxable(inv); const tc = taxable(cre);
  const adj = o.adjustments ?? {};
  const otherOut = cents(adj.other_output_vat ?? 0);
  const output: ReturnLine[] = [
    { key: 'taxable_sales', label: 'Taxable sales at 15%', base: n(t.reduce((s, r) => s + vatBase(r), 0)), tax: n(sum(t, (r) => r.tax)), documents: docs(t) },
    { key: 'zero_rated_sales', label: 'Zero-rated sales (exports and 0%), net of credit notes', base: n(zero(o.sales).reduce((s, r) => s + sign(r) * vatBase(r), 0)), tax: 0, documents: docs(zero(o.sales)) },
    { key: 'exempt_sales', label: 'Exempt sales, net of credit notes', base: n(exempt(o.sales).reduce((s, r) => s + sign(r) * vatBase(r), 0)), tax: 0, documents: docs(exempt(o.sales)) },
    { key: 'credit_notes', label: 'Less: credit notes on taxable sales', base: n(-tc.reduce((s, r) => s + vatBase(r), 0)), tax: n(-sum(tc, (r) => r.tax)), documents: docs(tc) },
    { key: 'other_output_vat', label: 'Other output VAT adjustments', base: null, tax: n(otherOut), manual: true },
  ];
  const outputVat = sum(t, (r) => r.tax) - sum(tc, (r) => r.tax) + otherOut;

  const claim = o.purchases.filter((r) => purchaseKind(r) === 'local_purchases');
  const noClaim = o.purchases.filter((r) => purchaseKind(r) === 'unclaimable_purchases');
  const noVat = o.purchases.filter((r) => purchaseKind(r) === 'purchases_without_vat');
  const psum = (rows: PurchaseGroup[], f: (r: PurchaseGroup) => number | string) => rows.reduce((s, r) => s + cents(f(r)), 0);
  const importVat = cents(adj.import_vat ?? 0);
  const otherIn = cents(adj.other_input_vat ?? 0);
  const input: ReturnLine[] = [
    { key: 'local_purchases', label: 'Local purchases with VAT (claimable)', base: n(psum(claim, (r) => r.base)), tax: n(psum(claim, (r) => r.tax)), documents: docs(claim) },
    { key: 'imported_inputs', label: 'Imported inputs (customs declarations)', base: n(cents(adj.import_base ?? 0)), tax: n(importVat), manual: true },
    { key: 'unclaimable_purchases', label: 'Purchases with VAT not claimable (no vendor VAT number)', base: n(psum(noClaim, (r) => r.base)), tax: n(psum(noClaim, (r) => r.tax)), documents: docs(noClaim) },
    { key: 'purchases_without_vat', label: 'Purchases without VAT (0%, exempt, turnover tax)', base: n(psum(noVat, (r) => r.base)), tax: 0, documents: docs(noVat) },
    { key: 'other_input_vat', label: 'Other input VAT adjustments', base: null, tax: n(otherIn), manual: true },
  ];
  const inputVat = psum(claim, (r) => r.tax) + importVat + otherIn;

  const tot = o.sales.filter((r) => salesKind(r) === 'turnover');
  const turnover: ReturnLine[] = tot.length
    ? [{ key: 'turnover_sales', label: 'Sales with turnover tax (declared on the TOT return)', base: n(signed(tot, (r) => r.base)), tax: n(signed(tot, (r) => r.tax)), documents: docs(tot) }]
    : [];

  const withheld = cents(o.withheld_by_customers);
  const bf = cents(o.credit_brought_forward);
  const credits: ReturnLine[] = [
    { key: 'vat_withheld_by_customers', label: 'VAT withheld by customers', base: null, tax: n(withheld) },
    { key: 'credit_brought_forward', label: 'Credit brought forward from the last return', base: null, tax: n(bf) },
  ];
  const net = outputVat - inputVat - withheld - bf;
  return {
    output, input, turnover, credits,
    totals: {
      output_vat: n(outputVat), input_vat: n(inputVat), credits: n(withheld + bf), net: n(net),
      payable: n(Math.max(net, 0)), credit_carried_forward: n(Math.max(-net, 0)),
    },
  };
}

export interface CertificateRow {
  id: string;
  certificate_number: string | null;
  certificate_date: string;
  vendor_name: string | null;
  vendor_tin: string | null;
  withhold_type: string | null;
  pre_tax_amount: number | string;
  withholding_amount: number | string;
  withhold_rate: number | string | null;
}

export interface BillWithholdingRow {
  id: string;
  name: string;
  bill_date: string;
  vendor_name: string | null;
  vendor_tin: string | null;
  goods_base: number | string;
  services_base: number | string;
  amount_withholding: number | string;
  has_certificate: boolean;
}

/** The withholding declaration: certificates, and the bills to look at. */
export function withholdingReturn(o: { certificates: CertificateRow[]; bills: BillWithholdingRow[] }) {
  const base = o.certificates.reduce((s, c) => s + cents(c.pre_tax_amount), 0);
  const amount = o.certificates.reduce((s, c) => s + cents(c.withholding_amount), 0);
  const without = o.bills.filter((b) => cents(b.amount_withholding) > 0 && !b.has_certificate);
  const missed = o.bills.filter((b) => cents(b.amount_withholding) === 0
    && (cents(b.goods_base) >= WHT_GOODS_THRESHOLD * 100 || cents(b.services_base) >= WHT_SERVICES_THRESHOLD * 100));
  const noTin = o.certificates.filter((c) => !c.vendor_tin);
  return {
    certificates: o.certificates.map((c) => ({ ...c, pre_tax_amount: n(cents(c.pre_tax_amount)), withholding_amount: n(cents(c.withholding_amount)) })),
    totals: { count: o.certificates.length, base: n(base), withheld: n(amount), payable: n(amount + without.reduce((s, b) => s + cents(b.amount_withholding), 0)) },
    bills_without_certificate: without.map((b) => ({ id: b.id, name: b.name, bill_date: b.bill_date, vendor_name: b.vendor_name, amount_withholding: n(cents(b.amount_withholding)) })),
    bills_to_check: missed.map((b) => ({ id: b.id, name: b.name, bill_date: b.bill_date, vendor_name: b.vendor_name, goods_base: n(cents(b.goods_base)), services_base: n(cents(b.services_base)) })),
    certificates_without_tin: noTin.map((c) => c.id),
  };
}

/** What is wrong with a period, or null. */
export function periodProblem(from: string, to: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? '')) return 'Give the first and last day of the period';
  if (from > to) return 'The period starts after it ends';
  const days = (Date.parse(to) - Date.parse(from)) / 86400000;
  if (days > 92) return 'A declaration covers a month (at most a quarter)';
  return null;
}

/** The entry that closes a VAT return in the books: input VAT and customer withholding move onto VAT payable. */
export function vatSettlementLines(a: { vat_output: string; vat_input: string; vat_withheld_receivable: string }, r: { input_vat: number; withheld: number; label: string }) {
  const lines: EntryLine[] = [];
  const input = cents(r.input_vat);
  const withheld = cents(r.withheld);
  if (input > 0) {
    lines.push({ account_id: a.vat_output, debit: input / 100, credit: 0, label: `${r.label} input VAT claimed` });
    lines.push({ account_id: a.vat_input, debit: 0, credit: input / 100, label: `${r.label} input VAT claimed` });
  }
  if (withheld > 0) {
    lines.push({ account_id: a.vat_output, debit: withheld / 100, credit: 0, label: `${r.label} VAT withheld by customers` });
    lines.push({ account_id: a.vat_withheld_receivable, debit: 0, credit: withheld / 100, label: `${r.label} VAT withheld by customers` });
  }
  return lines;
}

/** The purchase list MoR asks with the return (supplier TIN, invoice, base, VAT), as CSV rows. */
export const PURCHASE_ANNEX_HEADER = ['Supplier name', 'Supplier TIN', 'Supplier VAT number', 'Invoice number', 'Invoice date', 'Value before VAT', 'VAT', 'Claimable'];
