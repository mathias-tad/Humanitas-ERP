import { describe, expect, it } from 'vitest';
import { comparisonNote, isOpenRequest, overBest } from './purchaseAlternatives';
import type { PurchaseComparison } from '@/hooks/usePurchasing';

const cell = (orderId: string, net: number) => ({ orderId, quantity: 10, unitPrice: net, netUnitPrice: net, subtotal: net * 10, datePlanned: null, best: false });
const c: PurchaseComparison = {
  orders: [
    { orderId: 'a', name: 'P1', vendorName: 'A', state: 'sent', currency: 'ETB', amountUntaxed: 2000, amountTotal: 2300, datePlanned: '2026-12-20', productsOffered: 2, complete: true },
    { orderId: 'b', name: 'P2', vendorName: 'B', state: 'draft', currency: 'ETB', amountUntaxed: 800, amountTotal: 920, datePlanned: '2026-12-18', productsOffered: 1, complete: false },
  ],
  rows: [{ key: 'p:x', productId: 'x', name: 'X', cells: { a: cell('a', 100), b: cell('b', 80) } }, { key: 'p:y', productId: 'y', name: 'Y', cells: { a: cell('a', 100), b: null } }],
  cheapestOrderId: 'a', earliestOrderId: 'b',
};

describe('purchase alternatives', () => {
  it('notes the cheapest, the earliest and incomplete offers', () => {
    expect(comparisonNote(c, 'a')).toBe('Cheapest');
    expect(comparisonNote(c, 'b')).toBe('1 of 2 products · Earliest');
  });
  it('says how far above the best price an offer is', () => {
    expect(overBest(c, 'p:x', 'a')).toBe(25);
    expect(overBest(c, 'p:x', 'b')).toBe(0);
    expect(overBest(c, 'p:y', 'b')).toBeNull();
    expect(isOpenRequest('to_approve')).toBe(true);
    expect(isOpenRequest('purchase')).toBe(false);
  });
});
