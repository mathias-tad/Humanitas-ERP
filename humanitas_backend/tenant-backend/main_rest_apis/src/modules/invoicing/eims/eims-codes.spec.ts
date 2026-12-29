import 'reflect-metadata';
import type { DatabaseService } from '../../database/database.service';
import { EDITABLE_LISTS, EimsCodesService } from './eims-codes.service';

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
const ctx = { tenantId: 't', user: { sub: 'u1', permissions: ['manage_einvoicing'] } } as never;
const service = (conn: ReturnType<typeof fakeConn>) =>
  new EimsCodesService({ getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService);

describe('MoR codes admin', () => {
  it('only units and regions can be extended', () => {
    expect(Object.keys(EDITABLE_LISTS).sort()).toEqual(['region', 'unit']);
  });

  it('adds a unit upper-cased at the end of its list and logs it', async () => {
    const conn = fakeConn([[/COALESCE\(MAX\(sort_order\), 0\) \+ 1/, () => [{ next: 6 }]]]);
    const out = await service(conn).create(ctx, { list_name: 'unit', code: ' hur ', name: ' Hour ' });
    expect(out).toEqual({ list_name: 'unit', code: 'HUR', name: 'Hour', is_active: true });
    const ins = conn.calls.find((c) => /INSERT INTO eims_codes/.test(c.sql))!;
    expect(ins.params).toEqual(['unit', 'HUR', 'Hour', 6]);
    expect(conn.calls.some((c) => /INSERT INTO eims_audit_log/.test(c.sql) && c.params[0] === 'code_added')).toBe(true);
  });

  it('refuses a bad code, a duplicate, a switched-off duplicate and fixed lists', async () => {
    await expect(service(fakeConn([])).create(ctx, { list_name: 'region', code: '1234', name: 'x' })).rejects.toThrow(/1 to 3 digits/);
    await expect(service(fakeConn([[/SELECT code, is_active FROM eims_codes/, () => [{ code: 'HUR', is_active: true }]]]))
      .create(ctx, { list_name: 'unit', code: 'HUR', name: 'Hour' })).rejects.toThrow(/already in Units of measure/);
    await expect(service(fakeConn([[/SELECT code, is_active FROM eims_codes/, () => [{ code: 'HUR', is_active: false }]]]))
      .create(ctx, { list_name: 'unit', code: 'HUR', name: 'Hour' })).rejects.toThrow(/switched off: switch it on instead/);
    await expect(service(fakeConn([])).create(ctx, { list_name: 'tax_code' as never, code: 'VAT20', name: 'x' })).rejects.toThrow(/cannot be changed here/);
    await expect(service(fakeConn([])).update(ctx, 'document_type', 'INV', { name: 'x' })).rejects.toThrow(/cannot be changed here/);
  });

  it('keeps a code on while units or the seller use it', async () => {
    const used = fakeConn([
      [/SELECT \* FROM eims_codes WHERE list_name/, () => [{ code: 'PCS', name: 'Pieces', is_active: true }]],
      [/SELECT name FROM uoms WHERE mor_code/, () => [{ name: 'Units' }, { name: 'Box' }]],
    ]);
    await expect(service(used).update(ctx, 'unit', 'PCS', { is_active: false })).rejects.toThrow(/still used by Units, Box/);
    expect(used.calls.some((c) => /UPDATE eims_codes/.test(c.sql))).toBe(false);
    const region = fakeConn([
      [/SELECT \* FROM eims_codes WHERE list_name/, () => [{ code: '13', name: 'Addis Ababa', is_active: true }]],
      [/FROM eims_settings WHERE seller_region/, () => [{ name: 'Acme PLC' }]],
    ]);
    await expect(service(region).update(ctx, 'region', '13', { is_active: false })).rejects.toThrow(/change the seller region first/);
  });

  it('renames and switches off an unused code, logging what changed', async () => {
    const conn = fakeConn([
      [/SELECT \* FROM eims_codes WHERE list_name/, () => [{ code: 'HUR', name: 'Hour', is_active: true }]],
      [/SELECT list_name, code, name, is_active FROM eims_codes/, () => [{ list_name: 'unit', code: 'HUR', name: 'Hour (service)', is_active: false }]],
    ]);
    const out = await service(conn).update(ctx, 'unit', 'hur', { name: 'Hour (service)', is_active: false });
    expect(out.is_active).toBe(false);
    const log = conn.calls.find((c) => /INSERT INTO eims_audit_log/.test(c.sql))!;
    expect(log.params[1]).toBe('Units of measure: HUR renamed to Hour (service), switched off');
  });
});
