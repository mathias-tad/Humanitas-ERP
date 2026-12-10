import { describe, expect, it } from 'vitest';
import { buildLeaderboardQuery, commissionPeriodCsvUrl } from './useSalesCommissions';

describe('useSalesCommissions helpers', () => {
  it('builds leaderboard query strings cleanly', () => {
    expect(buildLeaderboardQuery('2026-12', 'monthly', 'b-1')).toBe('period_key=2026-12&period_type=monthly&branch_id=b-1');
    expect(buildLeaderboardQuery('2026-Q4', 'quarterly')).toBe('period_key=2026-Q4&period_type=quarterly');
  });

  it('builds CSV export URL for a period', () => {
    expect(commissionPeriodCsvUrl('p-1')).toContain('/sales/commissions/periods/p-1/export.csv');
  });
});
