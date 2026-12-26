import { PosBridgesCron } from './pos-bridges.cron';
import { resolveCompanyScope } from '../../common/records/record-scope';

describe('POS bridge retry job', () => {
  const env = process.env.ENABLE_CRON;
  afterEach(() => { process.env.ENABLE_CRON = env; });

  it('runs without a fake user id and can see every company', async () => {
    process.env.ENABLE_CRON = 'true';
    const seen: any[] = [];
    const orders = { retryPendingBridges: jest.fn(async (ctx: any) => { seen.push(ctx); return { retried: [] }; }) };
    const tenants = { find: jest.fn(async () => [{ id: 't1', slug: 'math' }]) };
    await new PosBridgesCron(orders as any, tenants as any).run();
    expect(seen).toHaveLength(1);
    expect(seen[0].user.sub).toBeUndefined();
    expect(seen[0].user.role).toBe('owner');
  });

  it('company scope treats a non-uuid user id as no user', async () => {
    // What PostgreSQL does with a uuid column and the text 'system'.
    const refuse = Object.assign(new Error('invalid input syntax for type uuid: "system"'), { code: '22P02' });
    const conn = { query: jest.fn(async (sql: string) => { if (/FROM users|user_company_access/.test(sql)) throw refuse; return []; }) };
    const scope = await resolveCompanyScope(conn as any, { sub: 'system', role: 'owner', permissions: ['*'] } as any);
    expect(scope.canSeeAll).toBe(true);
  });

  it('other database errors still surface', async () => {
    const conn = { query: jest.fn(async () => { throw Object.assign(new Error('connection lost'), { code: '08006' }); }) };
    await expect(resolveCompanyScope(conn as any, { sub: 'u1', role: 'user', permissions: [] } as any)).rejects.toThrow('connection lost');
  });

  it('still looks up a real user', async () => {
    const id = '68449cd5-a27e-49e0-b123-1d092417141c';
    const conn = { query: jest.fn(async (sql: string) => (/FROM users/.test(sql) ? [{ company_id: 'c1' }] : [])) };
    const scope = await resolveCompanyScope(conn as any, { sub: id, role: 'user', permissions: [] } as any);
    expect(scope.companyIds).toEqual(['c1']);
    expect(conn.query).toHaveBeenCalledWith(expect.stringContaining('FROM users'), [id]);
  });
});
