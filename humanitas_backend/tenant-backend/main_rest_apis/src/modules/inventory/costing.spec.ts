import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { TransfersService } from './transfers.service';
import { ValuationClient } from './valuation-client';
import { InventoryReportsService } from './reports.service';
import { revalueStandardStock } from './inventory.hooks';
import { purchasePriceVariance, revaluationAmount, summarizeVariances } from './costing.rules';

/**
 * Standard costing with variance reporting (featureslist §2): a product kept at standard enters
 * stock at its standard and the difference paid is recorded; a new standard revalues the stock on
 * hand; the report sums it by product, vendor and month.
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

const db = (conn: ReturnType<typeof fakeConn>) => ({ getTenantConnectionById: jest.fn().mockResolvedValue(conn) }) as unknown as DatabaseService;
const timeline = () => ({ record: jest.fn(), recordChanges: jest.fn() }) as unknown as ActivityTimelineService;

describe('standard costing rules', () => {
  it('records what was paid above or below standard, and nothing without a price or a difference', () => {
    expect(purchasePriceVariance(10, 50, 55)).toBe(50);
    expect(purchasePriceVariance(4, 50, 47.5)).toBe(-10);
    expect(purchasePriceVariance(10, 50, 50)).toBeNull();
    expect(purchasePriceVariance(10, 50, null)).toBeNull();
    expect(purchasePriceVariance(10, 50, 0)).toBeNull();
  });

  it('revalues the stock on hand by the change of standard', () => {
    expect(revaluationAmount(12, 50, 55)).toBe(60);
    expect(revaluationAmount(12, 50, 45)).toBe(-60);
    expect(revaluationAmount(12, 50, 50)).toBeNull();
  });

  it('sums variances by product, vendor and month and suggests a standard more than 5% away', () => {
    const r = summarizeVariances([
      { kind: 'purchase_price', product_id: 'p1', product_name: 'Teff', partner_name: 'Abay', quantity: 10, standard_cost: 50, actual_cost: 60, amount: 100, created_at: '2026-11-03T08:00:00Z', current_cost: 50 },
      { kind: 'purchase_price', product_id: 'p1', product_name: 'Teff', partner_name: 'Sheba', quantity: 10, standard_cost: 50, actual_cost: 56, amount: 60, created_at: '2026-12-01T08:00:00Z', current_cost: 50 },
      { kind: 'purchase_price', product_id: 'p2', product_name: 'Oil', partner_name: '', quantity: 5, standard_cost: 100, actual_cost: 98, amount: -10, created_at: '2026-12-02T08:00:00Z', current_cost: 100 },
      { kind: 'revaluation', product_id: 'p2', product_name: 'Oil', quantity: 8, standard_cost: 105, actual_cost: 100, amount: 40, created_at: '2026-12-05T08:00:00Z' },
    ]);
    expect(r.totals).toEqual({ purchase_price_variance: 150, unfavourable: 160, favourable: 10, revaluation: 40, receipts: 3, revaluations: 1 });
    expect(r.products[0]).toMatchObject({ product_name: 'Teff', quantity: 20, average_paid: 58, standard_cost: 50, variance: 160, gap_percent: 16, suggested_standard: 58 });
    expect(r.products[1]).toMatchObject({ product_name: 'Oil', average_paid: 98, gap_percent: -2, suggested_standard: null });
    expect(r.vendors.map((v) => [v.partner_name, v.variance])).toEqual([['Abay', 100], ['Sheba', 60], ['No vendor', -10]]);
    expect(r.months).toEqual([{ month: '2026-11', purchase_price: 100, revaluation: 0 }, { month: '2026-12', purchase_price: 50, revaluation: 40 }]);
  });
});

describe('standard costing in Inventory', () => {
  const receiptRoutes = (method: string, unitCost: string): Route[] => [
    ...scopeQueries,
    [/FROM inventory_transfers WHERE id = \$1/, () => [{ id: 'tf1', name: 'WH/IN/00001', state: 'in_progress', transfer_type: 'receipt', partner_name: 'Abay Mills',
      from_warehouse_id: null, to_warehouse_id: 'wh1', company_id: 'c1', branch_id: null }]],
    [/FROM inventory_moves m\s+JOIN products/, () => [{ id: 'm1', product_id: 'p1', lot_id: null, from_location_id: null, to_location_id: 'loc1', quantity: '10', unit_cost: unitCost, cost_price: '50' }]],
    [/SELECT \* FROM inventory_product_config WHERE product_id = \$1/, () => [{ product_id: 'p1', costing_method: method }]],
    [/SELECT id, quantity FROM inventory_quants/, () => []],
  ];

  it('receives a standard product at its standard and records the purchase price variance', async () => {
    const conn = fakeConn(receiptRoutes('standard', '55'));
    const valuation = { notify: jest.fn().mockResolvedValue(true) } as unknown as ValuationClient;
    await new TransfersService(db(conn), timeline(), valuation).validate(ctx, 'tf1');
    // The stock enters at the standard (50), not at what was paid (55).
    expect(conn.calls.find((c) => /INSERT INTO inventory_quants/.test(c.sql))!.params.slice(0, 5)).toEqual(['p1', 'loc1', null, 10, 50]);
    const variance = conn.calls.find((c) => /INSERT INTO inventory_cost_variances/.test(c.sql))!;
    expect(variance.sql).toMatch(/'purchase_price'/);
    // product, warehouse, move, transfer, vendor, quantity, standard, paid, variance
    expect(variance.params.slice(0, 9)).toEqual(['p1', 'wh1', 'm1', 'tf1', 'Abay Mills', 10, 50, 55, 50]);
    expect((valuation.notify as jest.Mock).mock.calls[0][1]).toEqual([expect.objectContaining({ move_id: 'm1', unit_cost: 50 })]);
  });

  it('leaves FIFO products at what was paid and records no variance', async () => {
    const conn = fakeConn(receiptRoutes('fifo', '55'));
    await new TransfersService(db(conn), timeline(), { notify: jest.fn() } as unknown as ValuationClient).validate(ctx, 'tf1');
    expect(conn.calls.find((c) => /INSERT INTO inventory_quants/.test(c.sql))!.params[4]).toBe(55);
    expect(conn.calls.some((c) => /inventory_cost_variances/.test(c.sql))).toBe(false);
  });

  it('records no variance when no price was given', async () => {
    const conn = fakeConn(receiptRoutes('standard', '0'));
    await new TransfersService(db(conn), timeline(), { notify: jest.fn() } as unknown as ValuationClient).validate(ctx, 'tf1');
    expect(conn.calls.some((c) => /inventory_cost_variances/.test(c.sql))).toBe(false);
  });

  it('revalues the stock of a standard product per warehouse when its cost price changes', async () => {
    const conn = fakeConn([
      [/COALESCE\(c\.costing_method, s\.default_costing_method, 'fifo'\) AS method/, () => [{ method: 'standard' }]],
      [/FROM inventory_quants q\s+JOIN inventory_locations l/, () => [
        { warehouse_id: 'wh1', company_id: 'c1', branch_id: 'b1', quantity: '12' },
        { warehouse_id: 'wh2', company_id: 'c1', branch_id: 'b2', quantity: '3' },
      ]],
    ]);
    expect(await revalueStandardStock(conn, 'p1', 50, 55, 'u1')).toBe(2);
    const rows = conn.calls.filter((c) => /INSERT INTO inventory_cost_variances/.test(c.sql));
    expect(rows.map((r) => r.params)).toEqual([
      ['p1', 'wh1', 12, 55, 50, 60, 'c1', 'b1', 'u1'],
      ['p1', 'wh2', 3, 55, 50, 15, 'c1', 'b2', 'u1'],
    ]);
    expect(conn.calls.find((c) => /UPDATE inventory_quants SET unit_cost = \$2 WHERE product_id = \$1/.test(c.sql))?.params).toEqual(['p1', 55]);
    // Stock on the road counts; scrap and customers do not.
    expect(conn.calls.find((c) => /FROM inventory_quants q/.test(c.sql))?.sql).toMatch(/l\.usage IN \('internal', 'transit'\)/);
  });

  it('does not revalue a product valued by FIFO or AVCO', async () => {
    const conn = fakeConn([[/AS method/, () => [{ method: 'avco' }]]]);
    expect(await revalueStandardStock(conn, 'p1', 50, 55, 'u1')).toBe(0);
    expect(conn.calls.some((c) => /inventory_cost_variances|UPDATE inventory_quants/.test(c.sql))).toBe(false);
  });

  it('reports variances in the company/branch scope with one array parameter', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_cost_variances v/, () => [
        { id: 'v1', kind: 'purchase_price', product_id: 'p1', product_name: 'Teff', sku: 'T', current_cost: '50', partner_name: 'Abay', quantity: '10',
          standard_cost: '50', actual_cost: '55', amount: '50', created_at: '2026-12-01T08:00:00Z', transfer_id: 'tf1', transfer_name: 'WH/IN/00001', warehouse_name: 'Main' },
        { id: 'v2', kind: 'revaluation', product_id: 'p1', product_name: 'Teff', sku: 'T', current_cost: '50', partner_name: null, quantity: '4',
          standard_cost: '50', actual_cost: '45', amount: '20', created_at: '2026-12-02T08:00:00Z', warehouse_name: 'Main', created_by_name: 'Sara' },
      ]],
    ]);
    const r = await new InventoryReportsService(db(conn), timeline()).costVariances(ctx, { from: '2026-11-01', to: '2026-12-31' });
    expect(r.totals).toMatchObject({ purchase_price_variance: 50, revaluation: 20 });
    expect(r.receipts[0]).toMatchObject({ transfer_name: 'WH/IN/00001', actual_cost: 55, amount: 50, date: '2026-12-01' });
    expect(r.revaluations[0]).toMatchObject({ old_cost: 45, new_cost: 50, amount: 20, by: 'Sara' });
    // A manager limited to one company and branch: the scope goes to Postgres as ONE uuid[] parameter.
    const COMPANY = 'cccccccc-0000-0000-0000-00000000c001';
    const BRANCH = 'bbbbbbbb-0000-0000-0000-00000000b001';
    const manager: CatalogContext = {
      ...ctx, user: { sub: 'u2', email: '', tenantId: 't1', tenantSlug: 't', role: 'manager', permissions: [] }, companyHeader: COMPANY, branchHeader: BRANCH,
    };
    const scoped = fakeConn([
      [/FROM users WHERE id = \$1/, () => [{ company_id: COMPANY }]],
      [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: COMPANY, is_default: true }]],
    ]);
    await new InventoryReportsService(db(scoped), timeline()).costVariances(manager, {});
    const q = scoped.calls.find((c) => /FROM inventory_cost_variances v/.test(c.sql))!;
    expect(q.sql).toMatch(/v\.company_id = ANY\(\$6::uuid\[\]\)/);
    expect(q.params).toHaveLength(6);
    expect(q.params[5]).toEqual([COMPANY, BRANCH]);
    await expect(new InventoryReportsService(db(conn), timeline()).exportCsv(ctx, 'cost-variances', {}, false)).rejects.toThrow(/stock values/);
  });
});
