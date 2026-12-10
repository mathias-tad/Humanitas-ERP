import { describe, expect, it } from 'vitest';
import { INVOICE_ON_DELIVERY_LABELS, deliveredText, isQuotation, money, orderActions, orderDocumentTitle, orderProgress, taxTotalsByCode, toLineInputs } from './useSales';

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

  it('picks the printed document title from the order state and cancelled state', () => {
    expect(orderDocumentTitle('draft')).toEqual({ am: 'ዋጋ ማቅረቢያ', en: 'Quotation', label: 'ዋጋ ማቅረቢያ / Quotation', cancelled: false });
    expect(orderDocumentTitle('sent')).toEqual({ am: 'ዋጋ ማቅረቢያ', en: 'Quotation', label: 'ዋጋ ማቅረቢያ / Quotation', cancelled: false });
    expect(orderDocumentTitle('sale')).toEqual({ am: 'የሽያጭ ትዕዛዝ', en: 'Sales Order', label: 'የሽያጭ ትዕዛዝ / Sales Order', cancelled: false });
    expect(orderDocumentTitle('done')).toEqual({ am: 'የሽያጭ ትዕዛዝ', en: 'Sales Order', label: 'የሽያጭ ትዕዛዝ / Sales Order', cancelled: false });
    expect(orderDocumentTitle('cancel', null).cancelled).toBe(true);
    expect(orderDocumentTitle('cancel', '2026-12-06T10:00:00Z')).toEqual({ am: 'የሽያጭ ትዕዛዝ', en: 'Sales Order', label: 'የሽያጭ ትዕዛዝ / Sales Order', cancelled: true });
  });

  it('groups tax totals per tax code and skips section/note lines', () => {
    expect(taxTotalsByCode([
      { display_type: 'section', tax_code: 'VAT15', tax_amount: '99' },
      { display_type: null, tax_code: 'VAT15', tax_amount: '15.00' },
      { display_type: null, tax_code: 'TOT2', tax_amount: '4.50' },
      { display_type: null, tax_code: 'VAT15', tax_amount: '30.00' },
      { display_type: 'note', tax_code: null, tax_amount: '0' },
    ])).toEqual([
      { code: 'VAT15', amount: 45 },
      { code: 'TOT2', amount: 4.5 },
    ]);
  });
});

describe('orderProgress', () => {
  it('walks a goods order from quotation to paid', () => {
    expect(orderProgress({ state: 'draft', delivery_status: 'nothing' }).current).toBe('quotation');
    const picking = orderProgress({ state: 'sale', delivery_status: 'nothing' }, [{ state: 'in_progress', step: null, transfer_type: 'delivery' }]);
    expect(picking.steps).toEqual(['quotation', 'order', 'picking', 'shipped', 'invoiced', 'paid']);
    expect(picking.current).toBe('picking');
    const packed = orderProgress({ state: 'sale', delivery_status: 'nothing' }, [
      { state: 'done', step: 'pick', transfer_type: 'delivery' }, { state: 'done', step: 'pack', transfer_type: 'delivery' }, { state: 'waiting', step: 'ship', transfer_type: 'delivery' },
    ]);
    expect(packed.steps).toContain('packed');
    expect(packed.current).toBe('packed');
    expect(orderProgress({ state: 'sale', delivery_status: 'full', invoice_status: 'to_invoice' }, []).current).toBe('shipped');
    expect(orderProgress({ state: 'sale', delivery_status: 'full', invoice_status: 'invoiced' }, [], { amount_due: 50, invoices: [{}] }).current).toBe('invoiced');
    expect(orderProgress({ state: 'done', delivery_status: 'full', invoice_status: 'invoiced' }, [], { amount_due: 0, invoices: [{}] }).current).toBe('paid');
  });

  it('leaves out the shipping steps for services and shows nothing reached when cancelled', () => {
    const services = orderProgress({ state: 'sale', delivery_status: 'none', invoice_status: 'invoiced' }, null, { amount_due: 0, invoices: [{}] });
    expect(services.steps).toEqual(['quotation', 'order', 'invoiced', 'paid']);
    expect(services.current).toBe('paid');
    expect(orderProgress({ state: 'cancel', delivery_status: 'nothing' }).current).toBeNull();
  });
});

describe('invoice on shipment', () => {
  it('offers off, draft and post', () => {
    expect(Object.keys(INVOICE_ON_DELIVERY_LABELS)).toEqual(['off', 'draft', 'post']);
  });
});
