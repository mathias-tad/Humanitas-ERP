import { describe, expect, it } from 'vitest';
import { readyLines, shortAtSupplier } from './useStockRequests';

describe('stock request helpers', () => {
  it('sends only lines with a product and a quantity above zero', () => {
    expect(readyLines([
      { product_id: 'p1', quantity: '4', notes: ' red ' },
      { product_id: '', quantity: '2' },
      { product_id: 'p2', quantity: '0' },
      { product_id: 'p3', quantity: 1.5 },
    ])).toEqual([{ product_id: 'p1', quantity: 4, notes: 'red' }, { product_id: 'p3', quantity: 1.5 }]);
  });

  it('says how much the supplying warehouse is short of a line', () => {
    expect(shortAtSupplier({ quantity: 10, on_hand_supplying: 30 })).toBe(0);
    expect(shortAtSupplier({ quantity: 10, on_hand_supplying: 4 })).toBe(6);
    expect(shortAtSupplier({ quantity: 10, on_hand_supplying: null })).toBe(0);
  });
});
