import { CrmReportsService } from './crm-reports.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';

jest.mock('../../common/records/record-scope', () => ({
  resolveCompanyScope: jest.fn().mockResolvedValue({ canSeeAll: true, ownCompanyId: null, companyIds: null, canSeeAllBranches: true, branchIds: null }),
  companyFilter: jest.fn().mockReturnValue(null),
}));

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  return { query, transaction: jest.fn(async (fn: any) => fn({ query })) };
}

const ctx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'test@example.com', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  client: { platform: 'web', device: 'desktop', info: {} },
};

function makeService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
  return new CrmReportsService(db, timeline);
}

describe('CrmReportsService', () => {
  describe('customerAnalysis', () => {
    it('returns segment, top customers and region data', async () => {
      const conn = fakeConn([
        [/segment/, () => [{ segment: 'enterprise', customer_count: 5, total_revenue: '100000' }]],
        [/top_customers|ORDER BY.*total_revenue/, () => [{ contact_id: 'c-1', contact_name: 'Acme', order_count: 10, total_revenue: '50000' }]],
        [/region/, () => [{ region: 'Addis Ababa', customer_count: 3 }]],
      ]);

      const service = makeService(conn);
      const result = await service.customerAnalysis(ctx as any, {});
      expect(result.by_segment).toBeDefined();
      expect(result.top_customers).toBeDefined();
      expect(result.by_region).toBeDefined();
    });
  });

  describe('teamPerformance', () => {
    it('returns team stats', async () => {
      const conn = fakeConn([
        [/crm_teams/, () => [
          { team_id: 'tm-1', team_name: 'Sales A', member_count: 3, deals_won: 5, won_revenue: '75000', open_deals: 2, pipeline_value: '30000', activities_done: 20 },
        ]],
      ]);

      const service = makeService(conn);
      const result = await service.teamPerformance(ctx as any, {});
      expect(result.teams).toHaveLength(1);
      expect(result.teams[0].team_name).toBe('Sales A');
      expect(result.teams[0].deals_won).toBe(5);
    });

    it('returns empty array when no teams exist', async () => {
      const conn = fakeConn([[/crm_teams/, () => []]]);
      const service = makeService(conn);
      const result = await service.teamPerformance(ctx as any, {});
      expect(result.teams).toHaveLength(0);
    });
  });

  describe('revenueForecast', () => {
    it('groups deals by probability bucket', async () => {
      const conn = fakeConn([
        [/CASE[\s\S]*pipeline/i, () => [
          { category: 'pipeline', total_deals: 3, total_revenue: 50000 },
          { category: 'committed', total_deals: 2, total_revenue: 80000 },
        ]],
        [/won_revenue/, () => [{ won_revenue: 60000, forecasted_revenue: 100000 }]],
      ]);
      const service = makeService(conn);
      const result = await service.revenueForecast(ctx, {});
      expect(result.pipeline.total_deals).toBe(3);
      expect(result.committed.total_deals).toBe(2);
      expect(result.best_case.total_deals).toBe(0);
      expect(result.historical_accuracy).toBe(60);
    });

    it('returns 0 accuracy when no forecasted revenue', async () => {
      const conn = fakeConn([
        [/CASE[\s\S]*pipeline/i, () => []],
        [/won_revenue/, () => [{ won_revenue: 0, forecasted_revenue: 0 }]],
      ]);
      const service = makeService(conn);
      const result = await service.revenueForecast(ctx, {});
      expect(result.historical_accuracy).toBe(0);
    });
  });

  describe('rottingDeals', () => {
    it('finds deals stuck past the threshold', async () => {
      const conn = fakeConn([
        [/stage_changed_at/, () => [
          { id: 'deal-1', code: 'D001', name: 'Stuck deal', stage_name: 'Negotiation', owner_name: 'Abebe Kebede', expected_revenue: 25000, days_in_stage: 20, last_activity_at: null },
        ]],
      ]);
      const service = makeService(conn);
      const result = await service.rottingDeals(ctx, { days_threshold: 14 });
      expect(result).toHaveLength(1);
      expect(result[0].days_in_stage).toBe(20);
      expect(result[0].code).toBe('D001');
    });

    it('defaults to 14 days when no threshold given', async () => {
      const calls: unknown[][] = [];
      const conn = fakeConn([
        [/stage_changed_at/, (params) => { calls.push(params); return []; }],
      ]);
      const service = makeService(conn);
      await service.rottingDeals(ctx, {});
      expect(calls[0]?.[0]).toBe(14);
    });
  });

  describe('cohortReport', () => {
    it('returns cohort data with granularity', async () => {
      const conn = fakeConn([
        [/cohorts/, () => [
          { cohort: '2026-01', cohort_size: 10, order_period: '2026-01', active_customers: 8, period_revenue: 50000 },
          { cohort: '2026-01', cohort_size: 10, order_period: '2026-02', active_customers: 5, period_revenue: 30000 },
        ]],
      ]);
      const service = makeService(conn);
      const result = await service.cohortReport(ctx, { granularity: 'month' });
      expect(result.granularity).toBe('month');
      expect(result.cohorts).toHaveLength(2);
    });
  });

  describe('customerActivity', () => {
    it('returns activity breakdown, overdue count and top reps', async () => {
      const conn = fakeConn([
        [/activity_type/, () => [{ type: 'call', count: 15 }, { type: 'email', count: 8 }]],
        [/by_month|month/, () => [{ month: '2027-01', count: 10 }]],
        [/overdue/, () => [{ overdue_count: 3 }]],
        [/top_reps|user_name/, () => [{ user_id: 'u1', user_name: 'Abebe Bikila', count: 12 }]],
      ]);

      const service = makeService(conn);
      const result = await service.customerActivity(ctx as any, {});
      expect(result.by_type).toBeDefined();
      expect(result.overdue_count).toBeDefined();
      expect(result.top_reps).toBeDefined();
    });
  });
});
