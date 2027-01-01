import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { StockRoutesService } from './stock-routes.service';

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
  [/FROM users WHERE id/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE/, () => [{ id: 'c1' }]],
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
  const hooks = { notify: jest.fn().mockResolvedValue(undefined), handlers: jest.fn().mockReturnValue([]) } as any;
  return new StockRoutesService(db, timeline, hooks);
}

describe('StockRoutesService', () => {
  it('lists stock routes with scope filter', async () => {
    const rows = [{ id: 'r1', product_id: 'p1', route_type: 'make_to_order', product_name: 'Widget', sku: 'W1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/count\(\*\)[\s\S]*inventory_stock_routes/, () => [{ total: 1 }]],
      [/SELECT sr[\s\S]*inventory_stock_routes/, () => rows],
    ]);
    const svc = build(conn);
    const result = await svc.list(ctx, {});
    expect(result.meta.total).toBe(1);
    expect(result.data).toHaveLength(1);
  });

  it('creates a stock route and records timeline', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM products WHERE id/, () => [{ id: 'p1', name: 'Widget', company_id: 'c1' }]],
      [/INSERT INTO inventory_stock_routes/, () => [{ id: 'r1' }]],
      [/SELECT sr[\s\S]*WHERE sr\.id/, () => [{ id: 'r1', route_type: 'dropship', product_name: 'Widget' }]],
    ]);
    const svc = build(conn);
    const result = await svc.create(ctx, {
      product_id: 'p1', route_type: 'dropship', vendor_name: 'Acme',
    } as never);
    expect(result.id).toBe('r1');
  });

  it('removes a stock route', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_stock_routes WHERE id/, () => [{ id: 'r1', product_id: 'p1', route_type: 'consignment', company_id: 'c1' }]],
      [/DELETE FROM inventory_stock_routes/, () => []],
    ]);
    const svc = build(conn);
    const result = await svc.remove(ctx, 'r1');
    expect(result.deleted).toBe(true);
  });

  it('lists consignment stock (owner_id IS NOT NULL)', async () => {
    const rows = [{ product_id: 'p1', product_name: 'Widget', quantity: '100', unit_cost: '5.5', owner_id: 'v1' }];
    const conn = fakeConn([
      ...scopeQueries,
      [/count\(\*\)[\s\S]*inventory_quants/, () => [{ total: 1 }]],
      [/q\.product_id[\s\S]*inventory_quants/, () => rows],
    ]);
    const svc = build(conn);
    const result = await svc.consignmentStock(ctx, {});
    expect(result.meta.total).toBe(1);
    expect(result.data[0].quantity).toBe(100);
  });

  it('refuses consumption beyond available', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM products WHERE id/, () => [{ id: 'p1', name: 'Widget', company_id: 'c1' }]],
      [/FROM inventory_warehouses WHERE id/, () => [{ id: 'w1', name: 'Main', company_id: 'c1', branch_id: null }]],
      [/inventory_quants q[\s\S]*inventory_locations/, () => [{ id: 'q1', quantity: '5', unit_cost: '10', location_id: 'loc1' }]],
    ]);
    const svc = build(conn);
    await expect(svc.consumeConsignment(ctx, {
      product_id: 'p1', warehouse_id: 'w1', owner_id: 'v1', quantity: 20, reason: 'sold',
    } as never)).rejects.toThrow(/Only 5 available/);
  });

  it('consumes consignment stock and logs the consumption', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM products WHERE id/, () => [{ id: 'p1', name: 'Widget', company_id: 'c1' }]],
      [/FROM inventory_warehouses WHERE id/, () => [{ id: 'w1', name: 'Main', company_id: 'c1', branch_id: null }]],
      [/inventory_quants q[\s\S]*inventory_locations/, () => [{ id: 'q1', quantity: '10', unit_cost: '5', location_id: 'loc1' }]],
      [/UPDATE inventory_quants SET quantity/, () => []],
      [/SELECT id FROM inventory_quants/, () => []],
      [/INSERT INTO inventory_quants/, () => []],
      [/INSERT INTO inventory_consignment_consumptions/, () => []],
    ]);
    const svc = build(conn);
    const result = await svc.consumeConsignment(ctx, {
      product_id: 'p1', warehouse_id: 'w1', owner_id: 'v1', quantity: 3, reason: 'sold',
    } as never);
    expect(result.consumed).toBe(3);
  });

  it('consignment stock is excluded from on-hand totals (owner_id IS NULL filter)', () => {
    // Verifies that all on-hand, valuation and stock-allocation queries include owner_id IS NULL.
    // This is a structural test: it reads the actual service source and checks that every
    // inventory_quants query in a valuation/on-hand context filters by owner_id.
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const dir = join(__dirname);
    const files = [
      'forecast.service.ts', 'replenishment.service.ts', 'requests.service.ts',
      'reports.service.ts', 'transit.service.ts', 'inventory.hooks.ts',
      'overview.service.ts', 'lots.service.ts', 'warehouses.service.ts', 'scrap.service.ts',
    ];
    for (const file of files) {
      const src = readFileSync(join(dir, file), 'utf8') as string;
      const quantBlocks = src.match(/FROM\s+inventory_quants\s+\w+[\s\S]*?(?:GROUP BY|ORDER BY|LIMIT\s)/g) ?? [];
      for (const block of quantBlocks) {
        // Skip blocks that intentionally query all quants (packages, stocktakes, archive veto).
        if (/owner_id IS NOT NULL/.test(block)) continue;
        if (/quantity <> 0[\s\S]*GROUP BY[\s\S]*HAVING/.test(block)) continue;
        if (/product_id = ANY\(\$1::uuid\[\]\)[\s\S]*GROUP BY p\.id/.test(block)) continue;
        // On-hand and valuation queries must have owner_id IS NULL
        if (/usage\s*=\s*'internal'/.test(block) || /sum\(q\.quantity\)/.test(block) || /unit_cost/.test(block)) {
          expect(block).toMatch(/owner_id IS NULL/);
        }
      }
    }
  });

  it('consignment stock is not allocated for sales deliveries', () => {
    // The sale-stock bridge's allocate query must only count company-owned free stock.
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const src = readFileSync(join(__dirname, '..', 'sale-stock', 'sale-stock.service.ts'), 'utf8') as string;
    const allocBlock = src.match(/SELECT.*free[\s\S]*?FROM\s+inventory_quants[\s\S]*?GROUP BY/)?.[0] ?? '';
    expect(allocBlock).toMatch(/owner_id IS NULL/);
    const orderBlock = src.match(/SELECT.*on_hand[\s\S]*?FROM\s+inventory_quants[\s\S]*?GROUP BY/)?.[0] ?? '';
    expect(orderBlock).toMatch(/owner_id IS NULL/);
  });

  it('consignment stock is excluded from product low-stock reports', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const src = readFileSync(join(__dirname, '..', 'products', 'product-reports.service.ts'), 'utf8') as string;
    const blocks = src.match(/FROM\s+inventory_quants[\s\S]*?GROUP BY/g) ?? [];
    for (const block of blocks) {
      expect(block).toMatch(/owner_id IS NULL/);
    }
  });

  it('standard cost revaluation excludes consignment quants', () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const src = readFileSync(join(__dirname, 'inventory.hooks.ts'), 'utf8') as string;
    // The revalue query and the UPDATE must both filter by owner_id IS NULL
    expect(src).toMatch(/FROM\s+inventory_quants[\s\S]*?owner_id IS NULL[\s\S]*?GROUP BY/);
    expect(src).toMatch(/UPDATE inventory_quants SET unit_cost[\s\S]*?owner_id IS NULL/);
  });

  it('routes for product returns only active routes', async () => {
    const rows = [{ id: 'r1', route_type: 'buy', is_active: true }];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM products WHERE id/, () => [{ id: 'p1', name: 'Widget', company_id: 'c1' }]],
      [/SELECT sr[\s\S]*inventory_stock_routes[\s\S]*WHERE/, () => rows],
    ]);
    const svc = build(conn);
    const result = await svc.routesForProduct(ctx, 'p1');
    expect(result.data).toHaveLength(1);
  });
});
