import { CrmRoutingService } from './crm-routing.service';
import { CrmTeamsService } from './crm-teams.service';
import { CrmComplaintsService } from './crm-complaints.service';
import { CrmReportsService } from './crm-reports.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CompanyScope, Queryable } from '../../common/records/record-scope';

type Route = [RegExp, (params: unknown[]) => unknown];

/** Scope queries that resolveCompanyScope fires on every open(). */
const SCOPE_ROUTES: Route[] = [
  [/SELECT company_id FROM users WHERE id/, () => [{ company_id: 'comp1' }]],
  [/FROM user_company_access WHERE user_id/, () => [{ company_id: 'comp1', is_default: true }]],
  [/SELECT id FROM companies/, () => [{ id: 'comp1' }]],
];

function fakeConn(routes: Route[]) {
  const all = [...SCOPE_ROUTES, ...routes];
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of all) if (re.test(sql)) return fn(params);
    return [];
  });
  const conn = { query, transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)), calls };
  return conn;
}

const ctx: CatalogContext = {
  tenantId: 't1', user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: [] },
  client: { platform: 'web', device: 'desktop', info: {} },
};

const fakeScope: CompanyScope = {
  companyIds: ['comp1'], branchIds: [], canSeeAll: true, ownCompanyId: 'comp1',
};

function db(conn: ReturnType<typeof fakeConn>) {
  return { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
}
const timeline = { record: jest.fn(), recordChanges: jest.fn(), list: jest.fn() } as unknown as ActivityTimelineService;

describe('CRM routing — duplicate check', () => {
  it('returns matches by normalised phone', async () => {
    const matches = [{ id: 'l1', code: 'L001', title: 'Chair buyer', status: 'new', reason: 'phone match' }];
    const conn = fakeConn([[/phone_normalised|mobile_normalised/, () => matches]]);
    const routing = new CrmRoutingService(db(conn));
    const result = await routing.checkDuplicates(conn as unknown as Queryable, fakeScope, { phone: '+251911000000' });
    expect(result).toEqual(matches);
    expect(conn.calls.length).toBeGreaterThan(0);
  });

  it('returns empty when nothing matches', async () => {
    const conn = fakeConn([[/phone_normalised|mobile_normalised/, () => []]]);
    const routing = new CrmRoutingService(db(conn));
    const result = await routing.checkDuplicates(conn as unknown as Queryable, fakeScope, { email: 'nobody@example.com' });
    expect(result).toEqual([]);
  });

  it('returns empty when no search fields given', async () => {
    const conn = fakeConn([]);
    const routing = new CrmRoutingService(db(conn));
    const result = await routing.checkDuplicates(conn as unknown as Queryable, fakeScope, {});
    expect(result).toEqual([]);
  });
});

describe('CRM routing — lead scoring (BANT)', () => {
  it('scores 100 when all four fields are present', () => {
    const routing = new CrmRoutingService({} as DatabaseService);
    const score = routing.calculateLeadScore({
      budget: '50000', need: 'Office furniture', timeline: 'Next quarter', decision_maker: 'Yes',
    });
    expect(score).toBe(100);
  });

  it('scores 0 when no fields are filled', () => {
    const routing = new CrmRoutingService({} as DatabaseService);
    const score = routing.calculateLeadScore({});
    expect(score).toBe(0);
  });

  it('scores 50 for two fields', () => {
    const routing = new CrmRoutingService({} as DatabaseService);
    const score = routing.calculateLeadScore({ budget: '1000', need: 'Desks' });
    expect(score).toBe(50);
  });
});

describe('CRM teams', () => {
  it('creates a team with members', async () => {
    const teamRow = { id: 'team-1', name: 'Sales team', leader_id: null, leader_name: null, member_count: 2, is_active: true, company_id: 'comp1', branch_id: null };
    const members = [
      { user_id: 'u1', user_name: 'User 1', user_email: 'u1@example.com', role: 'member', team_id: 'team-1' },
      { user_id: 'u2', user_name: 'User 2', user_email: 'u2@example.com', role: 'member', team_id: 'team-1' },
    ];
    const conn = fakeConn([
      [/INSERT INTO crm_teams/, () => [{ id: 'team-1' }]],
      [/INSERT INTO crm_team_members/, () => []],
      // findTeam: multi-line SQL with FROM crm_teams t ... WHERE t.id
      [/FROM crm_teams t[\s\S]*WHERE t\.id/, () => [teamRow]],
      // getTeam members: multi-line SQL with FROM crm_team_members m ... WHERE m.team_id
      [/FROM crm_team_members m[\s\S]*WHERE m\.team_id/, () => members],
    ]);
    const teams = new CrmTeamsService(db(conn), timeline);
    const result = await teams.createTeam(ctx, { name: 'Sales team', member_ids: ['u1', 'u2'] });
    expect(result).toMatchObject({ id: 'team-1', name: 'Sales team' });
    const insert = conn.calls.find((c) => /INSERT INTO crm_teams/.test(c.sql));
    expect(insert).toBeDefined();
  });
});

describe('CRM complaints', () => {
  const complaint = (over: Record<string, unknown> = {}) => ({
    id: 'c1', code: 'CMP-001', subject: 'Product defective', status: 'open', priority: 'high',
    contact_id: null, contact_name: null, assigned_to: null, assigned_to_name: null, team_name: null,
    resolved_by_name: null, company_id: 'comp1', branch_id: null, is_active: true, ...over,
  });

  it('creates a complaint with default open status', async () => {
    const conn = fakeConn([
      [/INSERT INTO crm_complaints/, () => [{ id: 'c1', code: 'CMP-001' }]],
      [/FROM crm_complaints[\s\S]*WHERE c\.id/, () => [complaint()]],
    ]);
    const complaints = new CrmComplaintsService(db(conn), timeline);
    const result = await complaints.create(ctx, { subject: 'Product defective', priority: 'high' });
    expect(result).toMatchObject({ code: 'CMP-001', status: 'open' });
  });

  it('enforces status transitions: cannot close an open complaint directly', async () => {
    const conn = fakeConn([
      [/FROM crm_complaints[\s\S]*WHERE c\.id/, () => [complaint({ status: 'open' })]],
    ]);
    const complaints = new CrmComplaintsService(db(conn), timeline);
    await expect(complaints.close(ctx, 'c1')).rejects.toThrow();
  });

  it('allows resolving an open complaint', async () => {
    let resolved = false;
    const conn = fakeConn([
      [/UPDATE crm_complaints SET status = 'resolved'/, () => { resolved = true; return []; }],
      [/FROM crm_complaints[\s\S]*WHERE c\.id/, () => [complaint({ status: resolved ? 'resolved' : 'open' })]],
    ]);
    const complaints = new CrmComplaintsService(db(conn), timeline);
    const result = await complaints.resolve(ctx, 'c1', { resolution_notes: 'Replaced product' });
    expect(result).toMatchObject({ status: 'resolved' });
  });

  it('rates a resolved complaint with a 1-5 score', async () => {
    let rated = false;
    const conn = fakeConn([
      [/UPDATE crm_complaints SET satisfaction_rating/, () => { rated = true; return []; }],
      [/FROM crm_complaints[\s\S]*WHERE c\.id/, () => [complaint({ status: 'resolved', ...(rated ? { satisfaction_rating: 4, satisfaction_comment: 'Good resolution' } : {}) })]],
    ]);
    const complaints = new CrmComplaintsService(db(conn), timeline);
    const result = await complaints.rate(ctx, 'c1', { rating: 4, comment: 'Good resolution' });
    expect(result).toMatchObject({ satisfaction_rating: 4 });
  });
});

describe('CRM reports', () => {
  it('returns dashboard KPIs with conversion and win rates', async () => {
    const conn = fakeConn([
      [/count\(\*\)[\s\S]*FROM crm_leads[\s\S]*status = 'lost'/, () => [{ n: 10 }]],
      [/FROM crm_leads l WHERE l\.is_active/, () => [{ total_leads: 50, open_leads: 30, leads_this_month: 10, converted_leads: 15 }]],
      [/FROM crm_opportunities o WHERE o\.is_active/, () => [{ open_deals: 20, won_deals: 10, lost_deals: 5, won_this_month: 3, pipeline_value: 100000, won_revenue_this_month: 50000, avg_cycle_days: 14 }]],
    ]);
    const reports = new CrmReportsService(db(conn), timeline);
    const result = await reports.dashboard(ctx);
    expect(result.leads.conversion_rate).toBe(60); // 15 / (15 + 10) = 60%
    expect(result.deals.win_rate).toBe(67); // 10 / (10 + 5) = 66.7 -> 67%
    expect(result.leads.total_leads).toBe(50);
    expect(result.deals.pipeline_value).toBe(100000);
  });
});
