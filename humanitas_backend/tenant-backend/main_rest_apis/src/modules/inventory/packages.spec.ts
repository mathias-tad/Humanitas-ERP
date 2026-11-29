import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { InventoryPackagesService } from './packages.service';
import { TransfersService } from './transfers.service';
import type { ValuationClient } from './valuation-client';
import { canPutInPack, contentsSummary, packProblem, packageWhere } from './packages.rules';

/**
 * Packages and pallets (featureslist §2): pack, unpack and move a whole package through the
 * ledger, put a transfer's lines in a pack, add a whole package to a transfer, and stock taken out
 * without naming a package uses loose stock first, then packed stock.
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

const PKG = { id: 'k1', name: 'PACK00001', package_type: 'pallet', location_id: null, is_active: true, company_id: 'c1', branch_id: null };
const LOC = { id: 'bin1', code: 'WH/A1', usage: 'internal', is_active: true, warehouse_id: 'w1', company_id: 'c1' };
const PRODUCT = { id: 'p1', name: 'Teff', product_type: 'goods', has_variants: false, is_active: true, company_id: 'c1' };

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  const valuation = { notify: jest.fn().mockResolvedValue(true) } as unknown as ValuationClient;
  return { packages: new InventoryPackagesService(db, timeline), transfers: new TransfersService(db, timeline, valuation) };
}

let moveId = 0;
const moveInsert: Route = [/INSERT INTO inventory_moves/, () => [{ id: `mv${++moveId}` }]];

describe('Package rules', () => {
  it('refuses packing what is not loose there, untracked lots, twice the same line and zero', () => {
    const loose = { 'p1|': 10, 'p2|lotA': 3 };
    const tracking = { p1: 'none', p2: 'lot', p3: 'serial' };
    expect(packProblem([{ product_id: 'p1', quantity: 4 }, { product_id: 'p2', lot_id: 'lotA', quantity: 3 }], loose, tracking)).toBeNull();
    expect(packProblem([{ product_id: 'p1', quantity: 11 }], loose, tracking, { p1: 'Teff' })).toBe('Teff: only 10 loose here to pack');
    expect(packProblem([{ product_id: 'p2', quantity: 1 }], loose, tracking, { p2: 'Milk' })).toMatch(/tracked by lot/);
    expect(packProblem([{ product_id: 'p3', lot_id: 's1', quantity: 2 }], { 'p3|s1': 5 }, tracking)).toMatch(/one item/);
    expect(packProblem([{ product_id: 'p1', quantity: 1 }, { product_id: 'p1', quantity: 1 }], loose, tracking)).toMatch(/twice/);
    expect(packProblem([{ product_id: 'p1', quantity: 0 }], loose, tracking)).toMatch(/more than zero/);
    expect(packProblem([], loose, tracking)).toMatch(/Choose/);
  });

  it('says where a package is and what it holds', () => {
    expect(packageWhere([])).toEqual({ location_id: null, state: 'empty' });
    expect(packageWhere([{ location_id: 'a', quantity: 2 }, { location_id: 'a', quantity: 1 }])).toEqual({ location_id: 'a', state: 'in_use' });
    expect(packageWhere([{ location_id: 'a', quantity: 2 }, { location_id: 'b', quantity: 1 }]).state).toBe('split');
    expect(contentsSummary([{ product_id: 'p1', quantity: '4' }, { product_id: 'p1', quantity: 2 }, { product_id: 'p2', quantity: 1 }]).text).toBe('2 products · 7 units');
    expect(contentsSummary([]).text).toBe('Empty');
    expect([canPutInPack('receipt'), canPutInPack('internal', 'pick'), canPutInPack('delivery'), canPutInPack('internal', 'ship')]).toEqual([true, true, false, false]);
  });
});

describe('Packages service', () => {
  it('numbers a new package from the package sequence', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'PACK', n: 7 }]],
      [/INSERT INTO inventory_packages/, (p) => [{ ...PKG, name: p[0], package_type: p[1] }]],
    ]);
    const r = await build(conn).packages.create(ctx, { package_type: 'pallet' });
    expect(r).toMatchObject({ name: 'PACK00007', package_type: 'pallet', state: 'empty', summary: 'Empty' });
  });

  it('packs loose stock into the package in the same location, through the ledger', async () => {
    moveId = 0;
    const conn = fakeConn([
      ...scopeQueries, moveInsert,
      [/SELECT \* FROM inventory_packages WHERE id = \$1/, () => [PKG]],
      [/SELECT \* FROM inventory_locations WHERE id = \$1/, () => [LOC]],
      [/FROM products WHERE id = \$1/, () => [PRODUCT]],
      [/SELECT COALESCE\(sum\(quantity\), 0\) AS qty FROM inventory_quants[\s\S]*package_id IS NULL/, () => [{ qty: '10' }]],
      [/SELECT id, quantity FROM inventory_quants/, (p) => (p[3] === null ? [{ id: 'loose', quantity: '10' }] : [])],
    ]);
    await build(conn).packages.pack(ctx, 'k1', { location_id: 'bin1', lines: [{ product_id: 'p1', quantity: 4 }] });
    const move = conn.calls.find((c) => /INSERT INTO inventory_moves/.test(c.sql))!;
    expect(move.sql).toMatch(/'package'/);
    expect([move.params[2], move.params[3], move.params[10], move.params[11]]).toEqual(['bin1', 'bin1', null, 'k1']);
    // Loose side down by 4, a new quant in the package up by 4.
    expect(conn.calls.find((c) => /UPDATE inventory_quants SET quantity = \$1, updated_at/.test(c.sql))!.params).toEqual([6, 'loose']);
    const insert = conn.calls.find((c) => /INSERT INTO inventory_quants/.test(c.sql))!;
    expect([insert.params[1], insert.params[3], insert.params[7]]).toEqual(['bin1', 4, 'k1']);
    expect(conn.calls.some((c) => /UPDATE inventory_packages SET location_id = \$1/.test(c.sql) && c.params[0] === 'bin1')).toBe(true);
  });

  it('refuses to pack more than is loose, or into a package somewhere else', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_packages WHERE id = \$1/, () => [{ ...PKG, location_id: 'bin9' }]],
      [/SELECT \* FROM inventory_locations WHERE id = \$1/, () => [LOC]],
    ]);
    await expect(build(conn).packages.pack(ctx, 'k1', { location_id: 'bin1', lines: [{ product_id: 'p1', quantity: 1 }] })).rejects.toThrow(/another location/);
    const conn2 = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_packages WHERE id = \$1/, () => [PKG]],
      [/SELECT \* FROM inventory_locations WHERE id = \$1/, () => [LOC]],
      [/FROM products WHERE id = \$1/, () => [PRODUCT]],
      [/SELECT COALESCE\(sum\(quantity\), 0\) AS qty FROM inventory_quants/, () => [{ qty: '2' }]],
    ]);
    await expect(build(conn2).packages.pack(ctx, 'k1', { location_id: 'bin1', lines: [{ product_id: 'p1', quantity: 3 }] })).rejects.toThrow(/only 2 loose/);
  });

  it('moves the whole package, keeping it whole, and unpacks it back to loose', async () => {
    moveId = 0;
    const contents = [{ product_id: 'p1', lot_id: null, location_id: 'bin1', quantity: '4' }, { product_id: 'p2', lot_id: 'l1', location_id: 'bin1', quantity: '2' }];
    const conn = fakeConn([
      ...scopeQueries, moveInsert,
      [/SELECT \* FROM inventory_packages WHERE id = \$1/, () => [{ ...PKG, location_id: 'bin1' }]],
      [/SELECT \* FROM inventory_locations WHERE id = \$1/, () => [{ ...LOC, id: 'bin2', code: 'WH/B2' }]],
      [/FROM inventory_quants q\s+JOIN products p ON p.id = q.product_id\s+LEFT JOIN inventory_lots/, () => contents],
      [/SELECT id, quantity FROM inventory_quants/, (p) => (p[1] === 'bin1' ? [{ id: `q-${String(p[0])}`, quantity: p[0] === 'p1' ? '4' : '2' }] : [])],
    ]);
    await build(conn).packages.move(ctx, 'k1', { location_id: 'bin2' });
    const moves = conn.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql));
    expect(moves.map((c) => [c.params[0], c.params[2], c.params[3], c.params[10], c.params[11]])).toEqual([
      ['p1', 'bin1', 'bin2', 'k1', 'k1'], ['p2', 'bin1', 'bin2', 'k1', 'k1'],
    ]);
    const quantSelects = conn.calls.filter((c) => /SELECT id, quantity FROM inventory_quants/.test(c.sql));
    expect(quantSelects.every((c) => c.params[3] === 'k1')).toBe(true);
    expect(conn.calls.some((c) => /UPDATE inventory_packages SET location_id = \$1/.test(c.sql) && c.params[0] === 'bin2')).toBe(true);

    moveId = 0;
    const conn2 = fakeConn([
      ...scopeQueries, moveInsert,
      [/SELECT \* FROM inventory_packages WHERE id = \$1/, () => [{ ...PKG, location_id: 'bin1' }]],
      [/FROM inventory_quants q\s+JOIN products p ON p.id = q.product_id\s+LEFT JOIN inventory_lots/, () => contents],
      [/SELECT id, quantity FROM inventory_quants/, (p) => (p[3] === 'k1' ? [{ id: `q-${String(p[0])}`, quantity: p[0] === 'p1' ? '4' : '2' }] : [])],
    ]);
    await build(conn2).packages.unpack(ctx, 'k1');
    const unpacks = conn2.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql));
    expect(unpacks.map((c) => [c.params[2], c.params[3], c.params[10], c.params[11]])).toEqual([['bin1', 'bin1', 'k1', null], ['bin1', 'bin1', 'k1', null]]);
    expect(conn2.calls.some((c) => /SET location_id = NULL/.test(c.sql))).toBe(true);
  });

  it('puts the open lines of a receipt in a new package, but not a delivery', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ id: 't1', name: 'WH/IN/00001', transfer_type: 'receipt', state: 'draft', company_id: 'c1' }]],
      [/SELECT id FROM inventory_moves WHERE transfer_id = \$1/, () => [{ id: 'm1' }, { id: 'm2' }]],
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'PACK', n: 3 }]],
      [/INSERT INTO inventory_packages/, (p) => [{ ...PKG, id: 'k3', name: p[0] }]],
    ]);
    const r = await build(conn).packages.putInPack(ctx, 't1', {});
    expect(r.lines).toBe(2);
    expect(conn.calls.find((c) => /SET result_package_id = \$1/.test(c.sql))!.params).toEqual(['k3', ['m1', 'm2']]);
    const conn2 = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ id: 't2', name: 'WH/OUT/00001', transfer_type: 'delivery', state: 'draft', company_id: 'c1' }]],
    ]);
    await expect(build(conn2).packages.putInPack(ctx, 't2', {})).rejects.toThrow(/Pick or Pack step/);
  });

  it('adds a whole package to a transfer of its warehouse, once', async () => {
    const contents = [{ product_id: 'p1', lot_id: null, location_id: 'bin1', quantity: '4' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ id: 't1', name: 'WH/INT/00001', transfer_type: 'internal', state: 'draft', from_warehouse_id: 'w1', company_id: 'c1' }]],
      [/SELECT \* FROM inventory_packages WHERE id = \$1/, () => [{ ...PKG, location_id: 'bin1' }]],
      [/FROM inventory_quants q\s+JOIN products p ON p.id = q.product_id\s+LEFT JOIN inventory_lots/, () => contents],
      [/SELECT warehouse_id, code FROM inventory_locations/, () => [{ warehouse_id: 'w1', code: 'WH/A1' }]],
    ]);
    const r = await build(conn).packages.addPackage(ctx, 't1', { package_id: 'k1' });
    expect(r.lines).toBe(1);
    const insert = conn.calls.find((c) => /INSERT INTO inventory_moves/.test(c.sql))!;
    expect([insert.params[4], insert.params[5], insert.params[9], insert.params[10]]).toEqual(['bin1', '4', 'k1', 'k1']);
    const conn2 = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ id: 't1', name: 'WH/INT/00001', transfer_type: 'internal', state: 'draft', from_warehouse_id: 'w2', company_id: 'c1' }]],
      [/SELECT \* FROM inventory_packages WHERE id = \$1/, () => [{ ...PKG, location_id: 'bin1' }]],
      [/FROM inventory_quants q\s+JOIN products p ON p.id = q.product_id\s+LEFT JOIN inventory_lots/, () => contents],
      [/SELECT warehouse_id, code FROM inventory_locations/, () => [{ warehouse_id: 'w1', code: 'WH/A1' }]],
    ]);
    await expect(build(conn2).packages.addPackage(ctx, 't1', { package_id: 'k1' })).rejects.toThrow(/not in this transfer's warehouse/);
  });
});

describe('Stock out of packed stock', () => {
  it('a delivery without a package takes loose stock first, then packed stock', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ id: 'd1', name: 'WH/OUT/00001', transfer_type: 'delivery', state: 'draft', from_warehouse_id: 'w1', company_id: 'c1' }]],
      [/SELECT m\.\*, p\.cost_price/, () => [{ id: 'dm1', product_id: 'p1', product_name: 'Teff', quantity: '5', from_location_id: 'bin1', to_location_id: null, lot_id: null, cost_price: '1' }]],
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ id: 'w1', name: 'Main', stock_location_id: 'st1' }]],
      [/SELECT id, quantity FROM inventory_quants/, () => [{ id: 'loose', quantity: '2' }]],
      [/SELECT id, quantity, package_id FROM inventory_quants/, () => [{ id: 'packed1', quantity: '2', package_id: 'k1' }, { id: 'packed2', quantity: '9', package_id: 'k2' }]],
    ]);
    await build(conn).transfers.validate(ctx, 'd1');
    const updates = conn.calls.filter((c) => /UPDATE inventory_quants SET quantity = \$1, updated_at/.test(c.sql)).map((c) => c.params);
    // 2 of package k1, then 1 of package k2, and the loose quant to zero.
    expect(updates).toEqual([[0, 'packed1'], [8, 'packed2'], [0, 'loose']]);
  });

  it('still refuses when loose and packed stock together are not enough', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ id: 'd1', name: 'WH/OUT/00001', transfer_type: 'delivery', state: 'draft', from_warehouse_id: 'w1', company_id: 'c1' }]],
      [/SELECT m\.\*, p\.cost_price/, () => [{ id: 'dm1', product_id: 'p1', product_name: 'Teff', quantity: '5', from_location_id: 'bin1', to_location_id: null, lot_id: null, cost_price: '1' }]],
      [/SELECT id, quantity FROM inventory_quants/, () => [{ id: 'loose', quantity: '1' }]],
      [/SELECT id, quantity, package_id FROM inventory_quants/, () => [{ id: 'packed1', quantity: '2', package_id: 'k1' }]],
    ]);
    await expect(build(conn).transfers.validate(ctx, 'd1')).rejects.toThrow(/not enough stock/);
  });
});
