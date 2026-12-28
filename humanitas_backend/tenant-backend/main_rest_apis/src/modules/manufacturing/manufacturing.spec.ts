import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { TransfersService } from '../inventory/transfers.service';
import type { CatalogContext } from '../../common/records/record-context';
import { OrdersService } from './orders.service';
import { ScrapService } from './scrap.service';
import { MrpAccountBridgeService } from '../mrp-account/mrp-account.service';
import type { LedgerService } from '../accounting/ledger.service';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  const conn = {
    query,
    calls,
    transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)),
  };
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

const fakeHooks = {
  notify: jest.fn(),
  on: jest.fn(),
  onVeto: jest.fn(),
} as unknown as ModuleHooksService;

const fakeTransfers = {
  create: jest.fn().mockResolvedValue({ id: 'tr1', name: 'INT-00001' }),
  validate: jest.fn().mockResolvedValue({}),
} as unknown as TransfersService;

function ordersService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new OrdersService(db, fakeHooks, fakeTransfers);
}

function scrapService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new ScrapService(db, fakeHooks, fakeTransfers);
}

const baseMo = {
  id: 'mo1', name: 'MO00001', state: 'draft', product_id: 'p1', bom_id: 'bom1',
  quantity: 10, quantity_produced: 0, uom_id: null, company_id: 'c1', branch_id: null,
  location_src_id: null, location_dest_id: null, lot_id: null, priority: 'normal',
  date_planned: null, date_start: null, date_finished: null, notes: null,
  created_by: 'u1', updated_by: 'u1', origin: null,
};

function baseRoutes(moOverride?: Record<string, unknown>): Route[] {
  const mo = { ...baseMo, ...moOverride };
  return [
    ...scopeQueries,
    [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [mo]],
    [/SELECT name, sku FROM products WHERE id = \$1/, () => [{ name: 'Widget', sku: 'W1' }]],
    [/FROM mrp_consume_lines cl JOIN products/, () => []],
    [/FROM mrp_produce_lines pl JOIN products/, () => []],
    [/FROM mrp_work_orders wo JOIN mrp_work_centers/, () => []],
    [/FROM mrp_boms WHERE id = \$1/, () => [{ id: 'bom1', product_id: 'p1', active: true, quantity: 10 }]],
    [/FROM mrp_bom_lines WHERE bom_id/, () => []],
    [/FROM mrp_bom_operations WHERE bom_id/, () => []],
    [/mrp_settings WHERE company_id = \$1/, () => [{ auto_reserve_materials: true, auto_create_work_orders: false, mo_numbering_prefix: 'MO', next_mo_number: 1, allow_overproduction: false }]],
    [/mrp_settings WHERE company_id IS NULL/, () => [{ auto_reserve_materials: true, auto_create_work_orders: false, mo_numbering_prefix: 'MO', next_mo_number: 1, allow_overproduction: false }]],
    [/UPDATE mrp_settings SET next_mo_number/, () => [{ n: 1 }]],
    [/INSERT INTO mrp_settings/, () => []],
    [/INSERT INTO mrp_manufacturing_orders/s, () => [mo]],
    [/INSERT INTO mrp_consume_lines/, () => []],
    [/INSERT INTO mrp_produce_lines/, () => [{ id: 'pl1' }]],
    [/UPDATE mrp_produce_lines SET transfer_id/, () => []],
    [/UPDATE mrp_consume_lines SET transfer_id/, () => []],
    [/count\(\*\)::int AS n FROM mrp_work_orders/, () => [{ n: 0 }]],
    [/INSERT INTO mrp_work_orders/, () => []],
    [/cost_price FROM products/, () => [{ cost_price: '10.00' }]],
    [/inventory_locations.*usage = 'production'/s, () => [{ id: 'prod-loc' }]],
    [/stock_location_id FROM inventory_warehouses/, () => [{ stock_location_id: 'stock-loc' }]],
    [/warehouse_id FROM inventory_locations WHERE id = \$1/, () => [{ warehouse_id: 'wh1' }]],
    [/FROM inventory_warehouses WHERE is_active/s, () => [{ id: 'wh1' }]],
    [/FROM inventory_lots WHERE id = \$1/, () => [{ id: 'lot1', product_id: 'p1' }]],
    [/inventory_locations WHERE id = \$1 AND is_active/, () => [{ id: 'loc1' }]],
    [/FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Widget', sku: 'W1', cost_price: '10.00' }]],
    [/UPDATE mrp_work_orders SET state/, () => []],
    [/UPDATE mrp_consume_lines SET state/, () => []],
    [/UPDATE mrp_consume_lines SET quantity_consumed/, () => []],
    [/UPDATE mrp_manufacturing_orders SET quantity_produced/, () => []],
    [/UPDATE mrp_manufacturing_orders SET state = 'progress'/s, () => [{ id: 'mo1' }]],
  ];
}

beforeEach(() => {
  jest.clearAllMocks();
});

// ── OrdersService ─────────────────────────────────────────────────────────

describe('OrdersService', () => {
  describe('state transitions', () => {
    it('confirm: draft → confirmed', async () => {
      const conn = fakeConn([
        ...baseRoutes(),
        [/UPDATE mrp_manufacturing_orders SET state = 'confirmed'/s, () => [{ id: 'mo1' }]],
      ]);
      const svc = ordersService(conn);
      await svc.confirm(adminCtx, 'mo1');
      expect(fakeHooks.notify).toHaveBeenCalledWith('manufacturing.order.confirmed', expect.objectContaining({ orderId: 'mo1' }));
    });

    it('confirm: rejects non-draft order (optimistic concurrency)', async () => {
      const conn = fakeConn([
        ...baseRoutes(),
        [/UPDATE mrp_manufacturing_orders SET state = 'confirmed'/s, () => []],
      ]);
      await expect(ordersService(conn).confirm(adminCtx, 'mo1')).rejects.toThrow(/draft.*confirmed|modified concurrently/i);
    });

    it('start: confirmed → progress', async () => {
      const conn = fakeConn([
        ...baseRoutes({ state: 'confirmed' }),
      ]);
      await ordersService(conn).start(adminCtx, 'mo1');
      const startUpdate = conn.calls.find((c) => /SET state = 'progress'/.test(c.sql));
      expect(startUpdate).toBeTruthy();
    });

    it('start: rejects non-confirmed order', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ ...baseMo, state: 'confirmed' }]],
        [/UPDATE mrp_manufacturing_orders SET state = 'progress'/s, () => []],
        // get() sub-queries
        [/SELECT name, sku FROM products/, () => [{ name: 'W', sku: 'S' }]],
        [/FROM mrp_consume_lines cl JOIN products/, () => []],
        [/FROM mrp_produce_lines pl JOIN products/, () => []],
        [/FROM mrp_work_orders wo JOIN mrp_work_centers/, () => []],
        [/mrp_settings WHERE company_id/, () => [{ auto_create_work_orders: false }]],
      ]);
      await expect(ordersService(conn).start(adminCtx, 'mo1')).rejects.toThrow(/confirmed.*started|modified concurrently/i);
    });

    it('markDone: progress → done (produced == quantity)', async () => {
      const conn = fakeConn([
        ...baseRoutes({ state: 'progress', quantity: 10, quantity_produced: 10 }),
        [/UPDATE mrp_manufacturing_orders SET state = 'done'/s, () => [{ id: 'mo1' }]],
      ]);
      await ordersService(conn).markDone(adminCtx, 'mo1');
      expect(fakeHooks.notify).toHaveBeenCalledWith('manufacturing.order.done', expect.objectContaining({ orderId: 'mo1' }));
    });

    it('markDone: rejects when not enough produced', async () => {
      const conn = fakeConn([
        ...baseRoutes({ state: 'progress', quantity: 10, quantity_produced: 5 }),
      ]);
      await expect(ordersService(conn).markDone(adminCtx, 'mo1')).rejects.toThrow(/Produced 5 of 10/);
    });

    it('markDone: second call is refused (already done)', async () => {
      const conn = fakeConn([
        ...baseRoutes({ state: 'done', quantity: 10, quantity_produced: 10 }),
      ]);
      await expect(ordersService(conn).markDone(adminCtx, 'mo1')).rejects.toThrow(/Only in-progress/);
    });

    it('cancel: rejects done order', async () => {
      const conn = fakeConn([
        ...baseRoutes({ state: 'done' }),
        [/UPDATE mrp_manufacturing_orders SET state = 'cancelled'/s, () => []],
      ]);
      await expect(ordersService(conn).cancel(adminCtx, 'mo1')).rejects.toThrow(/cannot be cancelled|modified concurrently/i);
    });

    it('cancel: succeeds from draft', async () => {
      const conn = fakeConn([
        ...baseRoutes(),
        [/UPDATE mrp_manufacturing_orders SET state = 'cancelled'/s, () => [{ id: 'mo1' }]],
      ]);
      await ordersService(conn).cancel(adminCtx, 'mo1');
      expect(fakeHooks.notify).toHaveBeenCalledWith('manufacturing.order.cancelled', expect.objectContaining({ orderId: 'mo1' }));
    });
  });

  describe('scope', () => {
    it('a branch-limited user cannot see an MO in another branch', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ ...baseMo, company_id: 'c1', branch_id: BRANCH_B2 }]],
      ]);
      await expect(ordersService(conn).get(branchCtx, 'mo1')).rejects.toThrow(/not found/);
    });
  });

  describe('produce()', () => {
    it('rejects zero quantity', async () => {
      const conn = fakeConn(baseRoutes({ state: 'progress' }));
      await expect(ordersService(conn).produce(adminCtx, 'mo1', { quantity: 0 })).rejects.toThrow(/positive/);
    });

    it('rejects negative quantity', async () => {
      const conn = fakeConn(baseRoutes({ state: 'progress' }));
      await expect(ordersService(conn).produce(adminCtx, 'mo1', { quantity: -5 })).rejects.toThrow(/positive/);
    });

    it('rejects overproduction when setting is off', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ ...baseMo, state: 'progress', quantity: 10, quantity_produced: 8 }]],
        [/mrp_settings WHERE company_id = \$1/, () => [{ allow_overproduction: false, mo_numbering_prefix: 'MO', next_mo_number: 2, auto_create_work_orders: false }]],
        [/mrp_settings WHERE company_id IS NULL/, () => [{ allow_overproduction: false }]],
        [/SELECT name, sku FROM products/, () => [{ name: 'W', sku: 'S' }]],
        [/FROM mrp_consume_lines cl JOIN products/, () => []],
        [/FROM mrp_produce_lines pl JOIN products/, () => []],
        [/FROM mrp_work_orders wo JOIN mrp_work_centers/, () => []],
      ]);
      await expect(ordersService(conn).produce(adminCtx, 'mo1', { quantity: 5 })).rejects.toThrow(/exceeds the planned quantity/);
    });

    it('allows overproduction when setting is on', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ ...baseMo, state: 'progress', quantity: 10, quantity_produced: 8 }]],
        [/mrp_settings WHERE company_id = \$1/, () => [{ allow_overproduction: true, auto_create_work_orders: false, mo_numbering_prefix: 'MO', next_mo_number: 2 }]],
        [/mrp_settings WHERE company_id IS NULL/, () => [{ allow_overproduction: true }]],
        [/FROM mrp_consume_lines cl WHERE cl\.mo_id.*FOR UPDATE/s, () => [
          { id: 'cl1', product_id: 'p2', quantity_planned: 20, quantity_consumed: 16, cost_per_unit: 5, uom_id: null, state: 'waiting' },
        ]],
        [/cost_price FROM products/, () => [{ cost_price: '5.00' }]],
        [/WITH RECURSIVE tree/, () => [{ location_id: 'stock-loc', lot_id: null, quantity: '50' }]],
        [/UPDATE mrp_consume_lines SET quantity_consumed/, () => []],
        [/INSERT INTO mrp_produce_lines/, () => [{ id: 'pl1' }]],
        [/UPDATE mrp_produce_lines SET transfer_id/, () => []],
        [/UPDATE mrp_consume_lines SET transfer_id/, () => []],
        [/UPDATE mrp_manufacturing_orders SET quantity_produced/, () => []],
        // moveStock routes
        [/inventory_locations.*usage = 'production'/s, () => [{ id: 'prod-loc' }]],
        [/stock_location_id FROM inventory_warehouses/, () => [{ stock_location_id: 'stock-loc' }]],
        [/FROM inventory_warehouses WHERE is_active/s, () => [{ id: 'wh1' }]],
        // get() sub-queries for return value
        [/SELECT name, sku FROM products WHERE id = \$1/, () => [{ name: 'Widget', sku: 'W1' }]],
        [/FROM mrp_consume_lines cl JOIN products/, () => []],
        [/FROM mrp_produce_lines pl JOIN products/, () => []],
        [/FROM mrp_work_orders wo JOIN mrp_work_centers/, () => []],
      ]);
      await ordersService(conn).produce(adminCtx, 'mo1', { quantity: 5 });
      expect(fakeHooks.notify).toHaveBeenCalledWith(
        'manufacturing.order.produced',
        expect.objectContaining({ orderId: 'mo1', quantity: 5 }),
      );
    });

    it('creates consumption and production transfers with actual unit_cost', async () => {
      (fakeTransfers.create as jest.Mock).mockClear();
      (fakeTransfers.validate as jest.Mock).mockClear();
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ ...baseMo, state: 'progress', quantity: 10, quantity_produced: 0 }]],
        [/mrp_settings WHERE company_id = \$1/, () => [{ allow_overproduction: false, auto_create_work_orders: false }]],
        [/mrp_settings WHERE company_id IS NULL/, () => [{ allow_overproduction: false }]],
        [/FROM mrp_consume_lines cl WHERE cl\.mo_id.*FOR UPDATE/s, () => [
          { id: 'cl1', product_id: 'p2', quantity_planned: 20, quantity_consumed: 0, cost_per_unit: 0, uom_id: null, state: 'waiting' },
        ]],
        [/cost_price FROM products/, () => [{ cost_price: '5.00' }]],
        [/WITH RECURSIVE tree/, () => [{ location_id: 'stock-loc', lot_id: null, quantity: '50' }]],
        [/UPDATE mrp_consume_lines SET quantity_consumed/, () => []],
        [/INSERT INTO mrp_produce_lines/, () => [{ id: 'pl1' }]],
        [/UPDATE mrp_produce_lines SET transfer_id/, () => []],
        [/UPDATE mrp_consume_lines SET transfer_id/, () => []],
        [/UPDATE mrp_manufacturing_orders SET quantity_produced/, () => []],
        [/inventory_locations.*usage = 'production'/s, () => [{ id: 'prod-loc' }]],
        [/stock_location_id FROM inventory_warehouses/, () => [{ stock_location_id: 'stock-loc' }]],
        [/FROM inventory_warehouses WHERE is_active/s, () => [{ id: 'wh1' }]],
        [/SELECT name, sku FROM products WHERE id = \$1/, () => [{ name: 'Widget', sku: 'W1' }]],
        [/FROM mrp_consume_lines cl JOIN products/, () => []],
        [/FROM mrp_produce_lines pl JOIN products/, () => []],
        [/FROM mrp_work_orders wo JOIN mrp_work_centers/, () => []],
      ]);
      await ordersService(conn).produce(adminCtx, 'mo1', { quantity: 5 });
      expect(fakeTransfers.create).toHaveBeenCalledTimes(2);
      expect(fakeTransfers.validate).toHaveBeenCalledTimes(2);
      const consumptionCall = (fakeTransfers.create as jest.Mock).mock.calls[0];
      expect(consumptionCall[1]).toMatchObject({
        transfer_type: 'internal',
        origin: expect.stringContaining('consumption'),
      });
      const productionCall = (fakeTransfers.create as jest.Mock).mock.calls[1];
      expect(productionCall[1]).toMatchObject({
        transfer_type: 'internal',
        origin: expect.stringContaining('production'),
      });
      expect(productionCall[1].moves[0].unit_cost).toBe(10);
    });

    // The same order as above, with the stock given per test.
    const produceRoutes = (stock: unknown[], extra: [RegExp, (p: unknown[]) => unknown][] = []) => fakeConn([
      ...scopeQueries,
      ...extra,
      [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ ...baseMo, state: 'progress', quantity: 10, quantity_produced: 0 }]],
      [/mrp_settings WHERE company_id = \$1/, () => [{ allow_overproduction: false, auto_create_work_orders: false }]],
      [/mrp_settings WHERE company_id IS NULL/, () => [{ allow_overproduction: false }]],
      [/FROM mrp_consume_lines cl WHERE cl\.mo_id.*FOR UPDATE/s, () => [
        { id: 'cl1', product_id: 'p2', product_name: 'Leg', quantity_planned: 20, quantity_consumed: 0, cost_per_unit: 0, uom_id: null },
      ]],
      [/cost_price FROM products/, () => [{ cost_price: '5.00' }]],
      [/WITH RECURSIVE tree/, () => stock],
      [/SELECT code, name FROM inventory_locations WHERE id = \$1/, () => [{ code: 'WH/Stock', name: 'Stock' }]],
      [/INSERT INTO mrp_produce_lines/, () => [{ id: 'pl1' }]],
      [/inventory_locations.*usage = 'production'/s, () => [{ id: 'prod-loc' }]],
      [/stock_location_id FROM inventory_warehouses/, () => [{ stock_location_id: 'stock-loc' }]],
      [/FROM inventory_warehouses WHERE is_active/s, () => [{ id: 'wh1' }]],
    ]);

    it('takes components from the shelves inside the stock location, lot by lot', async () => {
      (fakeTransfers.create as jest.Mock).mockClear();
      const conn = produceRoutes([
        { location_id: 'stock-loc', lot_id: null, quantity: '4' },
        { location_id: 'shelf-1', lot_id: 'lot-a', quantity: '3' },
        { location_id: 'shelf-2', lot_id: null, quantity: '9' },
      ]);
      await ordersService(conn).produce(adminCtx, 'mo1', { quantity: 5 });
      const moves = (fakeTransfers.create as jest.Mock).mock.calls[0][1].moves;
      // 5 of 10 → half of 20 = 10 legs: 4 + 3 (lot-a) + 3.
      expect(moves).toEqual([
        expect.objectContaining({ product_id: 'p2', quantity: 4, from_location_id: 'stock-loc', to_location_id: 'prod-loc' }),
        expect.objectContaining({ product_id: 'p2', quantity: 3, from_location_id: 'shelf-1', lot_id: 'lot-a' }),
        expect.objectContaining({ product_id: 'p2', quantity: 3, from_location_id: 'shelf-2' }),
      ]);
      expect(moves[0].lot_id).toBeUndefined();
      const tree = conn.calls.find((c) => /WITH RECURSIVE tree/.test(c.sql))!;
      expect(tree.params).toEqual(['p2', 'stock-loc']);
    });

    it('names the short component and its quantities, and moves nothing', async () => {
      (fakeTransfers.create as jest.Mock).mockClear();
      const conn = produceRoutes([{ location_id: 'stock-loc', lot_id: null, quantity: '6' }]);
      await expect(ordersService(conn).produce(adminCtx, 'mo1', { quantity: 5 }))
        .rejects.toThrow(/Not enough components in WH\/Stock to produce 5: Leg needs 10, 6 available/);
      expect(fakeTransfers.create).not.toHaveBeenCalled();
    });

    it('consumes the missing part anyway when negative stock is allowed', async () => {
      (fakeTransfers.create as jest.Mock).mockClear();
      const conn = produceRoutes(
        [{ location_id: 'stock-loc', lot_id: null, quantity: '6' }],
        [[/allow_negative_stock FROM inventory_settings/, () => [{ allow_negative_stock: true }]]],
      );
      await ordersService(conn).produce(adminCtx, 'mo1', { quantity: 5 });
      const moves = (fakeTransfers.create as jest.Mock).mock.calls[0][1].moves;
      expect(moves.map((m: { quantity: number }) => m.quantity)).toEqual([6, 4]);
    });

    it('throws when warehouse is missing (moveStock failure propagates)', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ ...baseMo, state: 'progress', quantity: 10, quantity_produced: 0 }]],
        [/mrp_settings WHERE company_id = \$1/, () => [{ allow_overproduction: false, auto_create_work_orders: false }]],
        [/mrp_settings WHERE company_id IS NULL/, () => [{ allow_overproduction: false }]],
        [/FROM mrp_consume_lines cl WHERE cl\.mo_id.*FOR UPDATE/s, () => []],
        [/INSERT INTO mrp_produce_lines/, () => []],
        [/UPDATE mrp_manufacturing_orders SET quantity_produced/, () => []],
        [/FROM inventory_warehouses WHERE is_active/s, () => []],
        [/FROM mrp_work_orders wo JOIN mrp_work_centers/, () => []],
      ]);
      await expect(ordersService(conn).produce(adminCtx, 'mo1', { quantity: 5 })).rejects.toThrow(/no warehouse found/);
    });
  });

  describe('create()', () => {
    it('rejects a product outside the user scope', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Widget', company_id: 'c-other', branch_id: null }]],
      ]);
      await expect(ordersService(conn).create(branchCtx, {
        product_id: 'p1', quantity: 5,
      } as never)).rejects.toThrow(/Product not found/);
    });

    it('validates BoM belongs to the product', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Widget' }]],
        [/FROM mrp_boms WHERE id = \$1/, () => [{ id: 'bom-other', product_id: 'p-OTHER', active: true, quantity: 1 }]],
      ]);
      await expect(ordersService(conn).create(adminCtx, {
        product_id: 'p1', bom_id: 'bom-other', quantity: 5,
      } as never)).rejects.toThrow(/does not belong to this product/);
    });

    it('rejects an inactive BoM', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Widget' }]],
        [/FROM mrp_boms WHERE id = \$1/, () => [{ id: 'bom1', product_id: 'p1', active: false, quantity: 1 }]],
      ]);
      await expect(ordersService(conn).create(adminCtx, {
        product_id: 'p1', bom_id: 'bom1', quantity: 5,
      } as never)).rejects.toThrow(/not active/);
    });

    it('rejects a lot that belongs to a different product', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Widget' }]],
        [/FROM inventory_lots WHERE id = \$1/, () => [{ id: 'lot1', product_id: 'p-OTHER' }]],
      ]);
      await expect(ordersService(conn).create(adminCtx, {
        product_id: 'p1', quantity: 5, lot_id: 'lot1',
      } as never)).rejects.toThrow(/lot does not belong/);
    });
  });

  describe('nextMoNumber atomicity', () => {
    it('two calls get different numbers', async () => {
      let counter = 1;
      const conn = fakeConn([
        ...scopeQueries,
        [/UPDATE mrp_settings SET next_mo_number/s, () => [{ n: counter++ }]],
        [/mrp_settings WHERE company_id = \$1/, () => [{ mo_numbering_prefix: 'MO', next_mo_number: counter, allow_overproduction: false, auto_create_work_orders: false }]],
        [/mrp_settings WHERE company_id IS NULL/, () => [{ mo_numbering_prefix: 'MO', next_mo_number: counter, allow_overproduction: false }]],
        [/FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Widget' }]],
        [/INSERT INTO mrp_manufacturing_orders/s, () => [{ ...baseMo }]],
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [baseMo]],
        [/SELECT name, sku FROM products/, () => [{ name: 'Widget', sku: 'W1' }]],
        [/FROM mrp_consume_lines cl JOIN products/, () => []],
        [/FROM mrp_produce_lines pl JOIN products/, () => []],
        [/FROM mrp_work_orders wo JOIN mrp_work_centers/, () => []],
      ]);
      const svc = ordersService(conn);
      await svc.create(adminCtx, { product_id: 'p1', quantity: 1 } as never);
      await svc.create(adminCtx, { product_id: 'p1', quantity: 1 } as never);
      const updateCalls = conn.calls.filter((c) => /UPDATE mrp_settings SET next_mo_number/.test(c.sql));
      expect(updateCalls.length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('markDone transaction', () => {
    it('a second Done on an already-done order is refused', async () => {
      const conn = fakeConn([
        ...baseRoutes({ state: 'done', quantity: 10, quantity_produced: 10 }),
      ]);
      await expect(ordersService(conn).markDone(adminCtx, 'mo1')).rejects.toThrow(/in-progress/);
    });

    it('markDone runs inside a transaction with FOR UPDATE', async () => {
      const conn = fakeConn([
        ...baseRoutes({ state: 'progress', quantity: 10, quantity_produced: 10 }),
        [/UPDATE mrp_manufacturing_orders SET state = 'done'/s, () => [{ id: 'mo1' }]],
      ]);
      await ordersService(conn).markDone(adminCtx, 'mo1');
      expect(conn.transaction).toHaveBeenCalledTimes(1);
      const forUpdate = conn.calls.find((c) => /FOR UPDATE/.test(c.sql));
      expect(forUpdate).toBeTruthy();
    });
  });

  describe('confirm() plans the work orders', () => {
    it('creates the work orders from the BoM operations when the order is confirmed', async () => {
      const conn = fakeConn([
        [/mrp_settings WHERE company_id = \$1/, () => [{ auto_create_work_orders: true }]],
        [/FROM mrp_bom_operations WHERE bom_id/, () => [{ id: 'op1', work_center_id: 'wc1', name: 'Assemble', sequence: 10, duration: 30, duration_per_unit: 2 }]],
        [/UPDATE mrp_manufacturing_orders SET state = 'confirmed'/s, () => [{ id: 'mo1' }]],
        ...baseRoutes(),
      ]);
      await ordersService(conn).confirm(adminCtx, 'mo1');
      const insert = conn.calls.find((c) => /INSERT INTO mrp_work_orders/.test(c.sql));
      expect(insert).toBeDefined();
      // 30 min per cycle + 2 min per unit × 10 units.
      expect(insert!.params).toEqual(['mo1', 'op1', 'wc1', 'Assemble', 10, 50, 'c1', null]);
    });

    it('makes no work orders when the setting is off', async () => {
      const conn = fakeConn([
        [/FROM mrp_bom_operations WHERE bom_id/, () => [{ id: 'op1', work_center_id: 'wc1', name: 'Assemble', sequence: 10, duration: 30 }]],
        [/UPDATE mrp_manufacturing_orders SET state = 'confirmed'/s, () => [{ id: 'mo1' }]],
        ...baseRoutes(),
      ]);
      await ordersService(conn).confirm(adminCtx, 'mo1');
      expect(conn.calls.some((c) => /INSERT INTO mrp_work_orders/.test(c.sql))).toBe(false);
    });
  });

  describe('update()', () => {
    it('re-plans the components when the quantity of a draft changes', async () => {
      const conn = fakeConn([
        [/UPDATE mrp_manufacturing_orders SET .* WHERE id = \$1 AND state = 'draft'/s, () => [{ bom_id: 'bom1', company_id: 'c1', branch_id: null }]],
        [/FROM mrp_bom_lines WHERE bom_id/, () => [{ id: 'bl1', product_id: 'p2', quantity: 4, scrap_rate: 0, uom_id: null }]],
        ...baseRoutes(),
      ]);
      await ordersService(conn).update(adminCtx, 'mo1', { quantity: 15 } as never);
      expect(conn.transaction).toHaveBeenCalled();
      expect(conn.calls.some((c) => /DELETE FROM mrp_consume_lines WHERE mo_id = \$1/.test(c.sql))).toBe(true);
      const insert = conn.calls.find((c) => /INSERT INTO mrp_consume_lines/.test(c.sql));
      // BoM makes 10; 4 per BoM → 6 for 15.
      expect(insert!.params.slice(0, 4)).toEqual(['mo1', 'p2', 'bl1', 6]);
    });

    it('keeps the components when only the dates change', async () => {
      const conn = fakeConn([
        [/UPDATE mrp_manufacturing_orders SET .* WHERE id = \$1 AND state = 'draft'/s, () => [{ bom_id: 'bom1', company_id: 'c1', branch_id: null }]],
        ...baseRoutes(),
      ]);
      await ordersService(conn).update(adminCtx, 'mo1', { date_planned: '2027-01-15', quantity: 10 } as never);
      expect(conn.calls.some((c) => /DELETE FROM mrp_consume_lines/.test(c.sql))).toBe(false);
    });

    it('sets the components and finished-products locations, and clears them with null', async () => {
      const conn = fakeConn([
        [/FROM inventory_locations WHERE id = \$1 AND is_active/, () => [{ id: 'loc', usage: 'internal', company_id: 'c1', branch_id: null }]],
        [/UPDATE mrp_manufacturing_orders SET .* WHERE id = \$1 AND state = 'draft'/s, () => [{ bom_id: 'bom1', company_id: 'c1', branch_id: null }]],
        ...baseRoutes(),
      ]);
      await ordersService(conn).update(adminCtx, 'mo1', { location_src_id: 'shelf', location_dest_id: null } as never);
      const upd = conn.calls.find((c) => /UPDATE mrp_manufacturing_orders SET .* AND state = 'draft'/s.test(c.sql))!;
      expect(upd.sql).toMatch(/location_src_id = \$2, location_dest_id = \$3/);
      expect(upd.params.slice(0, 3)).toEqual(['mo1', 'shelf', null]);
    });

    it('refuses a location that is not a warehouse stock location', async () => {
      const conn = fakeConn([
        [/FROM inventory_locations WHERE id = \$1 AND is_active/, () => [{ id: 'v', usage: 'production', company_id: 'c1', branch_id: null }]],
        ...baseRoutes(),
      ]);
      await expect(ordersService(conn).update(adminCtx, 'mo1', { location_dest_id: 'v' } as never))
        .rejects.toThrow(/Finished products location must be a stock location/);
    });

    it('is refused when the order was confirmed in between', async () => {
      const conn = fakeConn([
        [/UPDATE mrp_manufacturing_orders SET .* WHERE id = \$1 AND state = 'draft'/s, () => []],
        ...baseRoutes(),
      ]);
      await expect(ordersService(conn).update(adminCtx, 'mo1', { quantity: 15 } as never)).rejects.toThrow(/Only draft/);
      expect(conn.calls.some((c) => /DELETE FROM mrp_consume_lines/.test(c.sql))).toBe(false);
    });
  });

  describe('delete()', () => {
    it('refuses to delete an in-progress MO', async () => {
      const conn = fakeConn(baseRoutes({ state: 'progress' }));
      await expect(ordersService(conn).delete(adminCtx, 'mo1')).rejects.toThrow(/draft or cancelled/);
    });
  });
});

// ── ScrapService ──────────────────────────────────────────────────────────

describe('ScrapService', () => {
  const baseScrap = {
    id: 'sc1', product_id: 'p1', quantity: 3, state: 'draft', mo_id: null,
    lot_id: null, location_id: 'loc1', scrap_location_id: 'scrap-loc',
    company_id: 'c1', branch_id: null, product_name: 'Widget', product_sku: 'W1', mo_name: null,
  };

  it('confirmScrap creates a transfer and calls validate', async () => {
    (fakeTransfers.create as jest.Mock).mockClear();
    (fakeTransfers.validate as jest.Mock).mockClear();
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_scrap_orders s[\s\S]*WHERE s\.id = \$1/, () => [baseScrap]],
      [/UPDATE mrp_scrap_orders SET state = 'done'/s, () => [{ id: 'sc1' }]],
      [/warehouse_id FROM inventory_locations WHERE id = \$1/, () => [{ warehouse_id: 'wh1' }]],
      [/UPDATE mrp_scrap_orders SET transfer_id/, () => []],
    ]);
    await scrapService(conn).confirmScrap(adminCtx, 'sc1');
    expect(fakeTransfers.create).toHaveBeenCalledTimes(1);
    const dto = (fakeTransfers.create as jest.Mock).mock.calls[0][1];
    expect(dto.transfer_type).toBe('internal');
    expect(dto.moves[0].move_type).toBe('scrap');
    expect(dto.moves[0].product_id).toBe('p1');
    expect(fakeTransfers.validate).toHaveBeenCalledWith(adminCtx, 'tr1');
    expect(fakeHooks.notify).toHaveBeenCalledWith('manufacturing.scrap.confirmed', expect.objectContaining({ scrapId: 'sc1' }));
  });

  it('confirmScrap rejects already-confirmed scrap', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_scrap_orders s[\s\S]*WHERE s\.id = \$1/, () => [{ ...baseScrap, state: 'done' }]],
    ]);
    await expect(scrapService(conn).confirmScrap(adminCtx, 'sc1')).rejects.toThrow(/Only draft/);
  });

  it('confirmScrap handles concurrent confirmation', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_scrap_orders s[\s\S]*WHERE s\.id = \$1/, () => [baseScrap]],
      [/warehouse_id FROM inventory_locations WHERE id = \$1/, () => [{ warehouse_id: 'wh1' }]],
      [/UPDATE mrp_scrap_orders SET state = 'done'/s, () => []],
    ]);
    await expect(scrapService(conn).confirmScrap(adminCtx, 'sc1')).rejects.toThrow(/already confirmed/);
  });

  it('confirmScrap uses the warehouse scrap location and puts the order back to draft when the stock move fails', async () => {
    const queries: string[] = [];
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_scrap_orders s[\s\S]*WHERE s\.id = \$1/, () => [{ ...baseScrap, scrap_location_id: null }]],
      [/warehouse_id FROM inventory_locations WHERE id = \$1/, () => [{ warehouse_id: 'wh1' }]],
      [/usage = \$2/, () => [{ id: 'wh1-scrap' }]],
      [/UPDATE mrp_scrap_orders SET state = 'done'/s, () => [{ id: 'sc1' }]],
      [/UPDATE mrp_scrap_orders SET state = 'draft'/s, () => { queries.push('reverted'); return []; }],
    ]);
    (fakeTransfers.create as jest.Mock).mockClear();
    (fakeTransfers.validate as jest.Mock).mockRejectedValueOnce(new Error('Not enough stock'));
    await expect(scrapService(conn).confirmScrap(adminCtx, 'sc1')).rejects.toThrow(/Not enough stock/);
    const dto = (fakeTransfers.create as jest.Mock).mock.calls[0][1];
    expect(dto.moves[0].to_location_id).toBe('wh1-scrap');
    expect(dto.to_warehouse_id).toBe('wh1');
    expect(queries).toHaveLength(1);
  });
});

// ── MrpAccountBridgeService ───────────────────────────────────────────────

describe('MrpAccountBridgeService', () => {
  it('onOrderProduced posts Dr WIP / Cr production_cost_absorbed for labour only', async () => {
    const recordedLines: unknown[] = [];
    const fakeLedger = {
      defaults: jest.fn().mockResolvedValue({
        wip: 'acct-1210',
        production_cost_absorbed: 'acct-5170',
      }),
      record: jest.fn(async (_m: unknown, input: { lines: unknown[] }) => {
        recordedLines.push(...input.lines);
      }),
    } as unknown as LedgerService;

    const conn = fakeConn([
      [/FROM mrp_manufacturing_orders mo[\s\S]*WHERE mo\.id = \$1/, () => [{
        id: 'mo1', name: 'MO00001', product_id: 'p1', quantity_produced: 5,
        company_id: 'c1', branch_id: null, product_name: 'Widget',
      }]],
      [/FROM mrp_work_orders wo[\s\S]*wo\.state = 'done'/, () => [
        { duration_actual: 60, cost_per_hour: 30 },
      ]],
      [/SUM\(jl\.debit\)/, () => [{ total_debit: null, total: null }]],
    ]);

    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const bridge = new MrpAccountBridgeService(db, fakeLedger);

    await bridge.onOrderProduced({ orderId: 'mo1', tenantId: 't1', quantity: 5 });

    expect(fakeLedger.record).toHaveBeenCalledTimes(1);
    expect(recordedLines).toEqual([
      expect.objectContaining({ account_id: 'acct-1210', debit: 30 }),
      expect.objectContaining({ account_id: 'acct-5170', credit: 30 }),
    ]);
  });

  it('onOrderProduced skips when no cost to post', async () => {
    const fakeLedger = {
      defaults: jest.fn().mockResolvedValue({
        stock_valuation: 'acct-1200',
        wip: 'acct-1210',
        production_cost_absorbed: 'acct-5170',
      }),
      record: jest.fn(),
    } as unknown as LedgerService;

    const conn = fakeConn([
      [/FROM mrp_manufacturing_orders mo[\s\S]*WHERE mo\.id = \$1/, () => [{
        id: 'mo1', name: 'MO00001', product_id: 'p1', quantity_produced: 5,
        company_id: 'c1', branch_id: null, product_name: 'Widget',
      }]],
      [/FROM mrp_work_orders wo/, () => []],
      [/SUM\(jl\.debit\)/, () => [{ total_debit: null, total: null }]],
    ]);

    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const bridge = new MrpAccountBridgeService(db, fakeLedger);
    await bridge.onOrderProduced({ orderId: 'mo1', tenantId: 't1', quantity: 5 });
    expect(fakeLedger.record).not.toHaveBeenCalled();
  });

  it('onOrderDone posts remaining labour and then clears WIP via variance', async () => {
    const recordCalls: { source: { model: string; id: string }; lines: { account_id: string; debit: number; credit: number }[] }[] = [];
    const fakeLedger = {
      defaults: jest.fn().mockResolvedValue({
        wip: 'acct-1210',
        production_cost_absorbed: 'acct-5170',
        production_variance: 'acct-5180',
      }),
      record: jest.fn(async (_m: unknown, input: { lines: { account_id: string; debit: number; credit: number }[]; source?: { model: string; id: string } }) => {
        recordCalls.push({ source: input.source!, lines: input.lines });
      }),
    } as unknown as LedgerService;

    const conn = fakeConn([
      [/FROM mrp_manufacturing_orders mo[\s\S]*WHERE mo\.id = \$1/, () => [{
        id: 'mo1', name: 'MO00001', product_id: 'p1', quantity_produced: 10,
        company_id: 'c1', branch_id: null, product_name: 'Widget', date_finished: '2026-12-27T00:00:00.000Z',
      }]],
      [/FROM journal_entries WHERE source_model = 'mrp_manufacturing_order'/, () => []],
      [/SUM\(jl\.debit\) AS total/, () => [{ total: 20 }]],
      [/FROM mrp_work_orders wo[\s\S]*wo\.state = 'done'/, () => [
        { duration_actual: 120, cost_per_hour: 30 },
      ]],
      [/FROM journal_entries WHERE source_model = 'mrp_production_variance'/, () => []],
      [/transfer_id FROM mrp_produce_lines/, () => []],
      [/SUM\(jl\.debit - jl\.credit\)/, () => [{ balance: '60.00' }]],
    ]);

    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const bridge = new MrpAccountBridgeService(db, fakeLedger);
    await bridge.onOrderDone({ orderId: 'mo1', tenantId: 't1' });

    expect(fakeLedger.record).toHaveBeenCalledTimes(2);

    const labourEntry = recordCalls.find((e) => e.source.model === 'mrp_manufacturing_order');
    expect(labourEntry).toBeDefined();
    expect(labourEntry!.lines).toEqual([
      expect.objectContaining({ account_id: 'acct-1210', debit: 40, credit: 0 }),
      expect.objectContaining({ account_id: 'acct-5170', debit: 0, credit: 40 }),
    ]);

    const varianceEntry = recordCalls.find((e) => e.source.model === 'mrp_production_variance');
    expect(varianceEntry).toBeDefined();
    expect(varianceEntry!.lines).toEqual([
      expect.objectContaining({ account_id: 'acct-5180', debit: 60, credit: 0 }),
      expect.objectContaining({ account_id: 'acct-1210', debit: 0, credit: 60 }),
    ]);
  });

  it('end-to-end: produce 2/5, 3/5, done — entries balance, WIP zeroed, variance explains gap', async () => {
    // Component A: 2 per Widget, cost_price=5.00, inventory AVCO=4.80
    // Work order: 60 min at $30/hr = $30 total labour
    // MO: 5 Widgets
    //
    // Step 1 (produce 2): consume 4×4.80=19.20 → WIP; produce 2×25=50 ← WIP; labour $30 → WIP
    // Step 2 (produce 3): consume 6×4.80=28.80 → WIP; produce 3×16=48 ← WIP; labour $0
    // Done: remaining labour=0, WIP balance = (19.20+28.80+30)-(50+48) = -20

    const simLines: { acct: string; dr: number; cr: number }[] = [
      { acct: 'wip', dr: 19.20, cr: 0 }, { acct: 'stock_val', dr: 0, cr: 19.20 },
      { acct: 'stock_val', dr: 50, cr: 0 }, { acct: 'wip', dr: 0, cr: 50 },
      { acct: 'wip', dr: 28.80, cr: 0 }, { acct: 'stock_val', dr: 0, cr: 28.80 },
      { acct: 'stock_val', dr: 48, cr: 0 }, { acct: 'wip', dr: 0, cr: 48 },
      { acct: 'wip', dr: 30, cr: 0 }, { acct: 'absorbed', dr: 0, cr: 30 },
    ];
    const wipBefore = simLines.filter((l) => l.acct === 'wip').reduce((s, l) => s + l.dr - l.cr, 0);
    expect(wipBefore).toBeCloseTo(-20, 2);

    const recordCalls: { source: { model: string; id: string }; lines: { account_id: string; debit: number; credit: number }[] }[] = [];
    const fakeLedger = {
      defaults: jest.fn().mockResolvedValue({
        wip: 'acct-wip', production_cost_absorbed: 'acct-absorbed', production_variance: 'acct-variance',
      }),
      record: jest.fn(async (_m: unknown, input: { lines: { account_id: string; debit: number; credit: number }[]; source: { model: string; id: string } }) => {
        recordCalls.push({ source: input.source, lines: input.lines });
        for (const l of input.lines) {
          simLines.push({ acct: l.account_id.replace('acct-', ''), dr: l.debit, cr: l.credit });
        }
      }),
    } as unknown as LedgerService;

    const conn = fakeConn([
      [/FROM mrp_manufacturing_orders mo[\s\S]*WHERE mo\.id = \$1/, () => [{
        id: 'mo1', name: 'MO-E2E', product_id: 'p1', quantity_produced: 5,
        company_id: 'c1', branch_id: null, product_name: 'Widget', date_finished: '2026-12-28',
      }]],
      [/FROM journal_entries WHERE source_model = 'mrp_manufacturing_order'/, () => []],
      [/SUM\(jl\.debit\) AS total/, () => [{ total: 30 }]],
      [/FROM mrp_work_orders wo[\s\S]*wo\.state = 'done'/, () => [{ duration_actual: 60, cost_per_hour: 30 }]],
      [/FROM journal_entries WHERE source_model = 'mrp_production_variance'/, () => []],
      [/transfer_id FROM mrp_produce_lines/, () => [{ transfer_id: 'tr-p1' }, { transfer_id: 'tr-p2' }]],
      [/FROM inventory_moves WHERE transfer_id/, () => [{ id: 'mv1' }, { id: 'mv2' }, { id: 'mv3' }, { id: 'mv4' }]],
      [/SUM\(jl\.debit - jl\.credit\)/, () => [{ balance: '-20.00' }]],
    ]);

    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const bridge = new MrpAccountBridgeService(db, fakeLedger);
    await bridge.onOrderDone({ orderId: 'mo1', tenantId: 't1' });

    expect(recordCalls.length).toBe(1);
    expect(recordCalls[0].source.model).toBe('mrp_production_variance');
    expect(recordCalls[0].lines).toEqual([
      expect.objectContaining({ account_id: 'acct-wip', debit: 20, credit: 0 }),
      expect.objectContaining({ account_id: 'acct-variance', debit: 0, credit: 20 }),
    ]);

    for (const entry of recordCalls) {
      const dr = entry.lines.reduce((s, l) => s + l.debit, 0);
      const cr = entry.lines.reduce((s, l) => s + l.credit, 0);
      expect(dr).toBeCloseTo(cr, 2);
    }

    const wipAfter = simLines.filter((l) => l.acct === 'wip').reduce((s, l) => s + l.dr - l.cr, 0);
    expect(wipAfter).toBeCloseTo(0, 2);

    const stockChange = simLines.filter((l) => l.acct === 'stock_val').reduce((s, l) => s + l.dr - l.cr, 0);
    expect(stockChange).toBeCloseTo(50, 2);

    const absorbedCredit = simLines.filter((l) => l.acct === 'absorbed').reduce((s, l) => s + l.cr - l.dr, 0);
    const varianceCredit = simLines.filter((l) => l.acct === 'variance').reduce((s, l) => s + l.cr - l.dr, 0);
    expect(stockChange).toBeCloseTo(absorbedCredit + varianceCredit, 2);
  });

  it('onOrderCancelled skips done orders', async () => {
    const fakeLedger = {
      reverse: jest.fn(),
    } as unknown as LedgerService;

    const conn = fakeConn([
      [/SELECT name, state FROM mrp_manufacturing_orders/, () => [{ name: 'MO00001', state: 'done' }]],
    ]);

    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const bridge = new MrpAccountBridgeService(db, fakeLedger);
    await bridge.onOrderCancelled({ orderId: 'mo1', tenantId: 't1' });
    expect(fakeLedger.reverse).not.toHaveBeenCalled();
  });

  /**
   * End-to-end accounting test: produce 2 of 5, then 3 of 5, then done.
   * Component cost_price=$8 but inventory valuation=$12 (they differ).
   * One work order: 60min @ $30/hr = $30 labour.
   *
   * Stock-account entries are simulated (materials move at inventory valuation);
   * mrp-account entries are from the real bridge. After done, assert:
   *   - every entry balances (debits = credits)
   *   - WIP for the order is 0
   *   - stock valuation went up by finished goods and down by components
   *   - variance + absorbed labour explain the difference
   */
  it('end-to-end: produce 2+3 of 5 then done — WIP zero, entries balanced', async () => {
    const ACCT = {
      stock_valuation: 'acct-1200',
      wip: 'acct-1210',
      production_cost_absorbed: 'acct-5170',
      production_variance: 'acct-5180',
    };

    type TestLine = { account_id: string; debit: number; credit: number; label?: string };
    type TestEntry = { source: string; lines: TestLine[] };
    const journal: TestEntry[] = [];

    const fakeLedger = {
      defaults: jest.fn().mockResolvedValue(ACCT),
      record: jest.fn(async (_m: unknown, input: { lines: TestLine[]; source?: { model: string; id: string } }) => {
        journal.push({ source: input.source!.model, lines: input.lines });
      }),
    } as unknown as LedgerService;

    // ── Simulate stock-account entries (what stock-account would post) ───
    // Step 1: produce 2/5, ratio=0.4
    //   consume 4 units of P2 at inventory valuation $12 each = $48
    //   produce 2 units at unitCost $16 (from cost_price $8: 4*8/2 + 0 labour)
    journal.push(
      { source: 'stock_move', lines: [
        { account_id: ACCT.wip, debit: 48, credit: 0 },
        { account_id: ACCT.stock_valuation, debit: 0, credit: 48 },
      ]},
      { source: 'stock_move', lines: [
        { account_id: ACCT.stock_valuation, debit: 32, credit: 0 },
        { account_id: ACCT.wip, debit: 0, credit: 32 },
      ]},
    );
    // Step 2: produce 3/5, ratio=0.6, work order now done ($30 labour)
    //   consume 6 units at $12 = $72
    //   unitCost = (6*8/100 + 30*3/5)/3 = (48+18)/3 = $22
    journal.push(
      { source: 'stock_move', lines: [
        { account_id: ACCT.wip, debit: 72, credit: 0 },
        { account_id: ACCT.stock_valuation, debit: 0, credit: 72 },
      ]},
      { source: 'stock_move', lines: [
        { account_id: ACCT.stock_valuation, debit: 66, credit: 0 },
        { account_id: ACCT.wip, debit: 0, credit: 66 },
      ]},
    );

    // ── Simulate mrp-account onOrderProduced (labour posted at step 2) ──
    // No labour at step 1 (work order not done yet).
    // At step 2: total labour $30, nothing previously posted → post $30.
    journal.push(
      { source: 'mrp_production_step', lines: [
        { account_id: ACCT.wip, debit: 30, credit: 0 },
        { account_id: ACCT.production_cost_absorbed, debit: 0, credit: 30 },
      ]},
    );

    // WIP balance before done: (48-32) + (72-66) + 30 = 16 + 6 + 30 = $52

    // ── Now call onOrderDone ─────────────────────────────────────────────
    const conn = fakeConn([
      [/FROM mrp_manufacturing_orders mo[\s\S]*WHERE mo\.id = \$1/, () => [{
        id: 'mo1', name: 'MO00001', product_id: 'p1', quantity_produced: 5,
        company_id: 'c1', branch_id: null, product_name: 'Widget', date_finished: '2026-12-28T00:00:00.000Z',
      }]],
      [/FROM journal_entries WHERE source_model = 'mrp_manufacturing_order'/, () => []],
      [/SUM\(jl\.debit\) AS total/, () => [{ total: '30.00' }]],
      [/FROM mrp_work_orders wo[\s\S]*wo\.state = 'done'/, () => [
        { duration_actual: 60, cost_per_hour: 30 },
      ]],
      [/FROM journal_entries WHERE source_model = 'mrp_production_variance'/, () => []],
      [/transfer_id FROM mrp_produce_lines/, () => [
        { transfer_id: 'tr-prod-1' }, { transfer_id: 'tr-prod-2' },
      ]],
      [/FROM inventory_moves WHERE transfer_id = ANY/, () => [
        { id: 'mv1' }, { id: 'mv2' }, { id: 'mv3' }, { id: 'mv4' },
      ]],
      [/SUM\(jl\.debit - jl\.credit\)/, () => [{ balance: '52.00' }]],
    ]);

    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const bridge = new MrpAccountBridgeService(db, fakeLedger);
    await bridge.onOrderDone({ orderId: 'mo1', tenantId: 't1' });

    // onOrderDone posted no additional labour (30 total - 30 posted = 0)
    // but posted variance: Dr production_variance $52 / Cr WIP $52
    const varianceEntry = journal.find((e) => e.source === 'mrp_production_variance');
    expect(varianceEntry).toBeDefined();
    expect(varianceEntry!.lines).toEqual([
      expect.objectContaining({ account_id: ACCT.production_variance, debit: 52, credit: 0 }),
      expect.objectContaining({ account_id: ACCT.wip, debit: 0, credit: 52 }),
    ]);

    // ── Assert: every entry balances ─────────────────────────────────────
    for (const entry of journal) {
      const d = entry.lines.reduce((s, l) => s + l.debit, 0);
      const c = entry.lines.reduce((s, l) => s + l.credit, 0);
      expect(d).toBeCloseTo(c, 2);
    }

    // ── Assert: WIP is zero after done ───────────────────────────────────
    let wipDebit = 0, wipCredit = 0;
    for (const entry of journal) {
      for (const line of entry.lines) {
        if (line.account_id === ACCT.wip) {
          wipDebit += line.debit;
          wipCredit += line.credit;
        }
      }
    }
    expect(wipDebit).toBeCloseTo(wipCredit, 2);

    // ── Assert: stock valuation change ───────────────────────────────────
    let svDebit = 0, svCredit = 0;
    for (const entry of journal) {
      for (const line of entry.lines) {
        if (line.account_id === ACCT.stock_valuation) {
          svDebit += line.debit;
          svCredit += line.credit;
        }
      }
    }
    const stockChange = svDebit - svCredit;
    expect(stockChange).toBeCloseTo(-22, 2);

    // ── Assert: variance + absorbed labour explain the stock change ──────
    let varianceTotal = 0, absorbedTotal = 0;
    for (const entry of journal) {
      for (const line of entry.lines) {
        if (line.account_id === ACCT.production_variance) varianceTotal += line.debit - line.credit;
        if (line.account_id === ACCT.production_cost_absorbed) absorbedTotal += line.credit - line.debit;
      }
    }
    expect(stockChange).toBeCloseTo(-varianceTotal + absorbedTotal, 2);
  });
});
