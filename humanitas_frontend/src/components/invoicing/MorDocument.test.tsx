import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MorInvoice } from './MorDocument';
import { MorThermalInvoice } from './MorThermal';
import type { InvoicePrint } from '@/hooks/useInvoicing';

const basePrint = (overrides: Partial<InvoicePrint> = {}): InvoicePrint => ({
  id: 'i1',
  name: 'INV/2026/00001',
  document_type: 'INV',
  state: 'posted',
  payment_state: 'not_paid',
  customer_id: 'k1',
  customer_name: 'Abebe Bikila',
  invoice_date: '2026-12-11',
  due_date: '2026-12-21',
  origin: null,
  source_model: null,
  source_id: null,
  currency: 'ETB',
  exchange_rate: '1',
  amount_untaxed: '1000',
  amount_tax: '150',
  amount_total: '1150',
  amount_due: '1150',
  amount_residual: '1150',
  eims_status: 'ready',
  irn: null,
  totals_stale: false,
  salesperson_name: null,
  days_overdue: 0,
  transaction_type: 'B2C',
  customer_tin: null,
  customer_vat_number: null,
  customer_region_code: null,
  customer_city: null,
  customer_phone: null,
  customer_email: null,
  payment_terms_days: 10,
  payment_mode: 'CASH',
  payment_term: 'IMMIDIATE',
  customer_reference: null,
  contract_number: null,
  reason: null,
  reversed_invoice_id: null,
  reversed_invoice_name: null,
  notes: null,
  terms: null,
  amount_total_lines: '1000',
  amount_discount: '0',
  amount_excise: '0',
  amount_vat_withheld: '0',
  amount_income_withholding: '0',
  amount_paid: '0',
  amount_credited: '0',
  posted_at: '2026-12-11T10:00:00Z',
  cancel_reason: null,
  related_irn: null,
  eims_ack_date: null,
  eims_error_code: null,
  eims_error_message: null,
  eims_signed_qr: null,
  eims_document_number: null,
  invoice_counter: null,
  eims_cancel_reason_code: null,
  eims_cancel_remark: null,
  customer_sub_tin: null,
  customer_zone: null,
  customer_subcity: null,
  customer_wereda: null,
  customer_kebele: null,
  customer_house_number: null,
  cashier_name: null,
  eims_system_number: null,
  state_label: 'Posted',
  document_label: 'Invoice',
  payment_state_label: 'Not paid',
  lines: [
    {
      id: 'l1',
      display_type: null,
      product_id: 'p1',
      name: 'Teff',
      quantity: 10,
      unit_price: 100,
      discount_percent: 0,
      tax_code: 'VAT15',
      unit_code: 'KGM',
      nature_of_supply: 'goods',
      excise_amount: '0',
      discount_amount: '0',
      pre_tax_value: '1000',
      line_total: '1000',
    },
  ],
  payments: [],
  credit_notes: [],
  company_id: 'c1',
  branch_id: null,
  seller: {
    legal_name: 'Humanitas Trading PLC',
    trade_name: null,
    tin: '0011223344',
    sub_tin: null,
    vat_number: '123456',
    vat_registered_on: null,
    region: '13',
    city: 'Addis Ababa',
    zone: null,
    subcity: 'Bole',
    wereda: null,
    kebele: null,
    house_number: null,
    phone: null,
    email: null,
    system_number: 'SYS-1',
    einvoicing: true,
    logo_url: null,
  },
  settings: { payment_instructions: null },
  ...overrides,
});

describe('MorInvoice print compliance', () => {
  it('prints unregistered notice and NO QR code when a posted invoice has no IRN', () => {
    const html = renderToStaticMarkup(<MorInvoice data={basePrint({ irn: null, eims_status: 'ready' })} />);
    expect(html).toContain('Not registered with MoR – not a valid tax invoice');
    expect(html).not.toContain('<svg');
  });

  it('prints IRN and QR code when registered with MoR', () => {
    const html = renderToStaticMarkup(<MorInvoice data={basePrint({ irn: 'IRN-999', eims_status: 'registered', eims_signed_qr: 'QR-PAYLOAD' })} />);
    expect(html).toContain('IRN-999');
    expect(html).toContain('<svg');
    expect(html).not.toContain('not a valid tax invoice');
  });
});

describe('MorThermalInvoice (80/58 mm roll)', () => {
  it('prints the MoR content on a roll: seller TIN, document number, both dates, IRN with QR, totals in words', () => {
    const html = renderToStaticMarkup(<MorThermalInvoice data={basePrint({ irn: 'IRN-999', eims_status: 'registered', eims_signed_qr: 'QR-PAYLOAD' })} width="80mm" />);
    expect(html).toContain('Humanitas Trading PLC');
    expect(html).toContain('TIN: 0011223344');
    expect(html).toContain('IRN-999');
    expect(html).toContain('<svg');
    expect(html).toContain('ዓ/ም');
    expect(html).toContain('VAT 15%');
    expect(html).toContain('size: 80mm auto');
    expect(html).not.toContain('not a valid tax invoice');
  });

  it('warns when not registered, and fits a 58 mm roll', () => {
    const html = renderToStaticMarkup(<MorThermalInvoice data={basePrint({ irn: null })} width="58mm" />);
    expect(html).toContain('Not registered with MoR – not a valid tax invoice');
    expect(html).not.toContain('<svg');
    expect(html).toContain('size: 58mm auto');
    expect(html).toContain('width: 48mm');
  });

  it('shows the buyer TIN only for B2B sales', () => {
    expect(renderToStaticMarkup(<MorThermalInvoice data={basePrint({ transaction_type: 'B2B', customer_tin: '0000000001' })} width="80mm" />)).toContain('0000000001');
    expect(renderToStaticMarkup(<MorThermalInvoice data={basePrint({ transaction_type: 'B2C', customer_tin: '0000000001' })} width="80mm" />)).not.toContain('0000000001');
  });
});
