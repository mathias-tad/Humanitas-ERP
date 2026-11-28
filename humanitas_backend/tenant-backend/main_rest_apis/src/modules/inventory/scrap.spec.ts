import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { ScrapService } from './scrap.service';
import type { ValuationClient } from './valuation-client';
import { scrapProblem, scrapTotals, scrapValue } from './scrap.rules';

/**
 * Scrap (featureslist §2): what may be scrapped, its value at the stock's cost, the scrap location
 * made on first use, scrapping expired lots in one go, undoing a scrap, and the scope (rule 16).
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
  const valuation = { notify: jest.fn().mockResolvedValue(true) } as unknown as ValuationClient;
  return { scrap: new ScrapService(db, timeline, valuation), valuation };
}

const location = { id: 'loc1', name: 'A1', usage: 'internal', is_active: true, warehouse_id: 'wh1', company_id: null, branch_id: null };
const product = { id: 'p1', name: 'Milk 1L', sku: 'MLK', product_type: 'storable', has_variants: false, is_active: true, cost_price: '30', company_id: null, branch_id: null };

describe('Scrap rules', () => {
  it('values a scrap at the cost of the stock it came from, else the product cost', () => {
    expect(scrapValue(4, 25, 30)).toEqual({ unit_cost: 25, value: 100 });
    expect(scrapValue(4, 0, 30)).toEqual({ unit_cost: 30, value: 120 });
  });

  it('needs a quantity that is there, a reason, a note for "other", and the lot of a tracked product', () => {
    const base = { quantity: 2, reason: 'damaged', available: 5, tracking: 'none' };
    expect(scrapProblem(base)).toBeNull();
    expect(scrapProblem({ ...base, quantity: 0 })).toMatch(/how many/);
    expect(scrapProblem({ ...base, reason: 'whatever' })).toMatch(/why/);
    expect(scrapProblem({ ...base, reason: 'other' })).toMatch(/note/);
    expect(scrapProblem({ ...base, reason: 'other', notes: 'Rats' })).toBeNull();
    expect(scrapProblem({ ...base, tracking: 'lot' })).toMatch(/tracked by lot/);
    expect(scrapProblem({ ...base, tracking: 'serial', lot_id: 's', quantity: 2 })).toMatch(/scrap 1/);
    expect(scrapProblem({ ...base, quantity: 6 })).toMatch(/Only 5/);
  });

  it('totals scraps by reason, most costly first', () => {
    const t = scrapTotals([
      { reason: 'damaged', quantity: 2, value: 60 }, { reason: 'expired', quantity: 10, value: 300 }, { reason: 'damaged', quantity: 1, value: 30 },
    ]);
    expect(t.count).toBe(3);
    expect(t.value).toBe(390);
    expect(t.by_reason.map((r) => [r.reason, r.count, r.quantity, r.value])).toEqual([['expired', 1, 10, 300], ['damaged', 2, 3, 90]]);
  });
});

describe('Scrap service', () => {
  it('scraps into the warehouse scrap location (made on first use) at the stock cost and tells the valuation engine', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_locations WHERE id = \$1/, () => [location]],
      [/FROM products WHERE id = \$1/, () => [product]],
      [/SELECT \* FROM inventory_product_config WHERE product_id = \$1/, () => [{ product_id: 'p1', tracking: 'none' }]],
      [/SELECT quantity, unit_cost FROM inventory_quants/, () => [{ quantity: '10', unit_cost: '25' }]],
      [/FROM inventory_warehouses WHERE id = \$1/, () => [{ id: 'wh1', code: 'WH', name: 'Main', view_location_id: 'v1', company_id: null, branch_id: null }]],
      [/INSERT INTO inventory_locations/, () => [{ id: 'scrap1' }]],
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WH/SP/', n: 3 }]],
      [/INSERT INTO inventory_moves/, () => [{ id: 'mv1' }]],
      [/SELECT id, quantity FROM inventory_quants/, (p) => (p[1] === 'loc1' ? [{ id: 'q1', quantity: '10' }] : [])],
      [/WHERE m\.id = \$1/, () => [{ id: 'mv1', reference: 'WH/SP/00003', quantity: '4', value: '100', reason: 'damaged' }]],
    ]);
    const { scrap, valuation } = build(conn);
    const res = await scrap.create(adminCtx, { product_id: 'p1', location_id: 'loc1', quantity: 4, reason: 'damaged' });
    const loc = conn.calls.find((c) => /INSERT INTO inventory_locations/.test(c.sql))!;
    expect(loc.params.slice(2, 4)).toEqual(['WH/SCRAP', 'Main scrap']);
    const move = conn.calls.find((c) => /INSERT INTO inventory_moves/.test(c.sql))!;
    // reference, product, lot, from, to, quantity, unit cost, value, source, reason
    expect(move.params.slice(0, 10)).toEqual(['WH/SP/00003', 'p1', null, 'loc1', 'scrap1', 4, 25, 100, 'scrap', 'damaged']);
    expect(conn.calls.find((c) => /UPDATE inventory_quants SET quantity = \$1, updated_at/.test(c.sql))!.params).toEqual([6, 'q1']);
    expect(valuation.notify).toHaveBeenCalled();
    expect(res.reason_label).toBe('Damaged');
  });

  it('refuses to scrap more than is there', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_locations WHERE id = \$1/, () => [location]],
      [/FROM products WHERE id = \$1/, () => [product]],
      [/SELECT \* FROM inventory_product_config WHERE product_id = \$1/, () => [{ product_id: 'p1', tracking: 'none' }]],
      [/SELECT quantity, unit_cost FROM inventory_quants/, () => [{ quantity: '1', unit_cost: '25' }]],
    ]);
    await expect(build(conn).scrap.create(adminCtx, { product_id: 'p1', location_id: 'loc1', quantity: 4, reason: 'damaged' })).rejects.toThrow(/Only 1/);
    expect(conn.calls.some((c) => /INSERT INTO inventory_moves/.test(c.sql))).toBe(false);
  });

  it('scraps every expired lot of a warehouse in one go', async () => {
    let n = 0;
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ id: 'wh1', name: 'Main', company_id: null, branch_id: null }]],
      [/JOIN inventory_lots l ON l.id = q.lot_id/, () => [
        { product_id: 'p1', lot_id: 'l1', location_id: 'loc1', quantity: '3', unit_cost: '25', cost_price: '30', lot_name: 'B-1' },
        { product_id: 'p1', lot_id: 'l2', location_id: 'loc2', quantity: '2', unit_cost: '0', cost_price: '30', lot_name: 'B-2' },
      ]],
      [/usage = 'scrap'/, () => [{ id: 'scrap1' }]],
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WH/SP/', n: ++n }]],
      [/INSERT INTO inventory_moves/, () => [{ id: `mv${n}` }]],
      [/SELECT id, quantity FROM inventory_quants/, (p) => (p[1] === 'scrap1' ? [] : [{ id: `q-${String(p[1])}`, quantity: p[1] === 'loc1' ? '3' : '2' }])],
    ]);
    const res = await build(conn).scrap.scrapExpired(adminCtx, { warehouse_id: 'wh1' });
    expect(res.scrapped).toBe(2);
    expect(res.value).toBe(135);
    const reasons = conn.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql)).map((c) => c.params[9]);
    expect(reasons).toEqual(['expired', 'expired']);
  });

  it('undoes a scrap once, back to where it came from', async () => {
    const original = { id: 'mv1', reference: 'WH/SP/00003', source: 'scrap', state: 'done', product_id: 'p1', lot_id: null, from_location_id: 'loc1',
      to_location_id: 'scrap1', quantity: '4', unit_cost: '25', total_cost: '100', reason: 'damaged', company_id: null, branch_id: null };
    const routes: Route[] = [
      ...scopeQueries,
      [/SELECT \* FROM inventory_moves WHERE id = \$1 AND source = 'scrap'/, () => [original]],
      [/SELECT \* FROM inventory_locations WHERE id = \$1/, () => [location]],
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WH/SP/', n: 4 }]],
      [/INSERT INTO inventory_moves/, () => [{ id: 'mv2' }]],
      [/SELECT id, quantity FROM inventory_quants/, (p) => (p[1] === 'scrap1' ? [{ id: 'qs', quantity: '4' }] : [{ id: 'q1', quantity: '6' }])],
      [/WHERE m\.id = \$1/, () => [{ id: 'mv1', reference: 'WH/SP/00003', reversed: true }]],
    ];
    const conn = fakeConn(routes);
    await build(conn).scrap.reverse(adminCtx, 'mv1', { note: 'Was fine after all' });
    const move = conn.calls.find((c) => /INSERT INTO inventory_moves/.test(c.sql))!;
    expect(move.params.slice(3, 5)).toEqual(['scrap1', 'loc1']);
    expect(move.params[8]).toBe('scrap_reversal');
    expect(move.params[11]).toBe('mv1');
    const twice = fakeConn([[/reversed_move_id = \$1 AND state = 'done'/, () => [{ '?column?': 1 }]], ...routes]);
    await expect(build(twice).scrap.reverse(adminCtx, 'mv1', { note: 'again' })).rejects.toThrow(/already undone/);
  });

  it('keeps another branch\'s scraps out of reach', async () => {
    const conn = fakeConn([...scopeQueries, [/SELECT \* FROM inventory_moves WHERE id = \$1/, () => [{ id: 'mv1', company_id: null, branch_id: BRANCH_B2 }]]]);
    await expect(build(conn).scrap.reverse(branchCtx, 'mv1', { note: 'x' })).rejects.toThrow(/not found/);
  });
});
