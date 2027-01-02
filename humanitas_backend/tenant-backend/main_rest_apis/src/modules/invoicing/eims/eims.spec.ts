import 'reflect-metadata';
import * as crypto from 'crypto';
import type { DatabaseService } from '../../database/database.service';
import { EimsSecrets, canonicalJson } from './eims.secrets';
import { MorClient, MorRefusedError, MorUnreachableError, canonicalCredentials, loginBody, morJson, signCredentials, type MorConnection } from './mor.client';
import { morMessage } from './mor.errors';
import {
  buyerDetails, cancelPayload, documentNumber, hsCode, morDate, morPaymentMode, readAnswer, receiptPayload, registerPayload, registerProblems,
} from './mor.payload';
import { EimsRefusal, EimsService, MAX_ATTEMPTS, backoffMinutes, redact, shouldAutoSend } from './eims.service';

/**
 * E-invoicing with MoR (featureslist §39): the payload exactly as the live gateway wants it, the
 * signed sign-in, encrypted secrets and the tamper-proof outbox, and how the queue behaves when MoR
 * accepts, refuses or does not answer.
 */
const SETTINGS = {
  id: 's1', company_id: null, enabled: true, onboarding_state: 'locked', environment: 'sandbox', base_url: 'https://core.mor.gov.et', sandbox_url: 'http://sandbox.mor.test',
  api_timeout_seconds: 15, seller_tin: '0108697172', seller_legal_name: 'EBO BizzTech Solutions PLC', seller_region: '13', seller_city: 'Addis Ababa',
  seller_subcity: 'Bole', seller_wereda: '13', seller_kebele: '', seller_house_number: '101', seller_phone: '+251911356602', seller_email: null,
  seller_vat_number: '43256663', system_type: 'ERP', system_number: '4699F0F8A1',
};
const INVOICE = {
  id: 'i1', name: 'INV/2026/00136', document_type: 'INV', transaction_type: 'B2B', customer_name: 'Cedar', customer_tin: '0068764103',
  customer_region_code: '13', customer_city: 'Addis Ababa', customer_wereda: null, customer_phone: '+251911223344', customer_email: 'N/A', currency: 'ETB',
  amount_total: '110646.00', amount_tax: '6726.00', amount_discount: '2400.00', amount_excise: '10320.00', amount_income_withholding: '2808.00',
  amount_vat_withheld: '0.00', payment_mode: 'CASH', salesperson_name: '', related_irn: null, invoice_date: '2026-08-11', due_date: '2026-09-10',
};
const LINES = [
  { display_type: null, item_code: 'P0000001', invoice_description: 'Item 1', name: 'Item 1', quantity: '1.0000', unit_price: '32000.00', unit_code: 'PCS',
    tax_code: 'VAT15', nature_of_supply: 'Goods', pre_tax_value: '34840.00', tax_amount: '5226.00', total: '40066.00', discount_amount: '1000.00',
    excise_amount: '3840.00', harmonization_code: '8471.30' },
  { display_type: 'section', name: 'Other' },
  { display_type: null, item_code: 'P0000004', invoice_description: 'Item 4', name: 'Item 4', quantity: '1', unit_price: '10000', unit_code: 'PCS',
    tax_code: 'VAT0', nature_of_supply: 'goods', pre_tax_value: '10000.00', tax_amount: '0.00', total: '10000.00', discount_amount: '0.00',
    excise_amount: '0.00', harmonization_code: null },
];

describe('MoR payload', () => {
  it('writes dates in Ethiopian time and numbers MoR accepts', () => {
    expect(morDate(new Date('2026-08-11T20:53:19Z'))).toBe('11-08-2026T23:53:19');
    expect(morDate(new Date('2026-08-11T22:30:00Z'))).toBe('12-08-2026T01:30:00');
    expect(documentNumber('INV/2026/00136', 7)).toBe('7');
    expect(documentNumber('136', 7)).toBe('136');
    expect(documentNumber('0136', 7)).toBe('7');
    expect(hsCode('8471.30')).toBe('847130');
    expect(hsCode('84713')).toBeNull();
    expect(morPaymentMode('Local Bank Transfer')).toBe('BANK');
    expect(morPaymentMode('Telebirr')).toBe('MOBILE');
    expect(morPaymentMode('M-Pesa')).toBe('MOBILE');
    expect(morPaymentMode('CPO')).toBe('CHEQUE');
    expect(morPaymentMode('CASH', 'CREDIT')).toBe('CREDIT');
  });

  it('builds the register payload with empty optional fields left out', () => {
    const p = registerPayload({ invoice: INVOICE, lines: LINES, settings: SETTINGS, counter: 136, previousIrn: 'prev-irn', cashierName: 'Sara',
      documentDate: new Date('2026-08-11T20:53:19Z'), paymentTerm: 'CREDIT' });
    expect(p.Version).toBe('1');
    expect(p.TransactionType).toBe('B2B');
    expect(p.DocumentDetails).toEqual({ DocumentNumber: '136', Date: '11-08-2026T23:53:19', Type: 'INV' });
    expect(p.SellerDetails).toEqual({ Tin: '0108697172', LegalName: 'EBO BizzTech Solutions PLC', Region: '13', City: 'Addis Ababa', Wereda: '13',
      VatNumber: '43256663', Phone: '+251911356602', HouseNumber: '101', SubCity: 'Bole' });
    // N/A and empty values are left out; defaults for region and city.
    expect(p.BuyerDetails).toEqual({ Tin: '0068764103', LegalName: 'Cedar', IdType: 'KID', Region: '13', City: 'Addis Ababa', Phone: '+251911223344' });
    expect(p.ItemList).toHaveLength(2);
    expect(p.ItemList[0]).toEqual({ LineNumber: 0, ItemCode: 'P0000001', ProductDescription: 'Item 1', Quantity: 1, UnitPrice: 32000, Unit: 'PCS',
      TaxCode: 'VAT15', NatureOfSupplies: 'goods', PreTaxValue: 34840, TaxAmount: 5226, TotalLineAmount: 40066, Discount: 1000, ExciseTaxValue: 3840,
      HarmonizationCode: '847130' });
    expect(p.ItemList[1].LineNumber).toBe(1);
    expect(p.ItemList[1]).not.toHaveProperty('Discount');
    expect(p.ItemList[1]).not.toHaveProperty('HarmonizationCode');
    expect(p.ValueDetails).toEqual({ TotalValue: 110646, TaxValue: 6726, InvoiceCurrency: 'ETB', IncomeWithholdValue: 2808, TransactionWithholdValue: 0,
      Discount: 2400, ExciseValue: 10320 });
    expect(p.PaymentDetails).toEqual({ Mode: 'CREDIT', PaymentTerm: 'CREDIT' });
    expect(p.ReferenceDetails).toEqual({ PreviousIrn: 'prev-irn' });
    expect(p.SourceSystem).toEqual({ SystemNumber: '4699F0F8A1', SystemType: 'ERP', InvoiceCounter: 136, CashierName: 'Sara' });
  });

  it('writes credit notes, exports and retail buyers as MoR expects', () => {
    const cre = registerPayload({ invoice: { ...INVOICE, document_type: 'CRE', reason: 'Goods returned', related_irn: 'irn-136' }, lines: LINES,
      settings: SETTINGS, counter: 140, previousIrn: null, cashierName: '', documentDate: new Date(), paymentTerm: 'IMMIDIATE' });
    expect(cre.DocumentDetails.Reason).toBe('Goods returned');
    expect(cre.ReferenceDetails).toEqual({ PreviousIrn: '', RelatedDocument: 'irn-136' });
    expect(cre.SourceSystem.CashierName).toBe('System');
    expect(cre.PaymentDetails).toEqual({ Mode: 'CASH', PaymentTerm: 'IMMIDIATE' });
    const exp = registerPayload({ invoice: { ...INVOICE, transaction_type: 'EXP', currency: 'USD', exchange_rate: '0.5' }, lines: LINES, settings: SETTINGS,
      counter: 1, previousIrn: null, cashierName: 'x', documentDate: new Date(), paymentTerm: 'IMMIDIATE' });
    expect(exp.ItemList.map((i: { TaxCode: string }) => i.TaxCode)).toEqual(['VAT0', 'VAT0']);
    expect(exp.ValueDetails.ExchangeRate).toBe(1);
    // Retail types send no buyer TIN (null, not "").
    for (const tt of ['B2C', 'G2C', 'G2G']) expect(buyerDetails({ ...INVOICE, transaction_type: tt }).Tin).toBeNull();
    expect(buyerDetails({ ...INVOICE, transaction_type: 'B2C', customer_name: '' }).LegalName).toBe('Walk-in Customer');
  });

  it('writes a debit note as a DEB memo with its reason and the invoice IRN, and refuses one without it', () => {
    const deb = registerPayload({ invoice: { ...INVOICE, document_type: 'DEB', reason: 'Price was too low', related_irn: 'irn-136' }, lines: LINES,
      settings: SETTINGS, counter: 141, previousIrn: 'irn-140', cashierName: 'Sara', documentDate: new Date(), paymentTerm: 'IMMIDIATE' });
    expect(deb.DocumentDetails.Type).toBe('DEB');
    expect(deb.DocumentDetails.Reason).toBe('Price was too low');
    expect(deb.ReferenceDetails).toEqual({ PreviousIrn: 'irn-140', RelatedDocument: 'irn-136' });
    const noReason = registerPayload({ invoice: { ...INVOICE, document_type: 'DEB', reason: null, related_irn: 'irn-136' }, lines: LINES,
      settings: SETTINGS, counter: 142, previousIrn: null, cashierName: 'Sara', documentDate: new Date(), paymentTerm: 'IMMIDIATE' });
    expect(noReason.DocumentDetails.Reason).toBe('Debit note');
    expect(registerProblems({ ...INVOICE, document_type: 'DEB', related_irn: null }, LINES, SETTINGS).join(' ')).toMatch(/IRN|registered|invoice/i);
  });

  it('refuses locally what MoR would refuse', () => {
    expect(registerProblems(INVOICE, LINES, SETTINGS)).toEqual([]);
    const bad = registerProblems({ ...INVOICE, customer_tin: null, document_type: 'CRE' }, [{ ...LINES[0], item_code: '', unit_code: null }], { ...SETTINGS, system_number: null });
    expect(bad.join('\n')).toMatch(/onboarding is incomplete/);
    expect(bad.join('\n')).toMatch(/no MoR item code \(7014\)/);
    expect(bad.join('\n')).toMatch(/no MoR unit code \(7023\)/);
    expect(bad.join('\n')).toMatch(/B2B needs the customer's 10-digit TIN \(MoR 7008\); add it to Cedar/);
    expect(bad.join('\n')).toMatch(/not registered with MoR yet \(7021\)/);
    expect(registerProblems({ ...INVOICE, transaction_type: 'G2G', customer_tin: null }, LINES, SETTINGS)).toEqual([]);
  });

  it('sends only the address a business buyer has; a walk-in retail buyer gets MoR\'s usual defaults', () => {
    const noAddress = { ...INVOICE, customer_region_code: null, customer_city: null };
    expect(buyerDetails(noAddress)).not.toHaveProperty('Region');
    expect(buyerDetails(noAddress)).not.toHaveProperty('City');
    expect(registerProblems(noAddress, LINES, SETTINGS)).toEqual(["B2B needs the customer's region and city; add them to Cedar"]);
    expect(buyerDetails({ ...noAddress, transaction_type: 'B2C', customer_name: null })).toMatchObject({ Tin: null, LegalName: 'Walk-in Customer', Region: '13', City: 'Addis Ababa' });
    expect(registerProblems({ ...noAddress, transaction_type: 'EXP' }, LINES, SETTINGS)).toEqual(["EXP needs the customer's city; add it to Cedar"]);
  });

  it('writes receipts and cancellations', () => {
    const r = receiptPayload({ payment: { name: 'PAY/2026/00136', amount: '55000', remaining_amount: '55646', coverage: 'PARTIAL', payment_mode: 'CASH', transaction_number: null },
      invoiceIrn: 'irn-136', invoiceTotal: '110646', counter: 7, settings: { system_type: 'ERP', system_number: 'SYS1', seller_tin: '0012345678' }, date: new Date('2026-12-25T09:30:00Z') });
    expect(r).toMatchObject({ ReceiptNumber: 'PAY202600136', ReceiptType: 'Sales Receipts', ReceiptDate: '2026-12-25T12:30:00.000+03:00', ReceiptCounter: '7',
      SourceSystemType: 'SYS', SourceSystemNumber: 'SYS1', ReceiptCurrency: 'ETB', ExchangeRate: null, CollectedAmount: 55000, SellerTIN: '0012345678' });
    expect(r.Invoices).toEqual([{ InvoiceIRN: 'irn-136', PaymentCoverage: 'PARTIAL', InvoicePaidAmount: 55000, DiscountAmount: null, RemainingAmount: 55646, TotalAmount: 110646 }]);
    expect(r.TransactionDetails.ModeOfPayment).toBe('CASH');
    expect(cancelPayload('irn-136', 2, ' typo ')).toEqual({ Irn: 'irn-136', ReasonCode: '2', Remark: 'typo' });
  });

  it('reads MoR answers, wrapped or not, and explains its codes', () => {
    expect(readAnswer({ status: 'SUCCESS', body: { irn: 'abc', signedQR: 'qr' } })).toMatchObject({ ok: true, irn: 'abc', qr: 'qr' });
    expect(readAnswer({ data: { rrn: 'r1' } })).toMatchObject({ ok: true, rrn: 'r1' });
    expect(readAnswer({ status: 'VALIDATION_ERROR', code: '7012', details: [{ errorMessage: 'Rounding' }] })).toMatchObject({ ok: false, code: '7012', message: 'Rounding' });
    expect(readAnswer({ status: 'VALIDATION_ERROR', details: [{ errorCode: '7014', fieldName: 'ItemList[0].HarmonizationCode', errorMessage: 'is invalid' },
      { errorMessage: 'UnitCode is required' }] })).toMatchObject({ code: '7014', message: 'ItemList[0].HarmonizationCode: is invalid; UnitCode is required' });
    // MoR's code first, MoR's own detail, then how to fix it.
    expect(morMessage('7008')).toBe("MoR error 7008: This transaction type needs the buyer's TIN. Add the 10-digit TIN to the customer.");
    expect(morMessage('7014', 'VALIDATION_ERROR', 'Item code is invalid')).toBe('MoR error 7014: Item code is invalid — A product has no MoR item code. Fix the product, then post again.');
    expect(morMessage(null, 'VALIDATION_ERROR', 'TaxValue')).toBe('MoR VALIDATION_ERROR: TaxValue — MoR refused some fields; see the details.');
    expect(morMessage('9999', null, 'Odd')).toBe('MoR error 9999: Odd');
  });
});

describe('Secrets, signing and the outbox HMAC', () => {
  it('encrypts with versioned keys and still reads values written with a retired key', () => {
    const old = new EimsSecrets({ EIMS_ENCRYPTION_KEY: 'old-key' });
    const stored = old.encrypt('client-secret');
    expect(stored).toMatch(/^v1\.[0-9a-f]{8}\./);
    expect(stored).not.toContain('client-secret');
    const rotated = new EimsSecrets({ EIMS_ENCRYPTION_KEY: 'new-key', EIMS_ENCRYPTION_PREVIOUS_KEYS: 'old-key' });
    expect(rotated.decrypt(stored)).toBe('client-secret');
    expect(rotated.isStale(stored)).toBe(true);
    expect(rotated.isStale(rotated.reencrypt(stored))).toBe(false);
    expect(() => new EimsSecrets({ EIMS_ENCRYPTION_KEY: 'other' }).decrypt(stored)).toThrow(/could not be decrypted/);
    expect(() => new EimsSecrets({})).toThrow(/EIMS_ENCRYPTION_KEY/);
  });

  it('signs the outbox payload in a form that survives JSONB reordering, with its own key', () => {
    const s = new EimsSecrets({ EIMS_ENCRYPTION_KEY: 'k', EIMS_HMAC_KEY: 'h' });
    const mac = s.hmac({ b: 1, a: { d: [1, 2], c: 'x' } });
    expect(s.verify({ a: { c: 'x', d: [1, 2] }, b: 1 }, mac)).toBe(true);
    expect(s.verify({ a: { c: 'y', d: [1, 2] }, b: 1 }, mac)).toBe(false);
    expect(new EimsSecrets({ EIMS_ENCRYPTION_KEY: 'k', EIMS_HMAC_KEY: 'other' }).verify({ b: 1, a: { d: [1, 2], c: 'x' } }, mac)).toBe(false);
    expect(canonicalJson({ b: 2, a: null })).toBe('{"a":null,"b":2}');
  });

  it('signs the MoR sign-in with the INSA key over https (sorted compact JSON, SHA512withRSA as the MoR guideline says)', () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const creds = { tin: '0108697172', clientId: 'c', apikey: 'k', clientSecret: 's' };
    expect(canonicalCredentials(creds)).toBe('{"apikey":"k","clientId":"c","clientSecret":"s","tin":"0108697172"}');
    const sig = signCredentials(creds, pem);
    expect(crypto.verify('sha512', Buffer.from(canonicalCredentials(creds)), publicKey, Buffer.from(sig, 'base64'))).toBe(true);
    // Not SHA-256 any more: MoR's certificate guideline §3.7 asks for SHA512withRSA on every request payload.
    expect(crypto.verify('sha256', Buffer.from(canonicalCredentials(creds)), publicKey, Buffer.from(sig, 'base64'))).toBe(false);
    const c: MorConnection = { key: 'k', baseUrl: 'https://core.mor.gov.et', timeoutMs: 1000, clientId: 'c', clientSecret: 's', apiKey: 'k', tin: '0108697172',
      systemNumber: 'SYS', privateKeyPem: pem, certificatePem: '-----BEGIN CERTIFICATE-----\nX\n-----END CERTIFICATE-----' };
    const body = loginBody(c) as { request: Record<string, string>; signature: string; certificate: string };
    expect(body.request).toEqual({ clientId: 'c', clientSecret: 's', apikey: 'k', tin: '0108697172', systemNumber: 'SYS' });
    expect(Buffer.from(body.certificate, 'base64').toString()).toContain('BEGIN CERTIFICATE');
    // http (sandbox) sends the plain credentials.
    expect(loginBody({ ...c, baseUrl: 'http://sandbox' })).toEqual({ clientId: 'c', clientSecret: 's', apikey: 'k', tin: '0108697172', systemNumber: 'SYS' });
    expect(redact({ clientSecret: 's', nested: { accessToken: 't', irn: 'i' } })).toEqual({ clientSecret: '***', nested: { accessToken: '***', irn: 'i' } });
  });
});

describe('MoR JSON', () => {
  it('writes money with two decimals for MoR\'s BigDecimal checks, and leaves everything else as it is', () => {
    expect(morJson({ TotalValue: 2.3, TaxValue: 1650, Quantity: 1.5, UnitPrice: 0.125, ExchangeRate: 56.7, Code: '2.3', Items: [{ a: 10.1 }], n: null }))
      .toBe('{"TotalValue":2.30,"TaxValue":1650,"Quantity":1.50,"UnitPrice":0.125,"ExchangeRate":56.7,"Code":"2.3","Items":[{"a":10.10}],"n":null}');
    expect(morJson({ a: undefined, b: 0.1 + 0.2 })).toBe('{"b":0.30}');
    expect(JSON.parse(morJson({ x: 12650.5 }))).toEqual({ x: 12650.5 });
  });
});

describe('MoR client', () => {
  const conn: MorConnection = { key: 't:c', baseUrl: 'http://sandbox/', timeoutMs: 1000, clientId: 'c', clientSecret: 's', apiKey: 'k', tin: '0108697172' };

  it('signs in once, reuses the token and signs in again on 401 / 4408', async () => {
    const calls: string[] = [];
    let first = true;
    const http = {
      post: jest.fn(async (url: string, _body: unknown, opts: { headers: Record<string, string> }) => {
        calls.push(`${url} ${opts.headers.Authorization ?? ''}`);
        if (url.endsWith('/auth/login')) return { status: 200, data: { status: 'SUCCESS', data: { accessToken: `tok${calls.length}`, refreshToken: 'r', expiresIn: 3600 } } };
        if (first) { first = false; return { status: 401, data: { code: '4408' } }; }
        return { status: 200, data: { status: 'SUCCESS', body: { irn: 'irn-1' } } };
      }),
    };
    const client = new MorClient(http as never);
    const res = await client.post(conn, '/v1/register', { a: 1 });
    // The body goes as MoR JSON text (money with two decimals), not re-serialised by axios.
    expect(http.post.mock.calls[1][1]).toBe('{"a":1}');
    expect(res.body.body.irn).toBe('irn-1');
    expect(calls).toEqual(['http://sandbox/auth/login ', 'http://sandbox/v1/register Bearer tok1', 'http://sandbox/auth/login ', 'http://sandbox/v1/register Bearer tok3']);
    await client.post(conn, '/v1/register', { a: 2 });
    expect(calls.filter((c) => c.includes('/auth/login'))).toHaveLength(2);
  });

  it('turns timeouts and 5xx into "unreachable" so the document is queued', async () => {
    const down = new MorClient({ post: jest.fn(async () => { throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }); }) } as never);
    await expect(down.login(conn)).rejects.toBeInstanceOf(MorUnreachableError);
    const busy = new MorClient({ post: jest.fn(async (url: string) => (url.endsWith('/auth/login')
      ? { status: 200, data: { status: 'SUCCESS', data: { accessToken: 't' } } } : { status: 503, data: {} })) } as never);
    await expect(busy.post(conn, '/v1/register', {})).rejects.toBeInstanceOf(MorUnreachableError);
  });
});

describe('E-invoicing queue', () => {
  type Route = [RegExp, (p: unknown[]) => unknown];
  function fakeConn(routes: Route[]) {
    const calls: { sql: string; params: unknown[] }[] = [];
    const query = jest.fn(async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
      return [];
    });
    const conn = { query, calls, transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)) };
    return conn;
  }
  const secrets = new EimsSecrets({ EIMS_ENCRYPTION_KEY: 'k' });
  const settings = { ...SETTINGS, client_id_enc: secrets.encrypt('c'), client_secret_enc: secrets.encrypt('s'), api_key_enc: secrets.encrypt('a') };

  function service(conn: ReturnType<typeof fakeConn>, post: (path: string) => unknown) {
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const mor = { post: jest.fn(async (_c: unknown, path: string) => post(path)), login: jest.fn(), forget: jest.fn() } as unknown as MorClient;
    return { svc: new EimsService(db, secrets, mor), mor };
  }

  const queued = (over: Record<string, unknown> = {}) => [
    [/FROM eims_settings WHERE company_id IS NOT DISTINCT FROM/, () => [settings]] as Route,
    [/FROM eims_outbox WHERE company_id IS NOT DISTINCT FROM \$1 AND status = 'pending'/, () => (over.pendingRow ? [over.pendingRow] : [])] as Route,
    [/SELECT id FROM invoices WHERE company_id IS NOT DISTINCT FROM \$1 AND state = 'posted' AND eims_status = 'queued'/, () => (over.done ? [] : [{ id: 'i1' }])] as Route,
    [/SELECT \* FROM invoices WHERE id = \$1 FOR UPDATE/, () => [{ ...INVOICE, state: 'posted', eims_status: 'queued', company_id: null, posted_at: '2026-08-11T20:53:19Z', cashier_name: 'Sara' }]] as Route,
    [/SELECT \* FROM invoice_lines WHERE invoice_id/, () => LINES] as Route,
    [/SELECT \* FROM eims_chain_state WHERE company_id IS NOT DISTINCT FROM \$1 AND system_number = \$2 FOR UPDATE/, () => [{ id: 'ch1', invoice_counter: 135, last_irn: 'irn-135' }]] as Route,
    [/INSERT INTO eims_outbox/, (p) => [{ id: 'o1', kind: 'register', endpoint: '/v1/register', invoice_id: 'i1', counter: 136, payload: p[2], payload_hmac: p[3], attempts: 0, company_id: null }]] as Route,
  ];

  it('registers in order: next counter, previous IRN, then the IRN from MoR', async () => {
    let n = 0;
    const conn = fakeConn([[/SELECT id FROM invoices WHERE company_id IS NOT DISTINCT FROM \$1 AND state = 'posted' AND eims_status = 'queued'/, () => (n++ ? [] : [{ id: 'i1' }])], ...queued()]);
    const { svc, mor } = service(conn, () => ({ httpStatus: 200, body: { status: 'SUCCESS', body: { irn: 'irn-136', signedQR: 'QRDATA' } }, durationMs: 5 }));
    await svc.process('t1', conn as never, null);
    const sent = (mor.post as jest.Mock).mock.calls[0];
    expect(sent[1]).toBe('/v1/register');
    expect(sent[2].SourceSystem.InvoiceCounter).toBe(136);
    expect(sent[2].ReferenceDetails.PreviousIrn).toBe('irn-135');
    expect(sent[2].DocumentDetails).toMatchObject({ DocumentNumber: '136', Date: '11-08-2026T23:53:19' });
    expect(conn.calls.find((c) => /UPDATE eims_chain_state SET invoice_counter = \$1/.test(c.sql))!.params).toEqual([136, 'ch1']);
    const reg = conn.calls.find((c) => /SET irn = \$1, eims_status = 'registered'/.test(c.sql))!;
    expect(reg.params.slice(0, 1)).toEqual(['irn-136']);
    expect(reg.params[2]).toBe('QRDATA');
    expect(conn.calls.find((c) => /UPDATE eims_chain_state SET last_irn/.test(c.sql))!.params[0]).toBe('irn-136');
    expect(conn.calls.some((c) => /INSERT INTO eims_audit_log/.test(c.sql) && c.params[8] === true)).toBe(true);
    expect(conn.calls.some((c) => /UPDATE invoice_payments SET eims_status = \$2 WHERE invoice_id/.test(c.sql) && c.params[1] === 'ready')).toBe(true);
  });

  it('a refusal is never queued: MoR\'s code and detail are stored and the counter goes back with the rollback', async () => {
    let n = 0;
    const conn = fakeConn([[/SELECT id FROM invoices WHERE company_id IS NOT DISTINCT FROM \$1 AND state = 'posted' AND eims_status = 'queued'/, () => (n++ ? [] : [{ id: 'i1' }])], ...queued()]);
    const { svc } = service(conn, () => ({ httpStatus: 400, body: { status: 'VALIDATION_ERROR', code: '7012', details: [{ errorMessage: 'TaxAmount does not match' }] }, durationMs: 5 }));
    await svc.process('t1', conn as never, null);
    const failed = conn.calls.find((c) => /UPDATE invoices SET eims_status = 'failed'/.test(c.sql))!;
    expect(failed.params[0]).toBe('7012');
    expect(failed.params[1]).toMatch(/^MoR error 7012: TaxAmount does not match — MoR found a rounding difference.*Reset the invoice to draft/);
    expect(conn.calls.some((c) => /INSERT INTO eims_outbox/.test(c.sql))).toBe(false);
    expect(conn.transaction).toHaveBeenCalled(); // the counter was taken inside it, so the rollback gives it back
    expect(conn.calls.some((c) => /SET irn = \$1/.test(c.sql))).toBe(false);
  });

  it('only MoR not answering puts the document in the WORM queue, with the exact payload signed; the queue then stops', async () => {
    const conn = fakeConn(queued());
    const { svc } = service(conn, () => { throw new MorUnreachableError('MoR could not be reached (ECONNABORTED)'); });
    await svc.process('t1', conn as never, null);
    const ins = conn.calls.filter((c) => /INSERT INTO eims_outbox/.test(c.sql));
    expect(ins).toHaveLength(1);
    const p = ins[0].params;
    expect(p.slice(0, 2)).toEqual(['register', '/v1/register']);
    expect(secrets.verify(JSON.parse(p[5] as string), p[6] as string)).toBe(true);
    expect(p.slice(9, 11)).toEqual([1, 'OFFLINE']);
    const q = conn.calls.find((c) => /UPDATE invoices SET eims_status = 'queued', eims_error_code = \$1/.test(c.sql))!;
    expect(q.params[1]).toMatch(/could not be reached.*WORM queue/);
    expect(conn.calls.some((c) => /SET irn = \$1/.test(c.sql))).toBe(false);
    expect([1, 2, 3, 7, 12].map(backoffMinutes)).toEqual([1, 2, 4, 60, 60]);

    const payload = { a: 1 };
    const pendingRow = { id: 'o9', kind: 'register', endpoint: '/v1/register', invoice_id: 'i1', counter: 136, payload, payload_hmac: secrets.hmac(payload),
      attempts: MAX_ATTEMPTS - 1, next_attempt_at: new Date(0).toISOString(), company_id: null };
    const conn2 = fakeConn(queued({ pendingRow }));
    const { svc: svc2 } = service(conn2, () => { throw new MorUnreachableError('down'); });
    await svc2.process('t1', conn2 as never, null);
    expect(conn2.calls.find((c) => /UPDATE eims_outbox SET status = 'dead'/.test(c.sql))!.params[0]).toBe(MAX_ATTEMPTS);
    expect(conn2.calls.find((c) => /UPDATE invoices SET eims_status = 'failed'/.test(c.sql))!.params[1]).toMatch(/did not answer after 10 tries/);
  });

  it('posting: MoR\'s refusal, a refused sign-in or our own fault throws with the code and nothing is queued', async () => {
    const ready = { s: settings, c: {} as never };
    for (const [answer, code, text] of [
      [() => ({ httpStatus: 422, body: { status: 'VALIDATION_ERROR', code: '7014', details: [{ errorMessage: 'Item code is invalid' }] }, durationMs: 3 }), '7014', /^MoR error 7014: Item code is invalid — A product has no MoR item code/],
      [() => { throw new MorRefusedError('Invalid client credentials', 401, { code: '4400', status: 'UNAUTHORIZED' }); }, '4400', /refused the sign-in.*MoR error 4400: Invalid client credentials/],
      [() => { throw new TypeError('bad key'); }, 'LOCAL', /could not be sent to MoR \(bad key\)\. Nothing was queued/],
    ] as const) {
      const conn = fakeConn(queued());
      const { svc } = service(conn, answer as never);
      const err = await svc.registerNow(conn as never, conn as never, ready, 'i1', 'Sara').catch((e: unknown) => e);
      expect(err).toBeInstanceOf(EimsRefusal);
      expect((err as EimsRefusal).morCode).toBe(code);
      expect((err as EimsRefusal).message).toMatch(text);
      expect(conn.calls.some((c) => /INSERT INTO eims_outbox/.test(c.sql))).toBe(false);
      expect(conn.calls.some((c) => /SET irn = \$1/.test(c.sql))).toBe(false);
      expect(conn.calls.some((c) => /INSERT INTO eims_audit_log/.test(c.sql) && c.params[8] === false)).toBe(true);
    }
  });

  it('settings that are not ready stop the posting with a clear error', async () => {
    const conn = fakeConn([[/FROM eims_settings WHERE company_id IS NOT DISTINCT FROM/, () => [{ ...settings, api_key_enc: null }]]]);
    const { svc } = service(conn, () => null);
    const err = await svc.ready('t1', conn as never, null).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EimsRefusal);
    expect((err as EimsRefusal).message).toMatch(/not ready: Enter the MoR client id.*Nothing was posted or queued/);
  });

  it('never invents an IRN or QR: an acceptance without an IRN waits in the WORM queue, and the QR is MoR\'s', async () => {
    const ready = { s: settings, c: {} as never };
    const conn = fakeConn(queued());
    const { svc } = service(conn, () => ({ httpStatus: 200, body: { status: 'SUCCESS', body: {} }, durationMs: 2 }));
    const r = await svc.registerNow(conn as never, conn as never, ready, 'i1', null);
    expect(r).toMatchObject({ status: 'queued', irn: null });
    expect(conn.calls.find((c) => /INSERT INTO eims_outbox/.test(c.sql))!.params[10]).toBe('NO_IRN');
    expect(conn.calls.some((c) => /SET irn = \$1/.test(c.sql))).toBe(false);

    const conn2 = fakeConn(queued());
    const { svc: svc2 } = service(conn2, () => ({ httpStatus: 200, body: { status: 'SUCCESS', body: { irn: 'irn-136' } }, durationMs: 2 }));
    expect(await svc2.registerNow(conn2 as never, conn2 as never, ready, 'i1', null)).toMatchObject({ status: 'registered', irn: 'irn-136' });
    const reg = conn2.calls.find((c) => /SET irn = \$1/.test(c.sql))!;
    expect([reg.params[0], reg.params[2]]).toEqual(['irn-136', 'irn-136']);
    expect(conn2.calls.some((c) => /INSERT INTO eims_outbox/.test(c.sql))).toBe(false);
  });

  it('a document posted while an earlier one waits in the WORM queue waits behind it, unsent and without a counter', async () => {
    const ready = { s: settings, c: {} as never };
    const conn = fakeConn([[/SELECT 1 AS w FROM eims_outbox/, () => [{ w: 1 }]], ...queued()]);
    let sends = 0;
    const { svc } = service(conn, () => { sends++; return null; });
    expect(await svc.registerNow(conn as never, conn as never, ready, 'i1', null)).toMatchObject({ status: 'queued' });
    expect(sends).toBe(0);
    expect(conn.calls.some((c) => /SET invoice_counter = \$1/.test(c.sql))).toBe(false);
    expect(conn.calls.find((c) => /eims_error_code = 'WAIT'/.test(c.sql))).toBeTruthy();
  });

  it('never sends a queued document that was altered', async () => {
    const pendingRow = { id: 'o9', kind: 'register', endpoint: '/v1/register', invoice_id: 'i1', counter: 136, payload: { a: 2 },
      payload_hmac: secrets.hmac({ a: 1 }), attempts: 0, next_attempt_at: new Date(0).toISOString(), company_id: null };
    const conn = fakeConn(queued({ pendingRow, done: true }));
    let sends = 0;
    const { svc } = service(conn, () => { sends++; return { httpStatus: 200, body: {}, durationMs: 1 }; });
    await svc.process('t1', conn as never, null);
    expect(sends).toBe(0);
    expect(conn.calls.find((c) => /SET status = 'dead', last_error_code = 'HMAC'/.test(c.sql))).toBeTruthy();
  });

  it('shows settings without secrets and lists what is missing before onboarding can be locked', () => {
    const { svc } = service(fakeConn([]), () => null);
    const v = svc.view({ ...settings, certificate_expires_at: new Date(Date.now() + 10 * 86_400_000).toISOString() }) as Record<string, unknown>;
    expect(Object.keys(v).some((k) => k.endsWith('_enc'))).toBe(false);
    expect(v).toMatchObject({ has_client_id: true, has_private_key: false, certificate_expiring: true, missing_to_lock: [], active_url: 'http://sandbox.mor.test' });
    expect((svc.view(null) as { missing_to_lock: string[] }).missing_to_lock).toEqual(['Seller TIN', 'Legal name', 'Region code', 'City', 'System number', 'MoR credentials']);
  });

  it('shouldAutoSend only allows POS orders when auto_send_pos is enabled', () => {
    expect(shouldAutoSend({ auto_send_pos: true }, 'pos_order')).toBe(true);
    expect(shouldAutoSend({ auto_send_pos: false }, 'pos_order')).toBe(false);
    expect(shouldAutoSend({ auto_send_pos: true }, 'sale_order')).toBe(false);
    expect(shouldAutoSend({ auto_send_pos: true }, null)).toBe(false);
    expect(shouldAutoSend(null, 'pos_order')).toBe(false);
  });

  it('sendInvoice registers, keeps posted with refused on MoR refusal, and blocks credit notes before original IRN', async () => {
    const ctx = { tenantId: 't1', user: { sub: 'u1', permissions: ['send_einvoices'] } } as never;
    // 1. Success registers
    const connOk = fakeConn([
      [/SELECT \* FROM invoices WHERE id = \$1(?! FOR)/, () => [{ ...INVOICE, state: 'posted', eims_status: 'ready', company_id: null, branch_id: null, posted_at: '2026-08-11T20:53:19Z' }]],
      ...queued(),
    ]);
    const { svc: svcOk } = service(connOk, () => ({ httpStatus: 200, body: { status: 'SUCCESS', body: { irn: 'irn-999' } }, durationMs: 4 }));
    const ok = await svcOk.sendInvoice(ctx, 'i1');
    expect(ok).toMatchObject({ status: 'registered', irn: 'irn-999' });

    // 2. Refusal keeps document posted with eims_status = 'refused'
    const connRef = fakeConn([
      [/SELECT \* FROM invoices WHERE id = \$1(?! FOR)/, () => [{ ...INVOICE, state: 'posted', eims_status: 'ready', company_id: null, branch_id: null, posted_at: '2026-08-11T20:53:19Z' }]],
      ...queued(),
    ]);
    const { svc: svcRef } = service(connRef, () => ({ httpStatus: 400, body: { status: 'VALIDATION_ERROR', code: '7012', details: [{ errorMessage: 'Rounding' }] }, durationMs: 4 }));
    await expect(svcRef.sendInvoice(ctx, 'i1')).rejects.toBeInstanceOf(EimsRefusal);
    expect(connRef.calls.some((c) => /UPDATE invoices SET eims_status = 'refused'/.test(c.sql) && c.params[0] === '7012')).toBe(true);

    // 3. Credit note blocked before original invoice is registered
    const connCre = fakeConn([
      [/SELECT \* FROM invoices WHERE id = \$1(?! FOR)/, () => [{ ...INVOICE, document_type: 'CRE', reversed_invoice_id: 'orig-1', state: 'posted', eims_status: 'ready', company_id: null, branch_id: null }]],
      [/SELECT irn, eims_status FROM invoices WHERE id = \$1/, () => [{ irn: null, eims_status: 'ready' }]],
    ]);
    const { svc: svcCre } = service(connCre, () => null);
    await expect(svcCre.sendInvoice(ctx, 'i1')).rejects.toThrow(/Send the original invoice to MoR before sending its credit or debit note/);
  });

  it('sendPayment requires registered invoice and refuses Store Credit; afterPayment does not auto-send ERP payments', async () => {
    const ctx = { tenantId: 't1', user: { sub: 'u1', permissions: ['send_einvoices'] } } as never;
    // Store Credit refused
    const connSc = fakeConn([
      [/FROM invoice_payments p JOIN invoices i/, () => [{ id: 'p1', state: 'posted', payment_mode: 'Store Credit', irn: 'irn-1', invoice_eims_status: 'registered', company_id: null, branch_id: null }]],
    ]);
    const { svc: svcSc } = service(connSc, () => null);
    await expect(svcSc.sendPayment(ctx, 'p1')).rejects.toThrow(/Store credit payments do not get a MoR sales receipt/);

    // Unregistered invoice refused
    const connUnreg = fakeConn([
      [/FROM invoice_payments p JOIN invoices i/, () => [{ id: 'p1', state: 'posted', payment_mode: 'CASH', irn: null, invoice_eims_status: 'ready', company_id: null, branch_id: null }]],
    ]);
    const { svc: svcUnreg } = service(connUnreg, () => null);
    await expect(svcUnreg.sendPayment(ctx, 'p1')).rejects.toThrow(/Send the invoice to MoR before sending its payment receipt/);

    // afterPayment marks ERP payment as ready without calling MoR
    let morCalls = 0;
    const connAfter = fakeConn([
      [/FROM invoice_payments p JOIN invoices i/, () => [{ id: 'p1', company_id: null, payment_mode: 'CASH', irn: 'irn-1', eims_status: 'registered', source_model: 'sale_order' }]],
      [/FROM eims_settings WHERE company_id IS NOT DISTINCT FROM/, () => [settings]],
    ]);
    const { svc: svcAfter } = service(connAfter, () => { morCalls++; return null; });
    await svcAfter.afterPayment('t1', connAfter as never, 'p1');
    expect(morCalls).toBe(0);
    expect(connAfter.calls.some((c) => /UPDATE invoice_payments SET eims_status = 'ready'/.test(c.sql))).toBe(true);
  });

  it('a refund paid on a credit note never becomes a MoR sales receipt', async () => {
    const ctx = { tenantId: 't1', user: { sub: 'u1', permissions: ['send_einvoices'] } } as never;
    // Not even marked ready, also for POS auto-send.
    let morCalls = 0;
    const posSettings = { ...settings, auto_send_pos: true };
    const connAfter = fakeConn([
      [/FROM invoice_payments p JOIN invoices i/, () => [{ id: 'p1', company_id: null, payment_mode: 'Card', irn: 'irn-cre', eims_status: 'registered', source_model: 'pos_order', document_type: 'CRE' }]],
      [/FROM eims_settings WHERE company_id IS NOT DISTINCT FROM/, () => [posSettings]],
    ]);
    const { svc } = service(connAfter, () => { morCalls++; return null; });
    await svc.afterPayment('t1', connAfter as never, 'p1');
    expect(morCalls).toBe(0);
    expect(connAfter.calls.some((c) => /UPDATE invoice_payments SET eims_status/.test(c.sql))).toBe(false);
    // Sending it by hand is refused with the reason.
    const connSend = fakeConn([
      [/FROM invoice_payments p JOIN invoices i/, () => [{ id: 'p1', state: 'posted', payment_mode: 'CASH', irn: 'irn-cre', invoice_eims_status: 'registered', document_type: 'CRE', company_id: null, branch_id: null }]],
    ]);
    const { svc: svcSend } = service(connSend, () => null);
    await expect(svcSend.sendPayment(ctx, 'p1')).rejects.toThrow(/refund paid on a credit note gets no MoR sales receipt/);
    // The background sender never picks one up.
    const connProc = fakeConn([[/FROM eims_settings WHERE company_id IS NOT DISTINCT FROM/, () => [settings]]]);
    const { svc: svcProc } = service(connProc, () => null);
    await svcProc.process('t1', connProc as never, null);
    const pick = connProc.calls.find((c) => /FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id\s+WHERE p.company_id/.test(c.sql));
    expect(pick?.sql).toMatch(/i\.document_type <> 'CRE'/);
  });

  it('cron process ignores ready documents', async () => {
    let morCalls = 0;
    const conn = fakeConn([
      [/FROM eims_settings WHERE company_id IS NOT DISTINCT FROM/, () => [settings]],
      // Ready documents are NOT returned by the queued query
      [/eims_status = 'queued'/, () => []],
    ]);
    const { svc } = service(conn, () => { morCalls++; return null; });
    await svc.process('t1', conn as never, null);
    expect(morCalls).toBe(0);
    expect(conn.calls.some((c) => /eims_status = 'queued'/.test(c.sql))).toBe(true);
  });
});

describe('exchange rate check (7030)', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { fxDeviationProblem } = require('./mor.payload');
  const ref = { rate: 150, date: '2027-01-02' };

  it('lets a rate within the allowed deviation through', () => {
    expect(fxDeviationProblem({ currency: 'USD', exchange_rate: 152, fx_reference: ref }, { fx_max_deviation_pct: 2 })).toBeNull();
  });

  it('holds back a rate too far from the recorded one, saying by how much', () => {
    const p = fxDeviationProblem({ currency: 'USD', exchange_rate: 160, fx_reference: ref }, { fx_max_deviation_pct: 2 });
    expect(p).toContain('6.67%');
    expect(p).toContain('7030');
  });

  it('checks nothing for ETB or when no rate is recorded', () => {
    expect(fxDeviationProblem({ currency: 'ETB', exchange_rate: 1, fx_reference: ref }, {})).toBeNull();
    expect(fxDeviationProblem({ currency: 'USD', exchange_rate: 999, fx_reference: null }, {})).toBeNull();
  });
});
