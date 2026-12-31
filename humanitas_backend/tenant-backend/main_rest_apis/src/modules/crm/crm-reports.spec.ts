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
