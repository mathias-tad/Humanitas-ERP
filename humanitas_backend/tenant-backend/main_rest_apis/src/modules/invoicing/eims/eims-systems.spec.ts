import 'reflect-metadata';
import type { DatabaseService } from '../../database/database.service';
import { EimsService } from './eims.service';
import { EimsSystemsService } from './eims-systems.service';
import { MorClient } from './mor.client';
import type { EimsSecrets } from './eims.secrets';

type Route = [RegExp, (p: unknown[]) => unknown];
function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  return { query, calls };
}
const mor = new MorClient({ post: jest.fn() } as never);
const eims = new EimsService({} as DatabaseService, {} as EimsSecrets, mor);
const main = { s: { company_id: 'c1', system_number: 'SYS0000001', system_type: 'ERP' }, c: { key: 't:c1', systemNumber: 'SYS0000001', systemType: 'ERP' } } as never;
const scope: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }]],
  [/FROM eims_settings WHERE company_id IS NOT DISTINCT FROM/, () => [{ id: 'e1', company_id: 'c1', system_number: 'SYS0000001', system_type: 'ERP' }]],
];
const ctx = { tenantId: 't', user: { sub: 'u1', permissions: ['manage_einvoicing'] }, companyHeader: 'c1' } as never;
const systems = (conn: ReturnType<typeof fakeConn>) =>
  new EimsSystemsService({ getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService, eims);
const T1 = '11111111-1111-4111-8111-111111111111';

describe('MoR source systems per branch and POS terminal', () => {
  it('picks the number a document was already given, then the terminal, then the branch, then the main system', async () => {
    const conn = fakeConn([
      [/FROM pos_order o JOIN eims_source_systems/, (p) => (p[0] === 'o1' ? [{ system_number: 'TILL01' }] : [])],
      [/branch_id = \$2 AND pos_config_id IS NULL/, (p) => (p[1] === 'b1' ? [{ system_number: 'BOLE01' }] : [])],
    ]);
    const s = { system_number: 'SYS0000001' };
    expect(await eims.systemNumberFor(conn, s, { eims_system_number: 'OLD01', source_model: 'pos_order', source_id: 'o1' })).toBe('OLD01');
    expect(await eims.systemNumberFor(conn, s, { company_id: 'c1', source_model: 'pos_order', source_id: 'o1', branch_id: 'b1' })).toBe('TILL01');
    expect(await eims.systemNumberFor(conn, s, { company_id: 'c1', source_model: 'pos_order', source_id: 'o2', branch_id: 'b1' })).toBe('BOLE01');
    expect(await eims.systemNumberFor(conn, s, { company_id: 'c1', branch_id: 'b9' })).toBe('SYS0000001');
  });

  it('signs in and sends as the chosen system, with a token of its own', async () => {
    const conn = fakeConn([[/FROM eims_source_systems\s+WHERE company_id IS NOT DISTINCT FROM \$1 AND upper\(system_number\)/, () => [{ system_number: 'TILL01', system_type: 'POS' }]]]);
    expect(await eims.forNumber(conn, main, null)).toBe(main);
    expect(await eims.forNumber(conn, main, 'sys0000001')).toBe(main);
    const r = await eims.forNumber(conn, main, 'TILL01');
    expect(r.s).toMatchObject({ system_number: 'TILL01', system_type: 'POS', company_id: 'c1' });
    expect(r.c).toMatchObject({ key: 't:c1#TILL01', systemNumber: 'TILL01', systemType: 'POS' });
  });

  it('forgetting the company token forgets every system of it', () => {
    const tokens = (mor as unknown as { tokens: Map<string, unknown> }).tokens;
    tokens.set('t:c1', {}); tokens.set('t:c1#TILL01', {}); tokens.set('t:c2#X', {});
    eims.forgetToken('t', 'c1');
    expect([...tokens.keys()]).toEqual(['t:c2#X']);
  });

  it('refuses the main number, a missing place and a terminal of another branch', async () => {
    const conn = fakeConn([...scope,
      [/FROM pos_config WHERE id = \$1/, () => [{ id: T1, name: 'Till 1', branch_id: 'b1', company_id: 'c1' }]],
      [/FROM branches WHERE id = \$1/, () => [{ id: 'b2', company_id: 'c1' }]],
    ]);
    await expect(systems(conn).create(ctx, { name: 'X', system_type: 'POS', system_number: 'SYS0000001', pos_config_id: T1 })).rejects.toThrow(/main system/);
    await expect(systems(conn).create(ctx, { name: 'X', system_type: 'POS', system_number: 'TILL 1', pos_config_id: T1 })).rejects.toThrow(/1 to 10 letters or digits/);
    await expect(systems(conn).create(ctx, { name: 'X', system_type: 'POS', system_number: 'TILL01' })).rejects.toThrow(/branch or POS terminal/);
    await expect(systems(conn).create(ctx, { name: 'X', system_type: 'POS', system_number: 'TILL01', pos_config_id: T1, branch_id: 'b2' })).rejects.toThrow(/another branch/);
    expect(conn.calls.some((c) => /INSERT INTO eims_source_systems/.test(c.sql))).toBe(false);
  });

  it('adds a terminal system under the terminal\'s branch and logs it; a second one for the terminal is a conflict', async () => {
    let n = 0;
    const conn = fakeConn([...scope,
      [/FROM pos_config WHERE id = \$1/, () => [{ id: T1, name: 'Till 1', branch_id: 'b1', company_id: 'c1' }]],
      [/FROM branches WHERE id = \$1/, () => [{ id: 'b1', company_id: 'c1' }]],
      [/INSERT INTO eims_source_systems/, () => { if (n++) throw Object.assign(new Error('dup'), { code: '23505', constraint: 'uq_eims_source_systems_terminal' }); return [{ id: 's1' }]; }],
      [/FROM eims_source_systems x LEFT JOIN branches/, () => [{ id: 's1', system_number: 'TILL01' }]],
    ]);
    await systems(conn).create(ctx, { name: 'Bole till 1', system_type: 'POS', system_number: 'TILL01', pos_config_id: T1 });
    const ins = conn.calls.find((c) => /INSERT INTO eims_source_systems/.test(c.sql))!;
    expect(ins.params).toEqual(['c1', 'Bole till 1', 'POS', 'TILL01', 'b1', T1, 'u1']);
    expect(conn.calls.some((c) => /INSERT INTO eims_audit_log/.test(c.sql) && c.params[0] === 'system_added')).toBe(true);
    await expect(systems(conn).create(ctx, { name: 'Again', system_type: 'POS', system_number: 'TILL02', pos_config_id: T1 })).rejects.toThrow(/already has an active MoR system/);
  });
});
