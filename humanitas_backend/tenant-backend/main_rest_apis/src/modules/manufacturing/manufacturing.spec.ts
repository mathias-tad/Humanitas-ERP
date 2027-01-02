import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { TransfersService } from '../inventory/transfers.service';
import type { CatalogContext } from '../../common/records/record-context';
import { OrdersService } from './orders.service';
import { ScrapService } from './scrap.service';
import { PlanningService } from './planning.service';
import { SchedulingService } from './scheduling.service';
import { LabourService } from './labour.service';
import { SubcontractingService } from './subcontracting.service';
import { QualityAdvancedService } from './quality-advanced.service';
import { MaintenanceService } from './maintenance.service';
import { PlmService } from './plm.service';
import { EthiopiaManufacturingService } from './ethiopia.service';
import { MrpReportsService } from './reports.service';
import { MrpAccountBridgeService } from '../mrp-account/mrp-account.service';
import type { LedgerService } from '../accounting/ledger.service';
import { ExciseService } from './excise.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { SmsService } from '../notifications/sms/sms.service';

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

const fakeExcise = {
  effectiveExciseRate: jest.fn().mockResolvedValue(0),
  computeExcise: jest.fn().mockReturnValue(0),
  recordProduceLineExcise: jest.fn().mockResolvedValue(undefined),
  updateMoExciseTotal: jest.fn().mockResolvedValue(undefined),
  postExciseJournal: jest.fn().mockResolvedValue(undefined),
} as unknown as ExciseService;

function ordersService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new OrdersService(db, fakeHooks, fakeTransfers, fakeExcise);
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
    [/INSERT INTO mrp_manufacturing_orders(?![\s\S]*(?:backorder_of|split_from))/s, () => [mo]],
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
    [/SELECT id, name, state, quantity FROM mrp_manufacturing_orders WHERE backorder_of/, () => []],
    [/SELECT name FROM mrp_manufacturing_orders WHERE id = \$1/, () => [null]],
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

  describe('markDone with backorder', () => {
    it('creates a backorder when produced < planned and create_backorder is true', async () => {
      const inserts: { sql: string; params: unknown[] }[] = [];
      const conn = fakeConn([
        ...baseRoutes({ state: 'progress', quantity: 10, quantity_produced: 7 }),
        [/UPDATE mrp_manufacturing_orders SET state = 'done'/s, () => [{ id: 'mo1' }]],
        [/INSERT INTO mrp_manufacturing_orders[\s\S]*backorder_of/s, (p) => { inserts.push({ sql: 'insert-backorder', params: p }); return [{ id: 'mo-bo' }]; }],
      ]);
      await ordersService(conn).markDone(adminCtx, 'mo1', { create_backorder: true });
      expect(inserts.length).toBe(1);
      expect(inserts[0].params).toContain('mo1');
      expect(inserts[0].params).toContain(3);
    });

    it('marks done without backorder when create_backorder is false', async () => {
      const conn = fakeConn([
        ...baseRoutes({ state: 'progress', quantity: 10, quantity_produced: 7 }),
        [/UPDATE mrp_manufacturing_orders SET state = 'done'/s, () => [{ id: 'mo1' }]],
      ]);
      await ordersService(conn).markDone(adminCtx, 'mo1', { create_backorder: false });
      expect(fakeHooks.notify).toHaveBeenCalledWith('manufacturing.order.done', expect.objectContaining({ orderId: 'mo1' }));
    });

    it('rejects markDone when no production recorded', async () => {
      const conn = fakeConn(baseRoutes({ state: 'progress', quantity: 10, quantity_produced: 0 }));
      await expect(ordersService(conn).markDone(adminCtx, 'mo1', { create_backorder: true }))
        .rejects.toThrow(/no production has been recorded/);
    });

    it('prompts for backorder decision when produced < planned and no flag', async () => {
      const conn = fakeConn(baseRoutes({ state: 'progress', quantity: 10, quantity_produced: 7 }));
      await expect(ordersService(conn).markDone(adminCtx, 'mo1'))
        .rejects.toThrow(/create_backorder/);
    });
  });

  describe('split()', () => {
    it('splits a confirmed order into two', async () => {
      const inserts: unknown[][] = [];
      const conn = fakeConn([
        ...baseRoutes({ state: 'confirmed', quantity: 20, quantity_produced: 0 }),
        [/INSERT INTO mrp_manufacturing_orders[\s\S]*split_from/s, (p) => { inserts.push(p); return [{ id: 'mo-split' }]; }],
        [/UPDATE mrp_manufacturing_orders SET quantity = \$2/s, () => []],
        [/DELETE FROM mrp_consume_lines WHERE mo_id = \$1 AND state <> 'done'/, () => []],
        [/SELECT id, name, state, quantity FROM mrp_manufacturing_orders WHERE backorder_of/, () => []],
        [/SELECT name FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ name: 'MO00001' }]],
      ]);
      const result = await ordersService(conn).split(adminCtx, 'mo1', { quantity: 8 });
      expect(result.original).toBeDefined();
      expect(result.split).toBeDefined();
      expect(inserts.length).toBe(1);
      expect(inserts[0]).toContain(8);
    });

    it('rejects splitting a draft order', async () => {
      const conn = fakeConn(baseRoutes({ state: 'draft', quantity: 20, quantity_produced: 0 }));
      await expect(ordersService(conn).split(adminCtx, 'mo1', { quantity: 5 }))
        .rejects.toThrow(/confirmed or in-progress/);
    });

    it('rejects split quantity >= remaining', async () => {
      const conn = fakeConn(baseRoutes({ state: 'confirmed', quantity: 20, quantity_produced: 0 }));
      await expect(ordersService(conn).split(adminCtx, 'mo1', { quantity: 20 }))
        .rejects.toThrow(/between 0 and 20/);
    });

    it('rejects split quantity >= remaining for in-progress order', async () => {
      const conn = fakeConn(baseRoutes({ state: 'progress', quantity: 20, quantity_produced: 15 }));
      await expect(ordersService(conn).split(adminCtx, 'mo1', { quantity: 5 }))
        .rejects.toThrow(/between 0 and 5/);
    });

    it('recalculates consume lines for both orders after split', async () => {
      const deleteCalls: string[] = [];
      const insertCalls: unknown[][] = [];
      const conn = fakeConn([
        ...baseRoutes({ state: 'confirmed', quantity: 20, quantity_produced: 0 }),
        [/INSERT INTO mrp_manufacturing_orders[\s\S]*split_from/s, () => [{ id: 'mo-split' }]],
        [/UPDATE mrp_manufacturing_orders SET quantity = \$2/s, () => []],
        [/DELETE FROM mrp_consume_lines WHERE mo_id = \$1 AND state <> 'done'/, (p) => { deleteCalls.push(p[0] as string); return []; }],
        [/INSERT INTO mrp_consume_lines/s, (p) => { insertCalls.push(p); return []; }],
        [/SELECT id, name, state, quantity FROM mrp_manufacturing_orders WHERE backorder_of/, () => []],
        [/SELECT name FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ name: 'MO00001' }]],
      ]);
      await ordersService(conn).split(adminCtx, 'mo1', { quantity: 8 });
      expect(deleteCalls).toContain('mo1');
    });
  });

  describe('merge()', () => {
    it('merges two draft orders into one', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = ANY/, () => [
          { ...baseMo, id: 'mo1', name: 'MO00001', quantity: 10, state: 'draft', quantity_produced: 0 },
          { ...baseMo, id: 'mo2', name: 'MO00002', quantity: 15, state: 'draft', quantity_produced: 0 },
        ]],
        [/UPDATE mrp_manufacturing_orders SET quantity = \$2/s, () => []],
        [/DELETE FROM mrp_consume_lines WHERE mo_id = \$1/, () => []],
        [/DELETE FROM mrp_work_orders WHERE mo_id = \$1/, () => []],
        [/DELETE FROM mrp_manufacturing_orders WHERE id = \$1/, () => []],
        [/INSERT INTO mrp_consume_lines/, () => []],
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = \$1/, () => [{ ...baseMo, quantity: 25 }]],
        [/FROM products WHERE id = \$1/, () => [{ id: 'p1', name: 'Widget', sku: 'W1' }]],
        [/FROM mrp_consume_lines cl JOIN products/, () => []],
        [/FROM mrp_produce_lines pl JOIN products/, () => []],
        [/FROM mrp_work_orders wo JOIN mrp_work_centers/, () => []],
        [/SELECT id, name, state, quantity FROM mrp_manufacturing_orders WHERE backorder_of/, () => []],
        [/SELECT name FROM mrp_manufacturing_orders WHERE id = \$1/, () => [null]],
      ]);
      const result = await ordersService(conn).merge(adminCtx, { order_ids: ['mo1', 'mo2'] });
      expect(result).toBeDefined();
      const qtyUpdate = conn.calls.find((c) => /UPDATE mrp_manufacturing_orders SET quantity = \$2/.test(c.sql));
      expect(qtyUpdate?.params).toEqual(['mo1', 25, 'u1']);
    });

    it('rejects merge with fewer than 2 orders', async () => {
      const conn = fakeConn(baseRoutes());
      await expect(ordersService(conn).merge(adminCtx, { order_ids: ['mo1'] }))
        .rejects.toThrow(/At least two/);
    });

    it('rejects merge of orders for different products', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = ANY/, () => [
          { ...baseMo, id: 'mo1', product_id: 'p1', state: 'draft', quantity_produced: 0 },
          { ...baseMo, id: 'mo2', product_id: 'p2', state: 'draft', quantity_produced: 0 },
        ]],
      ]);
      await expect(ordersService(conn).merge(adminCtx, { order_ids: ['mo1', 'mo2'] }))
        .rejects.toThrow(/same product/);
    });

    it('rejects merge when an order is in progress', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = ANY/, () => [
          { ...baseMo, id: 'mo1', state: 'draft', quantity_produced: 0 },
          { ...baseMo, id: 'mo2', state: 'progress', quantity_produced: 3 },
        ]],
      ]);
      await expect(ordersService(conn).merge(adminCtx, { order_ids: ['mo1', 'mo2'] }))
        .rejects.toThrow(/progress.*draft or confirmed/);
    });

    it('rejects merge when an order has production', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM mrp_manufacturing_orders WHERE id = ANY/, () => [
          { ...baseMo, id: 'mo1', state: 'confirmed', quantity_produced: 0 },
          { ...baseMo, id: 'mo2', state: 'confirmed', quantity_produced: 5 },
        ]],
      ]);
      await expect(ordersService(conn).merge(adminCtx, { order_ids: ['mo1', 'mo2'] }))
        .rejects.toThrow(/production recorded/);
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
  it('books the excise of a production step: Dr Excise tax on production / Cr Excise tax payable, once per step', async () => {
    const recorded: { lines: unknown[]; source: unknown }[] = [];
    const fakeLedger = {
      defaults: jest.fn().mockResolvedValue({ excise_expense: 'acct-5190', excise_payable: 'acct-2220' }),
      record: jest.fn(async (_m: unknown, input: { lines: unknown[]; source: unknown }) => { recorded.push(input); }),
    } as unknown as LedgerService;
    const conn = fakeConn([]);
    const bridge = new MrpAccountBridgeService({ getTenantConnectionById: async () => conn } as any, fakeLedger);
    await bridge.onExcise({ tenantId: 't1', moId: 'mo1', moName: 'MO00001', produceLineId: 'pl1', exciseAmount: 1234.565, companyId: 'c1', branchId: null, userId: 'u1' });
    expect(recorded).toHaveLength(1);
    expect(recorded[0].lines).toEqual([
      expect.objectContaining({ account_id: 'acct-5190', debit: 1234.57, credit: 0 }),
      expect.objectContaining({ account_id: 'acct-2220', debit: 0, credit: 1234.57 }),
    ]);
    expect(recorded[0].source).toEqual({ model: 'mrp_excise', id: 'mo1', version: 'excise|pl1' });
  });

  it('does not post excise without the excise accounts, and never throws', async () => {
    const fakeLedger = { defaults: jest.fn().mockResolvedValue({ excise_payable: 'acct-2220' }), record: jest.fn() } as unknown as LedgerService;
    const bridge = new MrpAccountBridgeService({ getTenantConnectionById: async () => fakeConn([]) } as any, fakeLedger);
    await expect(bridge.onExcise({ tenantId: 't1', moId: 'mo1', moName: 'MO1', produceLineId: 'pl1', exciseAmount: 10, companyId: null, branchId: null, userId: null })).resolves.toBeUndefined();
    expect((fakeLedger as any).record).not.toHaveBeenCalled();
  });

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

    await bridge.onOrderProduced({ orderId: 'mo1', tenantId: 't1', quantity: 5, exciseRate: 0, exciseAmount: 0, produceLineId: 'pl1' });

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
    await bridge.onOrderProduced({ orderId: 'mo1', tenantId: 't1', quantity: 5, exciseRate: 0, exciseAmount: 0, produceLineId: 'pl1' });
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

// ── PlanningService ─────────────────────────────────────────────────────

function planningService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new PlanningService(db);
}

const planningRoutes: Route[] = [
  ...scopeQueries,
  [/count\(\*\)::int AS n FROM mrp_planned_orders/, () => [{ n: 1 }]],
  [/count\(\*\)::int AS total/, () => [{ total: 0 }]],
  [/SELECT \* FROM mrp_planned_orders WHERE id = \$1/, () => [{ id: 'po1', status: 'planned', order_type: 'manufacture', product_id: 'p1', bom_id: 'bom1', quantity: 10, due_date: '2027-02-01', company_id: 'c1', branch_id: null }]],
  [/SELECT.*FROM mrp_demand_forecasts f JOIN products/, () => []],
  [/SELECT.*FROM mrp_mps_lines m JOIN products/, () => []],
  [/SELECT.*FROM mrp_planned_orders po/, () => []],
  [/FROM mrp_run_log rl/, () => []],
  [/INSERT INTO mrp_demand_forecasts/, (p) => [{ id: 'df1', product_id: p[0], forecast_qty: p[3] }]],
  [/UPDATE mrp_demand_forecasts/, () => [{ id: 'df1' }]],
  [/DELETE FROM mrp_demand_forecasts/, () => []],
  [/DELETE FROM mrp_mps_lines/, () => []],
  [/INSERT INTO mrp_mps_lines/, () => []],
  [/INSERT INTO mrp_run_log/, () => [{ id: 'run1' }]],
  [/UPDATE mrp_run_log/, () => []],
  [/INSERT INTO mrp_planned_orders/, () => [{ id: 'po1' }]],
  [/UPDATE mrp_planned_orders SET status/, () => [{ id: 'po1', status: 'firmed' }]],
  [/INSERT INTO mrp_manufacturing_orders(?![\s\S]*(?:backorder_of|split_from))/s, () => [{ id: 'mo-new' }]],
  [/UPDATE mrp_settings SET next_mo_number/, () => [{ mo_numbering_prefix: 'MO', n: 2 }]],
  [/INSERT INTO mrp_settings/, () => []],
  [/mrp_settings WHERE company_id/, () => [{ mo_numbering_prefix: 'MO', next_mo_number: 1 }]],
  [/FROM products p.*can_be_manufactured = true/s, () => [{ id: 'p1', name: 'Widget', sku: 'W1', can_be_manufactured: true }]],
  [/SUM\(forecast_qty\)/, () => [{ qty: 20 }]],
  [/SUM\(sol\.quantity/, () => [{ qty: 5 }]],
  [/min_qty.*inventory_orderpoints/, () => [{ safety: 10 }]],
  [/SUM\(il\.on_hand\)/, () => [{ qty: 15 }]],
  [/SUM\(mo\.quantity - mo\.quantity_produced\)/, () => [{ qty: 5 }]],
  [/FROM mrp_boms\b.*active = true.*is_current = true/s, () => [{ id: 'bom1', quantity: 10 }]],
  [/SUM\(op\.duration/, () => [{ total_min: 480 }]],
  [/FROM mrp_bom_lines.*component/s, () => [{ product_id: 'p2', product_name: 'Part A', quantity: 2, can_be_manufactured: false }]],
  [/vendor_price_list_items.*product_id/, () => [{ lead_days: 5 }]],
  [/purchase_settings/, () => [{ default_lead_days: 7 }]],
  [/FROM mrp_mps_lines mps.*planned_production > 0/s, () => []],
];

describe('PlanningService', () => {
  describe('forecasts', () => {
    it('creates a demand forecast', async () => {
      const conn = fakeConn(planningRoutes);
      const result = await planningService(conn).createForecast(adminCtx, {
        product_id: 'p1', period_start: '2027-01-01', period_end: '2027-01-07', forecast_qty: 50,
      });
      expect(result).toBeDefined();
      expect(result.product_id).toBe('p1');
    });

    it('updates a demand forecast', async () => {
      const conn = fakeConn(planningRoutes);
      const result = await planningService(conn).updateForecast(adminCtx, 'df1', { forecast_qty: 75 });
      expect(result).toBeDefined();
    });

    it('deletes a demand forecast', async () => {
      const conn = fakeConn(planningRoutes);
      await planningService(conn).deleteForecast(adminCtx, 'df1');
      const deleteCall = conn.calls.find((c) => /DELETE FROM mrp_demand_forecasts/.test(c.sql));
      expect(deleteCall).toBeTruthy();
    });
  });

  describe('MPS computation', () => {
    it('computes MPS for manufactured products', async () => {
      const conn = fakeConn(planningRoutes);
      const result = await planningService(conn).computeMps(adminCtx, {
        horizon_start: '2027-01-01', horizon_end: '2027-02-01', bucket_size: 'weekly',
      });
      expect(result.products).toBe(1);
      expect(result.periods).toBeGreaterThan(0);
      expect(result.lines).toBeGreaterThan(0);
    });
  });

  describe('MRP run', () => {
    it('runs MRP and creates planned orders', async () => {
      const mpsData = [{ product_id: 'p1', period_start: '2027-01-06', period_end: '2027-01-12', planned_production: 10, product_name: 'Widget', can_be_manufactured: true }];
      const conn = fakeConn([
        ...planningRoutes.filter(([re]) => !re.source.includes('mrp_mps_lines mps')),
        [/FROM mrp_mps_lines mps.*planned_production > 0/s, () => mpsData],
      ]);
      const result = await planningService(conn).runMrp(adminCtx, { horizon_end: '2027-03-01' });
      expect(result.run_id).toBe('run1');
      expect(result.planned_manufacture).toBe(1);
    });
  });

  describe('planned order actions', () => {
    it('firms a planned order', async () => {
      const conn = fakeConn(planningRoutes);
      const result = await planningService(conn).firmPlannedOrder(adminCtx, 'po1', { quantity: 12 });
      expect(result).toBeDefined();
    });

    it('releases a planned manufacture order as a confirmed MO', async () => {
      const conn = fakeConn(planningRoutes);
      const result = await planningService(conn).releasePlannedOrder(adminCtx, 'po1');
      expect(result.status).toBe('released');
      expect(result.released_mo_id).toBe('mo-new');
    });

    it('rejects releasing a cancelled planned order', async () => {
      const conn = fakeConn([
        ...planningRoutes.filter(([re]) => !re.source.includes('mrp_planned_orders WHERE id')),
        [/SELECT \* FROM mrp_planned_orders WHERE id/, () => [{ id: 'po1', status: 'cancelled', order_type: 'manufacture' }]],
      ]);
      await expect(planningService(conn).releasePlannedOrder(adminCtx, 'po1'))
        .rejects.toThrow(/planned or firmed/);
    });
  });
});

// ── SchedulingService ────────────────────────────────────────────────────

function schedulingService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new SchedulingService(db);
}

const schedulingRoutes: Route[] = [
  ...scopeQueries,
  [/FROM mrp_work_center_calendars WHERE work_center_id/, () => [
    { id: 'cal1', work_center_id: 'wc1', day_of_week: 1, start_time: '08:00', end_time: '17:00', capacity_pct: 100 },
  ]],
  [/INSERT INTO mrp_work_center_calendars/, () => [{ id: 'cal-new', work_center_id: 'wc1', day_of_week: 2, start_time: '08:00', end_time: '17:00', capacity_pct: 100 }]],
  [/UPDATE mrp_work_center_calendars/, () => [{ id: 'cal1', capacity_pct: 80 }]],
  [/DELETE FROM mrp_work_center_calendars/, () => []],
  [/FROM mrp_work_center_blocks WHERE/, () => []],
  [/INSERT INTO mrp_work_center_blocks/, () => [{ id: 'blk1', work_center_id: 'wc1', block_start: '2027-01-10T00:00:00Z', block_end: '2027-01-10T23:59:59Z', reason: 'Maintenance' }]],
  [/DELETE FROM mrp_work_center_blocks/, () => []],
  [/FROM mrp_scheduled_operations so[\s\S]*JOIN mrp_work_orders/s, () => []],
  [/SELECT mo\.id.*FROM mrp_manufacturing_orders mo WHERE mo\.id/s, () => [{ id: 'mo1', quantity: 10, bom_id: 'bom1', state: 'confirmed', date_planned: '2027-01-15' }]],
  [/FROM mrp_work_orders wo[\s\S]*JOIN mrp_bom_operations op/s, () => [
    { id: 'wo1', operation_id: 'op1', work_center_id: 'wc1', state: 'pending', duration: 30, duration_per_unit: 2, sequence: 10 },
    { id: 'wo2', operation_id: 'op2', work_center_id: 'wc1', state: 'pending', duration: 15, duration_per_unit: 1, sequence: 20 },
  ]],
  [/DELETE FROM mrp_scheduled_operations WHERE mo_id/, () => []],
  [/scheduled_start, scheduled_end FROM mrp_scheduled_operations[\s\S]*locked = true/s, () => []],
  [/INSERT INTO mrp_scheduled_operations/, (p) => [{ id: 'sop1', work_order_id: p[0], mo_id: p[1], work_center_id: p[2], scheduled_start: p[3], scheduled_end: p[4], duration_minutes: p[5] }]],
  [/SELECT \* FROM mrp_scheduled_operations WHERE id/, () => [{ id: 'sop1', locked: false, work_order_id: 'wo1', mo_id: 'mo1', work_center_id: 'wc1' }]],
  [/UPDATE mrp_scheduled_operations[\s\S]*SET scheduled_start/s, () => [{ id: 'sop1' }]],
  [/UPDATE mrp_scheduled_operations SET locked/s, () => [{ id: 'sop1', locked: true }]],
];

describe('SchedulingService', () => {
  describe('work center calendars', () => {
    it('lists calendars for a work center', async () => {
      const conn = fakeConn(schedulingRoutes);
      const result = await schedulingService(conn).listCalendars(adminCtx, 'wc1');
      expect(result).toHaveLength(1);
      expect(result[0].day_of_week).toBe(1);
    });

    it('upserts a calendar entry', async () => {
      const conn = fakeConn(schedulingRoutes);
      const result = await schedulingService(conn).upsertCalendar(adminCtx, {
        work_center_id: 'wc1', day_of_week: 2, start_time: '08:00', end_time: '17:00',
      });
      expect(result).toBeDefined();
      expect(result.work_center_id).toBe('wc1');
    });

    it('updates a calendar entry', async () => {
      const conn = fakeConn(schedulingRoutes);
      const result = await schedulingService(conn).updateCalendar(adminCtx, 'cal1', { capacity_pct: 80 });
      expect(result.capacity_pct).toBe(80);
    });
  });

  describe('work center blocks', () => {
    it('creates a block', async () => {
      const conn = fakeConn(schedulingRoutes);
      const result = await schedulingService(conn).createBlock(adminCtx, {
        work_center_id: 'wc1', block_start: '2027-01-10T00:00:00Z', block_end: '2027-01-10T23:59:59Z', reason: 'Maintenance',
      });
      expect(result).toBeDefined();
      expect(result.reason).toBe('Maintenance');
    });
  });

  describe('auto-scheduling', () => {
    it('schedules an MO forward', async () => {
      const conn = fakeConn(schedulingRoutes);
      const result = await schedulingService(conn).scheduleMo(adminCtx, { mo_id: 'mo1' });
      expect(result).toHaveLength(2);
      const insertCalls = conn.calls.filter((c) => /INSERT INTO mrp_scheduled_operations/.test(c.sql));
      expect(insertCalls).toHaveLength(2);
    });

    it('rejects scheduling a done order', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT mo\.id.*FROM mrp_manufacturing_orders mo WHERE mo\.id/s, () => [{ id: 'mo1', quantity: 10, bom_id: 'bom1', state: 'done', date_planned: '2027-01-15' }]],
      ]);
      await expect(schedulingService(conn).scheduleMo(adminCtx, { mo_id: 'mo1' }))
        .rejects.toThrow(/cancelled or done/);
    });

    it('rejects scheduling when no work orders exist', async () => {
      const conn = fakeConn([
        ...schedulingRoutes.filter(([re]) => !re.source.includes('FROM mrp_work_orders wo')),
        [/FROM mrp_work_orders wo[\s\S]*JOIN mrp_bom_operations op/s, () => []],
      ]);
      await expect(schedulingService(conn).scheduleMo(adminCtx, { mo_id: 'mo1' }))
        .rejects.toThrow(/No work orders/);
    });
  });

  describe('move & lock', () => {
    it('moves an operation', async () => {
      const conn = fakeConn(schedulingRoutes);
      const result = await schedulingService(conn).moveOperation(adminCtx, 'sop1', {
        scheduled_start: '2027-01-16T08:00:00Z', scheduled_end: '2027-01-16T10:00:00Z',
      });
      expect(result).toBeDefined();
    });

    it('rejects moving a locked operation', async () => {
      const conn = fakeConn([
        ...schedulingRoutes.filter(([re]) => !re.source.includes('FROM mrp_scheduled_operations WHERE id')),
        [/SELECT \* FROM mrp_scheduled_operations WHERE id/, () => [{ id: 'sop1', locked: true }]],
      ]);
      await expect(schedulingService(conn).moveOperation(adminCtx, 'sop1', {
        scheduled_start: '2027-01-16T08:00:00Z', scheduled_end: '2027-01-16T10:00:00Z',
      })).rejects.toThrow(/locked/);
    });

    it('locks an operation', async () => {
      const conn = fakeConn(schedulingRoutes);
      const result = await schedulingService(conn).lockOperation(adminCtx, 'sop1', { locked: true });
      expect(result.locked).toBe(true);
    });
  });
});

// ── LabourService ────────────────────────────────────────────────────────────

function labourService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new LabourService(db);
}

const labourRoutes: Route[] = [
  ...scopeQueries,
  [/FROM mrp_work_orders wo WHERE wo\.id = \$1/, () => [{ id: 'wo1', mo_id: 'mo1', work_center_id: 'wc1', state: 'progress' }]],
  [/FROM mrp_labour_entries[\s\S]*operator_id = \$1[\s\S]*clock_out IS NULL/s, () => []],
  [/cost_per_hour FROM mrp_work_centers WHERE id/, () => [{ cost_per_hour: '25.00' }]],
  [/INSERT INTO mrp_labour_entries/, (p) => [{ id: 'le1', work_order_id: p[0], operator_id: p[3], clock_in: '2027-01-15T08:00:00Z', clock_out: null, hourly_rate: p[4] }]],
  [/SELECT \* FROM mrp_labour_entries WHERE id = \$1/, () => [{ id: 'le1', operator_id: 'u1', clock_out: null }]],
  [/UPDATE mrp_labour_entries SET/, () => [{ id: 'le1', clock_out: '2027-01-15T09:30:00Z', duration_minutes: 90, labour_cost: 37.5 }]],
  [/DELETE FROM mrp_labour_entries/, () => []],
  [/SELECT id FROM mrp_labour_entries WHERE id/, () => [{ id: 'le1' }]],
  [/count\(\*\)::int AS total FROM mrp_labour_entries/, () => [{ total: 1 }]],
  [/SELECT le\.\*[\s\S]*FROM mrp_labour_entries le/s, () => [{ id: 'le1', operator_name: 'Test User' }]],
  [/SELECT ls\.\* FROM mrp_labour_summary/, () => [{ operator_id: 'u1', operator_name: 'Test User', total_minutes: 480, total_cost: 200 }]],
];

describe('LabourService', () => {
  it('clocks in an operator', async () => {
    const conn = fakeConn(labourRoutes);
    const result = await labourService(conn).clockIn(adminCtx, { work_order_id: 'wo1' });
    expect(result).toBeDefined();
    expect(result.work_order_id).toBe('wo1');
    expect(Number(result.hourly_rate)).toBe(25);
  });

  it('rejects clock-in when operator already clocked in', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_work_orders wo WHERE wo\.id = \$1/, () => [{ id: 'wo1', mo_id: 'mo1', work_center_id: 'wc1', state: 'progress' }]],
      [/FROM mrp_labour_entries[\s\S]*operator_id = \$1[\s\S]*clock_out IS NULL/s, () => [{ id: 'le-open' }]],
    ]);
    await expect(labourService(conn).clockIn(adminCtx, { work_order_id: 'wo1' }))
      .rejects.toThrow(/already has an open clock-in/);
  });

  it('rejects clock-in on a done work order', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_work_orders wo WHERE wo\.id = \$1/, () => [{ id: 'wo1', mo_id: 'mo1', work_center_id: 'wc1', state: 'done' }]],
    ]);
    await expect(labourService(conn).clockIn(adminCtx, { work_order_id: 'wo1' }))
      .rejects.toThrow(/done or cancelled/);
  });

  it('clocks out an operator', async () => {
    const conn = fakeConn(labourRoutes);
    const result = await labourService(conn).clockOut(adminCtx, 'le1', {});
    expect(result.clock_out).toBeTruthy();
  });

  it('rejects double clock-out', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM mrp_labour_entries WHERE id = \$1/, () => [{ id: 'le1', operator_id: 'u1', clock_out: '2027-01-15T09:30:00Z' }]],
    ]);
    await expect(labourService(conn).clockOut(adminCtx, 'le1', {}))
      .rejects.toThrow(/Already clocked out/);
  });

  it('lists labour entries', async () => {
    const conn = fakeConn(labourRoutes);
    const result = await labourService(conn).list(adminCtx, {});
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });

  it('returns labour summary', async () => {
    const conn = fakeConn(labourRoutes);
    const result = await labourService(conn).summary(adminCtx, {});
    expect(result).toHaveLength(1);
    expect(result[0].total_minutes).toBe(480);
  });
});

// ── SubcontractingService ───────────────────────────────────────────────────

function subcontractingService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new SubcontractingService(db);
}

const baseSubOrder = {
  id: 'so1', name: 'SC00001', state: 'draft', bom_id: 'bom1', product_id: 'p1',
  vendor_id: 'v1', quantity: 100, quantity_received: 0, unit_cost: '5.00',
  total_cost: '500.00', company_id: 'c1', branch_id: null, vendor_name: 'Vendor Co',
  product_name: 'Widget', product_sku: 'W1',
};

const subcontractingRoutes: Route[] = [
  ...scopeQueries,
  [/FROM mrp_subcontracting_orders so[\s\S]*JOIN products p[\s\S]*JOIN contacts c/s, () => [baseSubOrder]],
  [/count\(\*\)::int AS total FROM mrp_subcontracting_orders/, () => [{ total: 1 }]],
  [/FROM mrp_subcontracting_lines sl[\s\S]*JOIN products/s, () => [
    { id: 'sl1', order_id: 'so1', product_id: 'p2', quantity_planned: 200, quantity_sent: 0, product_name: 'Part A', product_sku: 'PA' },
  ]],
  [/FROM mrp_boms WHERE id = \$1/, () => [{ id: 'bom1', product_id: 'p1', bom_type: 'subcontracting', active: true, quantity: 10 }]],
  [/FROM mrp_bom_lines WHERE bom_id.*component/s, () => [
    { product_id: 'p2', quantity: 20 },
  ]],
  [/SELECT name FROM mrp_subcontracting_orders ORDER BY/, () => [{ name: 'SC00001' }]],
  [/INSERT INTO mrp_subcontracting_orders/, () => [{ id: 'so-new', name: 'SC00002' }]],
  [/INSERT INTO mrp_subcontracting_lines/, () => []],
  [/SELECT \* FROM mrp_subcontracting_orders WHERE id = \$1/, () => [baseSubOrder]],
  [/UPDATE mrp_subcontracting_orders SET state = 'sent'/, () => [{ id: 'so1' }]],
  [/UPDATE mrp_subcontracting_lines SET quantity_sent/, () => []],
  [/UPDATE mrp_subcontracting_orders[\s\S]*SET quantity_received/s, () => [{ id: 'so1' }]],
  [/UPDATE mrp_subcontracting_orders SET state = 'cancelled'/, () => [{ id: 'so1' }]],
];

describe('SubcontractingService', () => {
  it('lists subcontracting orders', async () => {
    const conn = fakeConn(subcontractingRoutes);
    const result = await subcontractingService(conn).list(adminCtx, {});
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });

  it('gets a subcontracting order with lines', async () => {
    const conn = fakeConn(subcontractingRoutes);
    const result = await subcontractingService(conn).get(adminCtx, 'so1');
    expect(result.id).toBe('so1');
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0].product_id).toBe('p2');
  });

  it('creates a subcontracting order with component lines from BoM', async () => {
    const conn = fakeConn(subcontractingRoutes);
    const result = await subcontractingService(conn).create(adminCtx, {
      bom_id: 'bom1', product_id: 'p1', vendor_id: 'v1', quantity: 100,
    });
    expect(result).toBeDefined();
    const insertLine = conn.calls.find((c) => /INSERT INTO mrp_subcontracting_lines/.test(c.sql));
    expect(insertLine).toBeTruthy();
    expect(insertLine!.params[2]).toBe(200);
  });

  it('rejects creation with non-subcontracting BoM', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_boms WHERE id = \$1/, () => [{ id: 'bom1', product_id: 'p1', bom_type: 'normal', active: true, quantity: 10 }]],
    ]);
    await expect(subcontractingService(conn).create(adminCtx, {
      bom_id: 'bom1', product_id: 'p1', vendor_id: 'v1', quantity: 50,
    })).rejects.toThrow(/subcontracting/);
  });

  it('rejects creation with mismatched product', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_boms WHERE id = \$1/, () => [{ id: 'bom1', product_id: 'p999', bom_type: 'subcontracting', active: true, quantity: 10 }]],
    ]);
    await expect(subcontractingService(conn).create(adminCtx, {
      bom_id: 'bom1', product_id: 'p1', vendor_id: 'v1', quantity: 50,
    })).rejects.toThrow(/does not belong/);
  });

  it('sends a draft order', async () => {
    const conn = fakeConn(subcontractingRoutes);
    const result = await subcontractingService(conn).send(adminCtx, 'so1');
    expect(result).toBeDefined();
    const sentUpdate = conn.calls.find((c) => /state = 'sent'/.test(c.sql));
    expect(sentUpdate).toBeTruthy();
  });

  it('rejects sending a non-draft order', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM mrp_subcontracting_orders WHERE id = \$1/, () => [{ ...baseSubOrder, state: 'sent' }]],
    ]);
    await expect(subcontractingService(conn).send(adminCtx, 'so1'))
      .rejects.toThrow(/draft/);
  });

  it('receives partial quantity', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM mrp_subcontracting_orders WHERE id = \$1/, () => [{ ...baseSubOrder, state: 'sent', quantity: 100, quantity_received: 0 }]],
      [/UPDATE mrp_subcontracting_orders[\s\S]*SET quantity_received/s, () => [{ id: 'so1' }]],
      [/FROM mrp_subcontracting_orders so[\s\S]*JOIN products p[\s\S]*JOIN contacts c/s, () => [{ ...baseSubOrder, state: 'received', quantity_received: 40 }]],
      [/FROM mrp_subcontracting_lines sl[\s\S]*JOIN products/s, () => []],
    ]);
    const result = await subcontractingService(conn).receive(adminCtx, 'so1', { quantity: 40 });
    expect(result).toBeDefined();
  });

  it('marks order done when fully received', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM mrp_subcontracting_orders WHERE id = \$1/, () => [{ ...baseSubOrder, state: 'sent', quantity: 100, quantity_received: 60 }]],
      [/UPDATE mrp_subcontracting_orders[\s\S]*SET quantity_received/s, () => [{ id: 'so1' }]],
      [/FROM mrp_subcontracting_orders so[\s\S]*JOIN products p[\s\S]*JOIN contacts c/s, () => [{ ...baseSubOrder, state: 'done', quantity_received: 100 }]],
      [/FROM mrp_subcontracting_lines sl[\s\S]*JOIN products/s, () => []],
    ]);
    const result = await subcontractingService(conn).receive(adminCtx, 'so1', { quantity: 40 });
    expect(result).toBeDefined();
    const updateCall = conn.calls.find((c) => /SET quantity_received/.test(c.sql));
    expect(updateCall?.params).toEqual(['so1', 100, 'done', 'u1']);
  });

  it('rejects receiving on a draft order', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM mrp_subcontracting_orders WHERE id = \$1/, () => [{ ...baseSubOrder, state: 'draft' }]],
    ]);
    await expect(subcontractingService(conn).receive(adminCtx, 'so1', { quantity: 10 }))
      .rejects.toThrow(/sent or partially received/);
  });

  it('cancels an order', async () => {
    const conn = fakeConn(subcontractingRoutes);
    const result = await subcontractingService(conn).cancel(adminCtx, 'so1');
    expect(result).toBeDefined();
  });

  it('rejects cancelling a done order', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/UPDATE mrp_subcontracting_orders SET state = 'cancelled'[\s\S]*WHERE id = \$1 AND state NOT IN \('done', 'cancelled'\)/s, () => []],
      [/FROM mrp_subcontracting_orders so[\s\S]*JOIN products p[\s\S]*JOIN contacts c/s, () => [{ ...baseSubOrder, state: 'done' }]],
      [/FROM mrp_subcontracting_lines sl[\s\S]*JOIN products/s, () => []],
    ]);
    await expect(subcontractingService(conn).cancel(adminCtx, 'so1'))
      .rejects.toThrow(/cannot be cancelled/);
  });
});

// ── QualityAdvancedService ──────────────────────────────────────────────────

function qualityAdvancedService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new QualityAdvancedService(db);
}

const qaRoutes: Route[] = [
  ...scopeQueries,
  [/count\(\*\)::int AS total FROM mrp_non_conformances/, () => [{ total: 1 }]],
  [/FROM mrp_non_conformances nc[\s\S]*LEFT JOIN products/s, () => [
    { id: 'nc1', name: 'NC00001', state: 'draft', nc_type: 'internal', severity: 'major', description: 'Defective batch' },
  ]],
  [/SELECT name FROM mrp_non_conformances ORDER BY/, () => [{ name: 'NC00001' }]],
  [/INSERT INTO mrp_non_conformances/, () => [{ id: 'nc-new', name: 'NC00002', state: 'draft', nc_type: 'internal', severity: 'major' }]],
  [/SELECT \* FROM mrp_non_conformances WHERE id = \$1/, () => [{ id: 'nc1', state: 'draft' }]],
  [/UPDATE mrp_non_conformances SET/, () => [{ id: 'nc1', state: 'investigating', root_cause: 'Material defect' }]],
  [/count\(\*\)::int AS total FROM mrp_capa/, () => [{ total: 1 }]],
  [/FROM mrp_capa c[\s\S]*LEFT JOIN mrp_non_conformances/s, () => [
    { id: 'capa1', name: 'CAPA00001', state: 'draft', capa_type: 'corrective', priority: 'high' },
  ]],
  [/SELECT name FROM mrp_capa ORDER BY/, () => [{ name: 'CAPA00001' }]],
  [/INSERT INTO mrp_capa/, () => [{ id: 'capa-new', name: 'CAPA00002', state: 'draft', capa_type: 'corrective' }]],
  [/SELECT \* FROM mrp_capa WHERE id = \$1/, () => [{ id: 'capa1', state: 'draft' }]],
  [/UPDATE mrp_capa SET/, () => [{ id: 'capa1', state: 'in_progress' }]],
  [/count\(\*\)::int AS total FROM mrp_aql_plans/, () => [{ total: 1 }]],
  [/FROM mrp_aql_plans a[\s\S]*LEFT JOIN products/s, () => [
    { id: 'aql1', name: 'AQL Level II', inspection_level: 'II', aql_value: '2.50', active: true },
  ]],
  [/INSERT INTO mrp_aql_plans/, () => [{ id: 'aql-new', name: 'AQL Level I', inspection_level: 'I', aql_value: '1.00' }]],
  [/UPDATE mrp_aql_plans SET/, () => [{ id: 'aql1', name: 'Updated AQL', active: false }]],
  [/DELETE FROM mrp_aql_plans/, () => []],
  [/SELECT id, measure_min, measure_max FROM mrp_quality_control_points WHERE id/, () => [
    { id: 'cp1', measure_min: '9.50', measure_max: '10.50' },
  ]],
  [/INSERT INTO mrp_spc_measurements/, () => [{ id: 'spc1', measured_value: '10.02', control_point_id: 'cp1', sample_number: 1 }]],
  [/count\(\*\)::int AS total FROM mrp_spc_measurements/, () => [{ total: 5 }]],
  [/FROM mrp_spc_measurements s[\s\S]*JOIN mrp_quality_control_points/s, () => [
    { id: 'spc1', measured_value: '10.02', control_point_name: 'Diameter check' },
  ]],
  [/SELECT \* FROM mrp_quality_control_points WHERE id = \$1/, () => [
    { id: 'cp1', name: 'Diameter check', measure_min: '9.50', measure_max: '10.50', measure_unit: 'mm' },
  ]],
  [/avg\(measured_value\)/, () => [{ count: 50, mean: '10.00', std_dev: '0.15', min_val: '9.60', max_val: '10.40' }]],
  [/count\(\*\)::int AS total FROM mrp_batch_genealogy/, () => [{ total: 1 }]],
  [/FROM mrp_batch_genealogy bg/s, () => [
    { id: 'bg1', parent_lot_id: 'lot1', child_lot_id: 'lot2', link_type: 'consumed', quantity: '5.0000' },
  ]],
  [/INSERT INTO mrp_batch_genealogy/, () => [{ id: 'bg-new', parent_lot_id: 'lot1', child_lot_id: 'lot3', link_type: 'produced' }]],
  [/WITH RECURSIVE trace.*child_lot_id = \$1/s, () => [{ parent_lot_id: 'lot0', child_lot_id: 'lot1', link_type: 'produced', depth: 1 }]],
  [/WITH RECURSIVE trace.*parent_lot_id = \$1/s, () => [{ parent_lot_id: 'lot1', child_lot_id: 'lot2', link_type: 'consumed', depth: 1 }]],
];

describe('QualityAdvancedService', () => {
  describe('Non-Conformances', () => {
    it('lists non-conformances', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).listNonConformances(adminCtx, {});
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });

    it('creates a non-conformance', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).createNonConformance(adminCtx, {
        nc_type: 'internal', severity: 'major', description: 'Defective batch',
      });
      expect(result).toBeDefined();
      expect(result.name).toBe('NC00002');
    });

    it('updates a non-conformance', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).updateNonConformance(adminCtx, 'nc1', {
        state: 'investigating', root_cause: 'Material defect',
      });
      expect(result.state).toBe('investigating');
    });
  });

  describe('CAPA', () => {
    it('lists CAPA records', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).listCapa(adminCtx, {});
      expect(result.data).toHaveLength(1);
    });

    it('creates a CAPA record', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).createCapa(adminCtx, {
        capa_type: 'corrective', priority: 'high', description: 'Fix root cause of NC00001',
      });
      expect(result).toBeDefined();
      expect(result.capa_type).toBe('corrective');
    });

    it('updates a CAPA record', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).updateCapa(adminCtx, 'capa1', {
        state: 'in_progress',
      });
      expect(result.state).toBe('in_progress');
    });
  });

  describe('AQL Sampling', () => {
    it('lists AQL plans', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).listAqlPlans(adminCtx, {});
      expect(result.data).toHaveLength(1);
    });

    it('creates an AQL plan', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).createAqlPlan(adminCtx, {
        name: 'AQL Level I', inspection_level: 'I', aql_value: 1.0,
      });
      expect(result.name).toBe('AQL Level I');
    });

    it('updates an AQL plan', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).updateAqlPlan(adminCtx, 'aql1', { active: false });
      expect(result).toBeDefined();
    });

    it('deletes an AQL plan', async () => {
      const conn = fakeConn(qaRoutes);
      await qualityAdvancedService(conn).deleteAqlPlan(adminCtx, 'aql1');
      const deleteCall = conn.calls.find((c) => /DELETE FROM mrp_aql_plans/.test(c.sql));
      expect(deleteCall).toBeTruthy();
    });
  });

  describe('SPC', () => {
    it('records an SPC measurement', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).recordSpcMeasurement(adminCtx, {
        control_point_id: 'cp1', measured_value: 10.02,
      });
      expect(result).toBeDefined();
      expect(result.in_spec).toBe(true);
    });

    it('detects out-of-spec measurement', async () => {
      const conn = fakeConn([
        ...qaRoutes.filter(([re]) => !re.source.includes('SELECT id, measure_min, measure_max FROM mrp_quality_control_points')),
        [/SELECT id, measure_min, measure_max FROM mrp_quality_control_points WHERE id/, () => [
          { id: 'cp1', measure_min: '9.50', measure_max: '10.50' },
        ]],
      ]);
      const result = await qualityAdvancedService(conn).recordSpcMeasurement(adminCtx, {
        control_point_id: 'cp1', measured_value: 11.0,
      });
      expect(result.in_spec).toBe(false);
    });

    it('calculates SPC statistics with Cpk', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).getSpcStats(adminCtx, 'cp1');
      expect(result.count).toBe(50);
      expect(result.mean).toBe(10);
      expect(result.ucl).toBeCloseTo(10.45, 1);
      expect(result.lcl).toBeCloseTo(9.55, 1);
      expect(result.cpk).toBeCloseTo(1.11, 1);
    });

    it('lists SPC measurements', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).listSpcMeasurements(adminCtx, {});
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(5);
    });
  });

  describe('Batch Genealogy', () => {
    it('lists batch genealogy links', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).listBatchGenealogy(adminCtx, {});
      expect(result.data).toHaveLength(1);
    });

    it('creates a genealogy link', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).createGenealogyLink(adminCtx, {
        parent_lot_id: 'lot1', child_lot_id: 'lot3', link_type: 'produced',
      });
      expect(result.link_type).toBe('produced');
    });

    it('traces lot upstream and downstream', async () => {
      const conn = fakeConn(qaRoutes);
      const result = await qualityAdvancedService(conn).getLotTrace(adminCtx, 'lot1');
      expect(result.lot_id).toBe('lot1');
      expect(result.upstream).toHaveLength(1);
      expect(result.downstream).toHaveLength(1);
    });
  });
});

// ── MaintenanceService ──────────────────────────────────────────────────────

const fakeNotifications = {
  createNotification: jest.fn().mockResolvedValue({ id: 'n1' }),
} as unknown as NotificationsService;

const fakeSms = {
  send: jest.fn().mockResolvedValue({ success: true }),
} as unknown as SmsService;

function maintenanceService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new MaintenanceService(db, fakeHooks, fakeNotifications, fakeSms);
}

const baseEquipment = {
  id: 'eq1', name: 'CNC Mill', code: 'CNC-001', category: 'machine',
  status: 'operational', criticality: 'high', active: true,
  work_center_id: 'wc1', work_center_name: 'Assembly Line',
};

const maintenanceRoutes: Route[] = [
  ...scopeQueries,
  [/count\(\*\)::int AS total FROM mrp_equipment/, () => [{ total: 1 }]],
  [/FROM mrp_equipment e[\s\S]*LEFT JOIN mrp_work_centers/s, () => [baseEquipment]],
  [/INSERT INTO mrp_equipment/, () => [{ id: 'eq-new', name: 'Lathe', code: 'LTH-001', category: 'machine', status: 'operational' }]],
  [/UPDATE mrp_equipment SET/, () => [{ id: 'eq1', status: 'maintenance' }]],
  [/SELECT id, name, status FROM mrp_equipment WHERE id/, () => [{ id: 'eq1', name: 'CNC Mill', status: 'operational' }]],
  [/count\(\*\)::int AS n FROM mrp_maintenance_requests/, () => [{ n: 0 }]],
  [/DELETE FROM mrp_spare_parts WHERE equipment_id/, () => []],
  [/DELETE FROM mrp_preventive_schedules WHERE equipment_id/, () => []],
  [/DELETE FROM mrp_equipment WHERE id/, () => []],
  [/FROM mrp_spare_parts sp[\s\S]*JOIN products/s, () => []],
  [/INSERT INTO mrp_spare_parts/, () => [{ id: 'sp1', equipment_id: 'eq1', product_id: 'p1', min_quantity: 2 }]],
  [/DELETE FROM mrp_spare_parts WHERE id/, () => []],
  [/count\(\*\)::int AS total FROM mrp_maintenance_requests/, () => [{ total: 1 }]],
  [/FROM mrp_maintenance_requests mr[\s\S]*JOIN mrp_equipment/s, () => [
    { id: 'mr1', name: 'MR00001', equipment_id: 'eq1', request_type: 'corrective', state: 'draft', priority: 'high', equipment_name: 'CNC Mill' },
  ]],
  [/SELECT name FROM mrp_maintenance_requests ORDER BY/, () => [{ name: 'MR00001' }]],
  [/INSERT INTO mrp_maintenance_requests/, () => [
    { id: 'mr-new', name: 'MR00002', equipment_id: 'eq1', request_type: 'corrective', state: 'draft', priority: 'high' },
  ]],
  [/SELECT \* FROM mrp_maintenance_requests WHERE id = \$1/, () => [
    { id: 'mr1', state: 'draft', equipment_id: 'eq1' },
  ]],
  [/UPDATE mrp_maintenance_requests SET/, () => [{ id: 'mr1', state: 'in_progress' }]],
  [/count\(\*\)::int AS total FROM mrp_preventive_schedules/, () => [{ total: 1 }]],
  [/FROM mrp_preventive_schedules ps[\s\S]*JOIN mrp_equipment/s, () => [
    { id: 'ps1', name: 'Monthly CNC Check', equipment_id: 'eq1', frequency_days: 30, next_due: '2027-02-01', active: true, equipment_name: 'CNC Mill' },
  ]],
  [/INSERT INTO mrp_preventive_schedules/, () => [
    { id: 'ps-new', name: 'Weekly Lube', equipment_id: 'eq1', frequency_days: 7, active: true },
  ]],
  [/UPDATE mrp_preventive_schedules SET/, () => [{ id: 'ps1', active: false }]],
  [/DELETE FROM mrp_preventive_schedules WHERE id/, () => []],
  [/count\(\*\)::int AS total FROM mrp_oee_snapshots/, () => [{ total: 1 }]],
  [/FROM mrp_oee_snapshots o[\s\S]*JOIN mrp_equipment/s, () => [
    { id: 'oee1', equipment_id: 'eq1', snapshot_date: '2027-01-15', availability: '0.9000', performance: '0.8500', quality_rate: '0.9800', oee: '0.7497', equipment_name: 'CNC Mill' },
  ]],
  [/INSERT INTO mrp_oee_snapshots[\s\S]*ON CONFLICT/s, () => [
    { id: 'oee-new', equipment_id: 'eq1', snapshot_date: '2027-01-16', availability: '0.9200', performance: '0.8800', quality_rate: '0.9900', oee: '0.8013' },
  ]],
];

describe('MaintenanceService', () => {
  describe('Equipment', () => {
    it('lists equipment', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).listEquipment(adminCtx, {});
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });

    it('creates equipment', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).createEquipment(adminCtx, {
        name: 'Lathe', code: 'LTH-001',
      });
      expect(result.name).toBe('Lathe');
    });

    it('updates equipment status', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).updateEquipment(adminCtx, 'eq1', { status: 'maintenance' });
      expect(result.status).toBe('maintenance');
    });

    it('deletes equipment with no active requests', async () => {
      const conn = fakeConn(maintenanceRoutes);
      await maintenanceService(conn).deleteEquipment(adminCtx, 'eq1');
      const deleteCall = conn.calls.find((c) => /DELETE FROM mrp_equipment/.test(c.sql));
      expect(deleteCall).toBeTruthy();
    });

    it('rejects deleting equipment with active maintenance', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/count\(\*\)::int AS n FROM mrp_maintenance_requests/, () => [{ n: 2 }]],
      ]);
      await expect(maintenanceService(conn).deleteEquipment(adminCtx, 'eq1'))
        .rejects.toThrow(/active maintenance/);
    });
  });

  describe('Maintenance Requests', () => {
    it('lists maintenance requests', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).listMaintenanceRequests(adminCtx, {});
      expect(result.data).toHaveLength(1);
    });

    it('creates a maintenance request', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).createMaintenanceRequest(adminCtx, {
        equipment_id: 'eq1', request_type: 'corrective', priority: 'high', description: 'Bearing noise',
      });
      expect(result.name).toBe('MR00002');
    });

    it('updates a maintenance request', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).updateMaintenanceRequest(adminCtx, 'mr1', { state: 'in_progress' });
      expect(result.state).toBe('in_progress');
    });
  });

  describe('Preventive Schedules', () => {
    it('lists preventive schedules', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).listPreventiveSchedules(adminCtx, {});
      expect(result.data).toHaveLength(1);
    });

    it('creates a preventive schedule', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).createPreventiveSchedule(adminCtx, {
        name: 'Weekly Lube', equipment_id: 'eq1', frequency_days: 7,
      });
      expect(result.name).toBe('Weekly Lube');
    });

    it('updates a preventive schedule', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).updatePreventiveSchedule(adminCtx, 'ps1', { active: false });
      expect(result).toBeDefined();
    });
  });

  describe('OEE', () => {
    it('lists OEE snapshots', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).listOeeSnapshots(adminCtx, {});
      expect(result.data).toHaveLength(1);
    });

    it('records an OEE snapshot', async () => {
      const conn = fakeConn(maintenanceRoutes);
      const result = await maintenanceService(conn).recordOeeSnapshot(adminCtx, {
        equipment_id: 'eq1', snapshot_date: '2027-01-16',
        availability: 0.92, performance: 0.88, quality_rate: 0.99,
      });
      expect(result).toBeDefined();
      expect(Number(result.oee)).toBeCloseTo(0.8013, 3);
    });
  });
});

// ── Stage 8: PLM ──────────────────────────────────────────────────────────

function plmService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new PlmService(db);
}

const baseEco = {
  id: 'eco1', name: 'ECO00001', title: 'Update BoM for Widget', eco_type: 'bom_change',
  state: 'draft', priority: 'normal', product_id: 'p1', bom_id: 'bom1',
  requested_by: 'u1', approved_by: null, approved_at: null,
};

const baseBomVersion = {
  id: 'bv1', bom_id: 'bom1', version: 1, state: 'draft', eco_id: null,
  snapshot: '{}', bom_name: 'Widget BoM',
};

const baseRecipe = {
  id: 'r1', name: 'Standard Process', bom_id: 'bom1', work_center_id: 'wc1',
  state: 'draft', bom_name: 'Widget BoM', work_center_name: 'Assembly',
};

const plmRoutes: Route[] = [
  ...scopeQueries,
  // ECO
  [/count\(\*\)::int AS total FROM mrp_eco/, () => [{ total: 1 }]],
  [/FROM mrp_eco e[\s\S]* ORDER BY/s, () => [baseEco]],
  [/SELECT \* FROM mrp_eco WHERE id/, () => [baseEco]],
  [/FROM mrp_eco_lines WHERE eco_id/, () => []],
  [/SELECT name FROM mrp_eco ORDER BY/, () => [{ name: 'ECO00001' }]],
  [/INSERT INTO mrp_eco\b/, () => [{ id: 'eco-new', name: 'ECO00002', title: 'New Change', eco_type: 'bom_change', state: 'draft', priority: 'normal' }]],
  [/UPDATE mrp_eco SET/, () => [{ ...baseEco, state: 'in_review' }]],
  [/INSERT INTO mrp_eco_lines/, () => [{ id: 'ecl1', eco_id: 'eco1', change_type: 'add_line', seq: 0 }]],
  // BoM Versions
  [/count\(\*\)::int AS total FROM mrp_bom_versions/, () => [{ total: 1 }]],
  [/FROM mrp_bom_versions v[\s\S]*LEFT JOIN boms/s, () => [baseBomVersion]],
  [/SELECT \* FROM boms WHERE id/, () => [{ id: 'bom1', name: 'Widget BoM', product_id: 'p1' }]],
  [/SELECT \* FROM bom_lines WHERE bom_id/, () => [{ id: 'bl1', bom_id: 'bom1', product_id: 'p2', quantity: '2.0000' }]],
  [/COALESCE\(MAX\(version\)/, () => [{ v: 1 }]],
  [/INSERT INTO mrp_bom_versions/, () => [{ id: 'bv-new', bom_id: 'bom1', version: 2, state: 'draft' }]],
  [/UPDATE mrp_bom_versions SET/, () => [{ ...baseBomVersion, state: 'active' }]],
  // Process Recipes
  [/count\(\*\)::int AS total FROM mrp_process_recipes/, () => [{ total: 1 }]],
  [/FROM mrp_process_recipes r[\s\S]*LEFT JOIN boms/s, () => [baseRecipe]],
  [/FROM mrp_recipe_parameters WHERE recipe_id/, () => [
    { id: 'rp1', recipe_id: 'r1', param_name: 'Temperature', param_type: 'number', target_value: '180', unit: '°C' },
  ]],
  [/INSERT INTO mrp_process_recipes/, () => [{ id: 'r-new', name: 'High-Speed Process', bom_id: 'bom1', state: 'draft' }]],
  [/UPDATE mrp_process_recipes SET/, () => [{ ...baseRecipe, state: 'active' }]],
  [/DELETE FROM mrp_recipe_parameters WHERE recipe_id/, () => []],
  [/DELETE FROM mrp_process_recipes WHERE id/, () => []],
  [/INSERT INTO mrp_recipe_parameters/, () => [{ id: 'rp-new', recipe_id: 'r1', param_name: 'Pressure', param_type: 'number' }]],
  [/UPDATE mrp_recipe_parameters SET/, () => [{ id: 'rp1', param_name: 'Temperature', target_value: '200' }]],
  [/DELETE FROM mrp_recipe_parameters WHERE id/, () => []],
];

describe('PlmService', () => {
  describe('ECO', () => {
    it('lists ECOs', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).listEcos(adminCtx, {});
      expect(result.meta.total).toBe(1);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].name).toBe('ECO00001');
    });

    it('gets ECO with lines', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).getEco(adminCtx, 'eco1');
      expect(result.name).toBe('ECO00001');
      expect(result.lines).toBeDefined();
    });

    it('creates ECO', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).createEco(adminCtx, { title: 'New Change' });
      expect(result.name).toBe('ECO00002');
    });

    it('updates ECO state', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).updateEco(adminCtx, 'eco1', { state: 'in_review' });
      expect(result.state).toBe('in_review');
    });

    it('rejects approving ECO not in review', async () => {
      const conn = fakeConn(plmRoutes);
      await expect(plmService(conn).updateEco(adminCtx, 'eco1', { state: 'approved' }))
        .rejects.toThrow(/in review/);
    });

    it('adds ECO line', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).addEcoLine(adminCtx, {
        eco_id: 'eco1', change_type: 'add_line',
      });
      expect(result.change_type).toBe('add_line');
    });
  });

  describe('BoM Versions', () => {
    it('lists BoM versions', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).listBomVersions(adminCtx, {});
      expect(result.meta.total).toBe(1);
    });

    it('creates BoM version snapshot', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).createBomVersion(adminCtx, { bom_id: 'bom1' });
      expect(result.version).toBe(2);
    });

    it('rejects version for nonexistent BoM', async () => {
      const conn = fakeConn([
        ...scopeQueries,
        [/SELECT \* FROM boms WHERE id/, () => []],
      ]);
      await expect(plmService(conn).createBomVersion(adminCtx, { bom_id: 'nonexistent' }))
        .rejects.toThrow(/BoM not found/);
    });

    it('updates BoM version state', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).updateBomVersion(adminCtx, 'bv1', { state: 'active' });
      expect(result.state).toBe('active');
    });
  });

  describe('Process Recipes', () => {
    it('lists process recipes', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).listProcessRecipes(adminCtx, {});
      expect(result.meta.total).toBe(1);
    });

    it('gets recipe with parameters', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).getProcessRecipe(adminCtx, 'r1');
      expect(result.name).toBe('Standard Process');
      expect(result.parameters).toHaveLength(1);
      expect(result.parameters[0].param_name).toBe('Temperature');
    });

    it('creates process recipe', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).createProcessRecipe(adminCtx, {
        name: 'High-Speed Process', bom_id: 'bom1',
      });
      expect(result.name).toBe('High-Speed Process');
    });

    it('updates process recipe', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).updateProcessRecipe(adminCtx, 'r1', { state: 'active' });
      expect(result.state).toBe('active');
    });

    it('deletes process recipe', async () => {
      const conn = fakeConn(plmRoutes);
      await plmService(conn).deleteProcessRecipe(adminCtx, 'r1');
      const deleteCall = conn.calls.find((c) => /DELETE FROM mrp_process_recipes WHERE id/.test(c.sql));
      expect(deleteCall).toBeTruthy();
    });

    it('adds recipe parameter', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).addRecipeParameter(adminCtx, {
        recipe_id: 'r1', param_name: 'Pressure',
      });
      expect(result.param_name).toBe('Pressure');
    });

    it('updates recipe parameter', async () => {
      const conn = fakeConn(plmRoutes);
      const result = await plmService(conn).updateRecipeParameter(adminCtx, 'rp1', { target_value: '200' });
      expect(result.target_value).toBe('200');
    });

    it('deletes recipe parameter', async () => {
      const conn = fakeConn(plmRoutes);
      await plmService(conn).deleteRecipeParameter(adminCtx, 'rp1');
      const deleteCall = conn.calls.find((c) => /DELETE FROM mrp_recipe_parameters WHERE id/.test(c.sql));
      expect(deleteCall).toBeTruthy();
    });
  });
});

// ── Stage 9: Ethiopia-specific manufacturing ──────────────────────────────────

function ethiopiaService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new EthiopiaManufacturingService(db);
}

const ethRoutes: Route[] = [
  ...scopeQueries,
  // Production Certificates
  [/count\(\*\)::int AS total FROM mrp_production_certificates/, () => [{ total: 1 }]],
  [/FROM mrp_production_certificates c[\s\S]*LEFT JOIN products/s, () => [
    { id: 'cert1', certificate_no: 'CERT00001', mo_id: 'mo1', product_id: 'p1', status: 'draft', production_date: '2027-01-15', quantity: '100', product_name: 'Widget' },
  ]],
  [/SELECT certificate_no FROM mrp_production_certificates ORDER BY/, () => [{ certificate_no: 'CERT00001' }]],
  [/INSERT INTO mrp_production_certificates/, () => [
    { id: 'cert-new', certificate_no: 'CERT00002', mo_id: 'mo1', product_id: 'p1', status: 'draft', production_date: '2027-01-16', quantity: '50' },
  ]],
  [/UPDATE mrp_production_certificates SET/, () => [
    { id: 'cert1', certificate_no: 'CERT00001', status: 'issued' },
  ]],
  // Label Templates
  [/count\(\*\)::int AS total FROM mrp_label_templates/, () => [{ total: 1 }]],
  [/FROM mrp_label_templates l/, () => [
    { id: 'lt1', name: 'Standard Product Label', label_type: 'product', content_en: 'Made in Ethiopia', content_am: 'በኢትዮጵያ የተሰራ', active: true },
  ]],
  [/INSERT INTO mrp_label_templates/, () => [
    { id: 'lt-new', name: 'Batch Label', label_type: 'batch', active: true },
  ]],
  [/UPDATE mrp_label_templates SET/, () => [{ id: 'lt1', name: 'Updated Label', active: true }]],
  [/DELETE FROM mrp_label_templates WHERE id/, () => []],
  // Local Units
  [/count\(\*\)::int AS total FROM mrp_local_units/, () => [{ total: 1 }]],
  [/FROM mrp_local_units u/, () => [
    { id: 'lu1', local_name: 'Quintal', local_name_am: 'ኩንታል', international_code: 'QTL', conversion_factor: '100', category: 'weight', active: true },
  ]],
  [/INSERT INTO mrp_local_units/, () => [
    { id: 'lu-new', local_name: 'Medeb', international_code: 'MDG', conversion_factor: '0.5', category: 'weight' },
  ]],
  [/UPDATE mrp_local_units SET/, () => [{ id: 'lu1', local_name: 'Quintal', conversion_factor: '100' }]],
  [/DELETE FROM mrp_local_units WHERE id/, () => []],
];

describe('EthiopiaManufacturingService', () => {
  describe('Production Certificates', () => {
    it('lists certificates', async () => {
      const conn = fakeConn(ethRoutes);
      const result = await ethiopiaService(conn).listCertificates(adminCtx, {});
      expect(result.meta.total).toBe(1);
      expect(result.data[0].certificate_no).toBe('CERT00001');
    });

    it('creates certificate', async () => {
      const conn = fakeConn(ethRoutes);
      const result = await ethiopiaService(conn).createCertificate(adminCtx, {
        mo_id: 'mo1', product_id: 'p1', production_date: '2027-01-16', quantity: 50,
      });
      expect(result.certificate_no).toBe('CERT00002');
    });

    it('updates certificate status', async () => {
      const conn = fakeConn(ethRoutes);
      const result = await ethiopiaService(conn).updateCertificate(adminCtx, 'cert1', { status: 'issued' });
      expect(result.status).toBe('issued');
    });
  });

  describe('Label Templates', () => {
    it('lists label templates', async () => {
      const conn = fakeConn(ethRoutes);
      const result = await ethiopiaService(conn).listLabelTemplates(adminCtx, {});
      expect(result.meta.total).toBe(1);
      expect(result.data[0].content_am).toBeDefined();
    });

    it('creates bilingual label template', async () => {
      const conn = fakeConn(ethRoutes);
      const result = await ethiopiaService(conn).createLabelTemplate(adminCtx, {
        name: 'Batch Label',
      });
      expect(result.name).toBe('Batch Label');
    });

    it('updates label template', async () => {
      const conn = fakeConn(ethRoutes);
      const result = await ethiopiaService(conn).updateLabelTemplate(adminCtx, 'lt1', { name: 'Updated Label' });
      expect(result.name).toBe('Updated Label');
    });

    it('deletes label template', async () => {
      const conn = fakeConn(ethRoutes);
      await ethiopiaService(conn).deleteLabelTemplate(adminCtx, 'lt1');
      const deleteCall = conn.calls.find((c) => /DELETE FROM mrp_label_templates WHERE id/.test(c.sql));
      expect(deleteCall).toBeTruthy();
    });
  });

  describe('Local Units', () => {
    it('lists local units', async () => {
      const conn = fakeConn(ethRoutes);
      const result = await ethiopiaService(conn).listLocalUnits(adminCtx, {});
      expect(result.meta.total).toBe(1);
      expect(result.data[0].local_name).toBe('Quintal');
      expect(result.data[0].local_name_am).toBe('ኩንታል');
    });

    it('creates local unit with Amharic name', async () => {
      const conn = fakeConn(ethRoutes);
      const result = await ethiopiaService(conn).createLocalUnit(adminCtx, {
        local_name: 'Medeb', international_code: 'MDG',
      });
      expect(result.local_name).toBe('Medeb');
    });

    it('updates local unit', async () => {
      const conn = fakeConn(ethRoutes);
      const result = await ethiopiaService(conn).updateLocalUnit(adminCtx, 'lu1', { conversion_factor: 100 });
      expect(result.conversion_factor).toBe('100');
    });

    it('deletes local unit', async () => {
      const conn = fakeConn(ethRoutes);
      await ethiopiaService(conn).deleteLocalUnit(adminCtx, 'lu1');
      const deleteCall = conn.calls.find((c) => /DELETE FROM mrp_local_units WHERE id/.test(c.sql));
      expect(deleteCall).toBeTruthy();
    });
  });
});

// ── Stage 10: Reports ─────────────────────────────────────────────────────────

function reportsService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return new MrpReportsService(db);
}

const reportRoutes: Route[] = [
  ...scopeQueries,
  // Quality analytics
  [/nc\.nc_type, nc\.severity/, () => [
    { nc_type: 'material', severity: 'major', count: 3 },
    { nc_type: 'process', severity: 'minor', count: 1 },
  ]],
  [/nc\.state[\s\S]*GROUP BY nc\.state/s, () => [
    { state: 'open', count: 2 },
    { state: 'closed', count: 2 },
  ]],
  [/c\.capa_type, c\.state[\s\S]*GROUP BY/s, () => [
    { capa_type: 'corrective', state: 'open', count: 2 },
  ]],
  // Maintenance analytics
  [/mr\.request_type, mr\.state[\s\S]*GROUP BY/s, () => [
    { request_type: 'corrective', state: 'done', count: 5 },
    { request_type: 'preventive', state: 'done', count: 3 },
  ]],
  [/avg\(EXTRACT\(EPOCH FROM/, () => [
    { equipment_name: 'CNC Mill', mttr_hours: '2.50', completed_count: 5 },
  ]],
  [/count\(\*\)::int AS due_count/, () => [{ due_count: 2 }]],
  // OEE trend
  [/FROM mrp_oee_snapshots o[\s\S]*JOIN mrp_equipment e[\s\S]*ORDER BY o\.snapshot_date/s, () => [
    { snapshot_date: '2027-01-15', equipment_name: 'CNC Mill', availability: '0.90', performance: '0.85', quality_rate: '0.98', oee: '0.75' },
    { snapshot_date: '2027-01-16', equipment_name: 'CNC Mill', availability: '0.92', performance: '0.88', quality_rate: '0.99', oee: '0.80' },
  ]],
  [/avg\(o\.availability\)[\s\S]*GROUP BY e\.name/s, () => [
    { equipment_name: 'CNC Mill', avg_availability: '0.9100', avg_performance: '0.8650', avg_quality: '0.9850', avg_oee: '0.7750', data_points: 2 },
  ]],
];

describe('MrpReportsService (Stage 10)', () => {
  it('returns quality analytics', async () => {
    const conn = fakeConn(reportRoutes);
    const result = await reportsService(conn).qualityAnalytics(adminCtx, {});
    expect(result.non_conformances.by_type_severity).toHaveLength(2);
    expect(result.non_conformances.by_state).toHaveLength(2);
    expect(result.capa).toHaveLength(1);
  });

  it('returns maintenance analytics with MTTR', async () => {
    const conn = fakeConn(reportRoutes);
    const result = await reportsService(conn).maintenanceAnalytics(adminCtx, {});
    expect(result.by_type_state).toHaveLength(2);
    expect(result.mttr).toHaveLength(1);
    expect(result.mttr[0].equipment_name).toBe('CNC Mill');
    expect(Number(result.mttr[0].mttr_hours)).toBe(2.5);
    expect(result.overdue_preventive).toBe(2);
  });

  it('returns OEE trend data', async () => {
    const conn = fakeConn(reportRoutes);
    const result = await reportsService(conn).oeeTrend(adminCtx, {});
    expect(result.trend).toHaveLength(2);
    expect(result.by_equipment).toHaveLength(1);
    expect(result.by_equipment[0].equipment_name).toBe('CNC Mill');
    expect(Number(result.by_equipment[0].avg_oee)).toBeCloseTo(0.775, 3);
  });
});

// ── ExciseService ───────────────────────────────────────────────────────────

describe('ExciseService', () => {
  const fakeDb = {} as unknown as DatabaseService;
  const excise = new ExciseService(fakeDb, fakeHooks);

  describe('effectiveExciseRate', () => {
    it('returns product rate when set', async () => {
      const conn = fakeConn([
        [/FROM products p[\s\S]*LEFT JOIN product_categories/s, () => [{ product_rate: 5.5, category_rate: 10 }]],
      ]);
      const rate = await excise.effectiveExciseRate(conn, 'p1');
      expect(rate).toBe(5.5);
    });

    it('falls back to category rate', async () => {
      const conn = fakeConn([
        [/FROM products p[\s\S]*LEFT JOIN product_categories/s, () => [{ product_rate: null, category_rate: 10 }]],
      ]);
      const rate = await excise.effectiveExciseRate(conn, 'p1');
      expect(rate).toBe(10);
    });

    it('returns 0 when neither set', async () => {
      const conn = fakeConn([
        [/FROM products p[\s\S]*LEFT JOIN product_categories/s, () => [{ product_rate: null, category_rate: null }]],
      ]);
      const rate = await excise.effectiveExciseRate(conn, 'p1');
      expect(rate).toBe(0);
    });
  });

  describe('computeExcise', () => {
    it('calculates correctly', () => {
      // 100 * 50 * 10 / 100 = 500.00
      expect(excise.computeExcise(100, 50, 10)).toBe(500.00);
    });

    it('rounds half-up', () => {
      // 1 * 33.33 * 15 / 100 = 4.9995 → 5.00
      expect(excise.computeExcise(1, 33.33, 15)).toBe(5.00);
    });

    it('returns 0 for zero rate', () => {
      expect(excise.computeExcise(100, 50, 0)).toBe(0);
    });
  });
});

// ── MaintenanceService.reportMachineDown ─────────────────────────────────────

describe('MaintenanceService.reportMachineDown', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('creates event and sends notification', async () => {
    (fakeSms.send as jest.Mock).mockResolvedValueOnce({ status: 'sent' });
    const conn = fakeConn([
      [/^SELECT phone FROM users/, () => [{ phone: '+251911000000' }]],
      ...scopeQueries,
      [/FROM mrp_equipment e[\s\S]*LEFT JOIN mrp_work_centers wc/s, () => [{
        id: 'eq1', name: 'CNC Mill', work_center_id: 'wc1', work_center_name: 'Assembly',
        maintenance_contact_id: 'u-maint', company_id: 'c1', branch_id: null,
        wc_company_id: 'c1', wc_branch_id: null,
      }]],
      [/UPDATE mrp_equipment SET status = 'broken'/, () => []],
      [/SELECT name FROM mrp_maintenance_requests ORDER BY/, () => [{ name: 'MR00005' }]],
      [/INSERT INTO mrp_maintenance_requests/, () => [{ id: 'mr-new', name: 'MR00006' }]],
      [/INSERT INTO mrp_machine_down_events/, () => [{ id: 'mde1' }]],
      [/UPDATE mrp_machine_down_events SET sms_sent/, () => []],
    ]);
    const svc = maintenanceService(conn);
    const result = await svc.reportMachineDown(adminCtx, 'eq1', { description: 'Motor failure' });
    expect(result.event).toBeDefined();
    expect(fakeNotifications.createNotification).toHaveBeenCalledWith(
      't1', 'u-maint',
      expect.objectContaining({ type: 'manufacturing_machine_down' }),
    );
    expect(fakeSms.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: '+251911000000', purpose: 'machine_down_alert' }),
    );
  });

  it('works without maintenance contact', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_equipment e[\s\S]*LEFT JOIN mrp_work_centers wc/s, () => [{
        id: 'eq1', name: 'CNC Mill', work_center_id: 'wc1', work_center_name: 'Assembly',
        maintenance_contact_id: null, company_id: 'c1', branch_id: null,
      }]],
      [/UPDATE mrp_equipment SET status = 'broken'/, () => []],
      [/SELECT name FROM mrp_maintenance_requests ORDER BY/, () => [{ name: 'MR00005' }]],
      [/INSERT INTO mrp_maintenance_requests/, () => [{ id: 'mr-new', name: 'MR00006' }]],
      [/INSERT INTO mrp_machine_down_events/, () => [{ id: 'mde1' }]],
    ]);
    const svc = maintenanceService(conn);
    const result = await svc.reportMachineDown(adminCtx, 'eq1', { description: 'Motor failure' });
    expect(result.event).toBeDefined();
    expect(fakeNotifications.createNotification).not.toHaveBeenCalled();
    expect(fakeSms.send).not.toHaveBeenCalled();
  });

  it('throws when equipment not found', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM mrp_equipment e[\s\S]*LEFT JOIN mrp_work_centers wc/s, () => []],
    ]);
    const svc = maintenanceService(conn);
    await expect(svc.reportMachineDown(adminCtx, 'eq-missing', { description: 'Motor failure' }))
      .rejects.toThrow(/Equipment not found/);
  });
});
