import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { LedgerMove } from './inventory.base';
import { InventoryRoutesService } from './routes.service';
import { TransfersService } from './transfers.service';
import type { ValuationClient } from './valuation-client';
import {
  deliveryPlan, deliverySource, missingLocations, nextReceiptStep, putawayTarget, receiptLanding, ruleProblem, type PutawayRule,
} from './routes.rules';

/**
 * Warehouse routes (featureslist §2): 1/2/3-step receipts and deliveries chained step by step,
 * lots carried on, a delivery waiting for its pick, a chain cancelled as a whole; and putaway
 * rules (most specific first, with capacity).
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

const L = { input: 'in1', quality: 'qc1', stock: 'st1', pack: 'pk1', output: 'out1' };
const WH = {
  id: 'w1', code: 'WH1', name: 'Main', view_location_id: 'view1', stock_location_id: 'st1', input_location_id: 'in1',
  quality_location_id: 'qc1', pack_location_id: 'pk1', output_location_id: 'out1', company_id: 'c1', branch_id: null,
};

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  const routes = new InventoryRoutesService(db, timeline);
  const valuation = { notify: jest.fn().mockResolvedValue(true) } as unknown as ValuationClient;
  return { routes, transfers: new TransfersService(db, timeline, valuation, undefined, routes), timeline };
}

let seq = 0;
const numbering: Route = [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WH/INT/', n: ++seq }]];
let tid = 0;
const transferInsert: Route = [/INSERT INTO inventory_transfers/, () => [{ id: `step${++tid}` }]];
const lm = (o: Partial<LedgerMove>): LedgerMove => ({
  id: 'm1', product_id: 'p1', lot_id: null, from_location_id: null, to_location_id: null, quantity: 5, company_id: 'c1', branch_id: null, ...o,
});

describe('Route rules', () => {
  it('lands receipts in Stock in one step, else in Input; deliveries ship from Stock or Output', () => {
    expect(receiptLanding('one_step', L)).toBe('st1');
    expect(receiptLanding('two_steps', L)).toBe('in1');
    expect(receiptLanding(undefined, L)).toBe('st1');
    expect(deliverySource('ship_only', L)).toBe('st1');
    expect(deliverySource('pick_ship', L)).toBe('out1');
  });

  it('knows the next receipt step and the delivery plan', () => {
    expect(nextReceiptStep('one_step', null, L)).toBeNull();
    expect(nextReceiptStep('two_steps', null, L)).toEqual({ step: 'store', to: 'st1' });
    expect(nextReceiptStep('three_steps', 'receive', L)).toEqual({ step: 'quality', to: 'qc1' });
    expect(nextReceiptStep('three_steps', 'quality', L)).toEqual({ step: 'store', to: 'st1' });
    expect(nextReceiptStep('three_steps', 'store', L)).toBeNull();
    expect(deliveryPlan('pick_pack_ship', L).map((p) => [p.step, p.from, p.to])).toEqual([['pick', 'st1', 'pk1'], ['pack', 'pk1', 'out1'], ['ship', 'out1', null]]);
    expect(deliveryPlan('pick_ship', L).map((p) => p.step)).toEqual(['pick', 'ship']);
    expect(deliveryPlan('ship_only', L)).toEqual([{ step: 'ship', from: 'st1', to: null }]);
  });

  it('lists the locations a route still needs', () => {
    const none = { input: null, quality: null, stock: 'st1', pack: null, output: null };
    expect(missingLocations('three_steps', 'pick_pack_ship', none)).toEqual(['input', 'quality', 'pack', 'output']);
    expect(missingLocations('two_steps', 'ship_only', { ...none, input: 'in1' })).toEqual([]);
    expect(missingLocations('one_step', 'ship_only', none)).toEqual([]);
  });

  it('puts away by the most specific rule, then sequence, skipping a full target', () => {
    const rules: PutawayRule[] = [
      { id: 'any', location_in_id: 'st1', location_out_id: 'bulk', product_id: null, category_id: null, sequence: 1, max_quantity: null },
      { id: 'cat', location_in_id: 'st1', location_out_id: 'cold', product_id: null, category_id: 'dairy', sequence: 5, max_quantity: null },
      { id: 'prod', location_in_id: 'st1', location_out_id: 'shelfA', product_id: 'milk', category_id: null, sequence: 9, max_quantity: 10 },
      { id: 'prod2', location_in_id: 'st1', location_out_id: 'shelfB', product_id: 'milk', category_id: null, sequence: 10, max_quantity: null },
      { id: 'off', location_in_id: 'st1', location_out_id: 'old', product_id: 'milk', category_id: null, sequence: 0, max_quantity: null, is_active: false },
      { id: 'other', location_in_id: 'in1', location_out_id: 'x', product_id: null, category_id: null, sequence: 0, max_quantity: null },
    ];
    expect(putawayTarget(rules, { to_location_id: 'st1', product_id: 'milk', category_id: 'dairy', quantity: 4 }, { shelfA: 5 }))
      .toEqual({ location_id: 'shelfA', rule_id: 'prod', skipped_full: [] });
    // shelfA holds 8: 8 + 4 > 10, so the next product rule takes it.
    expect(putawayTarget(rules, { to_location_id: 'st1', product_id: 'milk', category_id: 'dairy', quantity: 4 }, { shelfA: 8 }))
      .toEqual({ location_id: 'shelfB', rule_id: 'prod2', skipped_full: ['prod'] });
    expect(putawayTarget(rules, { to_location_id: 'st1', product_id: 'yogurt', category_id: 'dairy', quantity: 1 }).location_id).toBe('cold');
    expect(putawayTarget(rules, { to_location_id: 'st1', product_id: 'nails', category_id: 'hardware', quantity: 1 }).location_id).toBe('bulk');
    expect(putawayTarget(rules, { to_location_id: 'elsewhere', product_id: 'milk', category_id: null, quantity: 1 }))
      .toEqual({ location_id: 'elsewhere', rule_id: null, skipped_full: [] });
  });

  it('refuses rules that make no sense', () => {
    expect(ruleProblem({ product_id: 'p', category_id: 'c' })).toMatch(/not both/);
    expect(ruleProblem({ location_in_id: 'a', location_out_id: 'a' })).toMatch(/somewhere other/);
    expect(ruleProblem({ max_quantity: 0 })).toMatch(/more than zero/);
    expect(ruleProblem({ product_id: 'p', location_in_id: 'a', location_out_id: 'b' })).toBeNull();
  });
});

describe('Warehouse routes service', () => {
  it('saves the routes and creates the Quality and Packing locations they need', async () => {
    const wh = { ...WH, quality_location_id: null, pack_location_id: null, reception_steps: 'one_step', delivery_steps: 'ship_only' };
    let loc = 0;
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [wh]],
      [/INSERT INTO inventory_locations/, () => [{ id: `new${++loc}` }]],
    ]);
    const r = await build(conn).routes.setRoutes(ctx, 'w1', { reception_steps: 'three_steps', delivery_steps: 'pick_pack_ship' });
    const inserts = conn.calls.filter((c) => /INSERT INTO inventory_locations/.test(c.sql));
    expect(inserts.map((c) => c.params[2])).toEqual(['WH1/QC', 'WH1/PACK']);
    expect(conn.calls.some((c) => /SET quality_location_id = \$1/.test(c.sql) && c.params[0] === 'new1')).toBe(true);
    expect(conn.calls.some((c) => /SET pack_location_id = \$1/.test(c.sql) && c.params[0] === 'new2')).toBe(true);
    const save = conn.calls.find((c) => /SET reception_steps = \$1, delivery_steps = \$2/.test(c.sql))!;
    expect(save.params.slice(0, 2)).toEqual(['three_steps', 'pick_pack_ship']);
    expect(r.warehouse_id).toBe('w1');
  });

  it('plans a delivery into Pick and Pack and makes it wait, shipping from Output', async () => {
    tid = 0;
    const conn = fakeConn([
      numbering, transferInsert,
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ ...WH, delivery_steps: 'pick_pack_ship' }]],
      [/SELECT \* FROM inventory_moves WHERE transfer_id = \$1/, () => [{ id: 'dm1', product_id: 'p1', lot_id: 'lot1', quantity: '5', from_location_id: 'binA' }]],
    ]);
    const planned = await build(conn).routes.planDelivery(conn, { id: 'd1', name: 'WH/OUT/00001', transfer_type: 'delivery', from_warehouse_id: 'w1', company_id: 'c1' }, 'u1');
    expect(planned).toEqual({ id: 'step1', name: 'WH/INT/' + String(seq - 1).padStart(5, '0'), step: 'pick' });
    const transfers = conn.calls.filter((c) => /INSERT INTO inventory_transfers/.test(c.sql));
    expect(transfers.map((c) => [c.params[1], c.params[2]])).toEqual([['ready', 'pick'], ['waiting', 'pack']]);
    expect(transfers[1].params[9]).toBe('step1');
    const moves = conn.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql));
    // The pick takes from the bin the delivery named, the pack from the packing zone; lots carried.
    expect(moves.map((c) => [c.params[3], c.params[4], c.params[2]])).toEqual([['binA', 'pk1', 'lot1'], ['pk1', 'out1', 'lot1']]);
    const wait = conn.calls.find((c) => /SET step = 'ship', state = 'waiting'/.test(c.sql))!;
    expect(wait.params.slice(0, 2)).toEqual(['d1', 'step2']);
    expect(conn.calls.find((c) => /UPDATE inventory_moves SET from_location_id = \$1/.test(c.sql))!.params).toEqual(['out1', 'd1']);
    expect(conn.calls.some((c) => /SET next_transfer_id = \$1 WHERE id = \$2/.test(c.sql) && c.params[0] === 'd1' && c.params[1] === 'step2')).toBe(true);
  });

  it('leaves a one-step delivery and an already planned one alone', async () => {
    const conn = fakeConn([[/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ ...WH, delivery_steps: 'ship_only' }]]]);
    const { routes } = build(conn);
    expect(await routes.planDelivery(conn, { id: 'd1', transfer_type: 'delivery', from_warehouse_id: 'w1' })).toBeNull();
    expect(await routes.planDelivery(conn, { id: 'd1', transfer_type: 'delivery', from_warehouse_id: 'w1', step: 'ship' })).toBeNull();
    expect(await routes.planDelivery(conn, { id: 'r1', transfer_type: 'receipt', to_warehouse_id: 'w1' })).toBeNull();
  });

  it('after a two-step receipt creates the Store step with what landed in Input, lots included', async () => {
    tid = 0;
    const conn = fakeConn([
      numbering, transferInsert,
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ ...WH, reception_steps: 'two_steps' }]],
    ]);
    const next = await build(conn).routes.afterDone(conn, { id: 'r1', name: 'WH/IN/00001', transfer_type: 'receipt', to_warehouse_id: 'w1', company_id: 'c1' }, [
      lm({ id: 'a', to_location_id: 'in1', lot_id: 'lot9', quantity: 3 }),
      lm({ id: 'b', to_location_id: 'binX', quantity: 2 }),
    ], 'u1');
    expect(next).toMatchObject({ id: 'step1', step: 'store' });
    const t = conn.calls.find((c) => /INSERT INTO inventory_transfers/.test(c.sql))!;
    expect([t.params[1], t.params[2], t.params[3], t.params[8], t.params[9]]).toEqual(['ready', 'store', 'WH/IN/00001', 'r1', 'r1']);
    const moves = conn.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql));
    expect(moves.map((c) => [c.params[2], c.params[3], c.params[4], c.params[5]])).toEqual([['lot9', 'in1', 'st1', 3]]);
    expect(conn.calls.some((c) => /SET step = 'receive', chain_id = \$1/.test(c.sql))).toBe(true);
  });

  it('after a pick rebuilds the delivery from what was picked and makes it ready', async () => {
    const conn = fakeConn([
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ id: 'd1', name: 'WH/OUT/00001', step: 'ship', state: 'waiting', from_warehouse_id: 'w1', company_id: 'c1' }]],
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ ...WH, delivery_steps: 'pick_ship' }]],
    ]);
    const next = await build(conn).routes.afterDone(conn, { id: 'pick1', step: 'pick', next_transfer_id: 'd1' }, [
      lm({ id: 'x', from_location_id: 'st1', to_location_id: 'out1', lot_id: 'lotA', quantity: 2 }),
      lm({ id: 'y', from_location_id: 'st1', to_location_id: 'out1', lot_id: 'lotB', quantity: 3 }),
    ]);
    expect(next).toEqual({ id: 'd1', name: 'WH/OUT/00001', step: 'ship' });
    expect(conn.calls.some((c) => /UPDATE inventory_moves SET state = 'cancelled'/.test(c.sql) && c.params[0] === 'd1')).toBe(true);
    const moves = conn.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql));
    expect(moves.map((c) => [c.params[2], c.params[3], c.params[4], c.params[5]])).toEqual([['lotA', 'out1', null, 2], ['lotB', 'out1', null, 3]]);
    expect(conn.calls.some((c) => /SET state = 'ready'/.test(c.sql) && c.params[0] === 'd1')).toBe(true);
  });

  it('cancels the open steps of a chain together and lists the chain in step order', async () => {
    const conn = fakeConn([
      [/SELECT id, name FROM inventory_transfers WHERE chain_id = \$1/, () => [{ id: 'pick1', name: 'WH/INT/00001' }]],
      [/SELECT id, name, step, state, transfer_type, created_at FROM inventory_transfers WHERE chain_id/, () => [
        { id: 'd1', name: 'WH/OUT/00001', step: 'ship', state: 'waiting', transfer_type: 'delivery' },
        { id: 'pick1', name: 'WH/INT/00001', step: 'pick', state: 'ready', transfer_type: 'internal' },
      ]],
    ]);
    const { routes } = build(conn);
    expect(await routes.cancelChain(conn, { id: 'd1', chain_id: 'd1' })).toEqual(['WH/INT/00001']);
    expect(conn.calls.some((c) => /UPDATE inventory_transfers SET state = 'cancelled'/.test(c.sql) && c.params[1] === 'pick1')).toBe(true);
    expect((await routes.chain(conn, { id: 'd1', chain_id: 'd1' })).map((s) => s.step)).toEqual(['pick', 'ship']);
    expect(await routes.cancelChain(conn, { id: 'x', chain_id: null })).toEqual([]);
  });

  it('puts away into the rule target unless it is full', async () => {
    const conn = fakeConn([
      [/FROM inventory_putaway_rules r JOIN inventory_locations o/, () => [
        { id: 'r1', location_in_id: 'st1', location_out_id: 'cold', product_id: 'p1', category_id: null, sequence: 10, max_quantity: '10', is_active: true },
      ]],
      [/SELECT category_id FROM products/, () => [{ category_id: null }]],
      [/FROM inventory_quants WHERE location_id = ANY/, () => [{ location_id: 'cold', qty: '7' }]],
    ]);
    const { routes } = build(conn);
    expect(await routes.putaway(conn, lm({ to_location_id: 'st1', quantity: 3 }))).toEqual({ location_id: 'cold', rule_id: 'r1' });
    expect(await routes.putaway(conn, lm({ to_location_id: 'st1', quantity: 4 }))).toBeNull();
    expect(await routes.putaway(conn, lm({ to_location_id: null }))).toBeNull();
  });
});

describe('Transfers with routes', () => {
  const deliveryRow = { id: 'd1', name: 'WH/OUT/00001', transfer_type: 'delivery', state: 'draft', from_warehouse_id: 'w1', company_id: 'c1', branch_id: null };

  it('validating a delivery at a warehouse that picks first creates the pick and moves no stock', async () => {
    tid = 0;
    const conn = fakeConn([
      ...scopeQueries, numbering, transferInsert,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [deliveryRow]],
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ ...WH, delivery_steps: 'pick_ship' }]],
      [/SELECT \* FROM inventory_moves WHERE transfer_id = \$1/, () => [{ id: 'dm1', product_id: 'p1', quantity: '5', from_location_id: null }]],
    ]);
    const r = await build(conn).transfers.validate(ctx, 'd1') as unknown as { planned: { step: string } };
    expect(r.planned.step).toBe('pick');
    // No stock moves (the Pick step may only hold stock: reservations, featureslist §4).
    expect(conn.calls.some((c) => /UPDATE inventory_quants SET quantity|INSERT INTO inventory_quants/.test(c.sql))).toBe(false);
    expect(conn.calls.some((c) => /SET state = 'done'/.test(c.sql))).toBe(false);
  });

  it('refuses to validate a delivery that still waits for its pick', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, (p) => (p[0] === 'd1'
        ? [{ ...deliveryRow, state: 'waiting', step: 'ship', previous_transfer_id: 'pick1' }]
        : [])],
      [/SELECT name, step, state FROM inventory_transfers WHERE id = \$1/, () => [{ name: 'WH/INT/00007', step: 'pick', state: 'ready' }]],
    ]);
    const { transfers } = build(conn);
    await expect(transfers.validate(ctx, 'd1')).rejects.toThrow(/waits for WH\/INT\/00007 \(Pick\)/);
    await expect(transfers.addMove(ctx, 'd1', { product_id: 'p1', quantity: 1 } as never)).rejects.toThrow(/waits for an earlier step/);
  });
});

describe('Inventory migrations', () => {
  // 20261129000002 once re-declared inventory_putaway_rules with CREATE TABLE IF NOT EXISTS: the
  // table already existed, so nothing was created and its new index failed the deploy. A table is
  // created once; later migrations ALTER it.
  it('never re-creates an inventory table an earlier migration created', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    const dir = path.join(__dirname, '../../migrations/tenant');
    const seen = new Map<string, string>();
    const twice: string[] = [];
    for (const f of fs.readdirSync(dir).filter((x: string) => x.endsWith('.sql')).sort()) {
      for (const m of fs.readFileSync(path.join(dir, f), 'utf8').matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+"?(inventory_[a-z0-9_]+)"?\s*\(/gi)) {
        if (seen.has(m[1])) twice.push(`${m[1]} (${seen.get(m[1])} and ${f})`);
        else seen.set(m[1], f);
      }
    }
    expect(twice).toEqual([]);
  });
});
