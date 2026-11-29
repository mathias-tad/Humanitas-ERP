import { describe, expect, it } from 'vitest';
import { deliveredText, isQuotation, money, orderActions, toLineInputs } from './useSales';

describe('sales helpers', () => {
  it('shows money with two decimals', () => {
    expect(money('1234.5')).toBe('1,234.50');
    expect(money(117300, 'ETB')).toBe('117,300.00 ETB');
    expect(money(null)).toBe('0.00');
  });

  it('sends only real lines and leaves untouched prices to the price list', () => {
    expect(toLineInputs([
      { product_id: 'p1', quantity: '2', unit_price: '100', discount_percent: '' },
      { product_id: 'p2', quantity: '1', unit_price: '80', price_typed: true, discount_percent: '5' },
      { id: 'l3', product_id: 'p3', quantity: 1, unit_price: '50', price_source: 'manual', discount_percent: 0 },
      { product_id: null, quantity: '1' },
      { product_id: 'p4', quantity: '0' },
      { display_type: 'section', name: ' Extras ' },
      { display_type: 'note', name: '' },
    ])).toEqual([
      { product_id: 'p1', quantity: 2, discount_percent: 0 },
      { product_id: 'p2', quantity: 1, unit_price: 80, discount_percent: 5 },
      { id: 'l3', product_id: 'p3', quantity: 1, unit_price: 50, discount_percent: 0 },
      { display_type: 'section', name: 'Extras' },
    ]);
  });

  it('offers the buttons the state and permissions allow', () => {
    const all = () => true;
    expect(orderActions('draft', all)).toEqual(['send', 'confirm', 'cancel', 'duplicate']);
    expect(orderActions('sent', all)).toEqual(['resend', 'confirm', 'cancel', 'duplicate']);
    expect(orderActions('sale', all)).toEqual(['lock', 'cancel', 'duplicate']);
    expect(orderActions('done', all)).toEqual(['unlock', 'duplicate']);
    expect(orderActions('cancel', all)).toEqual(['draft', 'duplicate']);
    expect(orderActions('draft', (p) => p === 'view_sales_orders')).toEqual([]);
    expect(isQuotation('sent')).toBe(true);
    expect(isQuotation('sale')).toBe(false);
  });

  it('says how much of a line is delivered', () => {
    expect(deliveredText({ quantity: '10', qty_delivered: '4' })).toBe('4 of 10 delivered');
    expect(deliveredText({ quantity: 2, qty_delivered: 2 })).toBe('2 delivered');
  });
});
