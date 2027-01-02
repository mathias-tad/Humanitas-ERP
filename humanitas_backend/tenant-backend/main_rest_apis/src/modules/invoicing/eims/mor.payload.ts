/**
 * MoR EIMS payloads (EIMS_REFERENCE.md §1 and §3), pure so they are unit-tested field by field.
 *
 * Rules learnt from MoR's live gateway (tewosERP l10n_et_eims, _checks/eims_api_notes.md §8):
 *   - optional fields are OMITTED when empty or zero, never sent as null, 0 or "" (schema oneOf);
 *     the one exception is BuyerDetails.Tin, sent as null for retail buyers;
 *   - DocumentNumber is purely numeric (^(0|[1-9][0-9]{0,8})$), so our INV/2026/00001 sends the counter;
 *   - dates are DD-MM-YYYYTHH:MM:SS in Ethiopian time (UTC+3); LineNumber starts at 0;
 *   - NatureOfSupplies is lowercase goods / service; PaymentTerm is spelt IMMIDIATE;
 *   - IdType is KID; Reason (100) only on CRE / DEB; RelatedDocument only when there is one.
 */
import { RETAIL_TYPES, buyerProblem, effectiveTaxCode } from '../invoicing.rules';

type Row = Record<string, any>;
const NUMERIC_DOC = /^(0|[1-9][0-9]{0,8})$/;
const num = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;
const qty = (v: unknown) => Math.round(Number(v ?? 0) * 10_000) / 10_000;
const text = (v: unknown, max: number) => {
  const s = String(v ?? '').trim();
  return s && s.toUpperCase() !== 'N/A' ? s.slice(0, max) : '';
};

/** Put a value in only when it has one (MoR rejects empty optional fields). */
function put(o: Row, key: string, value: unknown) {
  if (value === null || value === undefined) return;
  if (typeof value === 'string' && !value.trim()) return;
  if (typeof value === 'number' && !(value > 0)) return;
  o[key] = value;
}

/** DD-MM-YYYYTHH:MM:SS in Ethiopian time (UTC+3), whatever the server's zone. */
export function morDate(d: Date): string {
  const e = new Date(d.getTime() + 3 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(e.getUTCDate())}-${p(e.getUTCMonth() + 1)}-${e.getUTCFullYear()}T${p(e.getUTCHours())}:${p(e.getUTCMinutes())}:${p(e.getUTCSeconds())}`;
}

/** The number MoR gets: our number when it is purely numeric, else the e-invoice counter. */
export function documentNumber(name: string | null | undefined, counter: number): string {
  const raw = String(name ?? '').replace(/^\/+/, '');
  return NUMERIC_DOC.test(raw) ? raw : String(counter);
}

/**
 * MoR payment mode. The live gateway takes CASH, BANK, CREDIT, MOBILE and CHEQUE; our master-data
 * modes map onto them, and an unpaid credit invoice is CREDIT.
 */
export function morPaymentMode(mode: string | null | undefined, term?: 'IMMIDIATE' | 'CREDIT'): string {
  if (term === 'CREDIT') return 'CREDIT';
  switch (mode) {
    case 'CHEQUE': case 'CPO': return 'CHEQUE';
    case 'Local Bank Transfer': case 'SWIFT': case 'Wire Transfer': case 'Letter of Credit': case 'Card': return 'BANK';
    case 'Mobile Money': case 'Telebirr': case 'M-Pesa': return 'MOBILE';
    default: return 'CASH';
  }
}

/** goods / service, lowercase. */
export const natureOfSupply = (v: unknown) => (String(v ?? '').toLowerCase() === 'service' ? 'service' : 'goods');

/** HS code: digits only, 4, 6 or 8 long, else left out. */
export function hsCode(v: unknown): string | null {
  const s = String(v ?? '').replace(/\./g, '').trim();
  return /^[0-9]+$/.test(s) && [4, 6, 8].includes(s.length) ? s : null;
}

export function sellerDetails(s: Row): Row {
  const o: Row = { Tin: s.seller_tin, LegalName: text(s.seller_legal_name, 100), Region: text(s.seller_region, 3), City: text(s.seller_city, 50) || 'Addis Ababa' };
  put(o, 'Wereda', text(s.seller_wereda, 50));
  put(o, 'VatNumber', text(s.seller_vat_number, 20));
  put(o, 'Phone', text(s.seller_phone, 20));
  put(o, 'Email', text(s.seller_email, 100));
  put(o, 'HouseNumber', text(s.seller_house_number, 50));
  put(o, 'SubCity', text(s.seller_subcity, 100));
  put(o, 'Zone', text(s.seller_zone, 100));
  put(o, 'Kebele', text(s.seller_kebele, 100));
  put(o, 'SubTin', text(s.seller_sub_tin, 15));
  put(o, 'TradeName', text(s.seller_trade_name, 100));
  return o;
}

export function buyerDetails(inv: Row): Row {
  const retail = (RETAIL_TYPES as readonly string[]).includes(inv.transaction_type);
  const o: Row = {
    Tin: retail ? null : inv.customer_tin ?? null,
    LegalName: text(inv.customer_name, 100) || 'Walk-in Customer',
    IdType: 'KID',
  };
  // A walk-in retail buyer gets MoR's usual defaults; any other buyer sends only what was entered
  // (posting refuses a B2B / B2G / G2B / EXP buyer without them; nothing is made up).
  if (retail) {
    o.Region = text(inv.customer_region_code, 3) || '13';
    o.City = text(inv.customer_city, 100) || 'Addis Ababa';
  } else {
    put(o, 'Region', text(inv.customer_region_code, 3));
    put(o, 'City', text(inv.customer_city, 100));
  }
  put(o, 'Wereda', text(inv.customer_wereda, 50));
  put(o, 'Phone', text(inv.customer_phone, 20));
  put(o, 'Email', text(inv.customer_email, 100));
  if (!retail) {
    put(o, 'VatNumber', text(inv.customer_vat_number, 20));
    put(o, 'SubTin', text(inv.customer_sub_tin, 15));
  }
  return o;
}

export function itemList(inv: Row, lines: Row[]): Row[] {
  return lines.filter((l) => !l.display_type).map((l, i) => {
    const item: Row = {
      LineNumber: i,
      ItemCode: text(l.item_code, 15),
      ProductDescription: text(l.invoice_description || l.name, 200),
      Quantity: qty(l.quantity),
      UnitPrice: num(l.unit_price),
      Unit: text(l.unit_code, 20),
      TaxCode: effectiveTaxCode(l.tax_code, inv.transaction_type),
      NatureOfSupplies: natureOfSupply(l.nature_of_supply),
      PreTaxValue: num(l.pre_tax_value),
      TaxAmount: num(l.tax_amount),
      TotalLineAmount: num(l.total),
    };
    put(item, 'Discount', num(l.discount_amount));
    put(item, 'ExciseTaxValue', num(l.excise_amount));
    put(item, 'HarmonizationCode', hsCode(l.harmonization_code));
    return item;
  });
}

export interface RegisterInput {
  invoice: Row;
  lines: Row[];
  settings: Row;
  counter: number;
  previousIrn: string | null;
  cashierName: string;
  documentDate: Date;
  paymentTerm: 'IMMIDIATE' | 'CREDIT';
}

/** POST /v1/register for an invoice (INV) or a credit / debit memo (CRE / DEB). */
export function registerPayload(x: RegisterInput): Row {
  const inv = x.invoice;
  const doc: Row = { DocumentNumber: documentNumber(inv.name, x.counter), Date: morDate(x.documentDate), Type: inv.document_type };
  if (inv.document_type === 'CRE' || inv.document_type === 'DEB') doc.Reason = text(inv.reason, 100) || (inv.document_type === 'CRE' ? 'Credit note' : 'Debit note');
  const values: Row = {
    TotalValue: num(inv.amount_total),
    TaxValue: num(inv.amount_tax),
    InvoiceCurrency: inv.currency || 'ETB',
    IncomeWithholdValue: num(inv.amount_income_withholding),
    TransactionWithholdValue: num(inv.amount_vat_withheld),
  };
  put(values, 'Discount', num(inv.amount_discount));
  put(values, 'ExciseValue', num(inv.amount_excise));
  if ((inv.currency || 'ETB') !== 'ETB') values.ExchangeRate = Math.max(1, Number(inv.exchange_rate ?? 1));
  const reference: Row = { PreviousIrn: x.previousIrn ?? '' };
  put(reference, 'RelatedDocument', text(inv.related_irn, 100));
  const source: Row = {
    SystemNumber: x.settings.system_number,
    SystemType: x.settings.system_type || 'ERP',
    InvoiceCounter: x.counter,
    CashierName: text(x.cashierName, 100) || 'System',
  };
  put(source, 'SalesPersonName', text(inv.salesperson_name, 100));
  return {
    Version: '1',
    TransactionType: inv.transaction_type,
    DocumentDetails: doc,
    SellerDetails: sellerDetails(x.settings),
    BuyerDetails: buyerDetails(inv),
    ItemList: itemList(inv, x.lines),
    ValueDetails: values,
    PaymentDetails: { Mode: morPaymentMode(inv.payment_mode, x.paymentTerm), PaymentTerm: x.paymentTerm },
    ReferenceDetails: reference,
    SourceSystem: source,
  };
}

/** POST /v1/cancel (MoR collection: `{ Irn, ReasonCode, Remark }`, ReasonCode as a string). */
export function cancelPayload(irn: string, reasonCode: number, remark: string | null | undefined): Row {
  return { Irn: irn, ReasonCode: String(reasonCode), Remark: text(remark, 200) };
}

/** POST /v1/bulkCancel: the same items as /v1/cancel, in one array. */
export function bulkCancelPayload(irns: string[], reasonCode: number, remark: string | null | undefined): Row[] {
  return irns.map((irn) => cancelPayload(irn, reasonCode, remark));
}

/**
 * MoR's answer to /v1/bulkCancel, per IRN: `{status: "C", Irn}` cancelled, or
 * `{Status: "Processing_Error", msg, Irn}`. "Already cancelled" counts as cancelled (MoR has it so).
 * An IRN MoR did not mention is not cancelled.
 */
export function readBulkCancel(res: Row | null | undefined, irns: string[]): Map<string, { ok: boolean; message: string }> {
  const out = new Map<string, { ok: boolean; message: string }>();
  const items: Row[] = Array.isArray(res?.body) ? res!.body : Array.isArray(res) ? (res as Row[]) : [];
  for (const it of items) {
    const irn = String(it.Irn ?? it.irn ?? '');
    if (!irn) continue;
    const status = String(it.status ?? it.Status ?? '');
    const msg = String(it.msg ?? it.message ?? '');
    if (status === 'C') out.set(irn, { ok: true, message: 'Cancelled at MoR' });
    else if (/already\s+cancel/i.test(msg)) out.set(irn, { ok: true, message: 'Already cancelled at MoR' });
    else out.set(irn, { ok: false, message: msg || status || 'MoR did not cancel it' });
  }
  for (const irn of irns) if (!out.has(irn)) out.set(irn, { ok: false, message: 'MoR gave no answer for it; nothing was cancelled' });
  return out;
}

/** POST /v1/verify (MoR collection: `{ irn }`, lower case). */
export function verifyPayload(irn: string): Row {
  return { irn };
}

export interface VerifyResult {
  /** MoR has the IRN registered. */
  registered: boolean;
  message: string;
  document_type: string | null;
  document_number: string | null;
  document_date: string | null;
  transaction_type: string | null;
  buyer_tin: string | null;
  total: number | null;
  tax: number | null;
  /** Where MoR's record differs from ours. */
  differences: { field: string; ours: string; mor: string }[];
}

/** Reads MoR's /v1/verify answer and compares it with our document. */
export function readVerify(res: Row | null | undefined, inv: Row): VerifyResult {
  const r = res ?? {};
  const body: Row = r.body && typeof r.body === 'object' && !Array.isArray(r.body) ? r.body : {};
  const statusCode = Number(r.statusCode ?? NaN);
  const registered = !!(body.Irn ?? body.irn) && !(Number.isFinite(statusCode) && statusCode >= 400);
  const doc: Row = body.DocumentDetails ?? {};
  const values: Row = body.ValueDetails ?? {};
  const buyer: Row = body.BuyerDetails ?? {};
  const n = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  const out: VerifyResult = {
    registered,
    message: registered ? 'Registered with MoR' : String(body.message ?? r.message ?? 'MoR does not have this IRN'),
    document_type: doc.Type ?? null,
    document_number: doc.DocumentNumber != null ? String(doc.DocumentNumber) : null,
    document_date: doc.Date ?? null,
    transaction_type: body.TransactionType ?? null,
    buyer_tin: buyer.Tin ?? null,
    total: n(values.TotalValue),
    tax: n(values.TaxValue),
    differences: [],
  };
  if (!registered) return out;
  const cents = (v: unknown) => Math.round(Number(v ?? 0) * 100);
  if (out.document_type && inv.document_type && out.document_type !== inv.document_type) {
    out.differences.push({ field: 'Document type', ours: String(inv.document_type), mor: out.document_type });
  }
  if (out.total !== null && cents(out.total) !== cents(inv.amount_total)) {
    out.differences.push({ field: 'Total', ours: Number(inv.amount_total).toFixed(2), mor: out.total.toFixed(2) });
  }
  if (out.tax !== null && inv.amount_tax !== undefined && cents(out.tax) !== cents(inv.amount_tax)) {
    out.differences.push({ field: 'VAT', ours: Number(inv.amount_tax).toFixed(2), mor: out.tax.toFixed(2) });
  }
  if (out.buyer_tin && inv.customer_tin && out.buyer_tin !== inv.customer_tin) {
    out.differences.push({ field: 'Buyer TIN', ours: String(inv.customer_tin), mor: out.buyer_tin });
  }
  return out;
}

/** Source system types MoR's receipt endpoints accept (rule error: "POS, MAN, CRM, EFD, SYS"). */
export const RECEIPT_SYSTEM_TYPES = ['POS', 'MAN', 'CRM', 'EFD', 'SYS'] as const;
export function receiptSystemType(t: unknown): string {
  const v = String(t ?? '').toUpperCase();
  return (RECEIPT_SYSTEM_TYPES as readonly string[]).includes(v) ? v : 'SYS';
}

/** Receipt currencies MoR accepts (rule error: "ETB, USD, CAD"). */
const RECEIPT_CURRENCIES = ['ETB', 'USD', 'CAD'];

/**
 * TransactionDetails.ModeOfPayment: MoR's enumeration is CASH, CHEQUE, CPO, Local Bank Transfer,
 * SWIFT, Wire Transfer, Letter of Credit, Card. Mobile money goes as a bank transfer with its
 * provider named (PaymentServiceProvider Telebirr / CBEBirr / Other).
 */
export function receiptPaymentMode(mode: string | null | undefined): { mode: string; provider: string | null; other: string | null } {
  switch (mode) {
    case 'CHEQUE': case 'CPO': case 'Local Bank Transfer': case 'SWIFT': case 'Wire Transfer': case 'Letter of Credit': case 'Card':
      return { mode, provider: mode === 'Local Bank Transfer' || mode === 'SWIFT' || mode === 'Wire Transfer' ? 'Bank' : null, other: null };
    case 'Telebirr': return { mode: 'Local Bank Transfer', provider: 'Telebirr', other: null };
    case 'CBE Birr': case 'CBEBirr': return { mode: 'Local Bank Transfer', provider: 'CBEBirr', other: null };
    case 'M-Pesa': case 'Mobile Money': return { mode: 'Local Bank Transfer', provider: 'Other', other: mode === 'M-Pesa' ? 'M-Pesa' : 'Mobile money' };
    default: return { mode: 'CASH', provider: null, other: null };
  }
}

/** MoR's receipt date: ISO 8601 in Ethiopian time, e.g. 2025-01-10T14:30:00.000+03:00. */
export function morReceiptDate(d: Date): string {
  const e = new Date(d.getTime() + 3 * 3_600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${e.getUTCFullYear()}-${p(e.getUTCMonth() + 1)}-${p(e.getUTCDate())}T${p(e.getUTCHours())}:${p(e.getUTCMinutes())}:${p(e.getUTCSeconds())}.000+03:00`;
}

/** ReceiptNumber: letters and digits only, at most 20 (PAY/2026/00041 -> PAY202600041). */
export function receiptNumber(name: string | null | undefined, counter: number): string {
  const s = String(name ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(-20);
  return s || `REC${String(counter).padStart(6, '0')}`;
}

export interface ReceiptInput {
  payment: Row;
  invoiceIrn: string;
  /** The invoice total as registered with MoR. */
  invoiceTotal: unknown;
  currency?: string | null;
  exchangeRate?: unknown;
  counter: number;
  settings: Row;
  date: Date;
  /**
   * Other receipts of this invoice already registered with MoR (or on their way). MoR takes FULL
   * only for a receipt that pays the whole invoice alone: once a receipt exists for the IRN, MoR
   * refuses FULL (406 "Partial Receipt generated for the Invoice IRN given. false"), so the
   * receipt that settles the rest is PARTIAL with RemainingAmount 0.
   */
  earlierReceipts?: number;
}

/**
 * POST /v1/receipt/sales (CRV) for one payment against a registered invoice, in the shape of MoR's
 * collection: receipt header, the invoice it pays (Invoices[]) and how it was paid
 * (TransactionDetails). FULL with no RemainingAmount only when it settles the invoice in one go;
 * after earlier receipts the last one is PARTIAL with RemainingAmount 0.
 */
export function receiptPayload(x: ReceiptInput): Row {
  const p = x.payment;
  const currency = String(x.currency || p.currency || 'ETB').toUpperCase();
  const amount = num(p.amount);
  const full = p.coverage === 'FULL' && !(Number(x.earlierReceipts) > 0);
  const how = receiptPaymentMode(p.payment_mode);
  return {
    ReceiptNumber: receiptNumber(p.name, x.counter),
    ReceiptType: 'Sales Receipts',
    Reason: text(p.memo, 200) || 'Payment for goods and services',
    ReceiptDate: morReceiptDate(x.date),
    ReceiptCounter: String(x.counter),
    ManualReceiptNumber: receiptNumber(p.name, x.counter),
    SourceSystemType: receiptSystemType(x.settings.system_type),
    SourceSystemNumber: x.settings.system_number,
    ReceiptCurrency: RECEIPT_CURRENCIES.includes(currency) ? currency : 'ETB',
    ExchangeRate: currency !== 'ETB' ? Math.max(1, Number(x.exchangeRate ?? 1)) : null,
    CollectedAmount: amount,
    SellerTIN: x.settings.seller_tin,
    Invoices: [{
      InvoiceIRN: x.invoiceIrn,
      PaymentCoverage: full ? 'FULL' : 'PARTIAL',
      InvoicePaidAmount: amount,
      DiscountAmount: null,
      RemainingAmount: full ? null : num(p.remaining_amount ?? 0),
      TotalAmount: num(x.invoiceTotal),
    }],
    TransactionDetails: {
      ModeOfPayment: how.mode,
      ChequeNumber: how.mode === 'CHEQUE' ? text(p.cheque_number, 50) || null : null,
      CPONumber: how.mode === 'CPO' ? text(p.cheque_number, 50) || null : null,
      DocumentNumber: null,
      CollectorName: text(p.collector_name, 100) || 'Cashier',
      PaymentServiceProvider: how.provider ?? (text(p.bank_name, 50) ? 'Bank' : null),
      OtherPaymentServiceProviderName: how.other,
      AccountNumber: text(p.account_number, 50) || null,
      TransactionNumber: text(p.transaction_number, 100) || null,
    },
  };
}

/**
 * POST /v1/receipt/withholding for a withholding certificate against a registered invoice IRN,
 * in the shape of MoR's collection: InvoiceDetail { InvoiceIRN, Currency, ExchangeRate } and
 * WithholdDetail { Type, Rate, PreTaxAmount, WithholdingAmount }; ReceiptCounter as a string.
 */
export function withholdingReceiptPayload(cert: Row, settings: Row): Row {
  const currency = String(cert.currency || 'ETB').toUpperCase();
  const counter = Number(cert.receipt_counter ?? 1);
  return {
    ReceiptNumber: receiptNumber(cert.certificate_number, counter),
    Reason: text(cert.reason, 200) || 'Income tax withholding on vendor payment',
    ReceiptCounter: String(counter),
    ManualReceiptNumber: text(cert.manual_receipt_number, 50) || receiptNumber(cert.certificate_number, counter),
    SourceSystemType: receiptSystemType(settings.system_type),
    SourceSystemNumber: settings.system_number,
    InvoiceDetail: {
      InvoiceIRN: cert.invoice_irn,
      Currency: RECEIPT_CURRENCIES.includes(currency) ? currency : 'ETB',
      ExchangeRate: currency !== 'ETB' ? Math.max(1, Number(cert.exchange_rate ?? 1)) : null,
    },
    WithholdDetail: {
      Type: cert.withhold_type || 'TWHT',
      Rate: cert.withhold_rate != null && cert.withhold_rate !== '' ? num(cert.withhold_rate) : null,
      PreTaxAmount: num(cert.pre_tax_amount),
      WithholdingAmount: num(cert.withholding_amount),
    },
  };
}

/** A supplier's invoice as MoR holds it (/v1/verify), for a withholding receipt against it. */
export interface VendorInvoice {
  registered: boolean;
  message: string;
  irn: string | null;
  document_type: string | null;
  document_number: string | null;
  document_date: string | null;
  transaction_type: string | null;
  seller: { tin: string | null; vat_number: string | null; legal_name: string | null; sub_tin: string | null; region: string | null; city: string | null; phone: string | null; email: string | null };
  buyer_tin: string | null;
  buyer_name: string | null;
  lines: { line: number; description: string | null; quantity: number; unit_price: number; pre_tax: number; tax: number; total: number; tax_code: string | null }[];
  total: number;
  tax: number;
  excise: number;
  /** The base for withholding: the lines' pre-tax values (after discounts), else total less VAT and excise. */
  pre_tax: number;
  currency: string;
  exchange_rate: number | null;
}

export function readVendorInvoice(res: Row | null | undefined): VendorInvoice {
  const r = res ?? {};
  const body: Row = r.body && typeof r.body === 'object' && !Array.isArray(r.body) ? r.body : {};
  const statusCode = Number(r.statusCode ?? NaN);
  const registered = !!(body.Irn ?? body.irn) && !(Number.isFinite(statusCode) && statusCode >= 400);
  const doc: Row = body.DocumentDetails ?? {};
  const v: Row = body.ValueDetails ?? {};
  const sel: Row = body.SellerDetails ?? {};
  const buy: Row = body.BuyerDetails ?? {};
  const n = (x: unknown) => (Number.isFinite(Number(x)) ? Math.round(Number(x) * 100) / 100 : 0);
  const t = (x: unknown) => (x === null || x === undefined || String(x).trim() === '' ? null : String(x).trim());
  const items: Row[] = Array.isArray(body.ItemList) ? body.ItemList : [];
  const lines = items.map((i, k) => ({
    line: Number(i.LineNumber ?? k + 1), description: t(i.ProductDescription), quantity: n(i.Quantity), unit_price: n(i.UnitPrice),
    pre_tax: n(i.PreTaxValue), tax: n(i.TaxAmount), total: n(i.TotalLineAmount), tax_code: t(i.TaxCode),
  }));
  const total = n(v.TotalValue);
  const tax = n(v.TaxValue);
  const excise = n(v.ExciseValue);
  const linePreTax = n(lines.reduce((a, l) => a + l.pre_tax, 0));
  return {
    registered,
    message: registered ? 'Registered with MoR' : String(body.message ?? r.message ?? 'MoR does not have this IRN'),
    irn: t(body.Irn ?? body.irn),
    document_type: t(doc.Type),
    document_number: t(doc.DocumentNumber),
    document_date: t(doc.Date),
    transaction_type: t(body.TransactionType),
    seller: { tin: t(sel.Tin), vat_number: t(sel.VatNumber), legal_name: t(sel.LegalName), sub_tin: t(sel.SubTin), region: t(sel.Region), city: t(sel.City), phone: t(sel.Phone), email: t(sel.Email) },
    buyer_tin: t(buy.Tin),
    buyer_name: t(buy.LegalName),
    lines,
    total, tax, excise,
    pre_tax: linePreTax > 0 ? linePreTax : n(total - tax - excise),
    currency: String(t(v.InvoiceCurrency) ?? 'ETB').toUpperCase(),
    exchange_rate: v.ExchangeRate === null || v.ExchangeRate === undefined || v.ExchangeRate === '' ? null : Number(v.ExchangeRate),
  };
}

/** Checks before a withholding receipt is sent to MoR. Empty when fine. */
export function withholdingProblems(cert: Row, settings: Row): string[] {
  const out: string[] = [];
  if (!settings.seller_tin || !settings.seller_legal_name || !settings.system_number) {
    out.push('E-invoicing onboarding is incomplete (seller TIN, legal name and system number)');
  }
  if (!cert.invoice_irn) out.push('The seller\'s registered invoice IRN is required');
  if (!cert.withholding_amount || Number(cert.withholding_amount) <= 0) out.push('The withholding amount must be positive');
  if (!cert.pre_tax_amount || Number(cert.pre_tax_amount) <= 0) out.push('The pre-tax amount must be positive');
  if (!cert.vendor_tin || !/^[0-9]{10}$/.test(String(cert.vendor_tin))) out.push('The vendor TIN must be 10 digits');
  return out;
}

/**
 * What would make MoR refuse the document, checked before anything is sent (rule 28: validate
 * locally so 70xx errors are rare). Empty when it is fine.
 */
export function registerProblems(inv: Row, lines: Row[], settings: Row): string[] {
  const out: string[] = [];
  if (!settings.seller_tin || !settings.seller_legal_name || !settings.seller_region || !settings.system_number) {
    out.push('E-invoicing onboarding is incomplete (seller TIN, legal name, region and system number)');
  }
  const products = lines.filter((l) => !l.display_type);
  if (!products.length) out.push('The document has no product lines');
  if (products.length > 999) out.push('MoR takes at most 999 lines');
  products.forEach((l, i) => {
    const n = `Line ${i + 1}`;
    if (!text(l.item_code, 15)) out.push(`${n}: the product has no MoR item code (7014)`);
    if (!text(l.unit_code, 20)) out.push(`${n}: the unit of measure has no MoR unit code (7023)`);
    if (!text(l.invoice_description || l.name, 200)) out.push(`${n}: a description is required`);
  });
  const buyer = buyerProblem(inv.transaction_type, inv);
  if (buyer) out.push(buyer);
  if ((inv.document_type === 'CRE' || inv.document_type === 'DEB') && !text(inv.related_irn, 100)) {
    out.push('The invoice this note corrects is not registered with MoR yet (7021)');
  }
  if ((inv.currency || 'ETB') !== 'ETB' && !(Number(inv.exchange_rate) >= 1)) out.push('The exchange rate must be 1 or more (7030)');
  const fx = fxDeviationProblem(inv, settings);
  if (fx) out.push(fx);
  return out;
}

/**
 * MoR refuses a foreign-currency document whose exchange rate is too far from the official rate
 * (7030). `inv.fx_reference` is the rate recorded for the currency on or before the document date
 * (Accounting -> Currencies); without one, nothing is checked here and MoR decides.
 */
export function fxDeviationProblem(inv: Row, settings: Row): string | null {
  const cur = String(inv.currency || 'ETB').toUpperCase();
  const ref = inv.fx_reference as { rate: number; date: string } | null | undefined;
  if (cur === 'ETB' || !ref || !(Number(ref.rate) > 0)) return null;
  const rate = Number(inv.exchange_rate);
  if (!(rate > 0)) return null;
  const max = Number(settings.fx_max_deviation_pct ?? 2);
  const off = (Math.abs(rate - Number(ref.rate)) / Number(ref.rate)) * 100;
  if (off <= max + 1e-9) return null;
  return `The exchange rate ${rate} is ${off.toFixed(2)}% away from the ${cur}/ETB rate ${Number(ref.rate)} recorded for ${ref.date} (at most ${max}% is allowed; 7030)`;
}

/**
 * Every error MoR lists, as text. MoR answers in several shapes (its collection):
 *   - `details: [{ errorMessage, field }]` (gateway);
 *   - `body: [{ portion, errorMessage: [..] }]` (406 rule validation);
 *   - `body: [{ message, property }]` (400 schema errors) or `body: ["text"]`;
 *   - `body: { unknownIrn: [..], dataMissMuch: [{ tag, errorMessage }], ruleErrorDto: [{ portion, errorMessage }] }` (receipts);
 *   - `body: { message }` (verification).
 */
export function morErrors(r: Row): string[] {
  const out: string[] = [];
  const add = (where: unknown, msg: unknown) => {
    const list = Array.isArray(msg) ? msg : [msg];
    for (const m of list) {
      if (m === null || m === undefined || m === '') continue;
      const t = String(m);
      out.push(where && !t.includes(String(where)) ? `${where}: ${t}` : t);
    }
  };
  const items = (v: unknown) => {
    if (!Array.isArray(v)) return;
    for (const d of v) {
      if (typeof d === 'string') add(null, d);
      else if (d && typeof d === 'object') add(d.fieldName ?? d.field ?? d.portion ?? d.tag ?? d.property ?? null, d.errorMessage ?? d.message ?? d.msg ?? d.error ?? null);
    }
  };
  items(r.details);
  const body = r.body;
  if (Array.isArray(body)) {
    for (const b of body) {
      // Bulk schema errors nest a body per IRN.
      if (b && typeof b === 'object' && Array.isArray(b.body)) b.body.forEach((x: Row) => add(b.Irn ? `${String(b.Irn).slice(0, 12)}…` : null, x?.message ?? x?.errorMessage));
      else items([b]);
    }
  } else if (body && typeof body === 'object') {
    items(body.details);
    if (Array.isArray(body.unknownIrn) && body.unknownIrn.length) add('Unknown IRN', body.unknownIrn.join(', '));
    items(body.dataMissMuch);
    items(body.ruleErrorDto);
    if (typeof body.message === 'string' && !out.length && !/^success/i.test(body.message)) add(null, body.message);
  }
  return [...new Set(out)];
}

const OK_STATUS = ['SUCCESS', 'success', 'Success', '200', '202', 'OK', 'ACCEPTED', 'Received', 'A', 'C'];

/** The parts of a MoR answer the system reads (tolerant of body / data wrappers). */
export function readAnswer(res: Row | null | undefined): { ok: boolean; status: string | null; code: string | null; message: string | null; irn: string | null; rrn: string | null; qr: string | null; ackDate: string | null } {
  const r = res ?? {};
  const body: Row = (r.body && typeof r.body === 'object' && !Array.isArray(r.body) ? r.body : r.data && typeof r.data === 'object' ? r.data : r) ?? {};
  const status = r.status != null ? String(r.status) : null;
  const errors = morErrors(r);
  const details: Row[] = Array.isArray(r.details) ? r.details : [];
  const code = r.code != null ? String(r.code) : body.code != null ? String(body.code)
    : details[0]?.errorCode != null ? String(details[0].errorCode) : null;
  const irn = body.irn ?? body.Irn ?? body.IRN ?? null;
  const rrn = body.rrn ?? body.Rrn ?? body.RRN ?? r.rrn ?? null;
  // MoR puts the outcome in statusCode (number) and message, or in status; receipts add body.status A / F.
  const statusCode = Number(r.statusCode ?? NaN);
  const failed = (status !== null && !OK_STATUS.includes(status))
    || (Number.isFinite(statusCode) && statusCode >= 400)
    || body.status === 'F' || body.status === 'ERROR'
    || (Array.isArray(r.body) && errors.length > 0 && !(Number.isFinite(statusCode) && statusCode < 300));
  const headline = r.message != null ? String(r.message) : null;
  return {
    ok: !failed,
    status: status ?? (Number.isFinite(statusCode) ? String(statusCode) : null), code,
    message: errors.length ? errors.join('; ') : headline,
    irn: irn ? String(irn) : null,
    rrn: rrn ? String(rrn) : null,
    qr: body.signedQR ?? body.signedQr ?? body.qr ?? body.QR ?? null,
    ackDate: body.ackDate ?? body.AckDate ?? body.acknowledgedDate ?? null,
  };
}
