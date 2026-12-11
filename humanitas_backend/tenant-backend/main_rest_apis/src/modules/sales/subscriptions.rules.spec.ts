import {
  advanceDate, billingPeriod, daysBetween, renewalEnd, retreatDate, formatSubNumber, isDueForInvoicing, nextInvoiceDate, periodKey, prorationFactor,
  shouldRenew, subscriptionArr, subscriptionMrr, transitionProblem,
} from './subscriptions.rules';

describe('Subscription rules', () => {
  describe('advanceDate', () => {
    it('advances by one month', () => {
      expect(advanceDate('2026-01-15', 'month', 1)).toBe('2026-02-15');
      expect(advanceDate('2026-11-30', 'month', 1)).toBe('2026-12-30');
    });

    it('handles end-of-month: Jan 31 + 1 month = Feb 28', () => {
      expect(advanceDate('2026-01-31', 'month', 1)).toBe('2026-02-28');
    });

    it('handles leap year: Jan 31 + 1 month in 2028 = Feb 29', () => {
      expect(advanceDate('2028-01-31', 'month', 1)).toBe('2028-02-29');
    });

    it('advances by quarter', () => {
      expect(advanceDate('2026-01-01', 'quarter', 1)).toBe('2026-04-01');
      expect(advanceDate('2026-11-30', 'quarter', 1)).toBe('2027-02-28');
    });

    it('advances by semi-annual', () => {
      expect(advanceDate('2026-01-01', 'semi_annual', 1)).toBe('2026-07-01');
    });

    it('advances by year', () => {
      expect(advanceDate('2026-03-15', 'year', 1)).toBe('2027-03-15');
    });

    it('advances by week', () => {
      expect(advanceDate('2026-01-01', 'week', 1)).toBe('2026-01-08');
      expect(advanceDate('2026-01-01', 'week', 2)).toBe('2026-01-15');
    });

    it('advances by every-N months', () => {
      expect(advanceDate('2026-01-01', 'month', 3)).toBe('2026-04-01');
      expect(advanceDate('2026-01-01', 'month', 6)).toBe('2026-07-01');
    });
  });

  describe('prorationFactor', () => {
    it('returns 1 for a full period', () => {
      expect(prorationFactor('2026-01-01', '2026-02-01', '2026-01-01', '2026-02-01')).toBe(1);
    });

    it('prorates a half-month period', () => {
      const f = prorationFactor('2026-01-01', '2026-02-01', '2026-01-16', '2026-02-01');
      expect(f).toBeGreaterThan(0.48);
      expect(f).toBeLessThan(0.55);
    });

    it('returns 0 when partial is empty', () => {
      expect(prorationFactor('2026-01-01', '2026-02-01', '2026-02-02', '2026-02-05')).toBe(0);
    });

    it('returns 1 when full period is zero days', () => {
      expect(prorationFactor('2026-01-01', '2026-01-01', '2026-01-01', '2026-01-01')).toBe(1);
    });
  });

  describe('subscriptionMrr', () => {
    const lines = [{ quantity: 2, unit_price: 100 }, { quantity: 1, unit_price: 50 }];

    it('monthly = line total', () => {
      expect(subscriptionMrr(lines, 'month', 1)).toBe(250);
    });

    it('quarterly = line total / 3', () => {
      expect(subscriptionMrr(lines, 'quarter', 1)).toBeCloseTo(83.33, 1);
    });

    it('annual = line total / 12', () => {
      expect(subscriptionMrr(lines, 'year', 1)).toBeCloseTo(20.83, 1);
    });

    it('weekly uses 30.44/7 multiplier', () => {
      const mrr = subscriptionMrr(lines, 'week', 1);
      expect(mrr).toBeGreaterThan(1000);
    });

    it('every-2 months = line total / 2', () => {
      expect(subscriptionMrr(lines, 'month', 2)).toBe(125);
    });

    it('returns 0 for empty lines', () => {
      expect(subscriptionMrr([], 'month', 1)).toBe(0);
    });
  });

  describe('subscriptionArr', () => {
    it('multiplies MRR by 12', () => {
      expect(subscriptionArr(100)).toBe(1200);
      expect(subscriptionArr(83.33)).toBe(999.96);
    });
  });

  describe('formatSubNumber', () => {
    it('formats SUB/YYYY/NNNNN', () => {
      expect(formatSubNumber(2026, 1)).toBe('SUB/2026/00001');
      expect(formatSubNumber(2026, 42)).toBe('SUB/2026/00042');
      expect(formatSubNumber(2027, 100)).toBe('SUB/2027/00100');
    });
  });

  describe('transitionProblem', () => {
    it('allows valid transitions', () => {
      expect(transitionProblem('draft', 'active')).toBeNull();
      expect(transitionProblem('active', 'paused')).toBeNull();
      expect(transitionProblem('active', 'to_renew')).toBeNull();
      expect(transitionProblem('active', 'closed')).toBeNull();
      expect(transitionProblem('paused', 'active')).toBeNull();
      expect(transitionProblem('paused', 'closed')).toBeNull();
      expect(transitionProblem('to_renew', 'active')).toBeNull();
      expect(transitionProblem('to_renew', 'closed')).toBeNull();
    });

    it('rejects invalid transitions', () => {
      expect(transitionProblem('draft', 'closed')).toMatch(/cannot be closed/);
      expect(transitionProblem('closed', 'active')).toBeTruthy();
      expect(transitionProblem('active', 'active')).toMatch(/already active/);
      expect(transitionProblem('closed', 'closed')).toMatch(/already closed/);
      expect(transitionProblem('draft', 'paused')).toBeTruthy();
    });
  });

  describe('periodKey', () => {
    it('formats subscription-id/YYYY-MM-DD', () => {
      expect(periodKey('abc-123', '2026-01-01')).toBe('abc-123/2026-01-01');
    });
  });

  describe('daysBetween', () => {
    it('counts days forward', () => {
      expect(daysBetween('2026-01-01', '2026-01-31')).toBe(30);
    });

    it('returns negative for backwards', () => {
      expect(daysBetween('2026-01-31', '2026-01-01')).toBe(-30);
    });

    it('returns 0 for same day', () => {
      expect(daysBetween('2026-06-15', '2026-06-15')).toBe(0);
    });
  });

  describe('shouldRenew', () => {
    it('returns true within the renewal window', () => {
      expect(shouldRenew('2026-02-15', '2026-01-20', 30)).toBe(true);
    });

    it('returns false far from the end', () => {
      expect(shouldRenew('2026-12-31', '2026-01-01', 30)).toBe(false);
    });

    it('returns true on the end date itself', () => {
      expect(shouldRenew('2026-01-20', '2026-01-20', 30)).toBe(true);
    });

    it('returns false past the end date', () => {
      expect(shouldRenew('2026-01-19', '2026-01-20', 30)).toBe(false);
    });

    it('returns false when no end date', () => {
      expect(shouldRenew(null, '2026-01-20', 30)).toBe(false);
    });
  });

  describe('isDueForInvoicing', () => {
    it('due when next_invoice_date <= today (advance)', () => {
      expect(isDueForInvoicing('2026-01-01', '2026-01-01', 'advance')).toBe(true);
      expect(isDueForInvoicing('2026-01-01', '2026-01-02', 'advance')).toBe(true);
    });

    it('not due when next_invoice_date > today', () => {
      expect(isDueForInvoicing('2026-01-02', '2026-01-01', 'advance')).toBe(false);
    });
  });

  describe('nextInvoiceDate', () => {
    it('advances by the recurrence', () => {
      expect(nextInvoiceDate('2026-01-01', 'month', 1)).toBe('2026-02-01');
      expect(nextInvoiceDate('2026-01-01', 'quarter', 1)).toBe('2026-04-01');
    });
  });

  describe('billingPeriod', () => {
    it('in advance covers the period that starts on the due date', () => {
      expect(billingPeriod('2026-03-01', 'advance', 'month', 1)).toEqual({ periodStart: '2026-03-01', periodEnd: '2026-04-01' });
    });
    it('in arrears covers the period that ends on the due date', () => {
      expect(billingPeriod('2026-04-01', 'arrears', 'quarter', 1)).toEqual({ periodStart: '2026-01-01', periodEnd: '2026-04-01' });
      expect(retreatDate('2026-03-31', 'month', 1)).toBe('2026-02-28');
    });
  });

  describe('renewalEnd', () => {
    it('renews a monthly plan for 12 months, a yearly plan for one year, a two-year plan for two', () => {
      expect(renewalEnd('2026-12-31', 'month', 1)).toBe('2027-12-31');
      expect(renewalEnd('2026-06-30', 'year', 1)).toBe('2027-06-30');
      expect(renewalEnd('2026-06-30', 'year', 2)).toBe('2028-06-30');
      expect(renewalEnd('2026-01-01', 'month', 5)).toBe('2027-04-01');
    });
    it('renews a weekly plan for whole periods covering a year', () => {
      expect(renewalEnd('2026-01-01', 'week', 2)).toBe('2026-12-31');
    });
  });
});
