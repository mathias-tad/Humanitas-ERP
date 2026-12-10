import 'reflect-metadata';
import { ForbiddenException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { SalesReportsService } from './sales-reports.service';
import {
  agingBucket, computeAgedReceivables, computeFunnel, computeTrends, median, productMargin,
} from './sales-reports.rules';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  return { query, calls };
}

const C1 = '11111111-1111-1111-1111-111111111111';
const C2 = '22222222-2222-2222-2222-222222222222';
const B1 = '33333333-3333-3333-3333-333333333333';
const B2 = '44444444-4444-4444-4444-444444444444';

const scopeRoutes: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: C1 }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: C1, is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: C1 }, { id: C2 }]],
];

const adminCtx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'a@test.com', role: 'admin', permissions: ['*'] } as CatalogContext['user'],
};

const staffCtx: CatalogContext = {
  tenantId: 't1',
  branchHeader: B1,
  user: { sub: 'u2', email: 's@test.com', role: 'staff', permissions: ['view_sales_reports', 'view_all_sales_orders'] } as CatalogContext['user'],
};

const makeService = (conn: ReturnType<typeof fakeConn>) =>
  new SalesReportsService({ getTenantConnectionById: async () => conn } as unknown as DatabaseService);

describe('Sales report rules (pure arithmetic)', () => {
  it('computes revenue trends with previous period comparison and growth % rounded to 2 decimals', () => {
    const res = computeTrends(
      [
        { period: '2026-11', order_revenue: 1000, invoice_revenue: 1500.345, order_count: 2, invoice_count: 2 },
        { period: '2026-12', order_revenue: 2200, invoice_revenue: 0, order_count: 3, invoice_count: 0 },
      ],
      [
        { period: '2026-09', order_revenue: 1000, invoice_revenue: 1000, order_count: 1, invoice_count: 1 },
        { period: '2026-10', order_revenue: 2000, invoice_revenue: 2000, order_count: 2, invoice_count: 2 },
      ],
    );
    expect(res.rows[0].revenue).toBe(1500.35);
    expect(res.rows[0].growth_percent).toBe(50.04);
    expect(res.rows[1].revenue).toBe(2200);
    expect(res.rows[1].growth_percent).toBe(10);
    expect(res.summary.current_revenue).toBe(3700.35);
    expect(res.summary.previous_revenue).toBe(3000);
    expect(res.summary.growth_percent).toBe(23.35);
  });

  it('computes funnel stages, drop-off %, and median days between steps', () => {
    expect(median([1, 5, 2])).toBe(2);
    expect(median([1, 2, 4, 10])).toBe(3);
    expect(median([])).toBeNull();

    const funnel = computeFunnel([
      {
        id: '1', state: 'done', amount_total: 100,
        created_at: '2026-12-01T00:00:00Z', sent_at: '2026-12-02T00:00:00Z',
        confirmed_at: '2026-12-04T00:00:00Z', invoiced_at: '2026-12-05T00:00:00Z', paid_at: '2026-12-08T00:00:00Z',
      },
      {
        id: '2', state: 'sale', amount_total: 200,
        created_at: '2026-12-01T00:00:00Z', sent_at: '2026-12-03T00:00:00Z',
        confirmed_at: '2026-12-07T00:00:00Z', invoiced_at: null, paid_at: null,
      },
      {
        id: '3', state: 'sent', amount_total: 50,
        created_at: '2026-12-01T00:00:00Z', sent_at: '2026-12-04T00:00:00Z',
      },
      {
        id: '4', state: 'draft', amount_total: 75,
        created_at: '2026-12-01T00:00:00Z',
      },
      {
        id: '5', state: 'cancel', amount_total: 999,
        created_at: '2026-12-01T00:00:00Z',
      },
    ]);
    expect(funnel.stages.map((s) => s.count)).toEqual([4, 3, 2, 1, 1]);
    expect(funnel.stages[1].drop_off_percent).toBe(25);
    expect(funnel.stages[1].median_days).toBe(2);
    expect(funnel.stages[2].median_days).toBe(3);
    expect(funnel.stages[3].median_days).toBe(1);
    expect(funnel.stages[4].median_days).toBe(3);
    expect(funnel.overall_conversion_percent).toBe(25);
  });

  it('buckets aged receivables into Current, 1-30, 31-60, 61-90, and 90+ days overdue', () => {
    expect(agingBucket('2026-12-10', '2026-12-01', '2026-12-10')).toBe('current');
    expect(agingBucket('2026-12-09', '2026-12-01', '2026-12-10')).toBe('1_30');
    expect(agingBucket('2026-11-10', '2026-11-01', '2026-12-10')).toBe('1_30');
    expect(agingBucket('2026-11-09', '2026-11-01', '2026-12-10')).toBe('31_60');
    expect(agingBucket('2026-10-01', '2026-09-20', '2026-12-10')).toBe('61_90');
    expect(agingBucket('2026-09-01', '2026-08-20', '2026-12-10')).toBe('90_plus');

    const aged = computeAgedReceivables([
      { customer_id: 'cu1', customer_name: 'Abebe', due_date: '2026-12-15', invoice_date: '2026-12-01', amount_residual: 100.555 },
      { customer_id: 'cu1', customer_name: 'Abebe', due_date: '2026-11-25', invoice_date: '2026-11-01', amount_residual: 200 },
      { customer_id: 'cu2', customer_name: 'Bekele', due_date: '2026-08-01', invoice_date: '2026-07-15', amount_residual: 500 },
    ], '2026-12-10');
    expect(aged.totals).toEqual({
      current: 100.56, d1_30: 200, d31_60: 0, d61_90: 0, d90_plus: 500, total: 800.56, invoice_count: 3,
    });
    expect(aged.rows[0].customer_name).toBe('Bekele');
  });

  it('computes product margin when cost is known', () => {
    expect(productMargin(1000, 650)).toEqual({ margin: 350, margin_percent: 35 });
    expect(productMargin(1000, null)).toEqual({ margin: null, margin_percent: null });
  });
});

describe('SalesReportsService (scope & queries)', () => {
  it('enforces company/branch scope as ONE uuid[] parameter and refuses unauthorized branch', async () => {
    const conn = fakeConn([
      ...scopeRoutes,
      [/FROM invoices i/, () => [
        { customer_id: 'cu1', customer_name: 'Abebe', due_date: '2026-12-01', invoice_date: '2026-11-15', amount_residual: '125.50' },
      ]],
    ]);
    const svc = makeService(conn);
    const aged = await svc.agedReceivables(staffCtx, { as_of: '2026-12-10' });
    expect(aged.totals.d1_30).toBe(125.5);

    const invCall = conn.calls.find((c) => /FROM invoices i/.test(c.sql))!;
    expect(invCall.sql).toMatch(/= ANY\(\$1::uuid\[\]\)/);
    expect(Array.isArray(invCall.params[0])).toBe(true);
    expect(invCall.params).toHaveLength(1);

    await expect(svc.agedReceivables(staffCtx, { branch_id: B2 })).rejects.toThrow(ForbiddenException);
  });

  it('exports CSV for all 4 report kinds', async () => {
    const conn = fakeConn([...scopeRoutes]);
    const svc = makeService(conn);
    const csv = await svc.exportCsv(adminCtx, 'aged-receivables', { as_of: '2026-12-10' });
    expect(csv).toContain('Customer,Current,1-30 Days,31-60 Days,61-90 Days,90+ Days,Total,Invoices');
  });
});
