import { describe, expect, it } from 'vitest';
import {
  defaultPurchaseTax, isPurchaseConfirmed, isRfq, money, purchaseLineAmounts, purchaseProgress, purchaseTotals, receivedText, toPurchaseLineInputs,
} from './usePurchasing';

describe('purchasing helpers', () => {
  it('takes VAT from a VAT-registered vendor, else turnover tax', () => {
    expect(defaultPurchaseTax('123456', 'goods')).toBe('VAT15');
    expect(defaultPurchaseTax(null, 'goods')).toBe('TOT2');
    expect(defaultPurchaseTax('  ', 'service')).toBe('TOT10');
  });

  it('figures a line and the order the way the API does', () => {
    expect(purchaseLineAmounts(3, '100', 10, 'VAT15')).toEqual({ pre_tax_value: 270, tax_amount: 40.5, total: 310.5 });
    expect(purchaseLineAmounts(1, 50, 0, null)).toEqual({ pre_tax_value: 50, tax_amount: 0, total: 50 });
    const t = purchaseTotals([
      { display_type: null, quantity: 2, unit_price: 100, discount_percent: 0, tax_code: 'VAT15' },
      { display_type: null, quantity: 1, unit_price: 200, discount_percent: 0, tax_code: 'TOT2' },
      { display_type: 'section', quantity: 0, unit_price: 0, discount_percent: 0, tax_code: null },
      { display_type: null, quantity: 0, unit_price: 999, discount_percent: 0, tax_code: 'VAT15' },
    ]);
    expect(t).toEqual({ untaxed: 400, taxes: [{ code: 'VAT15', amount: 30 }, { code: 'TOT2', amount: 4 }], tax: 34, total: 434 });
    expect(money(t.total, 'ETB')).toBe('434.00 ETB');
  });

  it('sends only real lines and leaves untouched prices to the vendor price list', () => {
    expect(toPurchaseLineInputs([
      { product_id: 'p1', quantity: '5', unit_price: '12', discount_percent: '', tax_code: 'VAT15' },
      { id: 'l2', product_id: 'p2', quantity: 1, unit_price: '80', price_typed: true, discount_percent: '5', tax_code: null, date_planned: '2026-12-20T00:00:00Z' },
      { product_id: null, quantity: '1' },
      { product_id: 'p3', quantity: '0' },
      { display_type: 'section', name: ' Raw material ' },
      { display_type: 'note', name: ' ' },
    ])).toEqual([
      { product_id: 'p1', quantity: 5, discount_percent: 0, tax_code: 'VAT15' },
      { id: 'l2', product_id: 'p2', quantity: 1, unit_price: 80, discount_percent: 5, date_planned: '2026-12-20' },
      { display_type: 'section', name: 'Raw material' },
    ]);
  });

  it('tells requests from orders and what is received', () => {
    expect(isRfq('sent')).toBe(true);
    expect(isRfq('purchase')).toBe(false);
    expect(isPurchaseConfirmed('done')).toBe(true);
    expect(receivedText({ quantity: 10, qty_received: 3 })).toBe('3 of 10 received');
    expect(receivedText({ quantity: 4, qty_received: 4 })).toBe('4 received');
  });

  it('shows the approval step only when it applies, and Received once goods arrive', () => {
    expect(purchaseProgress('draft', 'none', false)).toEqual({ steps: ['draft', 'sent', 'purchase'], current: 'draft', done: ['draft'] });
    expect(purchaseProgress('to_approve', 'none', true).steps).toEqual(['draft', 'sent', 'to_approve', 'purchase']);
    const received = purchaseProgress('purchase', 'full', false);
    expect(received.current).toBe('received');
    expect(received.done).toEqual(['draft', 'sent', 'purchase', 'received']);
    expect(purchaseProgress('cancel', 'none', false).current).toBeNull();
  });
});
