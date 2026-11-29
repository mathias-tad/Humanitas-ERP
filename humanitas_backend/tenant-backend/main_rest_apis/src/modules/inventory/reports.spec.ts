import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { InventoryReportsService } from './reports.service';
import { hideReportMoney } from './reports.money';
import {
  ageBucket, ageStock, counterAccuracy, daysBetween, expiryStatus, groupValuation, layersOutOfStep, movement, pivot, valuationUnitCost, varianceTotals,
} from './reports.rules';

/**
 * Inventory reports (featureslist §2): valuation by costing method, the moves pivot, stock aging,
 * slow movers, expiring lots and the stocktake variance audit; money hidden without
 * view_stock_valuation; and the company/branch scope (rule 16) passed as one array.
 */
type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  return { query, calls, transaction: jest.fn() };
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

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  return new InventoryReportsService(db, timeline);
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => iso(new Date(Date.now() - n * 86_400_000));

describe('Inventory report rules', () => {
  it('values a product by its costing method, with the stock cost and product cost as fallbacks', () => {
    expect(valuationUnitCost({ method: 'fifo', layer_qty: 10, layer_value: 250 })).toEqual({ unit_cost: 25, basis: 'layers' });
    expect(valuationUnitCost({ method: 'avco', average_cost: 22.5, layer_qty: 10, layer_value: 250 })).toEqual({ unit_cost: 22.5, basis: 'average' });
    expect(valuationUnitCost({ method: 'standard', cost_price: 30, layer_qty: 10, layer_value: 250 })).toEqual({ unit_cost: 30, basis: 'standard' });
    expect(valuationUnitCost({ method: 'fifo', layer_qty: 0, quant_cost: 21, cost_price: 30 })).toEqual({ unit_cost: 21, basis: 'stock_cost' });
    expect(valuationUnitCost({ method: 'avco', cost_price: 30 })).toEqual({ unit_cost: 30, basis: 'product_cost' });
  });

  it('groups valuation by product, category or warehouse, most valuable first, with each share', () => {
    const rows = [
      { product_id: 'p1', product_name: 'Milk', sku: 'M', category_id: 'c1', category_name: 'Dairy', warehouse_id: 'w1', warehouse_name: 'Main', quantity: 10, unit_cost: 5, value: 50 },
      { product_id: 'p1', product_name: 'Milk', sku: 'M', category_id: 'c1', category_name: 'Dairy', warehouse_id: 'w2', warehouse_name: 'Shop', quantity: 2, unit_cost: 5, value: 10 },
      { product_id: 'p2', product_name: 'Bread', sku: 'B', category_id: null, category_name: null, warehouse_id: 'w1', warehouse_name: 'Main', quantity: 20, unit_cost: 7, value: 140 },
    ];
    const byProduct = groupValuation(rows, 'product');
    expect(byProduct.map((g) => [g.label, g.quantity, g.value, g.share])).toEqual([['Bread', 20, 140, 70], ['Milk', 12, 60, 30]]);
    expect(byProduct[1].unit_cost).toBe(5);
    expect(groupValuation(rows, 'category').map((g) => g.label)).toEqual(['No category', 'Dairy']);
    const byWarehouse = groupValuation(rows, 'warehouse');
    expect(byWarehouse.map((g) => [g.label, g.products, g.value])).toEqual([['Main', 2, 190], ['Shop', 1, 10]]);
  });

  it('flags layers that do not hold the stock (not for standard cost)', () => {
    expect(layersOutOfStep('fifo', 10, 10)).toBe(false);
    expect(layersOutOfStep('fifo', 10, 8)).toBe(true);
    expect(layersOutOfStep('avco', 0, 3)).toBe(true);
    expect(layersOutOfStep('standard', 10, 0)).toBe(false);
  });

  it('pivots moves into rows and columns with totals, folding the tail into Others', () => {
    const p = pivot([
      { row: 'Milk', col: 'in', quantity: 10, value: 50, count: 2 },
      { row: 'Milk', col: 'out', quantity: 4, value: 20, count: 1 },
      { row: 'Bread', col: 'in', quantity: 30, value: 90, count: 3 },
    ], 'quantity');
    expect(p.cols).toEqual(['in', 'out']);
    expect(p.rows.map((r) => [r.key, r.values.in, r.values.out, r.total])).toEqual([['Bread', 30, 0, 30], ['Milk', 10, 4, 14]]);
    expect(p.col_totals).toEqual({ in: 40, out: 4 });
    expect(p.total).toBe(44);
    expect(pivot([{ row: 'Milk', col: 'in', value: 50 }, { row: 'Milk', col: 'out', value: 20.006 }], 'value').total).toBe(70.01);
    const months = pivot([{ row: '2026-11', col: 'in', count: 1 }, { row: '2026-09', col: 'in', count: 5 }], 'count', { rowDim: 'month' });
    expect(months.rows.map((r) => r.key)).toEqual(['2026-09', '2026-11']);
    const many = pivot(['a', 'b', 'c', 'd'].map((k, i) => ({ row: k, col: 'x', quantity: 10 - i })), 'quantity', { maxRows: 3 });
    expect(many.rows.map((r) => [r.key, r.total])).toEqual([['a', 10], ['b', 9], ['Others', 15]]);
    expect(many.total).toBe(34);
  });

  it('ages the stock on hand from its latest receipts (first in, first out)', () => {
    const today = '2026-11-29';
    expect(daysBetween('2026-11-01', today)).toBe(28);
    expect([ageBucket(0), ageBucket(30), ageBucket(31), ageBucket(90), ageBucket(181)]).toEqual(['d30', 'd30', 'd60', 'd90', 'older']);
    const a = ageStock(15, [
      { done_at: '2026-06-01', quantity: 100, unit_cost: 1 },
      { done_at: '2026-11-19', quantity: 10, unit_cost: 2 },
      { done_at: '2026-09-30', quantity: 10, unit_cost: 3 },
    ], today);
    // 10 from 10 days ago, then 5 of the 60-day-old receipt; the June receipt is long gone.
    expect(a.buckets.d30).toEqual({ quantity: 10, value: 20 });
    expect(a.buckets.d60).toEqual({ quantity: 5, value: 15 });
    expect(a.buckets.older.quantity).toBe(0);
    expect(a.oldest_days).toBe(60);
    expect(a.average_age_days).toBe(27);
    const unknown = ageStock(8, [{ done_at: '2026-11-28', quantity: 3, unit_cost: 4 }], today, 4);
    expect(unknown.unknown_age_qty).toBe(5);
    expect(unknown.buckets.older).toEqual({ quantity: 5, value: 20 });
  });

  it('calls stock dead, slow or moving from what went out in the window', () => {
    expect(movement({ on_hand: 50, out_qty: 0, window_days: 90 })).toMatchObject({ status: 'dead', days_of_cover: null });
    expect(movement({ on_hand: 300, out_qty: 90, window_days: 90 })).toMatchObject({ status: 'slow', days_of_cover: 300, daily_usage: 1, turnover: 0.3 });
    expect(movement({ on_hand: 30, out_qty: 90, window_days: 90 })).toMatchObject({ status: 'moving', days_of_cover: 30, turnover: 3 });
    expect(movement({ on_hand: 300, out_qty: 90, window_days: 90, slow_cover_days: 365 }).status).toBe('moving');
  });

  it('says how soon a lot expires', () => {
    expect(expiryStatus('2026-11-28', '2026-11-29')).toEqual({ days_left: -1, status: 'expired' });
    expect(expiryStatus('2026-12-06', '2026-11-29')).toEqual({ days_left: 7, status: 'week' });
    expect(expiryStatus('2026-12-29', '2026-11-29')).toEqual({ days_left: 30, status: 'month' });
    expect(expiryStatus('2027-02-01', '2026-11-29').status).toBe('later');
  });

  it('totals posted count lines and ranks who counted by accuracy', () => {
    const lines = [
      { counted_by: 'u1', counter_name: 'Abebe', variance: 0, unit_cost: 5 },
      { counted_by: 'u1', counter_name: 'Abebe', variance: -2, unit_cost: 5 },
      { counted_by: 'u2', counter_name: 'Sara', variance: 0, unit_cost: 5 },
      { counted_by: 'u2', counter_name: 'Sara', variance: 1, unit_cost: 3 },
      { counted_by: 'u2', counter_name: 'Sara', variance: 0, unit_cost: 3 },
    ];
    expect(varianceTotals(lines)).toEqual({ lines: 5, with_variance: 2, accuracy: 60, net_quantity: -1, gain_value: 3, loss_value: 10, net_value: -7 });
    expect(counterAccuracy(lines).map((c) => [c.name, c.lines, c.off, c.accuracy, c.value_off])).toEqual([['Abebe', 2, 1, 50, 10], ['Sara', 3, 1, 66.7, 3]]);
  });
});

describe('Inventory reports service', () => {
  it('values stock from the FIFO layers, the AVCO average and standard cost, and flags layers out of step', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_stock_on_hand s JOIN products p ON p.id = s.product_id LEFT JOIN product_categories/, () => [
        { product_id: 'p1', product_name: 'Milk', sku: 'M', category_id: 'cat', category_name: 'Dairy', cost_price: '30', warehouse_id: 'w1', warehouse_name: 'Main', quantity: '10', book_value: '200' },
        { product_id: 'p2', product_name: 'Bread', sku: 'B', category_id: null, category_name: null, cost_price: '8', warehouse_id: 'w1', warehouse_name: 'Main', quantity: '5', book_value: '35' },
        { product_id: 'p3', product_name: 'Salt', sku: 'S', category_id: null, category_name: null, cost_price: '2', warehouse_id: 'w1', warehouse_name: 'Main', quantity: '100', book_value: '150' },
      ]],
      [/FROM inventory_valuation_layers v/, () => [
        { product_id: 'p1', layer_qty: '10', layer_value: '250', oldest_layer: '2026-10-01' },
        { product_id: 'p2', layer_qty: '3', layer_value: '21' },
      ]],
      [/FROM inventory_product_config WHERE product_id = ANY/, () => [
        { product_id: 'p1', costing_method: 'fifo' }, { product_id: 'p2', costing_method: 'avco', average_cost: '7.5' }, { product_id: 'p3', costing_method: 'standard' },
      ]],
      [/SELECT s.product_id, COALESCE\(sum\(s.quantity\), 0\) AS quantity FROM inventory_stock_on_hand/, () => [
        { product_id: 'p1', quantity: '10' }, { product_id: 'p2', quantity: '5' }, { product_id: 'p3', quantity: '100' },
      ]],
    ]);
    const r = await build(conn).valuation(ctx, {});
    expect(conn.calls.find((c) => /FROM inventory_stock_on_hand s JOIN products/.test(c.sql))!.params).toHaveLength(4);
    expect(r.lines.map((l) => [l.product_name, l.method, l.unit_cost, l.value])).toEqual([['Milk', 'fifo', 25, 250], ['Salt', 'standard', 2, 200], ['Bread', 'avco', 7.5, 37.5]]);
    expect(r.totals).toEqual({ products: 3, quantity: 115, value: 487.5, book_value: 385 });
    expect(r.by_method.find((m) => m.method === 'avco')).toEqual({ method: 'avco', products: 1, value: 37.5 });
    expect(r.mismatches.map((m) => [m.product_name, m.on_hand, m.layer_qty])).toEqual([['Bread', 5, 3]]);
  });

  it('sends a non-admin\'s companies and branch to Postgres as ONE uuid[] parameter', async () => {
    const COMPANY = 'cccccccc-0000-0000-0000-00000000c001';
    const BRANCH = 'bbbbbbbb-0000-0000-0000-00000000b001';
    const manager: CatalogContext = {
      ...ctx, user: { sub: 'u2', email: '', tenantId: 't1', tenantSlug: 't', role: 'manager', permissions: [] }, companyHeader: COMPANY, branchHeader: BRANCH,
    };
    const conn = fakeConn([
      [/FROM users WHERE id = \$1/, () => [{ company_id: COMPANY }]],
      [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: COMPANY, is_default: true }]],
    ]);
    await build(conn).valuation(manager, {});
    const call = conn.calls.find((c) => /FROM inventory_stock_on_hand s JOIN products/.test(c.sql))!;
    expect(call.sql).toMatch(/s\.company_id = ANY\(\$5::uuid\[\]\)/);
    expect(call.sql).toMatch(/s\.branch_id = ANY\(\$5::uuid\[\]\)/);
    expect(call.params).toHaveLength(5);
    expect(call.params[4]).toEqual([COMPANY, BRANCH]);
    await build(conn).moves(manager, {});
    const moves = conn.calls.find((c) => /FROM inventory_moves m\s+JOIN products p/.test(c.sql))!;
    expect(moves.params).toHaveLength(7);
    expect(moves.params[6]).toEqual([COMPANY, BRANCH]);
  });

  it('values a past day from the ledger, moves between warehouses included', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/UNION ALL/, () => [{ product_id: 'p1', product_name: 'Milk', sku: 'M', cost_price: '30', warehouse_id: 'w1', warehouse_name: 'Main', quantity: '4', book_value: null }]],
      [/FROM inventory_product_config WHERE product_id = ANY/, () => [{ product_id: 'p1', costing_method: 'standard' }]],
    ]);
    const r = await build(conn).valuation(ctx, { at: '2026-01-31' });
    expect(r.as_of_today).toBe(false);
    expect(r.lines[0]).toMatchObject({ quantity: 4, unit_cost: 30, value: 120, book_value: null });
    expect(r.mismatches).toEqual([]);
    const ledger = conn.calls.find((c) => /UNION ALL/.test(c.sql))!;
    expect(ledger.params).toContain('2026-01-31');
    expect(ledger.sql).toMatch(/m\.done_at < \$5::date \+ interval '1 day'/);
  });

  it('builds the moves pivot only from fixed SQL dimensions, done moves that touch storage', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_moves m\s+JOIN products p/, () => [
        { row: 'Dairy', col: '2026-11', quantity: '12', value: '60', count: 3 },
        { row: 'Dairy', col: '2026-10', quantity: '8', value: '40', count: 2 },
      ]],
    ]);
    const r = await build(conn).moves(ctx, { rows: 'category', cols: 'month', measure: 'value', from: '2026-10-01', to: '2026-11-29' });
    expect(r.cols).toEqual(['2026-10', '2026-11']);
    expect(r.rows[0]).toEqual({ key: 'Dairy', values: { '2026-10': 40, '2026-11': 60 }, total: 100 });
    const sql = conn.calls.find((c) => /FROM inventory_moves m\s+JOIN products p/.test(c.sql))!.sql;
    expect(sql).toMatch(/COALESCE\(pc\.name, 'No category'\) AS row/);
    expect(sql).toMatch(/date_trunc\('month', m\.done_at\)/);
    expect(sql).toMatch(/m\.state = 'done'/);
    expect(sql).toMatch(/fl\.usage = 'internal' OR tl\.usage = 'internal'/);
    await expect(build(conn).moves(ctx, { rows: 'month', cols: 'month' })).rejects.toThrow(/different rows and columns/);
    await expect(build(conn).moves(ctx, { from: '2026-11-02', to: '2026-11-01' })).rejects.toThrow(/start date/);
  });

  it('ages stock per product and warehouse and totals the buckets', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_stock_on_hand s JOIN products p/, () => [{ product_id: 'p1', product_name: 'Milk', sku: 'M', warehouse_id: 'w1', warehouse_name: 'Main', quantity: '12', book_value: '60', cost_price: '5' }]],
      [/row_number\(\) OVER/, () => [
        { product_id: 'p1', warehouse_id: 'w1', quantity: '10', unit_cost: '5', done_at: daysAgo(5) },
        { product_id: 'p1', warehouse_id: 'w1', quantity: '10', unit_cost: '5', done_at: daysAgo(100) },
      ]],
    ]);
    const r = await build(conn).aging(ctx, {});
    expect(r.data[0].buckets.d30.quantity).toBe(10);
    expect(r.data[0].buckets.d180.quantity).toBe(2);
    expect(r.buckets.find((b) => b.key === 'd180')).toMatchObject({ quantity: 2, value: 10 });
    expect(r.totals).toEqual({ lines: 1, value: 60 });
  });

  it('lists dead stock first, then slow movers, by value', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_stock_on_hand s JOIN products p/, () => [
        { product_id: 'p1', product_name: 'Milk', quantity: '30', book_value: '150' },
        { product_id: 'p2', product_name: 'Old jam', quantity: '40', book_value: '400' },
        { product_id: 'p3', product_name: 'Rice', quantity: '500', book_value: '1000' },
      ]],
      [/AS out_qty/, () => [
        { product_id: 'p1', out_qty: '90', last_out: daysAgo(1) },
        { product_id: 'p3', out_qty: '90', last_out: daysAgo(10) },
      ]],
    ]);
    const r = await build(conn).slowMovers(ctx, {});
    expect(r.data.map((d) => [d.product_name, d.status])).toEqual([['Old jam', 'dead'], ['Rice', 'slow'], ['Milk', 'moving']]);
    expect(r.summary.find((s) => s.status === 'dead')).toEqual({ status: 'dead', products: 1, value: 400 });
    expect(r.data[1].days_since_out).toBe(10);
    const only = await build(conn).slowMovers(ctx, { status: 'slow' });
    expect(only.data.map((d) => d.product_name)).toEqual(['Rice']);
  });

  it('lists lots in stock that expire within the window, expired first', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_lots l/, () => [
        { lot_id: 'l1', lot_name: 'A1', product_name: 'Milk', expiry_date: daysAgo(2), quality_state: 'available', quantity: '5', value: '25', locations: 'WH/A1' },
        { lot_id: 'l2', lot_name: 'A2', product_name: 'Milk', expiry_date: daysAgo(-3), quality_state: 'available', quantity: '8', value: '40', locations: 'WH/A1' },
      ]],
    ]);
    const r = await build(conn).expiring(ctx, { within: 14 });
    expect(r.data.map((d) => [d.lot_name, d.status, d.days_left])).toEqual([['A1', 'expired', -2], ['A2', 'week', 3]]);
    expect(r.summary.find((s) => s.status === 'expired')).toEqual({ status: 'expired', lots: 1, quantity: 5, value: 25 });
    expect(conn.calls.find((c) => /FROM inventory_lots l/.test(c.sql))!.params[1]).toBe(14);
  });

  it('audits posted stocktakes per count, product (repeat offenders) and counter', async () => {
    const line = (count: string, product: string, variance: number, by = 'u1') => ({
      count_id: count, count_name: `CNT/${count}`, count_type: 'cycle', is_blind: false, posted_at: '2026-11-20T10:00:00Z', warehouse_name: 'Main',
      product_id: product, product_name: product === 'p1' ? 'Milk' : 'Bread', variance, unit_cost: 5, counted_by: by, counter_name: by === 'u1' ? 'Abebe' : 'Sara',
    });
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_count_lines x/, () => [line('1', 'p1', -2), line('1', 'p2', 0, 'u2'), line('2', 'p1', -1), line('2', 'p2', 1, 'u2')]],
    ]);
    const r = await build(conn).stocktakeVariance(ctx, { from: '2026-11-01', to: '2026-11-29' });
    expect(r.totals).toMatchObject({ counts: 2, lines: 4, with_variance: 3, accuracy: 25, loss_value: 15, gain_value: 5 });
    expect(r.counts.map((c) => [c.name, c.with_variance, c.accuracy])).toEqual([['CNT/1', 1, 50], ['CNT/2', 2, 0]]);
    expect(r.products[0]).toMatchObject({ product_name: 'Milk', times_off: 2, counts: 2, repeat: true, net_quantity: -3, value_off: 15 });
    expect(r.counters.map((c) => [c.name, c.accuracy])).toEqual([['Abebe', 0], ['Sara', 50]]);
  });

  it('exports each report as CSV, without money columns when values are hidden', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_lots l/, () => [{ lot_id: 'l1', lot_name: 'A1', product_name: 'Milk', sku: 'M', expiry_date: daysAgo(2), quality_state: 'available', quantity: '5', value: '25', locations: 'WH/A1' }]],
    ]);
    const svc = build(conn);
    const withMoney = await svc.exportCsv(ctx, 'expiring', {}, true);
    expect(withMoney.split('\n')[0]).toMatch(/,Value$/);
    const without = await svc.exportCsv(ctx, 'expiring', {}, false);
    expect(without.split('\n')[0]).not.toMatch(/Value/);
    expect(without.split('\n')[1]).toMatch(/^A1,Milk,M,/);
    await expect(svc.exportCsv(ctx, 'nope', {}, true)).rejects.toThrow(/Unknown report/);
  });
});

describe('Inventory reports money', () => {
  const req = (role: string, permissions: string[]) => ({ user: { role, permissions } }) as unknown as AuthenticatedRequest;
  it('drops values at any depth without view_stock_valuation, keeps quantities', () => {
    const report = { totals: { quantity: 5, value: 50 }, data: [{ label: 'Milk', quantity: 5, value: 50, unit_cost: 10 }], counters: [{ name: 'A', value_off: 3, lines: 2 }] };
    expect(hideReportMoney(req('manager', ['view_inventory_reports']), report)).toEqual({ totals: { quantity: 5 }, data: [{ label: 'Milk', quantity: 5 }], counters: [{ name: 'A', lines: 2 }] });
    expect(hideReportMoney(req('manager', ['view_stock_valuation']), report)).toEqual(report);
    expect(hideReportMoney(req('admin', []), report)).toEqual(report);
  });
});
