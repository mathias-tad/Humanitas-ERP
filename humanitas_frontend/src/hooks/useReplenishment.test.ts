import { describe, expect, it } from 'vitest';
import { coverLabel, routeLabel, ruleLabel, suggestionDiffers } from './useReplenishment';

describe('replenishment helpers', () => {
  it('labels days of cover', () => {
    expect(coverLabel(null)).toBe('—');
    expect(coverLabel(0)).toBe('runs out today');
    expect(coverLabel(1)).toBe('1 day');
    expect(coverLabel(15)).toBe('15 days');
  });

  it('says where a rule orders from', () => {
    expect(routeLabel({ route: 'buy', vendor_name: 'Abebe Farms', source_warehouse_name: null })).toBe('Buy · Abebe Farms');
    expect(routeLabel({ route: 'buy', vendor_name: null, source_warehouse_name: null })).toBe('Buy');
    expect(routeLabel({ route: 'resupply', vendor_name: null, source_warehouse_name: 'Central' })).toBe('From Central');
  });

  it('offers the suggested min/max only when it differs', () => {
    expect(suggestionDiffers({ min_qty: 10, max_qty: 24, suggested: { min_qty: 10, max_qty: 24 } })).toBe(false);
    expect(suggestionDiffers({ min_qty: 5, max_qty: 24, suggested: { min_qty: 10, max_qty: 24 } })).toBe(true);
    expect(suggestionDiffers({ min_qty: 5, max_qty: 24, suggested: null })).toBe(false);
  });

  it('shows the rule', () => {
    expect(ruleLabel({ min_qty: 10, max_qty: 50, multiple_qty: 0 })).toBe('min 10 · max 50');
    expect(ruleLabel({ min_qty: 10, max_qty: 50, multiple_qty: 12 })).toBe('min 10 · max 50 · by 12');
  });
});
