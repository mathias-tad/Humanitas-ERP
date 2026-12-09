import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { BatchesService } from './batches.service';
import type { TransfersService } from './transfers.service';
import { batchProblem, pickList, pickingWarehouse, waveSize, type BatchCandidate } from './batches.rules';

/**
 * Batch and wave picking (featureslist §2): open transfers of one warehouse, type and step picked
 * together from one pick list and marked done together; waves are batches of the oldest ready ones.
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

const T = (o: Partial<BatchCandidate> & { id: string }): BatchCandidate & { company_id: string; branch_id: null } => ({
  name: `WH/OUT/${o.id}`, state: 'ready', transfer_type: 'delivery', step: null, from_warehouse_id: 'w1', to_warehouse_id: null,
  batch_id: null, batch_state: null, company_id: 'c1', branch_id: null, ...o,
});

function build(conn: ReturnType<typeof fakeConn>, transfers: Partial<TransfersService> = {}) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  const t = { start: jest.fn().mockResolvedValue({}), validate: jest.fn().mockResolvedValue({}), ...transfers } as unknown as TransfersService;
  return { service: new BatchesService(db, timeline, t), transfers: t };
}

describe('Batch rules', () => {
  it('picks receipts in the warehouse they arrive in, everything else where it leaves', () => {
    expect(pickingWarehouse({ transfer_type: 'receipt', from_warehouse_id: null, to_warehouse_id: 'w2' })).toBe('w2');
    expect(pickingWarehouse({ transfer_type: 'delivery', from_warehouse_id: 'w1', to_warehouse_id: null })).toBe('w1');
    expect(pickingWarehouse({ transfer_type: 'internal', from_warehouse_id: 'w1', to_warehouse_id: 'w2' })).toBe('w1');
  });

  it('puts only open, free transfers of one warehouse, type and step together', () => {
    expect(batchProblem([])).toMatch(/at least one/);
    expect(batchProblem([T({ id: '1' }), T({ id: '2' })])).toBeNull();
    expect(batchProblem([T({ id: '1' }), T({ id: '2', state: 'done' })])).toMatch(/WH\/OUT\/2 is done/);
    expect(batchProblem([T({ id: '1' }), T({ id: '2', transfer_type: 'receipt', to_warehouse_id: 'w1' })])).toMatch(/different kind/);
    expect(batchProblem([T({ id: '1', step: 'pick' }), T({ id: '2', step: 'pack' })])).toMatch(/different step/);
    expect(batchProblem([T({ id: '1' }), T({ id: '2', from_warehouse_id: 'w2' })])).toMatch(/another warehouse/);
    expect(batchProblem([T({ id: '1', batch_id: 'b9', batch_state: 'in_progress' })])).toMatch(/another open batch/);
    // In a cancelled or done batch it is free again; in this batch it is fine.
    expect(batchProblem([T({ id: '1', batch_id: 'b9', batch_state: 'cancelled' })])).toBeNull();
    expect(batchProblem([T({ id: '1', batch_id: 'b1', batch_state: 'draft' })], 'b1')).toBeNull();
  });

  it('sizes waves sensibly', () => {
    expect(waveSize(undefined)).toBe(10);
    expect(waveSize(3)).toBe(3);
    expect(waveSize(0)).toBe(10);
    expect(waveSize(500)).toBe(100);
  });

  it('adds the lines of all transfers up per location, product and lot, sorted by location', () => {
    const rows = pickList([
      { from_location_id: 'b2', from_location_code: 'WH/B-02', product_id: 'p1', product_name: 'Teff', sku: 'T', lot_id: null, lot_name: null, quantity: '2', transfer_name: 'OUT/1' },
      { from_location_id: 'a1', from_location_code: 'WH/A-01', product_id: 'p2', product_name: 'Sugar', sku: 'S', lot_id: null, lot_name: null, quantity: 3, transfer_name: 'OUT/1' },
      { from_location_id: 'b2', from_location_code: 'WH/B-02', product_id: 'p1', product_name: 'Teff', sku: 'T', lot_id: null, lot_name: null, quantity: '5', transfer_name: 'OUT/2' },
    ]);
    expect(rows.map((r) => [r.from_location_code, r.product_name, r.quantity, r.transfers])).toEqual([
      ['WH/A-01', 'Sugar', 3, ['OUT/1']],
      ['WH/B-02', 'Teff', 7, ['OUT/1', 'OUT/2']],
    ]);
  });
});

describe('Batches', () => {
  const candidates = (rows: Record<string, BatchCandidate>): Route[] => [
    [/SELECT \* FROM inventory_transfers WHERE id = \$1/, (p) => (rows[String(p[0])] ? [rows[String(p[0])]] : [])],
    [/LEFT JOIN inventory_batches b ON b\.id = t\.batch_id WHERE t\.id = \$1/, (p) => (rows[String(p[0])] ? [rows[String(p[0])]] : [])],
  ];

  it('creates a batch numbered from its own counter and links the transfers', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      ...candidates({ a: T({ id: 'a' }), b: T({ id: 'b' }) }),
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'BATCH/', n: 1 }]],
      [/INSERT INTO inventory_batches/, () => [{ id: 'bt1' }]],
      [/SELECT \* FROM inventory_batches WHERE id = \$1/, () => [{ id: 'bt1', name: 'BATCH/00001', state: 'draft', company_id: 'c1', branch_id: null }]],
    ]);
    const res = await build(conn).service.create(ctx, { transfer_ids: ['a', 'b', 'a'] });
    const insert = conn.calls.find((c) => /INSERT INTO inventory_batches/.test(c.sql))!;
    expect(insert.params.slice(0, 5)).toEqual(['BATCH/00001', 'batch', 'w1', 'delivery', null]);
    expect(conn.calls.find((c) => /INSERT INTO inventory_sequences/.test(c.sql))!.params[0]).toBe('batch');
    const link = conn.calls.find((c) => /UPDATE inventory_transfers SET batch_id = \$1/.test(c.sql))!;
    expect(link.params).toEqual(['bt1', ['a', 'b']]);
    expect(res).toMatchObject({ id: 'bt1', name: 'BATCH/00001' });
  });

  it('refuses transfers of different kinds and never links them', async () => {
    const conn = fakeConn([...scopeQueries, ...candidates({ a: T({ id: 'a' }), r: T({ id: 'r', transfer_type: 'receipt', to_warehouse_id: 'w1' }) })]);
    await expect(build(conn).service.create(ctx, { transfer_ids: ['a', 'r'] })).rejects.toThrow(/different kind/);
    expect(conn.calls.some((c) => /INSERT INTO inventory_batches|SET batch_id/.test(c.sql))).toBe(false);
  });

  it('makes a wave of the oldest ready transfers of one kind, up to the size asked', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ id: 'w1', company_id: 'c1', branch_id: null }]],
      [/LEFT JOIN inventory_batches b ON b\.id = t\.batch_id WHERE/, () => [
        T({ id: '1', step: 'pick', transfer_type: 'internal' }), T({ id: '2', step: 'pick', transfer_type: 'internal' }),
        T({ id: '3' }), T({ id: '4', step: 'pick', transfer_type: 'internal' }),
      ]],
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WAVE/', n: 3 }]],
      [/INSERT INTO inventory_batches/, () => [{ id: 'wv1' }]],
      [/SELECT \* FROM inventory_batches WHERE id = \$1/, () => [{ id: 'wv1', name: 'WAVE/00003', state: 'draft', company_id: 'c1', branch_id: null }]],
    ]);
    await build(conn).service.wave(ctx, { warehouse_id: 'w1', max_transfers: 2 });
    const insert = conn.calls.find((c) => /INSERT INTO inventory_batches/.test(c.sql))!;
    expect(insert.params.slice(0, 5)).toEqual(['WAVE/00003', 'wave', 'w1', 'internal', 'pick']);
    expect(conn.calls.find((c) => /UPDATE inventory_transfers SET batch_id = \$1/.test(c.sql))!.params[1]).toEqual(['1', '2']);
  });

  it('says so when nothing is ready for a wave', async () => {
    const conn = fakeConn([...scopeQueries, [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, () => [{ id: 'w1', company_id: 'c1', branch_id: null }]]]);
    await expect(build(conn).service.wave(ctx, { warehouse_id: 'w1' })).rejects.toThrow(/Nothing is ready/);
  });

  it('marks every transfer done on its own and lists the ones that could not be done', async () => {
    let left = 1;
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_batches WHERE id = \$1/, () => [{ id: 'bt1', name: 'BATCH/00001', state: 'in_progress', company_id: 'c1', branch_id: null }]],
      [/SELECT id, name, state FROM inventory_transfers WHERE batch_id = \$1/, () => [
        { id: 'a', name: 'WH/OUT/a', state: 'ready' }, { id: 'b', name: 'WH/OUT/b', state: 'ready' }, { id: 'c', name: 'WH/OUT/c', state: 'done' },
      ]],
      [/state NOT IN \('done', 'cancelled'\)$/, () => [{ n: left }]],
    ]);
    const validate = jest.fn(async (_c: unknown, id: string) => {
      if (id === 'b') throw new Error('Not enough stock of Teff');
      return {};
    });
    const { service } = build(conn, { validate } as never);
    const res = await service.validate(ctx, 'bt1') as unknown as { done: string[]; failed: { name: string; message: string }[] };
    expect(validate.mock.calls.map((c) => c[1])).toEqual(['a', 'b']);
    expect(res.done).toEqual(['WH/OUT/a']);
    expect(res.failed).toEqual([{ name: 'WH/OUT/b', message: 'Not enough stock of Teff' }]);
    expect(conn.calls.find((c) => /UPDATE inventory_batches SET state = \$1/.test(c.sql))!.params[0]).toBe('in_progress');
    left = 0;
    await service.validate(ctx, 'bt1').catch(() => undefined);
  });

  it('cancels a batch by freeing its open transfers, not cancelling them', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_batches WHERE id = \$1/, () => [{ id: 'bt1', name: 'BATCH/00001', state: 'draft', company_id: 'c1', branch_id: null }]],
    ]);
    await build(conn).service.cancel(ctx, 'bt1');
    expect(conn.calls.some((c) => /UPDATE inventory_transfers SET batch_id = NULL, updated_at = now\(\) WHERE batch_id = \$1 AND state <> 'done'/.test(c.sql))).toBe(true);
    expect(conn.calls.some((c) => /UPDATE inventory_transfers SET state = 'cancelled'/.test(c.sql))).toBe(false);
    expect(conn.calls.some((c) => /UPDATE inventory_batches SET state = 'cancelled'/.test(c.sql))).toBe(true);
  });

  it('refuses to change a done batch', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_batches WHERE id = \$1/, () => [{ id: 'bt1', name: 'BATCH/00001', state: 'done', company_id: 'c1', branch_id: null }]],
    ]);
    await expect(build(conn).service.cancel(ctx, 'bt1')).rejects.toThrow(/is done/);
  });

  it('limits the list to the scope with ONE uuid[] parameter for a non-admin', async () => {
    const conn = fakeConn([
      [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1', branch_id: null }]],
      [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
      [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
      [/count\(\*\)::int AS total FROM inventory_batches/, () => [{ total: 0 }]],
    ]);
    const staff = { ...ctx, user: { ...ctx.user!, role: 'staff', permissions: ['view_batch_transfers'] } } as CatalogContext;
    await build(conn).service.list(staff, {});
    const count = conn.calls.find((c) => /count\(\*\)::int AS total FROM inventory_batches/.test(c.sql))!;
    expect(count.params).toHaveLength(5);
    expect(Array.isArray(count.params[4])).toBe(true);
  });
});
