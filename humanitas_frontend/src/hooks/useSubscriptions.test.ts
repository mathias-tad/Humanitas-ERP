import { describe, expect, it } from 'vitest';
import {
  BILLING_MODE_LABELS, BILLING_MODES, RECURRENCE_LABELS, RECURRENCE_UNITS, STATE_LABELS, SUBSCRIPTION_STATES,
  recurrenceLabel,
} from './useSubscriptions';

describe('useSubscriptions helpers', () => {
  it('has labels for every state', () => {
    for (const s of SUBSCRIPTION_STATES) expect(STATE_LABELS[s]).toBeTruthy();
  });

  it('has labels for every recurrence unit', () => {
    for (const u of RECURRENCE_UNITS) expect(RECURRENCE_LABELS[u]).toBeTruthy();
  });

  it('has labels for every billing mode', () => {
    for (const m of BILLING_MODES) expect(BILLING_MODE_LABELS[m]).toBeTruthy();
  });

  describe('recurrenceLabel', () => {
    it('returns the label when interval is 1', () => {
      expect(recurrenceLabel('month', 1)).toBe('Monthly');
      expect(recurrenceLabel('week', 1)).toBe('Weekly');
      expect(recurrenceLabel('year', 1)).toBe('Annual');
    });

    it('returns "Every N units" when interval > 1', () => {
      expect(recurrenceLabel('month', 3)).toBe('Every 3 months');
      expect(recurrenceLabel('week', 2)).toBe('Every 2 weeks');
    });

    it('handles semi_annual with plural', () => {
      expect(recurrenceLabel('semi_annual', 2)).toBe('Every 2 half-years');
    });
  });
});
