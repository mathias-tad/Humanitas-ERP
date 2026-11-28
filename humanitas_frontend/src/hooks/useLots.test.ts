import { describe, expect, it } from 'vitest';
import { expiryLabel, lineNeedsLots, parseLotLines } from './useLots';

describe('lot helpers', () => {
  it('says when a lot expires', () => {
    expect(expiryLabel(null)).toBe('');
    expect(expiryLabel(0)).toBe('expires today');
    expect(expiryLabel(1)).toBe('expires tomorrow');
    expect(expiryLabel(12)).toBe('in 12 days');
    expect(expiryLabel(-1)).toBe('expired yesterday');
    expect(expiryLabel(-5)).toBe('expired 5 days ago');
  });

  it('reads pasted serial numbers as one item each', () => {
    expect(parseLotLines('SN1\nSN2\n\nSN3', 'serial', 3)).toEqual({
      parts: [{ lot_name: 'SN1', quantity: 1 }, { lot_name: 'SN2', quantity: 1 }, { lot_name: 'SN3', quantity: 1 }], error: null,
    });
    expect(parseLotLines('SN1, 2', 'serial', 3).error).toMatch(/one item/);
    expect(parseLotLines('SN1\nSN1', 'serial', 3).error).toMatch(/twice/);
    expect(parseLotLines('A\nB\nC\nD', 'serial', 3).error).toMatch(/more than/);
  });

  it('reads lots with quantities, one of them taking the rest of the line', () => {
    expect(parseLotLines('B-1, 4\nB-2', 'lot', 10)).toEqual({ parts: [{ lot_name: 'B-1', quantity: 4 }, { lot_name: 'B-2', quantity: 6 }], error: null });
    expect(parseLotLines('B-1\tB', 'lot', 10).error).toMatch(/number above zero/);
    expect(parseLotLines('B-1\nB-2', 'lot', 10).error).toMatch(/only one may take the rest/);
    expect(parseLotLines('B-1, 12', 'lot', 10).error).toMatch(/more than the line/);
  });

  it('knows which transfer lines still need their numbers', () => {
    expect(lineNeedsLots({ tracking: 'lot', lot_id: null })).toBe(true);
    expect(lineNeedsLots({ tracking: 'serial', lot_id: 'x' })).toBe(false);
    expect(lineNeedsLots({ tracking: 'none' })).toBe(false);
    expect(lineNeedsLots({})).toBe(false);
  });
});
