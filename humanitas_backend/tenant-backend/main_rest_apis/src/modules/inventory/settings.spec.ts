import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { InventorySettingsService, sampleNumber } from './settings.service';
import { InventoryOverviewService, dayRange, fillActivity } from './overview.service';

/**
 * Inventory settings, numbering and the overview (featureslist §2): settings belong to the company
 * in the switcher, numbering can change without reusing a number, and the overview fills its chart.
 */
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

const C1 = 'cccccccc-0000-0000-0000-0000000000c1';
const scopeQueries: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: C1 }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: C1, is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: C1 }]],
];

const adminCtx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: C1, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
};

const deps = (conn: ReturnType<typeof fakeConn>) => ({
  db: { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService,
  timeline: { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService,
});

describe('Inventory settings', () => {
  it('shows how the next number will look', () => {
    expect(sampleNumber('WH/IN/', 42)).toBe('WH/IN/00042');
    expect(sampleNumber('', 7)).toBe('7');
  });

  it('saves the company\'s own row, keeping the settings it did not touch', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_settings WHERE company_id IS NULL/, () => [{ id: 's0', company_id: null, default_costing_method: 'avco', default_removal_strategy: 'fefo', allow_negative_stock: false, expiry_warn_days: 30, low_stock_alert: true }]],
    ]);
    const { db, timeline } = deps(conn);
    await new InventorySettingsService(db, timeline).update(adminCtx, { allow_negative_stock: true });
    const insert = conn.calls.find((c) => /INSERT INTO inventory_settings/.test(c.sql))!;
    // company, costing (kept from the shared row), removal, negative (changed), expiry, low stock
    expect(insert.params.slice(0, 6)).toEqual([C1, 'avco', 'fefo', true, 30, true]);
    expect(insert.sql).toMatch(/DO UPDATE SET allow_negative_stock = EXCLUDED\.allow_negative_stock/);
  });

  it('lists the numbering with the company prefix, falling back to the shared one', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_sequences/, () => [
        { kind: 'receipt', prefix: 'WH/IN/', next_number: 5, company_id: null },
        { kind: 'receipt', prefix: 'AA/IN/', next_number: 12, company_id: C1 },
        { kind: 'delivery', prefix: 'WH/OUT/', next_number: 3, company_id: null },
        { kind: 'delivery', prefix: '', next_number: 9, company_id: C1 },
      ]],
      [/GROUP BY transfer_type/, () => [{ transfer_type: 'receipt', n: 2 }, { transfer_type: 'return_in', n: 1 }]],
    ]);
    const { db, timeline } = deps(conn);
    const res = await new InventorySettingsService(db, timeline).numbering(adminCtx);
    const receipt = res.data.find((d) => d.kind === 'receipt')!;
    expect([receipt.sample, receipt.own, receipt.open]).toEqual(['AA/IN/00012', true, 3]);
    // A company counter made without a prefix numbers with the shared prefix.
    expect(res.data.find((d) => d.kind === 'delivery')!.sample).toBe('WH/OUT/00009');
    expect(res.data.find((d) => d.kind === 'lot')!.sample).toBe('LOT/00001');
  });

  it('will not go back to a number that is already used', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_sequences/, () => [{ kind: 'receipt', prefix: 'WH/IN/', next_number: 20, company_id: C1 }]],
      [/SELECT 1 FROM inventory_transfers WHERE name = \$1/, (p) => (p[0] === 'WH/IN/00010' ? [{ '?column?': 1 }] : [])],
    ]);
    const { db, timeline } = deps(conn);
    const s = new InventorySettingsService(db, timeline);
    await expect(s.updateNumbering(adminCtx, 'receipt', { next_number: 10 })).rejects.toThrow(/already used/);
    await s.updateNumbering(adminCtx, 'receipt', { next_number: 15 });
    expect(conn.calls.find((c) => /INSERT INTO inventory_sequences/.test(c.sql))!.params).toEqual(['receipt', 'WH/IN/', 15, C1]);
    await expect(s.updateNumbering(adminCtx, 'nonsense', {})).rejects.toThrow(/Unknown kind/);
  });

  it('lists and renames each warehouse staging location within scope', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_warehouses w/, () => [{ id: 'w1', code: 'WH', name: 'Main' }]],
      [/FROM inventory_locations WHERE warehouse_id = \$1 AND is_staging = true/, () => [{ id: 'stg1', code: 'WH/QUARANTINE', name: 'Main Damaged / Quarantine' }]],
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ id: 'w1', code: 'WH', name: 'Main', company_id: C1, branch_id: null }]],
    ]);
    const { db, timeline } = deps(conn);
    const s = new InventorySettingsService(db, timeline);
    const list = await s.stagingLocations(adminCtx);
    expect(list.data).toEqual([{
      warehouse_id: 'w1', warehouse_code: 'WH', warehouse_name: 'Main',
      location_id: 'stg1', code: 'WH/QUARANTINE', name: 'Main Damaged / Quarantine',
    }]);
    const renamed = await s.renameStagingLocation(adminCtx, 'w1', 'QC Hold Area');
    expect(renamed.name).toBe('QC Hold Area');
    expect(conn.calls.find((c) => /UPDATE inventory_locations SET name = \$1/.test(c.sql))!.params[0]).toBe('QC Hold Area');
  });
});

describe('Inventory overview', () => {
  it('fills every day of the chart', () => {
    const days = dayRange('2026-11-28', 3);
    expect(days).toEqual(['2026-11-26', '2026-11-27', '2026-11-28']);
    expect(fillActivity([{ day: '2026-11-27', direction: 'in', moves: 4 }, { day: '2026-11-27', direction: 'out', moves: '2' }], days)).toEqual([
      { day: '2026-11-26', in: 0, out: 0, internal: 0 },
      { day: '2026-11-27', in: 4, out: 2, internal: 0 },
      { day: '2026-11-28', in: 0, out: 0, internal: 0 },
    ]);
  });

  it('counts what is to process and late per operation', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/GROUP BY t\.transfer_type/, () => [{ transfer_type: 'receipt', to_process: 4, late: 1, waiting: 0, in_progress: 2, done_today: 3 }]],
      [/inventory_stock_on_hand s/, () => [{ products: 12, quantity: '300', value: '4500', negative: 0 }]],
    ]);
    const { db, timeline } = deps(conn);
    const res = await new InventoryOverviewService(db, timeline).get(adminCtx);
    expect(res.operations.map((o) => o.transfer_type)).toEqual(['receipt', 'delivery', 'internal', 'return_in', 'return_out']);
    expect(res.operations[0]).toEqual({ transfer_type: 'receipt', to_process: 4, late: 1, waiting: 0, in_progress: 2, done_today: 3 });
    expect(res.operations[1].to_process).toBe(0);
    expect(res.stock).toEqual({ products: 12, quantity: 300, value: 4500, negative: 0 });
    expect(res.activity).toHaveLength(14);
  });
});
