import { describe, expect, it } from 'vitest';
import { capacityText, chainTone, flowText, routeMessage, ruleScope } from './useInventoryRoutes';

describe('inventory route helpers', () => {
  it('writes a route as a flow', () => {
    expect(flowText(['Receive', 'Quality check', 'Store'])).toBe('Receive → Quality check → Store');
  });

  it('says what a putaway rule is for and how full its target is', () => {
    expect(ruleScope({ product_name: 'Milk', sku: 'M1', category_name: null })).toBe('Milk [M1]');
    expect(ruleScope({ product_name: null, sku: null, category_name: 'Dairy' })).toBe('Category: Dairy');
    expect(ruleScope({ product_name: null, sku: null, category_name: null })).toBe('Any product');
    expect(capacityText({ held_quantity: 12, max_quantity: 40 })).toBe('12 / 40');
    expect(capacityText({ held_quantity: 3.5, max_quantity: null })).toBe('3.5');
  });

  it('explains what Start and Mark done did on a route', () => {
    expect(routeMessage({ planned: { name: 'WH/INT/00004', step: 'pick' } }, 'start')).toBe('Pick WH/INT/00004 created; this delivery waits until it is done');
    expect(routeMessage({ next: { name: 'WH/INT/00005', step: 'store' } }, 'validate')).toBe('Done. Next step: Store WH/INT/00005 is ready');
    expect(routeMessage({ next: { name: 'WH/INT/00006', step: 'arrival' } }, 'validate'))
      .toBe('Shipped: the goods are in transit until WH/INT/00006 is received at the other warehouse');
    expect(routeMessage({ next: null }, 'validate')).toBeNull();
    expect(routeMessage(undefined, 'start')).toBeNull();
  });

  it('tones the steps of a chain', () => {
    expect(['done', 'ready', 'waiting', 'cancelled', 'draft'].map(chainTone)).toEqual(['done', 'current', 'later', 'cancelled', 'current']);
  });
});
