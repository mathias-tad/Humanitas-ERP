import { describe, expect, it } from 'vitest';
import { buildSalesReportQuery, growthTone } from './useSalesReports';

describe('useSalesReports helpers', () => {
  it('builds query strings for filters', () => {
    expect(buildSalesReportQuery({})).toBe('');
    expect(buildSalesReportQuery({ granularity: 'week', from: '2026-11-01', to: '2026-12-01', branch_id: 'b1' })).toBe(
      '?granularity=week&from=2026-11-01&to=2026-12-01&branch_id=b1',
    );
  });

  it('picks growth tone', () => {
    expect(growthTone(12.5)).toBe('positive');
    expect(growthTone(-3.1)).toBe('negative');
    expect(growthTone(0)).toBe('neutral');
  });
});
