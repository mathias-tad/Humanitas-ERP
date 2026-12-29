import 'reflect-metadata';
import type { DatabaseService } from '../../database/database.service';
import { EimsReportsService, dayOf, morToday } from './eims-reports.service';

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
const scope: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }]],
];
const ctx = { tenantId: 't', user: { sub: 'u1', permissions: ['*'] }, companyHeader: 'c1' } as never;
const service = (conn: ReturnType<typeof fakeConn>) =>
  new EimsReportsService({ getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService);

describe('E-invoice register and daily X/Z reports', () => {
  it('counts MoR days in Ethiopian time', () => {
    // 22:30 UTC on the 28th is 01:30 on the 29th in Addis Ababa.
    expect(morToday(new Date('2026-12-28T22:30:00Z'))).toBe('2026-12-29');
    expect(morToday(new Date('2026-12-28T20:59:00Z'))).toBe('2026-12-28');
    expect(dayOf(new Date(2026, 11, 29))).toBe('2026-12-29');
    expect(dayOf('2026-12-29')).toBe('2026-12-29');
  });

  it('nets credit notes and leaves cancelled documents out of the net', async () => {
    const conn = fakeConn([...scope,
      [/GROUP BY 1, 2 ORDER BY 1, 2/, () => []],
      [/FROM invoices i\s+WHERE .* GROUP BY 1, 2 ORDER BY 1, 2/s, () => []],
    ]);
    // Documents of the day: 2 invoices 230 + 1 credit note 115 (registered), 1 cancelled invoice 230.
    conn.query.mockImplementation(async (sql: string, params: unknown[] = []) => {
      conn.calls.push({ sql, params });
      for (const [re, fn] of scope) if (re.test(sql)) return fn(params);
      if (/count\(\*\) FILTER \(WHERE i.irn IS NOT NULL AND i.eims_cancelled_at IS NULL\)::int AS registered/.test(sql)) {
        return [
          { system_number: 'SYS1', document_type: 'CRE', registered: 1, untaxed: '100.00', tax: '15.00', total: '115.00', cancelled: 0, cancelled_total: '0', ready: 0, queued: 0, refused: 0, first_counter: '3', last_counter: '3' },
          { system_number: 'SYS1', document_type: 'INV', registered: 2, untaxed: '400.00', tax: '60.00', total: '460.00', cancelled: 1, cancelled_total: '230.00', ready: 1, queued: 0, refused: 1, first_counter: '1', last_counter: '2' },
        ];
      }
      if (/DISTINCT ON/.test(sql)) return [{ system_number: 'SYS1', first: true, irn: 'I1', name: 'INV/1', invoice_counter: '1' }, { system_number: 'SYS1', first: false, irn: 'I3', name: 'RINV/1', invoice_counter: '3' }];
      if (/JOIN invoice_lines l/.test(sql)) return [{ system_number: 'SYS1', tax_code: 'VAT15', base: '300.00', tax: '45.00' }];
      if (/FROM invoice_payments p JOIN invoices i/.test(sql)) return [{ system_number: 'SYS1', payment_mode: 'Card', registered: 2, collected: '460.00', waiting: 0, refused: 0 }];
      return [];
    });
    const out = await service(conn).daily(ctx, { date: '2026-12-01' });
    expect(out.kind).toBe('Z');
    expect(out.closed).toBe(true);
    const s = out.systems[0];
    expect(s.system_number).toBe('SYS1');
    expect(s.totals).toEqual({ registered: 3, net_untaxed: 300, net_tax: 45, net_total: 345, cancelled: 1, ready: 1, queued: 0, refused: 1, collected: 460 });
    expect(s.first).toEqual({ name: 'INV/1', irn: 'I1', counter: 1 });
    expect(s.last).toEqual({ name: 'RINV/1', irn: 'I3', counter: 3 });
    expect(s.documents.find((d: { document_type: string }) => d.document_type === 'INV').first_counter).toBe(1);
    // Days are matched in Ethiopian time.
    expect(conn.calls.some((c) => /AT TIME ZONE 'Africa\/Addis_Ababa'/.test(c.sql))).toBe(true);
  });

  it('refuses a day that has not started and a range that runs backwards', async () => {
    const conn = fakeConn(scope);
    await expect(service(conn).daily(ctx, { date: '2999-01-01' })).rejects.toThrow(/not started/);
    await expect(service(conn).register(ctx, { from: '2026-12-10', to: '2026-12-01' })).rejects.toThrow(/start date is after the end date/);
  });

  it('the register only lists documents that go to MoR and keeps the count apart from the money total', async () => {
    const conn = fakeConn([...scope,
      [/SELECT count\(\*\)::int AS documents/, () => [{ documents: 5, untaxed: '700.00', tax: '105.00', total: '805.00' }]],
      [/ORDER BY COALESCE\(i.eims_document_date, i.posted_at\) DESC/, () => [{ id: 'i1', name: 'INV/1', mor_day: new Date(2026, 11, 29) }]],
    ]);
    const out = await service(conn).register(ctx, { status: 'cancelled' });
    expect(out.meta.total).toBe(5);
    expect(out.totals).toEqual({ untaxed: 700, tax: 105, total: 805 });
    expect(out.data[0].mor_day).toBe('2026-12-29');
    const sql = conn.calls.find((c) => /AS documents/.test(c.sql))!;
    expect(sql.sql).toMatch(/i.eims_status <> 'not_required'/);
    // "cancelled" filters on the cancellation, not on a status value.
    expect(sql.params[3]).toBeNull();
    expect(sql.params[7]).toBe(true);
  });

  it('exports CSV with a BOM and neutralised formulas', async () => {
    const conn = fakeConn([...scope,
      [/LIMIT 10000/, () => [{ name: 'INV/1', document_type: 'INV', customer_name: '=HYPERLINK("x")', amount_total: '230.00', status: 'registered', mor_day: '2026-12-29' }]],
    ]);
    const f = await service(conn).registerExport(ctx, {}, 'csv');
    const body = String(f.body);
    expect(body.startsWith('\uFEFF')).toBe(true);
    expect(body).toContain('Registered');
    expect(body).not.toMatch(/,=HYPERLINK/);
    expect(f.name).toMatch(/^e-invoice-register-start-\d{4}-\d{2}-\d{2}\.csv$/);
  });
});
