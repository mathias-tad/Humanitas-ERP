import { describe, expect, it } from 'vitest';
import { scrapFormProblem, share } from './useScrap';

describe('scrap helpers', () => {
  const ok = { product_id: 'p', location_id: 'l', quantity: '2', reason: 'damaged', tracked: false, available: 5 };

  it('says what the scrap form still needs', () => {
    expect(scrapFormProblem(ok)).toBeNull();
    expect(scrapFormProblem({ ...ok, product_id: '' })).toMatch(/product/);
    expect(scrapFormProblem({ ...ok, location_id: '' })).toMatch(/location/);
    expect(scrapFormProblem({ ...ok, tracked: true })).toMatch(/lot or serial/);
    expect(scrapFormProblem({ ...ok, quantity: '0' })).toMatch(/how many/);
    expect(scrapFormProblem({ ...ok, quantity: '9' })).toMatch(/Only 5/);
    expect(scrapFormProblem({ ...ok, reason: 'other' })).toMatch(/note/);
    expect(scrapFormProblem({ ...ok, reason: 'other', notes: 'Fell off the truck' })).toBeNull();
  });

  it('works out a share of the value', () => {
    expect(share(30, 120)).toBe(25);
    expect(share(undefined, 120)).toBe(0);
    expect(share(30, 0)).toBe(0);
  });
});
