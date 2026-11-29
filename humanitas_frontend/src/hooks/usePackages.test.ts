import { describe, expect, it } from 'vitest';
import { historyText, packLines, packageLine } from './usePackages';

describe('package helpers', () => {
  it('describes a package in one line', () => {
    expect(packageLine({ package_type: 'pallet', location_code: 'WH/A1', product_count: 2, quantity: 7 })).toBe('Pallet · WH/A1 · 2 products · 7 units');
    expect(packageLine({ package_type: 'box', location_code: null, product_count: 0, quantity: 0 })).toBe('Box · Empty');
  });

  it('sends only filled pack lines', () => {
    expect(packLines([
      { product_id: 'p1', lot_id: null, quantity: '4' },
      { product_id: null, lot_id: null, quantity: '2' },
      { product_id: 'p2', lot_id: 'l1', quantity: '0' },
      { product_id: 'p3', lot_id: 'l3', quantity: '1.5' },
    ])).toEqual([{ product_id: 'p1', quantity: 4 }, { product_id: 'p3', lot_id: 'l3', quantity: 1.5 }]);
  });

  it('says what each history line did', () => {
    const base = { id: 'h', done_at: null, quantity: '1', reason: null, product_name: 'Teff', transfer_name: null };
    expect(historyText({ ...base, source: 'package', from_location_code: 'A', to_location_code: 'A', into_package: true })).toBe('Packed');
    expect(historyText({ ...base, source: 'package', from_location_code: 'A', to_location_code: 'A', into_package: false })).toBe('Unpacked');
    expect(historyText({ ...base, source: 'package', from_location_code: 'A', to_location_code: 'B', into_package: true })).toBe('Moved A → B');
    expect(historyText({ ...base, source: 'transfer', from_location_code: null, to_location_code: 'IN', into_package: true, transfer_name: 'WH/IN/1' })).toBe('WH/IN/1: Outside → IN');
  });
});
