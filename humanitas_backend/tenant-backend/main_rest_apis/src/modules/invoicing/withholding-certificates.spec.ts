import { withholdingProblems, withholdingReceiptPayload } from './eims/mor.payload';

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
