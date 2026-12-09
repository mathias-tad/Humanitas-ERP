import { describe, expect, it } from 'vitest';
import { candidatesProblem, outcomeMessage, progressText } from './useInventoryBatches';

describe('batch helpers', () => {
  it('says what Mark done did and what it could not do', () => {
    expect(outcomeMessage({ done: ['A', 'B'], failed: [] })).toBe('2 done');
    expect(outcomeMessage({ done: ['A'], failed: [{ name: 'WH/OUT/00004', message: 'Not enough stock of Teff' }] }))
      .toBe('1 done; WH/OUT/00004 not done: Not enough stock of Teff');
    expect(progressText({ done_count: 2, transfer_count: 5 })).toBe('2 / 5 done');
  });

  it('checks the picked transfers can go in one batch', () => {
    const d = (name: string, o: Partial<{ transfer_type: 'delivery' | 'receipt'; step: string | null; from_warehouse_id: string | null; to_warehouse_id: string | null }> = {}) => ({
      name, transfer_type: 'delivery' as const, step: null, from_warehouse_id: 'w1', to_warehouse_id: null, ...o,
    });
    expect(candidatesProblem([])).toBe('Choose at least one transfer');
    expect(candidatesProblem([d('A'), d('B')])).toBeNull();
    expect(candidatesProblem([d('A'), d('B', { transfer_type: 'receipt', to_warehouse_id: 'w1' })])).toBe('B is a different kind of transfer');
    expect(candidatesProblem([d('A', { step: 'pick' }), d('B', { step: 'pack' })])).toBe('B is a different step');
    expect(candidatesProblem([d('A'), d('B', { from_warehouse_id: 'w2' })])).toBe('B is picked in another warehouse');
  });
});
