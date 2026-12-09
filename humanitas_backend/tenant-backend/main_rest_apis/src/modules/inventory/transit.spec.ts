import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { InventoryRoutesService } from './routes.service';
import { TransfersService } from './transfers.service';
import { TransitService } from './transit.service';
import { StockService } from './stock.service';
import { ReplenishmentService } from './replenishment.service';
import type { ValuationClient } from './valuation-client';
import { daysInTransit, goesThroughTransit, isOverdue } from './transit.rules';

/**
 * Inter-warehouse transit (featureslist §2): a transfer between two warehouses ships into the
 * source warehouse's Transit location and is received at the other warehouse by a second step;
 * the In transit list shows what is on the road.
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

const scopeQueries: Route[] = [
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

const WH1 = { id: 'w1', code: 'ADD', name: 'Addis', stock_location_id: 'st1', transit_location_id: 'tr1', view_location_id: 'v1', company_id: 'c1', branch_id: null };
const WH2 = { id: 'w2', code: 'DIR', name: 'Dire Dawa', stock_location_id: 'st2', transit_location_id: 'tr2', view_location_id: 'v2', company_id: 'c1', branch_id: null };
const shipment = {
  id: 't1', name: 'WH/INT/00001', transfer_type: 'internal', state: 'ready', step: null, from_warehouse_id: 'w1', to_warehouse_id: 'w2',
  company_id: 'c1', branch_id: null, scheduled_date: null, responsible_user_id: null, notes: null,
};

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  const routes = new InventoryRoutesService(db, timeline);
  const valuation = { notify: jest.fn().mockResolvedValue(true) } as unknown as ValuationClient;
  return {
    transfers: new TransfersService(db, timeline, valuation, undefined, routes),
    transit: new TransitService(db, timeline),
    stock: new StockService(db, timeline),
    replenishment: new ReplenishmentService(db, timeline),
    valuation,
  };
}

function shippingConn(extra: Route[] = [], moves: Record<string, unknown>[] = [
  { id: 'm1', product_id: 'p1', lot_id: 'lot1', from_location_id: null, to_location_id: null, quantity: '4', unit_cost: '0', cost_price: '10' },
]) {
  return fakeConn([
    ...scopeQueries,
    ...extra,
    [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WH/INT/', n: 2 }]],
    [/INSERT INTO inventory_transfers/, () => [{ id: 'arr1' }]],
    [/SELECT \* FROM inventory_transfers WHERE id = \$1/, (p) => (p[0] === 't1' ? [shipment] : [])],
    [/FROM inventory_moves m\s+JOIN products/, () => moves],
    [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, (p) => [p[0] === 'w1' ? WH1 : WH2]],
    [/SELECT warehouse_id FROM inventory_locations WHERE id = \$1/, (p) => [{ warehouse_id: p[0] === 'bin2' ? 'w2' : 'w1' }]],
    [/SELECT id, quantity FROM inventory_quants/, (p) => (p[1] === 'st1' ? [{ id: 'q1', quantity: '10' }] : [])],
  ]);
}

describe('Transit rules', () => {
  it('sends only an unsplit internal transfer between two different warehouses through transit', () => {
    const t = { transfer_type: 'internal', from_warehouse_id: 'w1', to_warehouse_id: 'w2', step: null };
    expect(goesThroughTransit(t, true)).toBe(true);
    expect(goesThroughTransit(t, undefined)).toBe(true);
    expect(goesThroughTransit(t, false)).toBe(false);
    expect(goesThroughTransit({ ...t, to_warehouse_id: 'w1' }, true)).toBe(false);
    expect(goesThroughTransit({ ...t, step: 'arrival' }, true)).toBe(false);
    expect(goesThroughTransit({ ...t, transfer_type: 'delivery' }, true)).toBe(false);
    expect(goesThroughTransit({ ...t, to_warehouse_id: null }, true)).toBe(false);
  });

  it('counts whole days on the road and flags them after the alert days', () => {
    const now = new Date('2026-12-09T12:00:00Z');
    expect(daysInTransit('2026-12-01T08:00:00Z', now)).toBe(8);
    expect(daysInTransit('2026-12-09T11:00:00Z', now)).toBe(0);
    expect(daysInTransit('2026-12-10T11:00:00Z', now)).toBe(0);
    expect(daysInTransit(null, now)).toBeNull();
    expect(isOverdue(8, 7)).toBe(true);
    expect(isOverdue(7, 7)).toBe(false);
    expect(isOverdue(30, 0)).toBe(false);
    expect(isOverdue(null, 7)).toBe(false);
  });
});

describe('Shipping between warehouses', () => {
  it('ships into the source Transit location and creates the receipt at the other warehouse', async () => {
    const conn = shippingConn();
    const { transfers, valuation } = build(conn);
    const res = await transfers.validate(ctx, 't1') as unknown as { next: { id: string; step: string } };

    // The stock left Addis stock and went into Addis Transit, not into Dire Dawa.
    expect(conn.calls.find((c) => /UPDATE inventory_quants SET quantity = \$1, updated_at/.test(c.sql))!.params).toEqual([6, 'q1']);
    const into = conn.calls.find((c) => /INSERT INTO inventory_quants/.test(c.sql))!;
    expect(into.params.slice(0, 4)).toEqual(['p1', 'tr1', 'lot1', 4]);
    expect(conn.calls.some((c) => /INSERT INTO inventory_quants/.test(c.sql) && c.params[1] === 'st2')).toBe(false);

    // The receipt step: ready, at Dire Dawa, chained to the shipment, with the same lot and quantity.
    const arrival = conn.calls.find((c) => /INSERT INTO inventory_transfers/.test(c.sql))!;
    expect(arrival.sql).toMatch(/'internal', 'ready', 'arrival'/);
    expect(arrival.params.slice(1, 4)).toEqual(['WH/INT/00001', 'w1', 'w2']);
    const line = conn.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql)).pop()!;
    expect(line.params.slice(0, 6)).toEqual(['arr1', 'p1', 'lot1', 'tr1', 'st2', '4']);
    expect(conn.calls.some((c) => /SET step = 'dispatch', chain_id = \$1, next_transfer_id = \$2/.test(c.sql))).toBe(true);
    expect(res.next).toMatchObject({ id: 'arr1', step: 'arrival' });

    // Location to location: the valuation engine keeps the value (nothing consumed).
    const sent = (valuation.notify as jest.Mock).mock.calls[0][1];
    expect(sent[0]).toMatchObject({ from_location_id: 'st1', to_location_id: 'tr1' });
  });

  it('keeps a line pointed at a bin of the other warehouse for the receipt', async () => {
    const conn = shippingConn([], [
      { id: 'm1', product_id: 'p1', lot_id: null, from_location_id: null, to_location_id: 'bin2', quantity: '2', unit_cost: '0', cost_price: '10' },
    ]);
    await build(conn).transfers.validate(ctx, 't1');
    const line = conn.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql)).pop()!;
    expect(line.params.slice(3, 5)).toEqual(['tr1', 'bin2']);
  });

  it('creates the Transit location of an older warehouse on first use', async () => {
    const conn = shippingConn([
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, (p) => [p[0] === 'w1' ? { ...WH1, transit_location_id: null } : WH2]],
      [/INSERT INTO inventory_locations/, () => [{ id: 'newtr' }]],
    ]);
    await build(conn).transfers.validate(ctx, 't1');
    const loc = conn.calls.find((c) => /INSERT INTO inventory_locations/.test(c.sql))!;
    expect(loc.sql).toMatch(/'transit'/);
    expect(loc.params.slice(0, 4)).toEqual(['w1', 'v1', 'ADD/TRANSIT', 'Addis Transit']);
    expect(conn.calls.find((c) => /INSERT INTO inventory_quants/.test(c.sql))!.params[1]).toBe('newtr');
  });

  it('moves in one step when the company turned transit off', async () => {
    const conn = shippingConn([
      [/SELECT \* FROM inventory_settings WHERE company_id = \$1/, () => [{ company_id: 'c1', transit_between_warehouses: false }]],
    ]);
    await build(conn).transfers.validate(ctx, 't1');
    expect(conn.calls.find((c) => /INSERT INTO inventory_quants/.test(c.sql))!.params.slice(0, 2)).toEqual(['p1', 'st2']);
    expect(conn.calls.some((c) => /INSERT INTO inventory_transfers/.test(c.sql))).toBe(false);
  });

  it('will not cancel a receipt from transit: the goods have left already', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ ...shipment, id: 'arr1', step: 'arrival', previous_transfer_id: 't1' }]],
    ]);
    await expect(build(conn).transfers.cancel(ctx, 'arr1')).rejects.toThrow(/already on the road/);
    expect(conn.calls.some((c) => /SET state = 'cancelled'/.test(c.sql))).toBe(false);
  });
});

describe('In transit list', () => {
  const listConn = (extra: Route[] = []) => fakeConn([
    ...scopeQueries,
    ...extra,
    [/FROM inventory_transfers t\s+LEFT JOIN inventory_transfers prev/, () => [
      { id: 'arr1', name: 'WH/INT/00002', origin: 'WH/INT/00001', state: 'ready', from_warehouse_id: 'w1', to_warehouse_id: 'w2',
        from_warehouse_name: 'Addis', to_warehouse_name: 'Dire Dawa', shipped_at: '2020-01-01T00:00:00Z', lines: 1, quantity: '4', stock_value: '40' },
    ]],
    [/FROM inventory_quants q\s+JOIN inventory_locations loc/, () => [
      { product_id: 'p1', product_name: 'Teff', sku: 'T1', lot_id: null, lot_name: null, location_id: 'tr1', location_code: 'ADD/TRANSIT',
        warehouse_id: 'w1', warehouse_name: 'Addis', quantity: '6', unit_cost: '10', expected: '4' },
    ]],
  ]);

  it('lists shipments with their age and what Transit holds that no receipt expects', async () => {
    const conn = listConn();
    const res = await build(conn).transit.list(ctx, {});
    expect(res.alert_days).toBe(7);
    expect(res.data[0]).toMatchObject({ name: 'WH/INT/00002', origin: 'WH/INT/00001', overdue: true, lines: 1, quantity: 4, stock_value: 40 });
    expect(res.stock[0]).toMatchObject({ product_name: 'Teff', quantity: 6, stock_value: 60, unclaimed: 2 });
    expect(res.totals).toEqual({ shipments: 1, overdue: 1, quantity: 6, unclaimed: 2, value: 60 });
    const sql = conn.calls.find((c) => /LEFT JOIN inventory_transfers prev/.test(c.sql))!.sql;
    expect(sql).toMatch(/t\.step = 'arrival'/);
    expect(sql).toMatch(/t\.state NOT IN \('done', 'cancelled'\)/);
  });

  it('uses the company alert days and hides money from people without the valuation permission', async () => {
    const conn = listConn([[/SELECT \* FROM inventory_settings WHERE company_id = \$1/, () => [{ company_id: 'c1', transit_alert_days: 0 }]]]);
    const res = await build(conn).transit.list(ctx, {});
    expect(res.data[0].overdue).toBe(false);
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { hideMoney } = require('./inventory.controllers');
    const picker = { user: { sub: 'u', role: 'staff', permissions: ['view_transfers'] } };
    const hidden = { ...hideMoney(picker, res), stock: hideMoney(picker, res.stock) };
    expect(hidden.data[0]).not.toHaveProperty('stock_value');
    expect(hidden.stock[0]).not.toHaveProperty('stock_value');
    expect(hidden.stock[0]).not.toHaveProperty('unit_cost');
    expect(hidden.totals).not.toHaveProperty('value');
  });

  it('limits the list to the companies and branches in scope for a non-admin', async () => {
    const conn = fakeConn([
      [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1', branch_id: null }]],
      [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
      [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
    ]);
    const staff = { ...ctx, user: { ...ctx.user!, role: 'staff', permissions: ['view_transfers'] } } as CatalogContext;
    await build(conn).transit.list(staff, {});
    const shipments = conn.calls.find((c) => /LEFT JOIN inventory_transfers prev/.test(c.sql))!;
    // The scope filter is ONE uuid[] parameter (rule 24.30), after the warehouse and search ones.
    expect(shipments.params).toHaveLength(3);
    expect(Array.isArray(shipments.params[2])).toBe(true);
    const held = conn.calls.find((c) => /FROM inventory_quants q\s+JOIN inventory_locations loc/.test(c.sql))!;
    expect(held.params).toHaveLength(3);
  });
});

describe('On hand never counts goods on the road or scrapped (rule 24.32)', () => {
  it('totals a product only over storage locations, still listing its Transit and scrap rows', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM products WHERE id = \$1/, () => [{ id: 'p1', has_variants: false, company_id: null, branch_id: null }]],
      [/FROM inventory_stock_on_hand s WHERE/, () => [
        { location_id: 'st1', usage: 'internal', quantity: '6', reserved_quantity: '1', free_quantity: '5', stock_value: '60' },
        { location_id: 'tr1', usage: 'transit', quantity: '4', reserved_quantity: '0', free_quantity: '4', stock_value: '40' },
        { location_id: 'sc1', usage: 'scrap', quantity: '2', reserved_quantity: '0', free_quantity: '2', stock_value: '20' },
      ]],
    ]);
    const res = await build(conn).stock.forProduct(ctx, 'p1');
    expect(res.data).toHaveLength(3);
    expect(res.totals).toEqual({ quantity: 6, reserved: 1, free: 5, value: 60 });
  });

  it('keeps Transit and scrap out of the per-product summary and scrap out of the stock list', async () => {
    const conn = fakeConn([...scopeQueries, [/count\(\*\)::int AS total/, () => [{ total: 0 }]]]);
    const { stock } = build(conn);
    await stock.summary(ctx, {} as never);
    await stock.list(ctx, {} as never);
    const sql = conn.calls.filter((c) => /FROM inventory_stock_on_hand s/.test(c.sql)).map((c) => c.sql);
    expect(sql.find((q) => /GROUP BY s.product_id, s.product_name/.test(q))).toMatch(/s\.usage = 'internal'/);
    expect(sql.find((q) => /ORDER BY s.product_name, s.location_code/.test(q))).toMatch(/s\.usage IN \('internal', 'transit'\)/);
  });
});

describe('Goods on the road in the forecast', () => {
  it('counts a receipt from transit as incoming at the destination, never as outgoing at the source again', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Teff', has_variants: false, company_id: null, branch_id: null }]],
      [/FROM inventory_moves m JOIN inventory_transfers t/, () => [
        { transfer_id: 'arr1', name: 'WH/INT/00002', transfer_type: 'internal', state: 'ready', step: 'arrival', from_warehouse_id: 'w1', to_warehouse_id: 'w2', quantity: '4' },
      ]],
      [/FROM inventory_quants q JOIN inventory_locations loc/, () => [{ warehouse_id: 'w1', warehouse_name: 'Addis', on_hand: '6' }]],
    ]);
    const res = await build(conn).replenishment.forecast(ctx, 'p1');
    const addis = res.warehouses.find((w) => w.warehouse_id === 'w1')!;
    const dire = res.warehouses.find((w) => w.warehouse_id === 'w2')!;
    expect([addis.outgoing, addis.forecast]).toEqual([0, 6]);
    expect([dire.incoming, dire.forecast]).toEqual([4, 4]);
  });

  it('leaves receipts from transit out of the outgoing figures of the reorder rules', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    for (const f of ['replenishment.service.ts', 'overview.service.ts']) {
      const src = fs.readFileSync(path.join(__dirname, f), 'utf8');
      expect(src).toMatch(/t\.from_warehouse_id = op\.warehouse_id AND t\.step IS DISTINCT FROM 'arrival'/);
    }
  });
});
