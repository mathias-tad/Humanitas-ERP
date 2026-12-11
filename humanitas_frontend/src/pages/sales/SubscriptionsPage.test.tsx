import { describe, expect, it } from 'vitest';
import { SUBSCRIPTION_STATES, STATE_LABELS, RECURRENCE_UNITS, RECURRENCE_LABELS, BILLING_MODES, BILLING_MODE_LABELS, recurrenceLabel } from '@/hooks/useSubscriptions';

describe('Subscription types', () => {
  it('STATE_LABELS covers every subscription state', () => {
    for (const s of SUBSCRIPTION_STATES) {
      expect(STATE_LABELS[s]).toBeTruthy();
    }
  });

  it('RECURRENCE_LABELS covers every recurrence unit', () => {
    for (const u of RECURRENCE_UNITS) {
      expect(RECURRENCE_LABELS[u]).toBeTruthy();
    }
  });

  it('BILLING_MODE_LABELS covers every billing mode', () => {
    for (const m of BILLING_MODES) {
      expect(BILLING_MODE_LABELS[m]).toBeTruthy();
    }
  });
});

describe('recurrenceLabel', () => {
  it('returns the singular label for interval 1', () => {
    expect(recurrenceLabel('month', 1)).toBe('Monthly');
    expect(recurrenceLabel('year', 1)).toBe('Annual');
    expect(recurrenceLabel('week', 1)).toBe('Weekly');
  });

  it('returns "Every N units" for interval > 1', () => {
    expect(recurrenceLabel('month', 3)).toBe('Every 3 months');
    expect(recurrenceLabel('week', 2)).toBe('Every 2 weeks');
    expect(recurrenceLabel('semi_annual', 2)).toBe('Every 2 half-years');
  });
});
