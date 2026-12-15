import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { billableQty, billingStatus, matchDifferences, toBill } from './purchase-invoicing.rules';
import { registerPurchaseInvoicingHooks } from './purchase-invoicing.hooks';
import { PurchaseInvoicingService } from './purchase-invoicing.service';

const goods = { id: 'l1', name: 'Cement', product_type: 'storable', quantity: 100, qty_received: 60, qty_billed: 0, unit_price: 850, discount_percent: 0, billed_elsewhere: 0 };
const service = { id: 'l2', name: 'Transport', product_type: 'service', quantity: 1, qty_received: 0, qty_billed: 0, unit_price: 5000, discount_percent: 10, billed_elsewhere: 0 };

describe('Purchasing <-> Invoicing bridge', () => {
  it('bills goods as received (services as ordered), or as ordered when the order has no receipts', () => {
    expect(billableQty(goods, 'received')).toBe(60);
    expect(billableQty(goods, 'ordered')).toBe(100);
    expect(billableQty(service, 'received')).toBe(1);
    expect(toBill({ ...goods, qty_billed: 50 }, 'received')).toBe(10);
    expect(toBill({ ...goods, qty_billed: 70 }, 'received')).toBe(0);
  });

  it('tells nothing to bill, waiting bills and fully billed', () => {
    expect(billingStatus('draft', [goods], 'received')).toBe('nothing');
    expect(billingStatus('purchase', [{ ...goods, qty_received: 0 }], 'received')).toBe('nothing');
    expect(billingStatus('purchase', [goods, service], 'received')).toBe('to_bill');
    expect(billingStatus('done', [{ ...goods, qty_billed: 100 }, { ...service, qty_billed: 1 }], 'received')).toBe('billed');
  });

  it('matches a bill with its order and receipts: price after discount, quantity against what arrived and other bills', () => {
    const ok = matchDifferences([
      { name: 'Cement', source_line_id: 'l1', quantity: 60, unit_price: 850, discount_percent: 0 },
      { name: 'Transport', source_line_id: 'l2', quantity: 1, unit_price: 4500, discount_percent: 0 },
    ], [goods, service], 'received', 'P00012');
    expect(ok).toEqual([]);
    const diffs = matchDifferences([
      { name: 'Cement', source_line_id: 'l1', quantity: 40, unit_price: 900, discount_percent: 0 },
      { name: 'Delivery fee', source_line_id: null, quantity: 1, unit_price: 300, discount_percent: 0 },
    ], [{ ...goods, billed_elsewhere: 30 }, service], 'received', 'P00012');
    expect(diffs).toEqual([
      'Cement: price 900.00 on the bill, 850.00 on the order (+5.9%)',
      'Delivery fee is not on P00012',
      'Cement: 70 billed (with other bills), only 60 received',
    ]);
  });

  it('answers the bill and order hooks', () => {
    const hooks = new ModuleHooksService();
    registerPurchaseInvoicingHooks(hooks, {} as PurchaseInvoicingService);
    expect(hooks.handlers('vendor_bill.changed')).toEqual(['purchase_invoicing']);
    expect(hooks.handlers('vendor_bill.post')).toEqual(['purchase_invoicing']);
    expect(hooks.handlers('purchase.cancel')).toEqual(['purchase_invoicing']);
    expect(hooks.handlers('purchase.cancelled')).toEqual(['purchase_invoicing']);
  });

  it('lets a bill typed by hand through, and fills the differences of one made from an order', async () => {
    const conn = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM purchase_orders WHERE id')) return [{ name: 'P00012' }];
        if (sql.includes('purchase_order_receipts')) return [{ n: 1 }];
        if (sql.includes('FROM purchase_order_lines l')) return [goods];
        return [];
      }),
      transaction: jest.fn(),
    };
    const bridge = new PurchaseInvoicingService({} as any, {} as any, {} as any, {} as any);
    const lines = [{ name: 'Cement', source_line_id: 'l1', quantity: 80, unit_price: 850, discount_percent: 0 }];
    const manual = { conn, billId: 'b1', sourceModel: null, sourceId: null, acceptDifferences: false, differences: [] as string[], lines };
    expect(await bridge.matchRefusal(manual as any)).toBeNull();
    const fromOrder = { ...manual, sourceModel: 'purchase_order', sourceId: 'po1', differences: [] as string[] };
    expect(await bridge.matchRefusal(fromOrder as any)).toMatch(/Cement: 80 billed, only 60 received.*Post it anyway/);
    const accepted = { ...fromOrder, acceptDifferences: true, differences: [] as string[] };
    expect(await bridge.matchRefusal(accepted as any)).toBeNull();
    expect(accepted.differences).toEqual(['Cement: 80 billed, only 60 received']);
  });
});
