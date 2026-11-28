import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { ReplenishmentService } from './replenishment.service';
import { TransfersService } from './transfers.service';
import type { ValuationClient } from './valuation-client';
import {
  arrivalDate, dailyUsage, daysOfCover, forecastQty, orderGroup, qtyToOrder, snoozeUntil, suggestMinMax,
} from './replenishment.rules';

/**
 * Replenishment (featureslist §2): the forecast and what to order, demand-based min/max, grouping
 * orders into one transfer per supplier, automatic rules after stock goes out, and the scope (rule 16).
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

const adminCtx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: 'c1', branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
};
const BRANCH_B1 = 'bbbbbbbb-0000-0000-0000-00000000b001';
const BRANCH_B2 = 'bbbbbbbb-0000-0000-0000-00000000b002';
const branchCtx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u2', email: '', tenantId: 't1', tenantSlug: 't', role: 'manager', permissions: [] },
  companyHeader: 'c1', branchHeader: BRANCH_B1,
  client: { platform: 'web', device: 'desktop', info: {} },
};

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  return new ReplenishmentService(db, timeline);
}

/** A rule row as the figures query returns it. */
const ruleRow = (over: Record<string, unknown> = {}) => ({
  id: 'r1', product_id: 'p1', product_name: 'Teff', warehouse_id: 'wh1', warehouse_name: 'Main', min_qty: '10', max_qty: '50',
  multiple_qty: '0', route: 'buy', vendor_name: 'Abebe Farms', trigger_mode: 'auto', effective_lead_days: 3, on_hand: '4',
  incoming: '0', outgoing: '0', used: '60', company_id: null, branch_id: null, ...over,
});

describe('Replenishment rules', () => {
  it('forecasts on hand + incoming − outgoing', () => {
    expect(forecastQty(10, 5, 8)).toBe(7);
  });

  it('orders up to the maximum once the forecast falls below the minimum (Odoo min/max)', () => {
    expect(qtyToOrder({ min_qty: 10, max_qty: 50 }, 12)).toBe(0);
    expect(qtyToOrder({ min_qty: 10, max_qty: 50 }, 10)).toBe(0);
    expect(qtyToOrder({ min_qty: 10, max_qty: 50 }, 4)).toBe(46);
    // Rounded up to the order multiple (cartons of 12).
    expect(qtyToOrder({ min_qty: 10, max_qty: 50, multiple_qty: 12 }, 4)).toBe(48);
    // A 0/0 rule still covers what is promised beyond stock.
    expect(qtyToOrder({ min_qty: 0, max_qty: 0 }, -3)).toBe(3);
    expect(qtyToOrder({ min_qty: 0, max_qty: 0 }, 0)).toBe(0);
    // A maximum below the minimum is read as the minimum.
    expect(qtyToOrder({ min_qty: 10, max_qty: 5 }, 2)).toBe(8);
  });

  it('suggests min and max from real demand, and days of cover', () => {
    expect(dailyUsage(60, 30)).toBe(2);
    // 2 a day, 5 days lead + 3 days safety = 16; plus a week = 30.
    expect(suggestMinMax(2, 5)).toEqual({ min_qty: 16, max_qty: 30 });
    expect(suggestMinMax(0, 5)).toBeNull();
    expect(daysOfCover(30, 2)).toBe(15);
    expect(daysOfCover(30, 0)).toBeNull();
  });

  it('snoozes for a day, a week or a month (to the last day of a short month)', () => {
    expect(snoozeUntil('day', '2026-11-28')).toBe('2026-11-29');
    expect(snoozeUntil('week', '2026-11-28')).toBe('2026-12-05');
    expect(snoozeUntil('month', '2026-01-31')).toBe('2026-02-28');
    expect(arrivalDate('2026-11-28', 5)).toBe('2026-12-03');
  });

  it('groups orders by warehouse, route and supplier', () => {
    expect(orderGroup({ warehouse_id: 'w', vendor_name: ' Abebe ' })).toBe(orderGroup({ warehouse_id: 'w', vendor_name: 'abebe' }));
    expect(orderGroup({ warehouse_id: 'w', route: 'resupply', source_warehouse_id: 'a' }))
      .not.toBe(orderGroup({ warehouse_id: 'w', route: 'resupply', source_warehouse_id: 'b' }));
  });
});

describe('Replenishment service', () => {
  it('shows what to order with the demand, cover and a suggested min/max', async () => {
    const conn = fakeConn([...scopeQueries, [/count\(\*\)::int AS total/, () => [{ total: 1 }]], [/SELECT op\.\*/, () => [ruleRow()]]]);
    const page = await build(conn).list(adminCtx, {});
    const r = page.data[0] as Record<string, unknown>;
    expect(r.forecast).toBe(4);
    expect(r.qty_to_order).toBe(46);
    expect(r.daily_usage).toBe(2);
    expect(r.days_of_cover).toBe(2);
    // 2 a day over 3 days' lead + 2 days' safety = 10; plus a week = 24.
    expect(r.suggested).toEqual({ min_qty: 10, max_qty: 24 });
  });

  it('refuses a maximum below the minimum and a warehouse resupplying itself', async () => {
    const routes: Route[] = [
      ...scopeQueries,
      [/FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Teff', product_type: 'storable', has_variants: false, is_active: true, company_id: null, branch_id: null }]],
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ id: 'wh1', name: 'Main', company_id: null, branch_id: null }]],
    ];
    const s = build(fakeConn(routes));
    await expect(s.create(adminCtx, { product_id: 'p1', warehouse_id: 'wh1', min_qty: 10, max_qty: 5 })).rejects.toThrow(/maximum cannot be below/);
    await expect(s.create(adminCtx, { product_id: 'p1', warehouse_id: 'wh1', min_qty: 1, max_qty: 5, route: 'resupply', source_warehouse_id: 'wh1' }))
      .rejects.toThrow(/cannot resupply itself/);
  });

  it('orders into one draft receipt per supplier and remembers it on the rules', async () => {
    const rows: Record<string, ReturnType<typeof ruleRow>> = {
      r1: ruleRow(), r2: ruleRow({ id: 'r2', product_id: 'p2', on_hand: '0' }), r3: ruleRow({ id: 'r3', product_id: 'p3', vendor_name: 'Other PLC', on_hand: '1' }),
    };
    let n = 0;
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_orderpoints WHERE id = \$1/, (p) => [{ ...rows[String(p[0])] }]],
      [/WHERE op\.id = \$1/, (p) => [rows[String(p[0])]]],
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WH/IN/', n: ++n }]],
      [/INSERT INTO inventory_transfers/, () => [{ id: `t${n}` }]],
    ]);
    const res = await build(conn).order(adminCtx, { lines: [{ id: 'r1' }, { id: 'r2', quantity: 7 }, { id: 'r3' }] });
    expect(res.transfers.map((t) => [t.transfer_type, t.lines])).toEqual([['receipt', 2], ['receipt', 1]]);
    const header = conn.calls.find((c) => /INSERT INTO inventory_transfers/.test(c.sql))!;
    expect(header.params[1]).toBe('receipt');
    expect(header.params[4]).toBe('Abebe Farms');
    const moves = conn.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql)).map((c) => [c.params[2], c.params[4]]);
    expect(moves).toEqual([['p1', 46], ['p2', 7], ['p3', 49]]);
    expect(conn.calls.filter((c) => /SET last_ordered_at = now\(\)/.test(c.sql))).toHaveLength(3);
  });

  it('resupplies from another warehouse with an internal transfer', async () => {
    const row = ruleRow({ route: 'resupply', source_warehouse_id: 'wh2', vendor_name: null });
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_orderpoints WHERE id = \$1/, () => [row]],
      [/WHERE op\.id = \$1/, () => [row]],
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WH/INT/', n: 1 }]],
      [/INSERT INTO inventory_transfers/, () => [{ id: 't1' }]],
    ]);
    const res = await build(conn).order(adminCtx, { lines: [{ id: 'r1' }] });
    expect(res.transfers[0].transfer_type).toBe('internal');
    const header = conn.calls.find((c) => /INSERT INTO inventory_transfers/.test(c.sql))!;
    expect(header.params.slice(5, 7)).toEqual(['wh2', 'wh1']);
  });

  it('will not order when nothing is needed', async () => {
    const row = ruleRow({ on_hand: '60' });
    const conn = fakeConn([...scopeQueries, [/SELECT \* FROM inventory_orderpoints WHERE id = \$1/, () => [row]], [/WHERE op\.id = \$1/, () => [row]]]);
    await expect(build(conn).order(adminCtx, { lines: [{ id: 'r1' }] })).rejects.toThrow(/Nothing to order/);
  });

  it('keeps another branch\'s rules out of reach', async () => {
    const conn = fakeConn([...scopeQueries, [/SELECT \* FROM inventory_orderpoints WHERE id = \$1/, () => [{ id: 'r1', company_id: null, branch_id: BRANCH_B2 }]]]);
    await expect(build(conn).get(branchCtx, 'r1')).rejects.toThrow(/not found/);
  });

  it('snoozes a rule and refuses a date in the past', async () => {
    const row = ruleRow();
    const conn = fakeConn([...scopeQueries, [/SELECT \* FROM inventory_orderpoints WHERE id = \$1/, () => [row]], [/WHERE op\.id = \$1/, () => [row]]]);
    const s = build(conn);
    await s.snooze(adminCtx, 'r1', { period: 'week' });
    expect(conn.calls.find((c) => /SET snoozed_until/.test(c.sql))!.params[0]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await expect(s.snooze(adminCtx, 'r1', { until: '2020-01-01' })).rejects.toThrow(/after today/);
  });

  it('orders automatic rules as soon as a delivery takes the stock out', async () => {
    const row = ruleRow();
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_transfers WHERE id = \$1/, () => [{ id: 'tf1', name: 'WH/OUT/1', state: 'in_progress', transfer_type: 'delivery', from_warehouse_id: 'wh1', to_warehouse_id: null, company_id: null, branch_id: null }]],
      [/FROM inventory_moves m\s+JOIN products/, () => [{ id: 'm1', product_id: 'p1', lot_id: null, from_location_id: 'loc1', to_location_id: null, quantity: '2', unit_cost: '0', cost_price: '10' }]],
      [/SELECT id, quantity FROM inventory_quants/, () => [{ id: 'q', quantity: '6' }]],
      [/SELECT op\.id FROM inventory_orderpoints op/, () => [{ id: 'r1' }]],
      [/WHERE op\.id = \$1/, () => [row]],
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WH/IN/', n: 1 }]],
      [/INSERT INTO inventory_transfers/, () => [{ id: 'auto1' }]],
    ]);
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
    const valuation = { notify: jest.fn().mockResolvedValue(true) } as unknown as ValuationClient;
    const transfers = new TransfersService(db, timeline, valuation, new ReplenishmentService(db, timeline));
    await transfers.validate(adminCtx, 'tf1');
    const auto = conn.calls.find((c) => /INSERT INTO inventory_transfers/.test(c.sql))!;
    expect(auto.params[2]).toBe('Reorder rule (automatic)');
    expect(conn.calls.find((c) => /INSERT INTO inventory_moves/.test(c.sql))!.params[4]).toBe(46);
  });
});
