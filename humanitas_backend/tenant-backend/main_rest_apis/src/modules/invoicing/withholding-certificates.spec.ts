import { readVendorInvoice, withholdingProblems, withholdingReceiptPayload } from './eims/mor.payload';
import { WithholdingCertificatesController } from './withholding-certificates.controller';
import { WithholdingCertificatesService } from './withholding-certificates.service';

describe('withholdingReceiptPayload', () => {
  const settings = {
    system_number: 'SYS001', system_type: 'ERP',
    seller_tin: '1234567890', seller_legal_name: 'Buyer Co', seller_region: '14',
  };

  it('builds a valid MoR withholding receipt payload', () => {
    const cert = {
      certificate_number: 'WHC/2026/00001',
      receipt_counter: 1,
      invoice_irn: 'IRN-TEST-123',
      withhold_type: 'TWHT',
      withhold_rate: 3,
      pre_tax_amount: 100000,
      withholding_amount: 3000,
      currency: 'ETB',
      reason: 'Income tax withholding on vendor payment',
    };

    const payload = withholdingReceiptPayload(cert, settings);

    // MoR collection: InvoiceDetail { InvoiceIRN, Currency, ExchangeRate }, SourceSystemType/Number, counter as text.
    expect(payload.ReceiptNumber).toBe('WHC202600001');
    expect(payload.Reason).toBe('Income tax withholding on vendor payment');
    expect(payload.ReceiptCounter).toBe('1');
    expect(payload.InvoiceDetail).toEqual({ InvoiceIRN: 'IRN-TEST-123', Currency: 'ETB', ExchangeRate: null });
    expect(payload.SourceSystemNumber).toBe('SYS001');
    // ERP is not one of the receipt system types MoR accepts (POS, MAN, CRM, EFD, SYS).
    expect(payload.SourceSystemType).toBe('SYS');
    expect(payload.WithholdDetail.Type).toBe('TWHT');
    expect(payload.WithholdDetail.Rate).toBe(3);
    expect(payload.WithholdDetail.PreTaxAmount).toBe(100000);
    expect(payload.WithholdDetail.WithholdingAmount).toBe(3000);
  });

  it('uses the receipt number as the manual number and sends no exchange rate in ETB', () => {
    const cert = {
      certificate_number: 'WHC/2026/00002',
      receipt_counter: 2,
      invoice_irn: 'IRN-TEST-456',
      withhold_type: 'TWHT',
      withhold_rate: 3,
      pre_tax_amount: 50000,
      withholding_amount: 1500,
      currency: 'ETB',
    };
    const payload = withholdingReceiptPayload(cert, settings);
    expect(payload.ManualReceiptNumber).toBe('WHC202600002');
    expect(payload.InvoiceDetail.ExchangeRate).toBeNull();
  });

  it('includes ExchangeRate for non-ETB currency', () => {
    const cert = {
      certificate_number: 'WHC/2026/00003',
      receipt_counter: 3,
      invoice_irn: 'IRN-TEST-789',
      withhold_type: 'TWHT',
      withhold_rate: 3,
      pre_tax_amount: 1000,
      withholding_amount: 30,
      currency: 'USD',
      exchange_rate: 56.5,
    };
    const payload = withholdingReceiptPayload(cert, settings);
    expect(payload.InvoiceDetail.Currency).toBe('USD');
    expect(payload.InvoiceDetail.ExchangeRate).toBe(56.5);
  });
});

describe('withholdingProblems', () => {
  const settings = {
    seller_tin: '1234567890', seller_legal_name: 'Buyer Co', system_number: 'SYS001',
  };

  it('returns empty when everything is fine', () => {
    const cert = {
      invoice_irn: 'IRN-123', vendor_tin: '0987654321',
      pre_tax_amount: 100000, withholding_amount: 3000,
    };
    expect(withholdingProblems(cert, settings)).toEqual([]);
  });

  it('catches missing invoice IRN', () => {
    const cert = { invoice_irn: '', vendor_tin: '0987654321', pre_tax_amount: 100000, withholding_amount: 3000 };
    expect(withholdingProblems(cert, settings)).toContain("The seller's registered invoice IRN is required");
  });

  it('catches invalid vendor TIN', () => {
    const cert = { invoice_irn: 'IRN-123', vendor_tin: '12345', pre_tax_amount: 100000, withholding_amount: 3000 };
    expect(withholdingProblems(cert, settings)).toContain('The vendor TIN must be 10 digits');
  });

  it('catches zero withholding amount', () => {
    const cert = { invoice_irn: 'IRN-123', vendor_tin: '0987654321', pre_tax_amount: 100000, withholding_amount: 0 };
    expect(withholdingProblems(cert, settings)).toContain('The withholding amount must be positive');
  });

  it('catches missing seller TIN in settings', () => {
    const cert = { invoice_irn: 'IRN-123', vendor_tin: '0987654321', pre_tax_amount: 100000, withholding_amount: 3000 };
    expect(withholdingProblems(cert, { seller_tin: '', seller_legal_name: '', system_number: '' }))
      .toContain('E-invoicing onboarding is incomplete (seller TIN, legal name and system number)');
  });

  it('the EIMS reference worked example: 3% of (100000 - 10000) = 2700', () => {
    const preTaxAfterDiscount = 100000 - 10000;
    const withholding = preTaxAfterDiscount * 0.03;
    expect(withholding).toBe(2700);
    const cert = { invoice_irn: 'IRN-123', vendor_tin: '0987654321', pre_tax_amount: preTaxAfterDiscount, withholding_amount: withholding };
    expect(withholdingProblems(cert, settings)).toEqual([]);
  });
});

describe('computeWithholding (Proclamation 1395/2025)', () => {
  const { computeWithholding } = require('./vendor-bills.rules');
  const rate3 = { rate: 3, goods_threshold: 20000, services_threshold: 10000 };

  it('goods below threshold gives 0', () => {
    const lines = [{ pre_tax_value: 15000, product_type: 'storable' }];
    expect(computeWithholding(rate3, lines)).toBe(0);
  });

  it('services below threshold gives 0', () => {
    const lines = [{ pre_tax_value: 8000, product_type: 'service' }];
    expect(computeWithholding(rate3, lines)).toBe(0);
  });

  it('goods 25,000 at 3% gives 750.00', () => {
    const lines = [{ pre_tax_value: 25000, product_type: 'storable' }];
    expect(computeWithholding(rate3, lines)).toBe(750);
  });

  it('services 10,000 at 3% gives 300.00 (at threshold)', () => {
    const lines = [{ pre_tax_value: 10000, product_type: 'service' }];
    expect(computeWithholding(rate3, lines)).toBe(300);
  });

  it('mixed goods below + services above: only services counted', () => {
    const lines = [
      { pre_tax_value: 15000, product_type: 'storable' },
      { pre_tax_value: 12000, product_type: 'service' },
    ];
    expect(computeWithholding(rate3, lines)).toBe(360);
  });

  it('both above threshold: goods + services counted', () => {
    const lines = [
      { pre_tax_value: 25000, product_type: 'storable' },
      { pre_tax_value: 15000, product_type: 'service' },
    ];
    expect(computeWithholding(rate3, lines)).toBe(1200);
  });

  it('section and note lines are ignored', () => {
    const lines = [
      { pre_tax_value: 25000, product_type: 'storable' },
      { display_type: 'section', pre_tax_value: 0, product_type: null },
      { display_type: 'note', pre_tax_value: 0, product_type: null },
    ];
    expect(computeWithholding(rate3, lines)).toBe(750);
  });

  it('zero rate gives 0 regardless of amount', () => {
    const lines = [{ pre_tax_value: 100000, product_type: 'storable' }];
    expect(computeWithholding({ rate: 0, goods_threshold: 20000, services_threshold: 10000 }, lines)).toBe(0);
  });
});


describe('Withholding from the supplier\'s IRN (MoR /v1/verify)', () => {
  const IRN = 'f'.repeat(64);
  const verified = (buyer: string | null, type = 'INV') => ({
    statusCode: 200, message: 'SUCCESS',
    body: {
      Irn: IRN, TransactionType: 'B2B', DocumentDetails: { Type: type, DocumentNumber: 'S-1', Date: '29-12-2026T10:00:00' },
      SellerDetails: { Tin: '0000000002', LegalName: 'Test Supplier PLC', VatNumber: '1000000002' },
      BuyerDetails: buyer ? { Tin: buyer } : {},
      ItemList: [
        { LineNumber: 1, ProductDescription: 'Cement', Quantity: 10, UnitPrice: 600, PreTaxValue: 6000, TaxAmount: 900, TotalLineAmount: 6900 },
        { LineNumber: 2, ProductDescription: 'Sand', Quantity: 1, UnitPrice: 1000, PreTaxValue: 1000, TaxAmount: 150, TotalLineAmount: 1150 },
      ],
      ValueDetails: { TotalValue: 8050, TaxValue: 1050, ExciseValue: 0, InvoiceCurrency: 'ETB', ExchangeRate: 1 },
    },
  });

  it('reads the seller, lines and the pre-tax base from MoR\'s answer', () => {
    const v = readVendorInvoice(verified('0000000001'));
    expect(v).toMatchObject({ registered: true, irn: IRN, document_type: 'INV', document_number: 'S-1', buyer_tin: '0000000001', total: 8050, tax: 1050, pre_tax: 7000, currency: 'ETB' });
    expect(v.seller).toMatchObject({ tin: '0000000002', legal_name: 'Test Supplier PLC' });
    expect(v.lines).toHaveLength(2);
    // Without lines the base is total less VAT and excise.
    expect(readVendorInvoice({ statusCode: 200, body: { Irn: IRN, ValueDetails: { TotalValue: 1150, TaxValue: 150 } } }).pre_tax).toBe(1000);
    expect(readVendorInvoice({ statusCode: 400, message: 'VERIFICATION ERROR', body: { message: 'Invoice is not registered' } }))
      .toMatchObject({ registered: false, message: 'Invoice is not registered' });
  });

  const make = (answer: Record<string, any>, dup = false) => {
    const conn = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM withholding_certificates') && sql.includes('invoice_irn = $1')) return dup ? [{ id: 'w1', certificate_number: 'WHC/2026/00001' }] : [];
        if (sql.includes('FROM withholding_tax_rates')) return [{ id: 'r1', rate: 3, mor_type: 'TWHT' }];
        if (sql.includes('FROM users WHERE id')) return [{ company_id: null }];
        return [];
      }),
    };
    const eims = {
      ready: jest.fn(async () => ({ s: { seller_tin: '0000000001' }, c: {} })),
      lookupVendorInvoice: jest.fn(async () => readVendorInvoice(answer)),
    };
    const svc = new WithholdingCertificatesService({ getTenantConnectionById: async () => conn } as any, { record: async () => undefined } as any, eims as any);
    return { svc, eims };
  };
  const ctx = { tenantId: 't', user: { sub: 'u1', role: 'owner', permissions: [] } } as any;

  it('suggests the withholding from MoR\'s invoice, through the company\'s MoR connection', async () => {
    const { svc, eims } = make(verified('0000000001'));
    const r: any = await svc.lookupIrn(ctx, IRN);
    expect(eims.lookupVendorInvoice).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ s: { seller_tin: '0000000001' } }), IRN, expect.anything());
    expect(r.suggested).toMatchObject({ withhold_type: 'TWHT', withhold_rate: 3, pre_tax_amount: 7000, withholding_amount: 210 });
    expect(r.existing).toBeNull();
  });

  it('refuses an invoice issued to someone else, to a consumer, a credit note, and a second certificate', async () => {
    await expect(make(verified('0000000009')).svc.lookupIrn(ctx, IRN)).rejects.toThrow(/issued to TIN 0000000009, not to this company/);
    await expect(make(verified(null)).svc.lookupIrn(ctx, IRN)).rejects.toThrow(/no buyer TIN/);
    await expect(make(verified('0000000001', 'CRE')).svc.lookupIrn(ctx, IRN)).rejects.toThrow(/is a CRE/);
    await expect(make({ statusCode: 400, body: { message: 'Invoice is not registered' } }).svc.lookupIrn(ctx, IRN)).rejects.toThrow(/does not have this invoice/);
    const { svc } = make(verified('0000000001'), true);
    expect(((await svc.lookupIrn(ctx, IRN)) as any).existing).toMatchObject({ certificate_number: 'WHC/2026/00001' });
    await expect(svc.create(ctx, { invoice_irn: IRN } as any)).rejects.toThrow(/already exists for this invoice/);
  });

  it('declares the fixed routes (rates, for-bill, lookup) before :id, so they are not read as an id', () => {
    const names = Object.getOwnPropertyNames(WithholdingCertificatesController.prototype);
    for (const m of ['listRates', 'forBill', 'lookup']) expect(names.indexOf(m)).toBeLessThan(names.indexOf('get'));
  });
});
