import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ProductEimsBulkService, changeProblems } from './product-eims-bulk.service';
import { parseCsvRows } from '../../common/records/csv';

type Route = [RegExp, (p: unknown[]) => unknown];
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
const ctx = { tenantId: 't', user: { sub: 'u1', permissions: ['edit_products'] }, companyHeader: 'c1' } as never;
const timeline = { record: jest.fn().mockResolvedValue({}) } as unknown as ActivityTimelineService;
const service = (conn: ReturnType<typeof fakeConn>) =>
  new ProductEimsBulkService({ getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService, timeline);
const P1 = '11111111-1111-4111-8111-111111111111';
const P2 = '22222222-2222-4222-8222-222222222222';

describe('Bulk MoR fields of products', () => {
  it('checks each field against MoR limits', () => {
    expect(changeProblems({ tax_code: 'VAT15', harmonization_code: '3401.11', excise_rate: 12.5, item_code: 'SOAP-01' })).toEqual([]);
    expect(changeProblems({ tax_code: 'VAT5' })[0]).toMatch(/not one of VAT15/);
    expect(changeProblems({ harmonization_code: 'x' })[0]).toMatch(/HS code/);
    expect(changeProblems({ excise_rate: 501 })[0]).toMatch(/0 to 500/);
    expect(changeProblems({ invoice_description: 'x'.repeat(101) })[0]).toMatch(/at most 100/);
    expect(changeProblems({ item_code: 'TOO-LONG-ITEM-CODE' })[0]).toMatch(/1 to 15/);
    expect(changeProblems({ harmonization_code: null, excise_rate: null, invoice_description: null })).toEqual([]);
  });

  it('parses quoted, semicolon and comma CSV', () => {
    expect(parseCsvRows('\uFEFFa,b\n"x, y","say ""hi"""\n\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
    expect(parseCsvRows('a;b\r\n1;12,5')).toEqual([['a', 'b'], ['1', '12,5']]);
  });

  it('refuses products outside the user scope and changes nothing', async () => {
    const conn = fakeConn([...scope, [/WHERE p.id = ANY\(\$1::uuid\[\]\)/, () => [{ id: P1, name: 'Soap' }]]]);
    await expect(service(conn).bulkUpdate(ctx, { ids: [P1, P2], tax_code: 'VATEX' })).rejects.toThrow(/1 of the selected products were not found/);
    expect(conn.calls.some((c) => /UPDATE products/.test(c.sql))).toBe(false);
  });

  it('needs something to change', async () => {
    await expect(service(fakeConn(scope)).bulkUpdate(ctx, { ids: [P1] })).rejects.toThrow(/Choose what to change/);
  });

  it('a CSV needs a key column and a MoR field', async () => {
    await expect(service(fakeConn(scope)).importCsv(ctx, 'name,tax_code\nSoap,VAT15', true)).rejects.toThrow(/"sku" \(or "id"\) column/);
    await expect(service(fakeConn(scope)).importCsv(ctx, 'sku,colour\nSoap,red', true)).rejects.toThrow(/names no MoR field/);
    await expect(service(fakeConn(scope)).importCsv(ctx, 'sku,tax_code', true)).rejects.toThrow(/no rows under its header/);
  });

  it('saves nothing when one row is wrong, and lists each row', async () => {
    const conn = fakeConn([...scope, [/p.sku = ANY/, () => [{ id: P1, sku: 'Soap', name: 'Soap', tax_code: 'VAT15' }]]]);
    const out = await service(conn).importCsv(ctx, 'sku,tax_code\nSoap,VATEX\nSalt,VAT15', false);
    expect(out.saved).toBe(false);
    expect(out.errors).toBe(1);
    expect(out.results[0]).toMatchObject({ row: 2, key: 'Soap', changes: ['MoR tax code: VAT15 → VATEX'], problems: [] });
    expect(out.results[1].problems).toEqual(['no product with sku Salt']);
    expect(conn.calls.some((c) => /UPDATE products/.test(c.sql))).toBe(false);
  });

  it('parks changing item codes first so codes can be swapped', async () => {
    const conn = fakeConn([...scope,
      [/p.sku = ANY/, () => [{ id: P1, sku: 'Soap', name: 'Soap', item_code: 'A1' }, { id: P2, sku: 'Sugar', name: 'Sugar', item_code: 'B2' }]],
      [/upper\(item_code\) = ANY/, () => [{ id: P1, item_code: 'A1', name: 'Soap' }, { id: P2, item_code: 'B2', name: 'Sugar' }]],
    ]);
    const out = await service(conn).importCsv(ctx, 'sku,item_code\nSoap,B2\nSugar,A1', false);
    expect(out.saved).toBe(true);
    const updates = conn.calls.filter((c) => /UPDATE products SET/.test(c.sql));
    expect(updates.map((u) => u.params[1])).toEqual(['TMP111111111111', 'TMP222222222222', 'B2', 'A1']);
  });
});
