import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import {
  applyTieredRate,
  categoryAccelerator,
  validateTiers,
  computeSplitShare,
  incrementalTieredCommission,
  periodBounds,
  quotaAttainmentPercent,
  rankLeaderboard,
  validateSplits,
} from './sales-commissions.rules';
import { SalesCommissionsService } from './sales-commissions.service';
import { COMMISSION_PERMISSIONS } from './sales.permissions';

function fakeConn(responses: Array<{ match: string | RegExp; rows: any[] | ((p?: unknown[]) => any[]) }>) {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const conn = {
    calls,
    query: jest.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      for (const r of responses) {
        if (typeof r.match === 'string' ? sql.includes(r.match) : r.match.test(sql)) {
          return typeof r.rows === 'function' ? (r.rows as (p?: unknown[]) => any[])(params) : r.rows;
        }
      }
      return [];
    }),
    transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)),
  };
  return conn;
}

const COMP_A = '11111111-1111-1111-1111-111111111111';
const BRANCH_A = '22222222-2222-2222-2222-222222222222';
const BRANCH_OTHER = '33333333-3333-3333-3333-333333333333';
const USER_1 = '44444444-4444-4444-4444-444444444444';
const USER_2 = '55555555-5555-5555-5555-555555555555';
const ORDER_1 = '66666666-6666-6666-6666-666666666666';
const PERIOD_1 = '77777777-7777-7777-7777-777777777777';

function buildService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn(async () => conn) } as any;
  return new SalesCommissionsService(db);
}

const limitedCtx = (perms: string[] = [COMMISSION_PERMISSIONS.view]) => ({
  tenantId: 'tenant-1',
  user: { sub: USER_1, email: 'rep@test.com', tenantId: 'tenant-1', tenantSlug: 't1', role: 'salesperson', permissions: perms },
  companyHeader: COMP_A,
  branchHeader: BRANCH_A,
});

describe('Sales commission rules (pure arithmetic)', () => {
  it('computes progressive tiered rates and incremental tier crossings accurately', () => {
    const tiers = [
      { min_amount: 0, max_amount: 100000, rate_percent: 2 },
      { min_amount: 100000, max_amount: null, rate_percent: 3 },
    ];
    expect(applyTieredRate(150000, tiers).commission).toBe(3500);
    // Crossing 100k boundary in two invoices sums to exact 3500
    const first = incrementalTieredCommission(0, 80000, tiers);
    const second = incrementalTieredCommission(80000, 70000, tiers);
    expect(first.commission).toBe(1600);
    expect(second.commission).toBe(1900);
    expect(first.commission + second.commission).toBe(3500);
  });

  it('applies category accelerators, split shares, and quota attainment %', () => {
    const mult = categoryAccelerator('cat-1', [{ category_id: 'cat-1', multiplier: 1.5 }]);
    expect(mult).toBe(1.5);
    expect(categoryAccelerator('cat-other', [{ category_id: 'cat-1', multiplier: 1.5 }])).toBe(1);
    expect(computeSplitShare(1000, 60)).toBe(600);
    expect(quotaAttainmentPercent(75000, 100000)).toBe(75);
  });

  it('validates up to 5 split recipients summing to 100%', () => {
    expect(validateSplits([{ user_id: USER_1, split_percent: 60 }, { user_id: USER_2, split_percent: 40 }]).ok).toBe(true);
    expect(validateSplits([{ user_id: USER_1, split_percent: 50 }]).ok).toBe(false);
    expect(
      validateSplits([
        { user_id: 'u1', split_percent: 20 },
        { user_id: 'u2', split_percent: 20 },
        { user_id: 'u3', split_percent: 20 },
        { user_id: 'u4', split_percent: 20 },
        { user_id: 'u5', split_percent: 10 },
        { user_id: 'u6', split_percent: 10 },
      ]).ok,
    ).toBe(false);
  });

  it('ranks leaderboard by revenue and computes attainment %', () => {
    const ranked = rankLeaderboard([
      { user_id: USER_2, user_name: 'B', revenue: 50000, margin: 15000, quota_amount: 100000, commission_earned: 1000 },
      { user_id: USER_1, user_name: 'A', revenue: 120000, margin: 40000, quota_amount: 100000, commission_earned: 2600 },
    ]);
    expect(ranked[0].user_id).toBe(USER_1);
    expect(ranked[0].rank).toBe(1);
    expect(ranked[0].quota_attainment_percent).toBe(120);
    expect(ranked[1].rank).toBe(2);
    expect(ranked[1].quota_attainment_percent).toBe(50);
  });

  it('parses monthly and quarterly period bounds', () => {
    expect(periodBounds('2026-12', 'monthly')).toEqual({ start_date: '2026-12-01', end_date: '2026-12-31' });
    expect(periodBounds('2026-Q4', 'quarterly')).toEqual({ start_date: '2026-10-01', end_date: '2026-12-31' });
    expect(periodBounds('bad', 'monthly')).toBeNull();
  });
});

describe('SalesCommissionsService (scope, splits, period freeze, leaderboard)', () => {
  it('applies companyFilter with ONE uuid[] param and filters leaderboard to own user without view_all_commissions', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      {
        match: /FROM sales_commission_payouts/i,
        rows: [
          { user_id: USER_1, user_name: 'Meron', revenue: 120000, margin: 30000, quota_amount: 100000, commission_earned: 2600, payout_status: 'to_pay' },
          { user_id: USER_2, user_name: 'Dawit', revenue: 150000, margin: 45000, quota_amount: 100000, commission_earned: 3500, payout_status: 'paid' },
        ],
      },
    ]);
    const service = buildService(conn);
    const res = await service.leaderboard(limitedCtx([COMMISSION_PERMISSIONS.view]), { period_key: '2026-12' });
    expect(res.sees_all).toBe(false);
    expect(res.entries).toHaveLength(1);
    expect(res.entries[0].user_id).toBe(USER_1);
    expect(res.entries[0].rank).toBe(2);

    const lbCall = conn.calls.find((c) => /FROM sales_commission_payouts/i.test(c.sql));
    expect(lbCall?.params?.some((p) => Array.isArray(p) && p.includes(COMP_A))).toBe(true);
  });

  it('refuses a branch outside the user scope', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
    ]);
    const service = buildService(conn);
    await expect(
      service.leaderboard(limitedCtx(), { period_key: '2026-12', branch_id: BRANCH_OTHER }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('refuses invalid order split percentages and saves valid splits', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /FROM sales_orders so/i, rows: [{ id: ORDER_1, company_id: COMP_A, branch_id: BRANCH_A }] },
      { match: /SELECT id FROM users WHERE id = ANY/i, rows: [{ id: USER_1 }, { id: USER_2 }] },
      { match: /FROM sales_order_commission_splits s/i, rows: [{ id: 's1', order_id: ORDER_1, user_id: USER_1, split_percent: 60 }] },
    ]);
    const service = buildService(conn);
    await expect(
      service.setOrderSplits(limitedCtx([COMMISSION_PERMISSIONS.editSplits]), ORDER_1, [{ user_id: USER_1, split_percent: 70 }]),
    ).rejects.toThrow(BadRequestException);

    const saved = await service.setOrderSplits(limitedCtx([COMMISSION_PERMISSIONS.editSplits]), ORDER_1, [
      { user_id: USER_1, role_label: 'Account Executive', split_percent: 60 },
      { user_id: USER_2, role_label: 'Sales Engineer', split_percent: 40 },
    ]);
    expect(saved).toHaveLength(1);
  });

  it('refuses recomputing a closed period', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /FROM sales_commission_periods cp/i, rows: [{ id: PERIOD_1, period_key: '2026-12', status: 'closed' }] },
    ]);
    const service = buildService(conn);
    await expect(
      service.computePeriod(limitedCtx([COMMISSION_PERMISSIONS.approve]), { period_key: '2026-12', period_type: 'monthly' }),
    ).rejects.toThrow(ConflictException);
  });

  it('refuses splits with someone outside the order\'s company, and hides other people\'s orders from salespeople', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /FROM sales_orders so/i, rows: [{ id: ORDER_1, company_id: COMP_A, branch_id: BRANCH_A }] },
      { match: /SELECT id FROM users WHERE id = ANY/i, rows: [{ id: USER_1 }] },
    ]);
    const service = buildService(conn);
    await expect(service.setOrderSplits(limitedCtx([COMMISSION_PERMISSIONS.editSplits]), ORDER_1, [
      { user_id: USER_1, split_percent: 50 }, { user_id: USER_2, split_percent: 50 },
    ])).rejects.toThrow(/active user of the order's company/);
    const orderQuery = conn.calls.find((c) => /FROM sales_orders so/.test(c.sql))!;
    expect(orderQuery.sql).toMatch(/so\.salesperson_id = \$\d+ OR so\.created_by = \$\d+/);
    expect(conn.transaction).not.toHaveBeenCalled();
  });

  it('pays only closed periods and keeps used plans', async () => {
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /SELECT py\.id FROM sales_commission_payouts py WHERE py\.id = \$1/, rows: [{ id: PERIOD_1 }] },
      { match: /SELECT 1 FROM sales_commission_lines WHERE plan_id/, rows: [{ '?column?': 1 }] },
    ]);
    const service = buildService(conn);
    await expect(service.markPayoutPaid(limitedCtx([COMMISSION_PERMISSIONS.approve]), PERIOD_1, {})).rejects.toThrow(/Close the period/);
    await expect(service.deletePlan(limitedCtx([COMMISSION_PERMISSIONS.editPlans]), PERIOD_1)).rejects.toThrow(/turn it off/);
  });

  it('computes from invoices of sales orders with their splits, and paid plans from payments in the period', async () => {
    const PLAN_INV = '88888888-8888-8888-8888-888888888888';
    const PLAN_PAID = '99999999-9999-9999-9999-999999999999';
    const tiers = [{ min_amount: 0, max_amount: null, rate_percent: 10 }];
    const conn = fakeConn([
      { match: /FROM user_company_access/i, rows: [{ company_id: COMP_A, branch_id: BRANCH_A, is_default: true }] },
      { match: /SELECT cp\.\* FROM sales_commission_periods cp/, rows: (p?: unknown[]) => (p?.[0] === PERIOD_1 ? [{ id: PERIOD_1, status: 'open' }] : []) },
      { match: /INSERT INTO sales_commission_periods/, rows: [{ id: PERIOD_1, status: 'open', company_id: COMP_A, branch_id: BRANCH_A }] },
      { match: /SELECT status FROM sales_commission_periods WHERE id = \$1 FOR UPDATE/, rows: [{ status: 'open' }] },
      { match: /FROM sales_commission_plans p WHERE p\.is_active/, rows: [
        { id: PLAN_INV, basis: 'invoiced_revenue', period_type: 'monthly', tiers, category_accelerators: [] },
        { id: PLAN_PAID, basis: 'paid_revenue', period_type: 'monthly', tiers, category_accelerators: [] },
      ] },
      { match: /FROM sales_commission_assignments a/, rows: [
        { plan_id: PLAN_INV, user_id: USER_1, quota_amount: 1000 },
        { plan_id: PLAN_PAID, user_id: USER_2, quota_amount: 0 },
      ] },
      // An invoice of order S1 dated in the period (1000 before tax), split 60/40.
      { match: /FROM invoices i\s+JOIN invoice_lines/, rows: [
        { invoice_id: 'i1', document_type: 'INV', event_date: '2026-12-05', source_model: 'sale_order', source_id: ORDER_1, salesperson_id: USER_1, line_pre_tax: 1000, quantity: 1, cost_price: 0, paid_ratio: null },
      ] },
      // A payment in the period of half of an older invoice of the same order.
      { match: /FROM invoice_payments pay/, rows: [
        { invoice_id: 'i0', document_type: 'INV', event_date: '2026-12-10', source_model: 'sale_order', source_id: ORDER_1, salesperson_id: USER_1, line_pre_tax: 2000, quantity: 1, cost_price: 0, paid_ratio: 0.5 },
      ] },
      { match: /FROM sales_order_commission_splits WHERE order_id = ANY/, rows: [
        { order_id: ORDER_1, user_id: USER_1, split_percent: 60 }, { order_id: ORDER_1, user_id: USER_2, split_percent: 40 },
      ] },
    ]);
    const service = buildService(conn);
    await service.computePeriod(limitedCtx([COMMISSION_PERMISSIONS.approve]), { period_key: '2026-12', period_type: 'monthly' });
    const lines = conn.calls.filter((c) => /INSERT INTO sales_commission_lines/.test(c.sql)).map((c) => c.params!);
    // USER_1 (invoiced plan): 60% of the invoice -> base 600, commission 60. USER_2 (paid plan): 40% of the paid half of i0 -> 400 base, 40.
    expect(lines.map((l) => [l[1], l[3], l[5], l[7], l[11]])).toEqual([
      [USER_1, ORDER_1, 'invoice', 600, 60],
      [USER_2, ORDER_1, 'payment', 400, 40],
    ]);
    const payouts = conn.calls.filter((c) => /INSERT INTO sales_commission_payouts/.test(c.sql)).map((c) => c.params!);
    expect(payouts.find((p) => p[1] === USER_1)!.slice(2, 7)).toEqual([600, 0, 1000, 60, 60]);
    expect(conn.transaction).toHaveBeenCalled();
  });
});

describe('commission plan tiers', () => {
  it('accepts bands from 0 without gaps and refuses the rest', () => {
    expect(validateTiers([{ min_amount: 0, max_amount: 100000, rate_percent: 2 }, { min_amount: 100000, max_amount: null, rate_percent: 3 }])).toBeNull();
    expect(validateTiers([])).toMatch(/at least one/);
    expect(validateTiers([{ min_amount: 10, max_amount: null, rate_percent: 2 }])).toMatch(/starts at 0/);
    expect(validateTiers([{ min_amount: 0, max_amount: null, rate_percent: 2 }, { min_amount: 5, max_amount: null, rate_percent: 3 }])).toMatch(/Only the last/);
    expect(validateTiers([{ min_amount: 0, max_amount: 100, rate_percent: 2 }, { min_amount: 150, max_amount: null, rate_percent: 3 }])).toMatch(/must start where/);
    expect(validateTiers([{ min_amount: 0, max_amount: null, rate_percent: 120 }])).toMatch(/between 0 and 100/);
  });
});
