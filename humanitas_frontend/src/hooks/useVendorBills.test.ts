import { describe, expect, it } from 'vitest';
import { billActions, billFormTotals, billLineAmounts, defaultBillTax } from './useVendorBills';

describe('vendor bill helpers', () => {
  it('prices lines and totals like the API, less the tax withheld', () => {
    expect(billLineAmounts(100, 850, 0, 'VAT15')).toEqual({ pre_tax_value: 85000, tax_amount: 12750, total: 97750 });
    expect(billFormTotals([{ quantity: 10, unit_price: 100, discount_percent: 10, tax_code: 'TOT2' }, { display_type: 'note', quantity: 0, unit_price: 0, discount_percent: 0, tax_code: null }], 18))
      .toEqual({ untaxed: 900, tax: 18, total: 918, due: 900 });
    expect(defaultBillTax('123', 'storable')).toBe('VAT15');
    expect(defaultBillTax(null, 'service')).toBe('TOT10');
  });

  it('offers the buttons the state and permissions allow', () => {
    const all = () => true;
    expect(billActions({ state: 'draft', amount_paid: 0, payment_state: 'not_paid', name: null }, all)).toEqual(['post', 'cancel', 'delete']);
    expect(billActions({ state: 'draft', amount_paid: 0, payment_state: 'not_paid', name: 'BILL/2026/00001' }, all)).toEqual(['post', 'cancel']);
    expect(billActions({ state: 'posted', amount_paid: 10, payment_state: 'partial', name: 'B' }, all)).toEqual(['pay', 'credit_note', 'debit_note']);
    // A posted vendor credit note: not paid to the vendor, no notes of its own, cancelled (not reset).
    expect(billActions({ state: 'posted', amount_paid: 0, payment_state: 'partial', name: 'BCRE/1', document_type: 'CRE' }, all)).toEqual(['cancel']);
    expect(billActions({ state: 'posted', amount_paid: 0, payment_state: 'not_paid', name: 'B' }, (p) => p !== 'reset_vendor_bills')).toEqual(['pay', 'credit_note', 'debit_note', 'cancel']);
    expect(billActions({ state: 'cancel', amount_paid: 0, payment_state: 'not_paid', name: 'B' }, all)).toEqual(['set_draft']);
  });

  it('computes due after a withholding rate is applied', () => {
    const lines = [
      { quantity: 10, unit_price: 1000, discount_percent: 0, tax_code: 'VAT15', display_type: null },
    ];
    const withholdingAmount = 300;
    const result = billFormTotals(lines, withholdingAmount);
    expect(result.untaxed).toBe(10000);
    expect(result.tax).toBe(1500);
    expect(result.total).toBe(11500);
    expect(result.due).toBe(11200);
  });

  it('computes due = 0 when withholding exceeds total', () => {
    const lines = [
      { quantity: 1, unit_price: 100, discount_percent: 0, tax_code: 'TOT2', display_type: null },
    ];
    const result = billFormTotals(lines, 999);
    expect(result.total).toBe(102);
    expect(result.due).toBe(0);
  });

  it('computes due = total when withholding is zero', () => {
    const lines = [
      { quantity: 2, unit_price: 500, discount_percent: 10, tax_code: 'VAT15', display_type: null },
    ];
    const result = billFormTotals(lines, 0);
    expect(result.due).toBe(result.total);
  });
});
