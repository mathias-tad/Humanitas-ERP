import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { MrpSettingsService } from './settings.service';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  const conn = { query, calls, transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)) };
  return conn;
}

const scope: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }]],
];

const ctx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: 'c1', branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
};

const service = (conn: ReturnType<typeof fakeConn>) =>
  new MrpSettingsService({ getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService);

describe('MrpSettingsService.update', () => {
  it('updates the company row it has, under a per-company lock, without ON CONFLICT', async () => {
    const conn = fakeConn([
      ...scope,
      [/UPDATE mrp_settings SET/, () => [{ id: 's1' }]],
      [/FROM mrp_settings WHERE company_id = \$1/, () => [{ id: 's1', company_id: 'c1', allow_overproduction: false, next_mo_number: 3 }]],
    ]);
    await service(conn).update(ctx, { allow_overproduction: true, next_mo_number: 10 } as never);
    expect(conn.transaction).toHaveBeenCalled();
    const lock = conn.calls.findIndex((c) => /pg_advisory_xact_lock/.test(c.sql));
    const upd = conn.calls.findIndex((c) => /UPDATE mrp_settings SET/.test(c.sql));
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(lock).toBeLessThan(upd);
    expect(conn.calls[upd].sql).toMatch(/allow_overproduction = \$2, next_mo_number = \$3/);
    expect(conn.calls[upd].params).toEqual(['c1', true, 10]);
    expect(conn.calls.some((c) => /INSERT INTO mrp_settings/.test(c.sql))).toBe(false);
    expect(conn.calls.some((c) => /ON CONFLICT/.test(c.sql))).toBe(false);
  });

  it('inserts the company row on its first save, keeping what applied before for the rest', async () => {
    const conn = fakeConn([
      ...scope,
      [/UPDATE mrp_settings SET/, () => []],
      [/FROM mrp_settings WHERE company_id = \$1/, () => []],
      [/FROM mrp_settings WHERE company_id IS NULL/, () => [{ id: 'shared', company_id: null, mo_numbering_prefix: 'MFG', auto_create_work_orders: false }]],
    ]);
    await service(conn).update(ctx, { allow_overproduction: true } as never);
    const ins = conn.calls.find((c) => /INSERT INTO mrp_settings/.test(c.sql));
    expect(ins).toBeDefined();
    // company, auto_reserve, auto_create_wo, allow_over, src, dest, prefix, next
    expect(ins!.params).toEqual(['c1', true, false, true, null, null, 'MFG', 1]);
  });
});
