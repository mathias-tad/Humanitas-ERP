import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { buildForecastTimeline, freeQty } from './forecast.rules';
import { ForecastService } from './forecast.service';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  return { query, calls };
}

const scopeQueries: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1', branch_id: null }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
];

const adminCtx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined,
  branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

describe('Forecast rules', () => {
  it('sorts moves by date, computes running balance, and finds runs_out_on', () => {
    const { timeline, runs_out_on } = buildForecastTimeline(10, [
      { id: 'm2', transfer_id: 't2', document_name: 'WH/IN/002', transfer_type: 'receipt', state: 'ready', scheduled_date: '2026-12-12', quantity: 5, direction: 'in' },
      { id: 'm1', transfer_id: 't1', document_name: 'WH/OUT/001', transfer_type: 'delivery', state: 'assigned', scheduled_date: '2026-12-10', partner_name: 'Abebe', quantity: 12, direction: 'out' },
    ]);
    expect(timeline.map((t) => t.document_name)).toEqual(['WH/OUT/001', 'WH/IN/002']);
    expect(timeline.map((t) => t.balance)).toEqual([-2, 3]);
    expect(runs_out_on).toBe('2026-12-10');
  });

  it('returns null runs_out_on when balance never goes below zero', () => {
    const { timeline, runs_out_on } = buildForecastTimeline(10, [
      { id: 'm1', transfer_id: 't1', document_name: 'WH/OUT/001', transfer_type: 'delivery', state: 'ready', scheduled_date: '2026-12-10', quantity: 10, direction: 'out' },
    ]);
    expect(timeline[0].balance).toBe(0);
    expect(runs_out_on).toBeNull();
  });
});

describe('ForecastService', () => {
  function svc(conn: ReturnType<typeof fakeConn>) {
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
    return new ForecastService(db, timeline);
  }

  it('computes on_hand, reserved, incoming, outgoing, forecast, min/max and timeline per warehouse', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Teff 50kg', sku: 'TF50', company_id: null, branch_id: null }]],
      [/FROM inventory_warehouses w WHERE/, () => [{ id: 'wh1', name: 'Main WH', code: 'MAIN' }]],
      [/FROM inventory_quants q/, () => [{ warehouse_id: 'wh1', on_hand: '10' }]],
      [/FROM inventory_moves m\s+JOIN inventory_transfers t/, () => [
        { id: 'm1', transfer_id: 'tf1', document_name: 'WH/OUT/001', transfer_type: 'delivery', transfer_state: 'ready', move_state: 'assigned', scheduled_date: '2026-12-10', partner_name: 'Abebe', quantity: '12', from_warehouse_id: 'wh1', to_warehouse_id: null },
        { id: 'm2', transfer_id: 'tf2', document_name: 'WH/IN/001', transfer_type: 'receipt', transfer_state: 'confirmed', move_state: 'confirmed', scheduled_date: '2026-12-15', partner_name: 'Supplier', quantity: '20', from_warehouse_id: null, to_warehouse_id: 'wh1' },
      ]],
      [/FROM inventory_orderpoints/, () => [{ warehouse_id: 'wh1', min_qty: '5', max_qty: '50' }]],
    ]);

    const res = await svc(conn).productForecast(adminCtx, 'p1');
    expect(res).toMatchObject({
      product: { id: 'p1', name: 'Teff 50kg', sku: 'TF50' },
      on_hand: 10,
      reserved: 12,
      incoming: 20,
      outgoing: 12,
      forecast: 18,
      min_qty: 5,
      max_qty: 50,
      runs_out_on: '2026-12-10',
    });
    expect(res.timeline).toHaveLength(2);
    expect(res.timeline[0]).toMatchObject({ document_name: 'WH/OUT/001', quantity: -12, balance: -2 });
    expect(res.timeline[1]).toMatchObject({ document_name: 'WH/IN/001', quantity: 20, balance: 18 });
  });

  it('counts a receipt from transit as incoming at the destination only, and reads the reordering rules', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Teff', sku: null, company_id: null, branch_id: null }]],
      [/FROM inventory_warehouses w WHERE/, () => [{ id: 'w1', name: 'Addis', code: 'ADD' }, { id: 'w2', name: 'Dire Dawa', code: 'DIR' }]],
      [/FROM inventory_quants q/, () => [{ warehouse_id: 'w1', on_hand: '6' }]],
      [/FROM inventory_moves m\s+JOIN inventory_transfers t/, () => [
        { id: 'm1', transfer_id: 'arr1', document_name: 'WH/INT/00002', transfer_type: 'internal', transfer_state: 'ready', move_state: 'draft', step: 'arrival', scheduled_date: '2026-12-11', quantity: '4', from_warehouse_id: 'w1', to_warehouse_id: 'w2' },
      ]],
    ]);
    const res = await svc(conn).productForecast(adminCtx, 'p1');
    const addis = res.warehouses.find((w) => w.warehouse_id === 'w1')!;
    const dire = res.warehouses.find((w) => w.warehouse_id === 'w2')!;
    expect([addis.outgoing, addis.forecast]).toEqual([0, 6]);
    expect([dire.incoming, dire.forecast]).toEqual([4, 4]);
    expect(res.timeline).toHaveLength(1);
    expect(conn.calls.some((c) => /FROM inventory_orderpoints/.test(c.sql))).toBe(true);
  });

  it('leaves damaged / quarantine stock out of the forecast and shows the stock free for a new order', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Teff', sku: null, company_id: null, branch_id: null }]],
      [/FROM inventory_warehouses w WHERE/, () => [{ id: 'w1', name: 'Addis', code: 'ADD' }]],
      // 10 on hand: 2 in the quarantine location, 5 held for another delivery.
      [/FROM inventory_quants q/, () => [{ warehouse_id: 'w1', on_hand: '10', staging: '2', held: '5' }]],
      [/FROM inventory_moves m\s+JOIN inventory_transfers t/, () => [
        { id: 'm1', transfer_id: 'tf1', document_name: 'WH/OUT/001', transfer_type: 'delivery', transfer_state: 'ready', move_state: 'assigned', scheduled_date: '2026-12-10', quantity: '5', from_warehouse_id: 'w1', to_warehouse_id: null },
      ]],
    ]);
    const res = await svc(conn).productForecast(adminCtx, 'p1');
    expect(res).toMatchObject({ on_hand: 10, staging: 2, held: 5, free: 3, outgoing: 5, forecast: 3 });
    expect(res.warehouses[0]).toMatchObject({ staging: 2, held: 5, free: 3, forecast: 3 });
    expect(res.timeline[0]).toMatchObject({ quantity: -5, balance: 3 });
    expect(conn.calls.find((c) => /FROM inventory_quants q/.test(c.sql))!.sql).toMatch(/is_staging/);
    expect(freeQty(4, 2, 5)).toBe(0);
  });

  it('refuses a product outside the non-admin company scope', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM products WHERE id = \$1/, () => [{ id: 'p2', name: 'Secret', company_id: 'c2', branch_id: null }]],
    ]);
    const restrictedCtx = { ...adminCtx, user: { ...adminCtx.user, role: 'staff', permissions: ['view_stock'] } } as CatalogContext;
    await expect(svc(conn).productForecast(restrictedCtx, 'p2')).rejects.toThrow(/not found/);
  });
});
