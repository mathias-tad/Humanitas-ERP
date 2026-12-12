import { describe, expect, it } from 'vitest';
import { buildReturnsQuery, returnsCsvUrl } from './useSalesReturns';

describe('useSalesReturns helpers', () => {
  it('builds query strings for state, customer, reason, and order filters', () => {
    expect(buildReturnsQuery({ state: 'approved', reason: 'damaged', sale_order_id: 'so-1' })).toBe(
      'state=approved&reason=damaged&sale_order_id=so-1',
    );
  });

  it('builds CSV export URL', () => {
    expect(returnsCsvUrl({ state: 'done' })).toContain('/sales/returns/export.csv?state=done');
  });
});
