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

/** POST /v1/cancel. */
export function cancelPayload(irn: string, reasonCode: number, remark: string | null | undefined): Row {
  return { Irn: irn, ReasonCode: String(reasonCode), ReasonNote: text(remark, 200) };
}

/** POST /v1/receipt/sales (CRV) for one payment against a registered invoice. */
export function receiptPayload(irn: string, p: Row): Row {
  return {
    InvoiceIRN: irn,
    CollectedAmount: num(p.amount),
    RemainingAmount: num(p.remaining_amount),
    PaymentCoverage: p.coverage === 'FULL' ? 'FULL' : 'PARTIAL',
    ModeOfPayment: morPaymentMode(p.payment_mode),
    TransactionNumber: text(p.transaction_number || p.cheque_number, 100),
  };
}

/** POST /v1/receipt/withholding for a withholding certificate against a registered invoice IRN. */
export function withholdingReceiptPayload(cert: Row, settings: Row): Row {
  const payload: Row = {
    ReceiptNumber: cert.certificate_number || String(cert.receipt_counter ?? 1),
    Reason: text(cert.reason, 200) || 'Income tax withholding on vendor payment',
    ReceiptCounter: Number(cert.receipt_counter ?? 1),
    SourceSystem: {
      SystemNumber: settings.system_number,
      SystemType: settings.system_type || 'ERP',
    },
    InvoiceIRN: cert.invoice_irn,
    Currency: cert.currency || 'ETB',
    WithholdDetail: {
      Type: cert.withhold_type || 'TWHT',
      Rate: num(cert.withhold_rate ?? 3),
      PreTaxAmount: num(cert.pre_tax_amount),
      WithholdingAmount: num(cert.withholding_amount),
    },
  };
  put(payload, 'ManualReceiptNumber', text(cert.manual_receipt_number, 50));
  if ((cert.currency || 'ETB') !== 'ETB') payload.ExchangeRate = Math.max(1, Number(cert.exchange_rate ?? 1));
  return payload;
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
  return out;
}

/** The parts of a MoR answer the system reads (tolerant of body / data wrappers). */
export function readAnswer(res: Row | null | undefined): { ok: boolean; status: string | null; code: string | null; message: string | null; irn: string | null; rrn: string | null; qr: string | null; ackDate: string | null } {
  const r = res ?? {};
  const body: Row = (r.body && typeof r.body === 'object' ? r.body : r.data && typeof r.data === 'object' ? r.data : r) ?? {};
  const status = r.status != null ? String(r.status) : null;
  // Every field error MoR lists, with the field when it names one.
  const details: Row[] = Array.isArray(r.details) ? r.details : Array.isArray(body.details) ? body.details : [];
  const detail = details.map((d) => {
    const text = d?.errorMessage ?? d?.message ?? d?.error ?? null;
    const field = d?.fieldName ?? d?.field ?? d?.path ?? null;
    return text ? (field && !String(text).includes(String(field)) ? `${field}: ${text}` : String(text)) : null;
  }).filter(Boolean).join('; ') || null;
  const code = r.code != null ? String(r.code) : body.code != null ? String(body.code)
    : details[0]?.errorCode != null ? String(details[0].errorCode) : null;
  const irn = body.irn ?? body.Irn ?? body.IRN ?? null;
  const rrn = body.rrn ?? body.Rrn ?? body.RRN ?? r.rrn ?? null;
  const failed = status !== null && !['SUCCESS', 'success', '200', 'OK', 'ACCEPTED'].includes(status);
  return {
    ok: !failed,
    status, code,
    message: detail ?? (r.message != null ? String(r.message) : null),
    irn: irn ? String(irn) : null,
    rrn: rrn ? String(rrn) : null,
    qr: body.signedQR ?? body.signedQr ?? body.qr ?? body.QR ?? null,
    ackDate: body.ackDate ?? body.AckDate ?? body.acknowledgedDate ?? null,
  };
}
