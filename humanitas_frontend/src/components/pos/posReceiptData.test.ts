import { describe, expect, it } from 'vitest';
import type { PosOrder } from '@/hooks/usePOS';
import { receiptDataFromOrder } from './posReceiptData';

const order = {
  id: 'o1', name: 'POS/0001', date_order: '2027-01-02T10:00:00Z', transaction_type: 'B2C',
  amount_total: '230.00', amount_tax: '30.00', amount_return: '20.00',
  irn: 'IRN-1', qr_code: 'QR',
  lines: [
    { product_id: 'p1', product_name: 'Coffee', quantity: '2', unit_price: '100', discount_percent: '0', excise_amount: '0' },
  ],
  payments: [
    { payment_method_id: 'm1', payment_method_name: 'Cash', amount: '250', is_change: false },
    { payment_method_id: 'm1', payment_method_name: 'Cash', amount: '-20', is_change: true },
  ],
} as unknown as PosOrder;

describe('receipt of a saved POS sale', () => {
  it('carries the MoR IRN and QR, the lines, payments and change', () => {
    const r = receiptDataFromOrder(order, { company_name: 'Shop', tax_id: '0000000001' }, null);
    expect(r).toMatchObject({ orderName: 'POS/0001', irn: 'IRN-1', qrCode: 'QR', total: 230, vat: 30, change: 20, copy: false, paperSize: '80mm' });
    expect(r.lines).toEqual([{ product_name: 'Coffee', quantity: 2, unit_price: 100, subtotal: 200 }]);
    expect(r.payments).toEqual([{ method: 'Cash', amount: 250 }]);
  });

  it('marks reprints as a copy', () => {
    expect(receiptDataFromOrder(order, undefined, null, true).copy).toBe(true);
  });
});
