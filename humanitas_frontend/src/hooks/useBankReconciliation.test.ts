import { describe, expect, it } from 'vitest';
import { remainderCents, toCents } from './useBankReconciliation';

describe('bank reconciliation helpers', () => {
  it('works in cents so sums never drift', () => {
    expect(toCents('0.1') + toCents('0.2')).toBe(30);
    expect(toCents('-25.00')).toBe(-2500);
    expect(toCents(null)).toBe(0);
  });

  it('tells what the chosen payments leave of a bank line', () => {
    expect(remainderCents('11500.00', [{ amount: '11500.00' }])).toBe(0);
    expect(remainderCents('-1025.00', [{ amount: '-1000.00' }])).toBe(-2500);
    expect(remainderCents('500', [{ amount: '250' }, { amount: 250 }])).toBe(0);
    expect(remainderCents('500', [])).toBe(50000);
  });
});
