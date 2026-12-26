/**
 * Invoicing rules (featureslist §4 and §39): pure, so the service and the tests share them.
 *
 * An invoice, a credit note and a debit note are one record (Odoo's account.move, MoR's
 * DocumentDetails.Type INV / CRE / DEB):
 *   draft -> posted -> (paid through payments and credit notes)
 *   draft -> cancel;  posted -> draft (reset, only before MoR registered it and with no payment)
 *   posted -> cancel  (before registration; a registered invoice is cancelled at MoR with a reason)
 */
export const INVOICE_STATES = ['draft', 'posted', 'cancel'] as const;
export type InvoiceState = (typeof INVOICE_STATES)[number];
export const DOCUMENT_TYPES = ['INV', 'CRE', 'DEB'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];
export const PAYMENT_STATES = ['not_paid', 'partial', 'paid', 'reversed'] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];
/**
 * MoR TransactionType, the same everywhere a sale is made (Sales, Invoicing, POS, online store):
 * a business (B) or government (G) seller, to a consumer (C), business (B) or government (G) buyer,
 * or an export (EXP).
 */
export const TRANSACTION_TYPES = ['B2C', 'B2B', 'B2G', 'G2C', 'G2B', 'G2G', 'EXP'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];
/** Zero-rated: exports and a government seller's sales to businesses and consumers (taxed lines go to VAT0). */
export const ZERO_RATED_TYPES: readonly TransactionType[] = ['EXP', 'G2B', 'G2C'];
/** The buyer's TIN is required (MoR 7008). */
export const BUYER_TIN_TYPES: readonly TransactionType[] = ['B2B', 'B2G', 'G2B', 'EXP'];
/** Sold to the public: MoR gets no buyer TIN. */
export const RETAIL_TYPES: readonly TransactionType[] = ['B2C', 'G2C', 'G2G'];
export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  B2C: 'B2C · business to consumer', B2B: 'B2B · business to business', B2G: 'B2G · business to government (half the VAT withheld)',
  G2C: 'G2C · government to consumer (zero-rated)', G2B: 'G2B · government to business (zero-rated)', G2G: 'G2G · government to government',
  EXP: 'EXP · export (zero-rated)',
};

/**
 * What each transaction type needs from the buyer before a sale, an invoice or a POS ticket can go
 * ahead. One list for the server, the web (hooks/useInvoicing.ts) and the app (invoicing_models.dart):
 * the seller fills in what is missing on the page they are on. Retail sales need nothing.
 */
export type BuyerField = 'tin' | 'region' | 'city';
export const BUYER_REQUIREMENTS: Record<TransactionType, readonly BuyerField[]> = {
  B2C: [], G2C: [], G2G: [],
  B2B: ['tin', 'region', 'city'], B2G: ['tin', 'region', 'city'], G2B: ['tin', 'region', 'city'],
  EXP: ['tin', 'city'],
};
export const BUYER_FIELD_LABELS: Record<BuyerField, string> = { tin: '10-digit TIN', region: 'region', city: 'city' };

/** The buyer fields a document of this type still lacks (from its buyer snapshot). */
export function buyerMissing(
  tt: string,
  b: { customer_tin?: string | null; customer_region_code?: string | null; customer_city?: string | null },
): BuyerField[] {
  const need = BUYER_REQUIREMENTS[tt as TransactionType] ?? [];
  return need.filter((f) =>
    f === 'tin' ? !/^[0-9]{10}$/.test(String(b.customer_tin ?? ''))
      : f === 'region' ? !String(b.customer_region_code ?? '').trim()
        : !String(b.customer_city ?? '').trim());
}

/** "B2B needs the customer's region and city; add them to Abebe Trading", or null. */
export function buyerProblem(tt: string, b: Parameters<typeof buyerMissing>[1] & { customer_name?: string | null }): string | null {
  const missing = buyerMissing(tt, b);
  if (!missing.length) return null;
  const list = missing.map((f) => BUYER_FIELD_LABELS[f]);
  const words = list.length === 1 ? list[0] : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
  return `${tt} needs the customer's ${words}${missing.includes('tin') ? ' (MoR 7008)' : ''}; add ${missing.length === 1 ? 'it' : 'them'} to ${b.customer_name || 'the customer'}`;
}

/** The tax code MoR gets for a line (the calculation service applies the same rule). */
export function effectiveTaxCode(code: string | null | undefined, tt: string): string {
  const c = code || 'VAT15';
  return (ZERO_RATED_TYPES as readonly string[]).includes(tt) && ['VAT15', 'TOT2', 'TOT10'].includes(c) ? 'VAT0' : c;
}

/** Why a transaction type does not fit this seller and buyer, or null. */
export function transactionTypeProblem(tt: string, sellerIsGovernment: boolean, buyerTin: string | null | undefined): string | null {
  if (!(TRANSACTION_TYPES as readonly string[]).includes(tt)) return `Unknown transaction type ${tt}`;
  if (tt !== 'EXP' && tt.startsWith('G') !== sellerIsGovernment) {
    return sellerIsGovernment ? 'A government seller uses G2C, G2B, G2G or EXP' : 'G2C, G2B and G2G are for government sellers; use B2C, B2B, B2G or EXP';
  }
  if ((BUYER_TIN_TYPES as readonly string[]).includes(tt) && !(buyerTin && /^[0-9]{10}$/.test(buyerTin))) {
    return `${tt} needs the buyer's 10-digit TIN (MoR 7008); add it to the customer`;
  }
  return null;
}
export const TAX_CODES = ['VAT15', 'VAT0', 'VATEX', 'TOT2', 'TOT10'] as const;

/** MoR payment modes (master data 'payment_mode', EIMS_REFERENCE.md §2). */
export const PAYMENT_MODES = ['CASH', 'CHEQUE', 'CPO', 'Local Bank Transfer', 'Telebirr', 'M-Pesa', 'Store Credit', 'SWIFT', 'Wire Transfer', 'Letter of Credit', 'Card'] as const;
/** MoR cancellation reasons (master data 'cancellation_reason'); 4 needs a remark. */
export const CANCEL_REASONS: Record<number, string> = { 1: 'Duplicate', 2: 'Data entry mistake', 3: 'Order cancelled', 4: 'Other' };

export const STATE_LABELS: Record<InvoiceState, string> = { draft: 'Draft', posted: 'Posted', cancel: 'Cancelled' };
export const DOCUMENT_LABELS: Record<DocumentType, string> = { INV: 'Invoice', CRE: 'Credit note', DEB: 'Debit note' };
export const PAYMENT_STATE_LABELS: Record<PaymentState, string> = { not_paid: 'Not paid', partial: 'Partially paid', paid: 'Paid', reversed: 'Reversed' };

const r2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const num = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v));

/** The legal number of a posted document: INV/2026/00001. */
export function formatNumber(prefix: string, year: number, n: number): string {
  return `${prefix.trim() || 'INV'}/${year}/${String(n).padStart(5, '0')}`;
}

/** The due date: invoice date + payment terms (days). */
export function dueDate(invoiceDate: string, days: number): string {
  const d = new Date(`${invoiceDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.trunc(days || 0)));
  return d.toISOString().slice(0, 10);
}

/** MoR PaymentDetails.PaymentTerm: paid at once or on credit (MoR's own spelling, IMMIDIATE). */
export function paymentTerm(invoiceDate: string, due: string | null | undefined): 'IMMIDIATE' | 'CREDIT' {
  return due && due.slice(0, 10) > invoiceDate.slice(0, 10) ? 'CREDIT' : 'IMMIDIATE';
}

/** What the customer owes on a document: the total less the VAT a government buyer withholds (B2G). */
export function amountDue(total: number | string, vatWithheld: number | string): number {
  return r2(num(total) - num(vatWithheld));
}

export function residual(due: number | string, paid: number | string, credited: number | string): number {
  return Math.max(0, r2(num(due) - num(paid) - num(credited)));
}

/** Not paid / partially paid / paid, or reversed when credit notes cover the whole invoice. */
export function paymentState(doc: { document_type?: string; amount_due: number | string; amount_paid: number | string; amount_credited: number | string }): PaymentState {
  const due = num(doc.amount_due);
  const paid = num(doc.amount_paid);
  const credited = num(doc.amount_credited);
  if (due <= 0) return 'paid';
  if (credited > 0 && credited >= due && paid === 0) return 'reversed';
  if (residual(due, paid, credited) === 0) return 'paid';
  return paid + credited > 0 ? 'partial' : 'not_paid';
}

/** Why a payment cannot be registered (MoR CRV rules: more than zero, never more than what is left). */
export function paymentProblem(amount: number | string, open: number | string, state: string): string | null {
  if (state !== 'posted') return 'Only a posted invoice can be paid';
  const a = Number(amount);
  if (!Number.isFinite(a) || a <= 0) return 'A payment is more than zero';
  if (Math.abs(a * 100 - Math.round(a * 100)) > 1e-6) return 'A payment has at most 2 decimals';
  if (num(open) <= 0) return 'This invoice is already paid';
  if (r2(a) > r2(num(open))) return `The payment is more than the ${r2(num(open)).toFixed(2)} still due`;
  return null;
}

/** MoR CRV coverage: FULL when nothing is left to pay. */
export const coverage = (remaining: number) => (r2(remaining) <= 0 ? 'FULL' : 'PARTIAL');

/** Why an invoice cannot be posted, or null. */
export function postProblem(inv: { state: string; document_type: string; totals_stale?: boolean; amount_total: number | string }, productLines: number): string | null {
  if (inv.state !== 'draft') return 'Only a draft can be posted';
  if (!productLines) return 'An invoice needs at least one product line';
  if (inv.totals_stale) return 'The tax calculator could not compute this invoice yet; try again in a moment';
  if (num(inv.amount_total) <= 0) return 'The total must be more than zero';
  return null;
}

/** Why a posted invoice cannot go back to draft (before MoR registration only). */
export function resetProblem(inv: { state: string; irn?: string | null; amount_paid: number | string; amount_credited: number | string; eims_status?: string }): string | null {
  if (inv.state !== 'posted') return 'Only a posted invoice can be reset to draft';
  if (inv.irn || inv.eims_status === 'registered') return 'This invoice is registered with MoR; issue a credit note instead';
  if (inv.eims_status === 'queued' || inv.eims_status === 'pending') return 'This invoice is being sent to MoR; wait for the answer, then issue a credit note if needed';
  if (num(inv.amount_paid) > 0) return 'This invoice has payments; cancel them first';
  if (num(inv.amount_credited) > 0) return 'This invoice has credit notes';
  return null;
}

/** Why an invoice cannot be cancelled here (a registered one is cancelled at MoR, with a reason). */
export function cancelProblem(inv: { state: string; irn?: string | null; amount_paid: number | string; amount_credited: number | string; eims_status?: string }): string | null {
  if (inv.state === 'cancel') return 'This invoice is already cancelled';
  if (inv.state === 'draft') return null;
  return resetProblem(inv);
}

/**
 * Why a debit note cannot be issued on this document. A debit note charges more on a posted
 * invoice (price too low, extra charges), at any payment stage: it is a new amount to collect,
 * registered with MoR as DEB and linked to the invoice's IRN.
 */
export function debitNoteProblem(inv: { state: string; document_type: string }, reason: string | null | undefined): string | null {
  if (inv.document_type !== 'INV') return 'Only an invoice can get a debit note';
  if (inv.state !== 'posted') return 'Only a posted invoice can get a debit note';
  if (!String(reason ?? '').trim()) return 'Give the reason for the debit note (MoR prints it on the memo)';
  if (String(reason).trim().length > 200) return 'The reason has at most 200 characters';
  return null;
}

export interface CreditLineInput { line_id: string; quantity: number | string }

/**
 * Which quantities of an invoice's lines a credit note may still take back: the invoiced quantity
 * less what earlier credit notes (not cancelled) already took back.
 */
export function creditableQuantities(
  lines: { id: string; display_type?: string | null; quantity: number | string }[],
  credited: { reversed_line_id: string | null; quantity: number | string }[],
): Map<string, number> {
  const taken = new Map<string, number>();
  for (const c of credited) if (c.reversed_line_id) taken.set(c.reversed_line_id, (taken.get(c.reversed_line_id) ?? 0) + num(c.quantity));
  const out = new Map<string, number>();
  for (const l of lines) {
    if (l.display_type) continue;
    out.set(l.id, Math.max(0, Math.round((num(l.quantity) - (taken.get(l.id) ?? 0)) * 10_000) / 10_000));
  }
  return out;
}

/** What is wrong with a credit note request, or null. */
export function creditNoteProblem(
  inv: { state: string; document_type: string },
  wanted: CreditLineInput[] | undefined,
  left: Map<string, number>,
  reason: string | null | undefined,
): string | null {
  if (inv.document_type !== 'INV') return 'Only an invoice can be credited';
  if (inv.state !== 'posted') return 'Only a posted invoice can be credited';
  if (!String(reason ?? '').trim()) return 'Give the reason for the credit note (MoR prints it on the memo)';
  if (String(reason).trim().length > 200) return 'The reason has at most 200 characters';
  if ([...left.values()].every((q) => q <= 0)) return 'Everything on this invoice was already credited';
  for (const w of wanted ?? []) {
    const max = left.get(w.line_id);
    if (max === undefined) return 'A line to credit is not on this invoice';
    const q = Number(w.quantity);
    if (!Number.isFinite(q) || q < 0) return 'A quantity to credit cannot be negative';
    if (q > max + 1e-9) return `At most ${max} can still be credited on a line`;
  }
  if (wanted && !wanted.some((w) => Number(w.quantity) > 0)) return 'Choose at least one quantity to credit';
  return null;
}

/** MoR buyer region code from a contact's region text ("Addis Ababa" or "13"), else null. */
export function regionCode(region: string | null | undefined, codes: { code: string; name: string }[]): string | null {
  const t = String(region ?? '').trim().toLowerCase();
  if (!t) return null;
  const hit = codes.find((c) => c.code.toLowerCase() === t || c.name.toLowerCase() === t);
  return hit ? hit.code : null;
}

const cut = (v: unknown, n: number) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, n) : null;
};

/** The buyer as MoR wants it on the invoice (EIMS_REFERENCE.md §3 Buyer), snapshotted at creation. */
export function buyerSnapshot(c: Record<string, any>, codes: { code: string; name: string }[]) {
  const vat = cut(c.vat_number, 13);
  return {
    customer_name: cut(c.legal_name || c.name, 100) ?? 'Customer',
    customer_tin: c.tin && /^[0-9]{10}$/.test(String(c.tin)) ? String(c.tin) : null,
    customer_vat_number: vat,
    customer_region_code: regionCode(c.region, codes),
    customer_city: cut(c.city, 100),
    customer_subcity: cut(c.subcity, 100),
    customer_wereda: cut(c.woreda, 50),
    customer_sub_tin: cut(c.sub_tin, 15),
    customer_zone: cut(c.zone, 100),
    customer_kebele: cut(c.kebele, 100),
    customer_house_number: cut(c.house_number, 50),
    customer_phone: cut(c.mobile || c.phone, 20),
    customer_email: cut(c.email, 100),
  };
}

/**
 * The default for a customer: B2B when they have a TIN, else B2C (G2B / G2C for a government seller).
 * B2G, G2G and EXP are chosen on the document.
 */
export const defaultTransactionType = (c: { tin?: string | null }, sellerIsGovernment = false): TransactionType =>
  sellerIsGovernment ? (c.tin ? 'G2B' : 'G2C') : c.tin ? 'B2B' : 'B2C';

/** Whether the company's e-invoicing onboarding says it is a government seller (G2x types). */
export async function sellerIsGovernment(conn: { query: (sql: string, params?: unknown[]) => Promise<any[]> }, companyId: string | null): Promise<boolean> {
  const rows = await conn.query(
    `SELECT seller_is_government FROM eims_settings WHERE company_id IS NOT DISTINCT FROM $1 OR company_id IS NULL
      ORDER BY (company_id IS NULL) LIMIT 1`,
    [companyId],
  ).catch(() => []);
  return rows[0]?.seller_is_government === true;
}

/** The figures the tax engine returns, as the invoice and line columns store them. */
export interface TaxResult {
  lines: { line_total: string; excise_amount: string; discount_amount: string; pre_tax_value: string; tax_amount: string; total: string; tax_code: string }[];
  totals: Record<string, string>;
}

export function invoiceAmounts(t: TaxResult['totals']) {
  const total = t.grand_total ?? '0';
  const withheld = t.vat_withheld ?? '0';
  return {
    amount_total_lines: t.total_amount ?? '0',
    amount_discount: t.total_discount ?? '0',
    amount_excise: t.total_excise ?? '0',
    amount_untaxed: t.untaxed_amount ?? '0',
    amount_tax: t.tax_amount ?? '0',
    amount_total: total,
    amount_vat_withheld: withheld,
    amount_income_withholding: t.income_withholding ?? '0',
    amount_due: amountDue(total, withheld).toFixed(2),
  };
}

export interface InvoiceLineInput {
  id?: string;
  display_type?: 'section' | 'note' | null;
  product_id?: string | null;
  name?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  discount_percent?: number | string | null;
  source_line_id?: string | null;
}

/** What is wrong with the lines a person sent, or null. */
export function linesProblem(lines: InvoiceLineInput[]): string | null {
  if (lines.length > 999) return 'An invoice has at most 999 lines (MoR limit)';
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
    if (l.unit_price === undefined || l.unit_price === null || l.unit_price === '' || !Number.isFinite(Number(l.unit_price)) || Number(l.unit_price) < 0) {
      return `Line ${n}: give a price (zero or more)`;
    }
    const pct = Number(l.discount_percent ?? 0);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return `Line ${n}: a discount is between 0 and 100%`;
  }
  return null;
}

/** Days an open invoice is past its due date (0 when not due yet). */
export function daysOverdue(due: string | null | undefined, today: string): number {
  if (!due) return 0;
  const ms = Date.parse(`${today.slice(0, 10)}T00:00:00Z`) - Date.parse(`${String(due).slice(0, 10)}T00:00:00Z`);
  return ms > 0 ? Math.round(ms / 86_400_000) : 0;
}
