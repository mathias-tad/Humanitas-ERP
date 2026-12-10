import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { TransfersService } from './transfers.service';
import { ValuationClient } from './valuation-client';
import { allocateWarehouse, availabilityOf, type WarehouseFree } from './reservations.rules';

/**
 * Stock reservations (featureslist §4): an open transfer that takes stock out of a warehouse holds
 * the free stock it needs; holds are released when it is done, cancelled or deleted.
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

const DELIVERY = { id: 'tf1', name: 'WH/OUT/00001', state: 'ready', transfer_type: 'delivery', step: null, from_warehouse_id: 'wh1', to_warehouse_id: null, company_id: 'c1', branch_id: null };

const service = (conn: ReturnType<typeof fakeConn>) => new TransfersService(
  { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService,
  { record: jest.fn() } as unknown as ActivityTimelineService,
  { notify: jest.fn().mockResolvedValue(true) } as unknown as ValuationClient,
);

describe('reservation rules', () => {
  it('says whether a transfer has all, some or none of its stock held', () => {
    expect(availabilityOf(true, [{ state: 'draft', quantity: 5, reserved_quantity: 5 }, { state: 'draft', quantity: 2, reserved_quantity: 2 }]).status).toBe('available');
    expect(availabilityOf(true, [{ state: 'draft', quantity: 5, reserved_quantity: 3 }])).toEqual({ status: 'partial', reserved: 3, quantity: 5 });
    expect(availabilityOf(true, [{ state: 'draft', quantity: 5, reserved_quantity: 0 }]).status).toBe('waiting');
    expect(availabilityOf(false, [{ state: 'draft', quantity: 5, reserved_quantity: 0 }]).status).toBe('not_applicable');
    expect(availabilityOf(true, [{ state: 'done', quantity: 5, reserved_quantity: 0 }]).status).toBe('not_applicable');
  });

  it('ships from the warehouse that can send the most, the order branch first on a tie', () => {
    const needs = [{ product_id: 'p1', quantity: 10 }, { product_id: 'p2', quantity: 4 }];
    const whs: WarehouseFree[] = [
      { warehouse_id: 'w1', branch_id: 'b1', free: { p1: 3 } },
      { warehouse_id: 'w2', branch_id: 'b2', free: { p1: 10, p2: 4 } },
      { warehouse_id: 'w3', branch_id: 'b3', free: { p1: 10, p2: 4 } },
    ];
    expect(allocateWarehouse(needs, whs, 'b1')).toBe('w2');
    expect(allocateWarehouse(needs, whs, 'b3')).toBe('w3');
    expect(allocateWarehouse(needs, [{ warehouse_id: 'w1', branch_id: null, free: {} }, { warehouse_id: 'w2', branch_id: null, free: {} }], null)).toBe('w1');
    expect(allocateWarehouse(needs, [], null)).toBeNull();
  });
});

describe('reserving stock on transfers', () => {
  it('holds free stock first-expiring first and records each hold', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_transfers WHERE id = \$1/, () => [DELIVERY]],
      [/FROM inventory_moves mv\s+WHERE mv\.transfer_id = \$1 AND mv\.state NOT IN/, () => [
        { id: 'm1', product_id: 'p1', lot_id: null, from_location_id: null, quantity: '10', reserved: '0', company_id: 'c1', branch_id: null },
      ]],
      [/FROM inventory_quants q\s+JOIN inventory_locations loc/, () => [
        { id: 'q1', location_id: 'l1', lot_id: 'lot-a', free: '6' },
        { id: 'q2', location_id: 'l2', lot_id: 'lot-b', free: '9' },
      ]],
    ]);
    await service(conn).reserve(ctx, 'tf1');
    const quantsQuery = conn.calls.find((c) => /FROM inventory_quants q\s+JOIN inventory_locations loc/.test(c.sql))!;
    expect(quantsQuery.sql).toMatch(/NOT COALESCE\(loc\.is_staging, false\)/);
    expect(quantsQuery.sql).toMatch(/quality_state, 'available'\) = 'available'/);
    expect(quantsQuery.sql).toMatch(/ORDER BY l\.expiry_date NULLS LAST, q\.created_at/);
    expect(quantsQuery.params).toEqual(['p1', 'wh1', null, null]);
    const holds = conn.calls.filter((c) => /INSERT INTO inventory_reservations/.test(c.sql)).map((c) => c.params.slice(0, 3));
    expect(holds).toEqual([['m1', 'q1', 6], ['m1', 'q2', 4]]);
    const bumps = conn.calls.filter((c) => /SET reserved_quantity = reserved_quantity \+ \$1/.test(c.sql)).map((c) => c.params);
    expect(bumps).toEqual([[6, 'q1'], [4, 'q2']]);
  });

  it('refuses to reserve on a receipt', async () => {
    const conn = fakeConn([...scopeQueries, [/FROM inventory_transfers WHERE id = \$1/, () => [{ ...DELIVERY, transfer_type: 'receipt', from_warehouse_id: null, to_warehouse_id: 'wh1' }]]]);
    await expect(service(conn).reserve(ctx, 'tf1')).rejects.toThrow(/nothing to reserve/);
  });

  it('releases the holds when a transfer is cancelled', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_transfers WHERE id = \$1/, () => [DELIVERY]],
      [/FROM inventory_reservations r\s+JOIN inventory_moves mv/, () => [{ id: 'r1', move_id: 'm1', quant_id: 'q1', quantity: '6', location_id: 'l1', lot_id: null }]],
    ]);
    await service(conn).cancel(ctx, 'tf1');
    expect(conn.calls.find((c) => /GREATEST\(reserved_quantity - \$1, 0\)/.test(c.sql))?.params).toEqual(['6', 'q1']);
    expect(conn.calls.some((c) => /DELETE FROM inventory_reservations r USING inventory_moves mv/.test(c.sql))).toBe(true);
  });

  it('releases the holds before the stock moves and takes the goods from where they were held', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_transfers WHERE id = \$1/, () => [DELIVERY]],
      [/FROM inventory_moves m\s+JOIN products/, () => [{ id: 'm1', product_id: 'p1', lot_id: null, from_location_id: null, to_location_id: null, quantity: '6', unit_cost: '0', cost_price: '10' }]],
      [/FROM inventory_reservations r\s+JOIN inventory_moves mv/, () => [{ id: 'r1', move_id: 'm1', quant_id: 'q1', quantity: '6', location_id: 'l9', lot_id: 'lot-a' }]],
      [/SELECT id, quantity FROM inventory_quants/, () => [{ id: 'q1', quantity: '20' }]],
    ]);
    await service(conn).validate(ctx, 'tf1');
    const release = conn.calls.findIndex((c) => /GREATEST\(reserved_quantity - \$1, 0\)/.test(c.sql));
    const take = conn.calls.findIndex((c) => /UPDATE inventory_quants SET quantity = \$1/.test(c.sql));
    expect(release).toBeGreaterThan(-1);
    expect(take).toBeGreaterThan(release);
    expect(conn.calls.find((c) => /SET from_location_id = \$1, lot_id = COALESCE\(lot_id, \$2\)/.test(c.sql))?.params).toEqual(['l9', 'lot-a', 'm1']);
  });

  it('lets a module stop the dispatch before anything moves', async () => {
    const conn = fakeConn([...scopeQueries, [/FROM inventory_transfers WHERE id = \$1/, () => [DELIVERY]]]);
    const hooks = { veto: jest.fn().mockResolvedValue('The customer has 1 overdue invoice'), notify: jest.fn() };
    const s = new TransfersService(
      { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService,
      { record: jest.fn() } as unknown as ActivityTimelineService,
      { notify: jest.fn() } as unknown as ValuationClient,
      undefined, undefined, hooks as never,
    );
    await expect(s.validate(ctx, 'tf1')).rejects.toThrow(/overdue invoice/);
    expect(hooks.veto).toHaveBeenCalledWith('inventory.transfer.validate', expect.objectContaining({ transferId: 'tf1', transferType: 'delivery', step: null }));
    expect(conn.calls.some((c) => /UPDATE inventory_quants/.test(c.sql))).toBe(false);
  });
});
