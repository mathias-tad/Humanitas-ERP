import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { StockRequestsService } from './requests.service';
import type { TransfersService } from './transfers.service';
import { approvedLines, canDo, cleanLines, fulfilment, selfDecision, stateMessage } from './requests.rules';

/**
 * Stock requests between warehouses (featureslist §2): asked, submitted, approved by someone else
 * (which creates the internal transfer) or rejected with a reason.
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

const user = (sub: string, role = 'admin') => ({ sub, email: '', tenantId: 't1', tenantSlug: 't', role, permissions: ['*'] });
const ctxOf = (sub = 'u1', role = 'admin'): CatalogContext => ({
  tenantId: 't1', user: user(sub, role), companyHeader: 'c1', branchHeader: undefined, client: { platform: 'web', device: 'desktop', info: {} },
});

const request = (o: Record<string, unknown> = {}) => ({
  id: 'r1', name: 'WH/REQ/00001', state: 'submitted', requesting_warehouse_id: 'w2', supplying_warehouse_id: 'w1', needed_by: '2026-12-20',
  reason: 'Shop running low', requested_by: 'u9', company_id: 'c1', branch_id: null,
  lines: [{ product_id: 'p1', quantity: 10 }, { product_id: 'p2', quantity: 4 }], ...o,
});

function build(conn: ReturnType<typeof fakeConn>, create = jest.fn().mockResolvedValue({ id: 'tf1', name: 'WH/INT/00009' })) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  return { service: new StockRequestsService(db, timeline, { create } as unknown as TransfersService), create };
}

describe('Stock request rules', () => {
  it('allows each action only in its state', () => {
    expect(canDo('draft', 'submit')).toBe(true);
    expect(canDo('draft', 'approve')).toBe(false);
    expect(canDo('submitted', 'approve')).toBe(true);
    expect(canDo('submitted', 'edit')).toBe(false);
    expect(canDo('approved', 'cancel')).toBe(false);
    expect(stateMessage('WH/REQ/1', 'submitted', 'edit')).toBe('WH/REQ/1 is waiting for approval; it cannot be changed now');
  });

  it('cleans lines: one line per product, quantities above zero', () => {
    expect(cleanLines([])).toBe('Add at least one product');
    expect(cleanLines([{ product_id: 'p1', quantity: 0 }])).toBe('Every quantity must be more than zero');
    expect(cleanLines([{ product_id: 'p1', quantity: '2', notes: 'red' }, { product_id: 'p1', quantity: 3, notes: 'blue' }, { product_id: 'p2', quantity: 1 }]))
      .toEqual([{ product_id: 'p1', quantity: 5, notes: 'red; blue' }, { product_id: 'p2', quantity: 1, notes: null }]);
  });

  it('approves as asked unless told otherwise, never more than asked, and something must be sent', () => {
    const lines = [{ product_id: 'p1', quantity: 10 }, { product_id: 'p2', quantity: 4 }];
    expect(approvedLines(lines)).toEqual([{ product_id: 'p1', quantity: 10, approved_quantity: 10 }, { product_id: 'p2', quantity: 4, approved_quantity: 4 }]);
    expect(approvedLines(lines, [{ product_id: 'p1', approved_quantity: 6 }, { product_id: 'p2', approved_quantity: 99 }]))
      .toEqual([{ product_id: 'p1', quantity: 10, approved_quantity: 6 }, { product_id: 'p2', quantity: 4, approved_quantity: 4 }]);
    expect(approvedLines(lines, [{ product_id: 'p1', approved_quantity: 0 }, { product_id: 'p2', approved_quantity: 0 }])).toMatch(/Nothing to send/);
    expect(approvedLines(lines, [{ product_id: 'p9', approved_quantity: 1 }])).toMatch(/not on the request/);
    expect(approvedLines(lines, [{ product_id: 'p1', approved_quantity: -1 }])).toMatch(/negative/);
  });

  it('keeps people from deciding their own request, except owners and admins', () => {
    expect(selfDecision('u1', 'u1', 'staff')).toBe(true);
    expect(selfDecision('u1', 'u2', 'staff')).toBe(false);
    expect(selfDecision('u1', 'u1', 'admin')).toBe(false);
  });

  it('says where the goods of an approved request are', () => {
    expect(fulfilment(null, null)).toBeNull();
    expect(fulfilment('ready', null)).toBe('to_ship');
    expect(fulfilment('done', 'ready')).toBe('in_transit');
    expect(fulfilment('done', 'done')).toBe('received');
    expect(fulfilment('done', null)).toBe('received');
    expect(fulfilment('cancelled', null)).toBe('cancelled');
  });
});

describe('Stock requests', () => {
  const visible: Route[] = [
    [/SELECT \* FROM inventory_warehouses WHERE id = \$1/, (p) => [{ id: p[0], name: String(p[0]).toUpperCase(), company_id: 'c1', branch_id: null }]],
    [/FROM products WHERE id = \$1/, (p) => [{ id: p[0], name: `Product ${p[0]}`, product_type: 'storable', has_variants: false, company_id: null, branch_id: null }]],
  ];

  it('creates a draft numbered WH/REQ with clean lines', async () => {
    const conn = fakeConn([
      ...scopeQueries, ...visible,
      [/INSERT INTO inventory_sequences/, () => [{ prefix: 'WH/REQ/', n: 1 }]],
      [/INSERT INTO inventory_stock_requests/, () => [{ id: 'r1' }]],
      [/SELECT \* FROM inventory_stock_requests WHERE id = \$1/, () => [request({ state: 'draft' })]],
    ]);
    await build(conn).service.create(ctxOf('u9'), {
      requesting_warehouse_id: 'w2', supplying_warehouse_id: 'w1', lines: [{ product_id: 'p1', quantity: 4 }, { product_id: 'p1', quantity: 6 }],
    });
    const insert = conn.calls.find((c) => /INSERT INTO inventory_stock_requests/.test(c.sql))!;
    expect(insert.params.slice(0, 3)).toEqual(['WH/REQ/00001', 'w2', 'w1']);
    expect(JSON.parse(String(insert.params[5]))).toEqual([{ product_id: 'p1', quantity: 10, notes: null }]);
    expect(insert.params[6]).toBe('u9');
  });

  it('refuses a warehouse asking itself and a service', async () => {
    const conn = fakeConn([...scopeQueries, ...visible]);
    await expect(build(conn).service.create(ctxOf(), { requesting_warehouse_id: 'w2', supplying_warehouse_id: 'w2', lines: [{ product_id: 'p1', quantity: 1 }] }))
      .rejects.toThrow(/cannot ask itself/);
    const svc = fakeConn([...scopeQueries, [/FROM products WHERE id = \$1/, () => [{ id: 'p5', name: 'Delivery', product_type: 'service', has_variants: false, company_id: null, branch_id: null }]], ...visible]);
    await expect(build(svc).service.create(ctxOf(), { requesting_warehouse_id: 'w2', lines: [{ product_id: 'p5', quantity: 1 }] }))
      .rejects.toThrow(/is a service/);
  });

  it('approves: claims the request, then creates the internal transfer with the approved quantities', async () => {
    const conn = fakeConn([
      ...scopeQueries, ...visible,
      [/SELECT \* FROM inventory_stock_requests WHERE id = \$1/, () => [request()]],
      [/UPDATE inventory_stock_requests SET state = 'approved'/, () => [{ id: 'r1' }]],
    ]);
    const { service, create } = build(conn);
    await service.approve(ctxOf('u1', 'staff'), 'r1', { lines: [{ product_id: 'p2', approved_quantity: 0 }], note: 'p2 is short' });
    expect(create).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      transfer_type: 'internal', from_warehouse_id: 'w1', to_warehouse_id: 'w2', origin: 'WH/REQ/00001', scheduled_date: '2026-12-20',
      moves: [{ product_id: 'p1', quantity: 10 }],
    }));
    const claim = conn.calls.find((c) => /SET state = 'approved'/.test(c.sql))!;
    expect(claim.sql).toMatch(/WHERE id = \$5 AND state = 'submitted'/);
    expect(conn.calls.some((c) => /SET transfer_id = \$1/.test(c.sql) && c.params[0] === 'tf1')).toBe(true);
  });

  it('puts the request back when the transfer cannot be made, and never decides twice', async () => {
    const conn = fakeConn([
      ...scopeQueries, ...visible,
      [/SELECT \* FROM inventory_stock_requests WHERE id = \$1/, () => [request()]],
      [/UPDATE inventory_stock_requests SET state = 'approved'/, () => [{ id: 'r1' }]],
    ]);
    const failing = jest.fn(async () => { throw new Error('Warehouse W1 is missing a location'); });
    await expect(build(conn, failing).service.approve(ctxOf('u1', 'staff'), 'r1', {})).rejects.toThrow(/missing a location/);
    expect(conn.calls.some((c) => /SET state = 'submitted', decided_by = NULL/.test(c.sql))).toBe(true);

    const raced = fakeConn([...scopeQueries, ...visible, [/SELECT \* FROM inventory_stock_requests WHERE id = \$1/, () => [request()]]]);
    const { service, create } = build(raced);
    await expect(service.approve(ctxOf('u1', 'staff'), 'r1', {})).rejects.toThrow(/decided by someone else/);
    expect(create).not.toHaveBeenCalled();
  });

  it('will not let the requester approve or reject their own request', async () => {
    const conn = fakeConn([...scopeQueries, ...visible, [/SELECT \* FROM inventory_stock_requests WHERE id = \$1/, () => [request({ requested_by: 'u1' })]]]);
    const { service, create } = build(conn);
    await expect(service.approve(ctxOf('u1', 'staff'), 'r1', {})).rejects.toThrow(/someone else approves it/);
    await expect(service.reject(ctxOf('u1', 'staff'), 'r1', { note: 'no' })).rejects.toThrow(/someone else decides/);
    expect(create).not.toHaveBeenCalled();
  });

  it('needs a reason to reject, and only open requests can be cancelled', async () => {
    const conn = fakeConn([...scopeQueries, [/SELECT \* FROM inventory_stock_requests WHERE id = \$1/, () => [request()]]]);
    await expect(build(conn).service.reject(ctxOf('u1', 'staff'), 'r1', { note: '  ' })).rejects.toThrow(/Say why/);
    const done = fakeConn([...scopeQueries, [/SELECT \* FROM inventory_stock_requests WHERE id = \$1/, () => [request({ state: 'approved' })]]]);
    await expect(build(done).service.cancel(ctxOf(), 'r1')).rejects.toThrow(/is approved; it cannot be cancelled now/);
  });

  it('shows on hand at both warehouses (storage locations only) and where the goods are', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_stock_requests WHERE id = \$1/, () => [request({ state: 'approved', transfer_id: 'tf1' })]],
      [/FROM \(SELECT 1\) one/, () => [{ requesting_warehouse_name: 'Shop', supplying_warehouse_name: 'Main', transfer_name: 'WH/INT/9', transfer_state: 'done', arrival_state: 'ready' }]],
      [/FROM products p LEFT JOIN uoms/, () => [{ id: 'p1', name: 'Teff', sku: 'T1', uom_name: 'kg' }, { id: 'p2', name: 'Oil', sku: null, uom_name: '' }]],
      [/FROM inventory_quants q JOIN inventory_locations loc/, () => [{ product_id: 'p1', warehouse_id: 'w1', on_hand: '30' }, { product_id: 'p1', warehouse_id: 'w2', on_hand: '2' }]],
    ]);
    const res = await build(conn).service.get(ctxOf(), 'r1') as unknown as { fulfilment: string; lines: Record<string, unknown>[] };
    expect(res.fulfilment).toBe('in_transit');
    expect(res.lines[0]).toMatchObject({ product_name: 'Teff', uom_name: 'kg', on_hand_supplying: 30, on_hand_requesting: 2 });
    expect(res.lines[1]).toMatchObject({ product_name: 'Oil', uom_name: null, on_hand_supplying: 0 });
    expect(conn.calls.find((c) => /FROM inventory_quants q JOIN inventory_locations loc/.test(c.sql))!.sql).toMatch(/loc\.usage = 'internal'/);
  });

  it('limits the list to the scope with ONE uuid[] parameter for a non-admin', async () => {
    const conn = fakeConn([
      [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1', branch_id: null }]],
      [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
      [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
      [/count\(\*\)::int AS total FROM inventory_stock_requests/, () => [{ total: 0 }]],
    ]);
    const staff = { ...ctxOf('u3', 'staff'), user: { ...user('u3', 'staff'), permissions: ['view_stock_requests'] } } as CatalogContext;
    await build(conn).service.list(staff, { mine: 'true' });
    const count = conn.calls.find((c) => /count\(\*\)::int AS total FROM inventory_stock_requests/.test(c.sql))!;
    expect(count.params).toHaveLength(5);
    expect(count.params[2]).toBe('u3');
    expect(Array.isArray(count.params[4])).toBe(true);
  });
});
