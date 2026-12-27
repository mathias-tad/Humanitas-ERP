import { bulkCancelPayload, cancelPayload, morErrors, readAnswer, readBulkCancel, readVerify, receiptPayload, receiptPaymentMode, registerPayload, verifyPayload, withholdingReceiptPayload } from './mor.payload';
import { morHeaders } from './mor.client';

/**
 * Conformance with MoR's EIMS Core API collection (EimsCoreApiMockCollection2): field names and
 * nesting of every request, the headers, and every sample answer read the way MoR means it.
 * (Only the shapes are kept here, no MoR sample data.)
 */
const keys = (o: Record<string, unknown>) => Object.keys(o).sort();

describe('MoR collection: requests', () => {
  const settings = { seller_tin: '0012345678', seller_legal_name: 'Example Trading', seller_region: '14', seller_city: 'Addis Ababa', system_number: 'SYS1', system_type: 'POS' };

  it('register: the sections and the fields MoR names', () => {
    const p = registerPayload({
      invoice: { name: 'INV/2026/00001', document_type: 'INV', transaction_type: 'B2B', customer_tin: '0999930000', customer_name: 'Buyer', customer_region_code: '13', customer_city: 'Addis Ababa',
        amount_total: 1150, amount_tax: 150, currency: 'ETB', payment_mode: 'CASH' },
      lines: [{ name: 'Phone', item_code: '1111', unit_code: 'PCS', quantity: 1, unit_price: 1000, pre_tax_value: 1000, tax_amount: 150, total: 1150, tax_code: 'VAT15' }],
      settings, counter: 80, previousIrn: null, cashierName: 'Cashier', documentDate: new Date('2025-03-21T00:00:00+03:00'), paymentTerm: 'IMMIDIATE',
    });
    expect(keys(p)).toEqual(['BuyerDetails', 'DocumentDetails', 'ItemList', 'PaymentDetails', 'ReferenceDetails', 'SellerDetails', 'SourceSystem', 'TransactionType', 'ValueDetails', 'Version']);
    expect(p.Version).toBe('1');
    expect(p.DocumentDetails).toEqual({ DocumentNumber: '80', Date: '21-03-2025T00:00:00', Type: 'INV' });
    expect(p.PaymentDetails).toEqual({ Mode: 'CASH', PaymentTerm: 'IMMIDIATE' });
    expect(p.ReferenceDetails).toEqual({ PreviousIrn: '' });
    expect(keys(p.SourceSystem)).toEqual(['CashierName', 'InvoiceCounter', 'SystemNumber', 'SystemType']);
    expect(typeof p.SourceSystem.InvoiceCounter).toBe('number');
    const item = p.ItemList[0];
    for (const k of ['LineNumber', 'ItemCode', 'ProductDescription', 'Quantity', 'UnitPrice', 'Unit', 'TaxCode', 'NatureOfSupplies', 'PreTaxValue', 'TaxAmount', 'TotalLineAmount']) expect(item).toHaveProperty(k);
    for (const k of ['TotalValue', 'TaxValue', 'InvoiceCurrency', 'IncomeWithholdValue', 'TransactionWithholdValue']) expect(p.ValueDetails).toHaveProperty(k);
    for (const k of ['Tin', 'LegalName', 'Region', 'City']) expect(p.SellerDetails).toHaveProperty(k);
  });

  it('cancel: { Irn, ReasonCode (text), Remark }', () => {
    expect(keys(cancelPayload('a'.repeat(64), 6, 'Calculation Error'))).toEqual(['Irn', 'ReasonCode', 'Remark']);
    expect(cancelPayload('x', 1, null).ReasonCode).toBe('1');
  });

  it('sales receipt: header, Invoices[] and TransactionDetails exactly as MoR names them', () => {
    const r = receiptPayload({ payment: { name: 'RCT/1', amount: 240, coverage: 'FULL', payment_mode: 'Local Bank Transfer', account_number: '123456789', transaction_number: 'TRX1', collector_name: 'Jane' },
      invoiceIrn: 'i'.repeat(64), invoiceTotal: 240, counter: 1, settings, date: new Date() });
    expect(keys(r)).toEqual(['CollectedAmount', 'ExchangeRate', 'Invoices', 'ManualReceiptNumber', 'Reason', 'ReceiptCounter', 'ReceiptCurrency', 'ReceiptDate', 'ReceiptNumber',
      'ReceiptType', 'SellerTIN', 'SourceSystemNumber', 'SourceSystemType', 'TransactionDetails']);
    expect(keys(r.Invoices[0])).toEqual(['DiscountAmount', 'InvoiceIRN', 'InvoicePaidAmount', 'PaymentCoverage', 'RemainingAmount', 'TotalAmount']);
    expect(keys(r.TransactionDetails)).toEqual(['AccountNumber', 'CPONumber', 'ChequeNumber', 'CollectorName', 'DocumentNumber', 'ModeOfPayment', 'OtherPaymentServiceProviderName',
      'PaymentServiceProvider', 'TransactionNumber']);
    expect(r.ReceiptType).toBe('Sales Receipts');
    expect(r.ReceiptDate).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000\+03:00$/);
    expect(r.Invoices[0]).toMatchObject({ PaymentCoverage: 'FULL', RemainingAmount: null, InvoicePaidAmount: 240, TotalAmount: 240 });
    expect(r.SourceSystemType).toBe('POS');
    expect(r.ReceiptNumber.length).toBeLessThanOrEqual(20);
  });

  // MoR (406, production 2026-12-26): invoice of 1,725.00 paid 1,000.00 (PARTIAL, remaining 725, accepted)
  // then 725.00 sent as FULL: "Partial Receipt generated for the Invoice IRN given. false; Receipt
  // generated for the Invoice IRN given. false". FULL only for one receipt paying the whole invoice.
  it('sends the receipt that settles an invoice after earlier receipts as PARTIAL with nothing remaining', () => {
    const base = { invoiceIrn: 'i'.repeat(64), invoiceTotal: 1725, settings, date: new Date() };
    const first = receiptPayload({ ...base, counter: 1, earlierReceipts: 0,
      payment: { name: 'PAY/2026/00001', amount: 1000, coverage: 'PARTIAL', remaining_amount: 725, payment_mode: 'Cash' } });
    expect(first.Invoices[0]).toMatchObject({ PaymentCoverage: 'PARTIAL', InvoicePaidAmount: 1000, RemainingAmount: 725, TotalAmount: 1725 });
    const last = receiptPayload({ ...base, counter: 2, earlierReceipts: 1,
      payment: { name: 'PAY/2026/00002', amount: 725, coverage: 'FULL', remaining_amount: 0, payment_mode: 'Cash' } });
    expect(last.Invoices[0]).toMatchObject({ PaymentCoverage: 'PARTIAL', InvoicePaidAmount: 725, RemainingAmount: 0, TotalAmount: 1725 });
    expect(last.CollectedAmount).toBe(725);
    const whole = receiptPayload({ ...base, counter: 3, earlierReceipts: 0,
      payment: { name: 'PAY/2026/00003', amount: 1725, coverage: 'FULL', remaining_amount: 0, payment_mode: 'Cash' } });
    expect(whole.Invoices[0]).toMatchObject({ PaymentCoverage: 'FULL', InvoicePaidAmount: 1725, RemainingAmount: null });
  });

  it('receipt payment modes stay inside MoR\'s enumeration', () => {
    const allowed = ['CASH', 'CHEQUE', 'CPO', 'Local Bank Transfer', 'SWIFT', 'Wire Transfer', 'Letter of Credit', 'Card'];
    for (const m of ['CASH', 'CHEQUE', 'CPO', 'Local Bank Transfer', 'Telebirr', 'M-Pesa', 'SWIFT', 'Wire Transfer', 'Letter of Credit', 'Card', null, 'Store Credit']) {
      expect(allowed).toContain(receiptPaymentMode(m).mode);
    }
    expect(receiptPaymentMode('Telebirr')).toEqual({ mode: 'Local Bank Transfer', provider: 'Telebirr', other: null });
  });

  it('withholding receipt: InvoiceDetail and WithholdDetail', () => {
    const w = withholdingReceiptPayload({ certificate_number: 'WHC/1', receipt_counter: 1, invoice_irn: 'i'.repeat(64), withhold_type: 'TWHT', pre_tax_amount: 6000, withholding_amount: 120 }, settings);
    expect(keys(w)).toEqual(['InvoiceDetail', 'ManualReceiptNumber', 'Reason', 'ReceiptCounter', 'ReceiptNumber', 'SourceSystemNumber', 'SourceSystemType', 'WithholdDetail']);
    expect(keys(w.InvoiceDetail)).toEqual(['Currency', 'ExchangeRate', 'InvoiceIRN']);
    expect(keys(w.WithholdDetail)).toEqual(['PreTaxAmount', 'Rate', 'Type', 'WithholdingAmount']);
    expect(w.WithholdDetail.Rate).toBeNull();
  });

  it('headers: TIN and SYSTEM_NUMBER with the token', () => {
    expect(morHeaders({ tin: '0012345678', systemNumber: 'SYS1' })).toEqual({ Accept: 'application/json', TIN: '0012345678', SYSTEM_NUMBER: 'SYS1' });
    expect(morHeaders({ tin: '0012345678', systemNumber: null })).not.toHaveProperty('SYSTEM_NUMBER');
  });
});

describe('MoR collection: answers', () => {
  it('register success: IRN, QR and ackDate', () => {
    expect(readAnswer({ statusCode: 200, message: 'SUCCESS', body: { irn: 'abc', ackDate: '2025-03-21T08:33:32Z', signedQR: 'QR' } }))
      .toMatchObject({ ok: true, irn: 'abc', qr: 'QR', ackDate: '2025-03-21T08:33:32Z' });
  });
  it('406 rule validation: refused, with each portion\'s message', () => {
    const a = readAnswer({ statusCode: 406, message: 'RULE VALIDATION ERROR', body: [{ portion: 'DocumentDetails', errorMessage: ['DocumentDetails.documentNumber: Document number is not unique'] }] });
    expect(a.ok).toBe(false);
    expect(a.message).toBe('DocumentDetails.documentNumber: Document number is not unique');
  });
  it('400 schema error: the missing property', () => {
    const a = readAnswer({ statusCode: 400, message: 'SCHEMA ERROR', body: [{ type: 'required', code: '1028', message: "$: required property 'Version' not found", property: 'Version' }] });
    expect(a).toMatchObject({ ok: false, message: "$: required property 'Version' not found" });
  });
  it('cancel: success with a date, a rule error given as plain text', () => {
    expect(readAnswer({ statusCode: 200, message: 'Success', body: { cancellationDate: 'Sun Dec 22 21:55:03 EAT 2024' } }).ok).toBe(true);
    const a = readAnswer({ statusCode: 406, message: 'Rule_validation_Error', body: ['CancellationRequest.irn: Cancellation request is not within allowed time frame.'] });
    expect(a).toMatchObject({ ok: false, message: 'CancellationRequest.irn: Cancellation request is not within allowed time frame.' });
  });
  it('gateway login errors: details[]', () => {
    expect(readAnswer({ message: 'GATEWAY ERROR', statusCode: 401, details: [{ errorMessage: 'Invalid Credentials' }], code: '4400' }))
      .toMatchObject({ ok: false, code: '4400', message: 'Invalid Credentials' });
    expect(readAnswer({ message: 'GATEWAY ERROR', statusCode: 400, details: [{ errorMessage: 'must not be null', field: 'apikey' }], code: '4001' }).message).toBe('apikey: must not be null');
  });
  it('receipt: A is accepted with an RRN; F lists unknown IRNs, mismatches and rule errors', () => {
    expect(readAnswer({ statusCode: 200, message: 'Success', body: { status: 'A', rrn: 'r1', qr: 'q' } })).toMatchObject({ ok: true, rrn: 'r1', qr: 'q' });
    const f = readAnswer({ statusCode: 406, message: 'NOT_ACCEPTABLE', body: { status: 'F', unknownIrn: ['abc'],
      dataMissMuch: [{ tag: 'totalSumAmount', errorMessage: ['Invoice total amount sum mismatch with receipt collectedAmount'] }],
      ruleErrorDto: [{ portion: 'Receipt', errorMessage: ['Currency should be ETB, USD, CAD'] }] } });
    expect(f.ok).toBe(false);
    expect(f.message).toBe('Unknown IRN: abc; totalSumAmount: Invoice total amount sum mismatch with receipt collectedAmount; Receipt: Currency should be ETB, USD, CAD');
  });
  it('verification not registered, bulk accepted (202)', () => {
    expect(readAnswer({ statusCode: 400, message: 'VERIFICATION ERROR', body: { message: 'Invoice is not registered' } })).toMatchObject({ ok: false, message: 'Invoice is not registered' });
    expect(readAnswer({ conversationId: '1-2-3', status: 202 }).ok).toBe(true);
  });
  it('bulk cancel: per IRN, C cancelled or Processing_Error with its message', () => {
    const errs = morErrors({ statusCode: 200, message: 'Received', body: [{ status: 'C', Irn: 'a' }, { Status: 'Processing_Error', msg: 'IRN already Canceled.', Irn: 'b' }] });
    expect(errs).toEqual(['IRN already Canceled.']);
  });
});

// Bulk cancel and verify, as MoR's collection shows them (sample IRNs, not real documents).
describe('MoR bulk cancel and verify', () => {
  const A = 'a'.repeat(64);
  const B = 'b'.repeat(64);
  const C = 'c'.repeat(64);

  it('sends bulk cancel as an array of the single cancel items', () => {
    expect(bulkCancelPayload([A, B], 2, 'Typed twice')).toEqual([cancelPayload(A, 2, 'Typed twice'), cancelPayload(B, 2, 'Typed twice')]);
    expect(bulkCancelPayload([A], 1, null)[0]).toMatchObject({ Irn: A, ReasonCode: '1' });
  });

  it('reads the outcome per IRN: cancelled, already cancelled, refused, and not mentioned', () => {
    const res = {
      statusCode: 200, message: 'Received',
      body: [
        { id: 1, status: 'C', mode: 'bulk', Irn: A, ReasonCode: '1' },
        { Status: 'Processing_Error', msg: 'IRN already Canceled.', Irn: B },
        { Status: 'Processing_Error', msg: 'Cancellation period exceeded', Irn: 'd'.repeat(64) },
      ],
    };
    const out = readBulkCancel(res, [A, B, C, 'd'.repeat(64)]);
    expect(out.get(A)).toEqual({ ok: true, message: 'Cancelled at MoR' });
    expect(out.get(B)?.ok).toBe(true);
    expect(out.get('d'.repeat(64))).toEqual({ ok: false, message: 'Cancellation period exceeded' });
    expect(out.get(C)?.ok).toBe(false);
  });

  it('asks verify with the IRN in lower case and compares what MoR holds with ours', () => {
    expect(verifyPayload(A)).toEqual({ irn: A });
    const mor = {
      statusCode: 200, message: 'SUCCESS',
      body: {
        Irn: A, TransactionType: 'B2B', DocumentDetails: { Type: 'INV', DocumentNumber: '100101', Date: '29-11-2024T00:55:52' },
        BuyerDetails: { Tin: '0012345678' }, ValueDetails: { TotalValue: 1150, TaxValue: 150 },
      },
    };
    const same = readVerify(mor, { document_type: 'INV', amount_total: '1150.00', amount_tax: '150.00', customer_tin: '0012345678' });
    expect(same).toMatchObject({ registered: true, document_number: '100101', total: 1150, differences: [] });
    const differs = readVerify(mor, { document_type: 'INV', amount_total: '1200.00', amount_tax: '150.00', customer_tin: '0099999999' });
    expect(differs.differences.map((d) => d.field)).toEqual(['Total', 'Buyer TIN']);
    const missing = readVerify({ statusCode: 400, message: 'VERIFICATION ERROR', body: { message: 'Invoice is not registered' } }, { document_type: 'INV' });
    expect(missing).toMatchObject({ registered: false, message: 'Invoice is not registered', differences: [] });
  });
});
