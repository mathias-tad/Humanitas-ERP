import { describe, expect, it } from 'vitest';
import { denominationCountsToArray, denominationTotal } from './posDenominations';

const denoms = [
  { id: '1', label: '200', value: '200.00' },
  { id: '2', label: '0.50', value: '0.50' },
] as never[];

describe('POS denominations', () => {
  it('totals the counted notes and coins', () => {
    expect(denominationTotal({ '200': 3, '0.50': 5 }, denoms)).toBe(602.5);
    expect(denominationTotal({}, denoms)).toBe(0);
  });
  it('keeps only counted rows for the API', () => {
    expect(denominationCountsToArray({ '200': 2, '0.50': 0 }, denoms)).toEqual([{ label: '200', value: 200, count: 2 }]);
  });
});
