import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { LotsService } from './lots.service';
import { TransfersService } from './transfers.service';
import type { ValuationClient } from './valuation-client';
import {
  daysToExpiry, lotDates, lotStatus, moveLotProblem, parseLotNames, pickLots, serialRange,
} from './lots.rules';

/**
 * Lots and serial numbers (featureslist §2): dates worked out from the product's shelf life, FEFO
 * picking that never takes from a lot on hold, the checks a transfer must pass before it posts,
 * splitting a line into its lots, and the company/branch scope (rule 16).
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
  return { lots: new LotsService(db, timeline), transfers: new TransfersService(db, timeline, valuation), valuation };
}

const product = { id: 'p1', name: 'Paracetamol 500mg', sku: 'PCM', product_type: 'storable', has_variants: false, is_active: true, company_id: null, branch_id: null };

describe('Lot rules', () => {
  it('works out expiry, best before, removal and alert from the shelf life (Odoo product_expiry)', () => {
    expect(lotDates({ shelf_life_days: 30, best_before_days: 5, removal_days: 3, expiry_warn_days: 10 }, {}, '2026-11-28')).toEqual({
      expiry_date: '2026-12-28', best_before_date: '2026-12-23', removal_date: '2026-12-25', alert_date: '2026-12-18',
    });
    // Counted from the manufacture date when there is one, and typed dates always win.
    expect(lotDates({ shelf_life_days: 30, expiry_warn_days: 10 }, { manufacture_date: '2026-01-01', alert_date: '2026-01-15' }, '2026-11-28'))
      .toMatchObject({ expiry_date: '2026-01-31', alert_date: '2026-01-15' });
    // No shelf life and no expiry: no dates are made up.
    expect(lotDates({ expiry_warn_days: 30 }, {}, '2026-11-28')).toEqual({ expiry_date: null, best_before_date: null, removal_date: null, alert_date: null });
  });

  it('says where a lot stands today', () => {
    expect(lotStatus({ expiry_date: '2026-11-27' }, '2026-11-28')).toBe('expired');
    expect(lotStatus({ removal_date: '2026-11-28', expiry_date: '2026-12-10' }, '2026-11-28')).toBe('remove');
    expect(lotStatus({ alert_date: '2026-11-20', expiry_date: '2026-12-10' }, '2026-11-28')).toBe('alert');
    expect(lotStatus({ quality_state: 'recalled', expiry_date: '2030-01-01' }, '2026-11-28')).toBe('recalled');
    expect(lotStatus({ expiry_date: '2030-01-01' }, '2026-11-28')).toBe('available');
    expect(daysToExpiry('2026-12-08', '2026-11-28')).toBe(10);
    expect(daysToExpiry(null, '2026-11-28')).toBeNull();
  });

  it('picks first expiry first out and never from a lot on hold or expired', () => {
    const { picks, missing } = pickLots([
      { lot_id: 'late', location_id: 'L1', free: 5, expiry_date: '2027-03-01' },
      { lot_id: 'soon', location_id: 'L1', free: 5, expiry_date: '2027-01-01' },
      { lot_id: 'gone', location_id: 'L2', free: 5, expiry_date: '2026-11-01' },
      { lot_id: 'held', location_id: 'L2', free: 5, quality_state: 'quarantined', expiry_date: '2026-12-01' },
      { lot_id: 'undated', location_id: 'L2', free: 5 },
    ], 12, 'fefo', '2026-11-28');
    expect(picks.map((p) => [p.lot_id, p.quantity])).toEqual([['soon', 5], ['late', 5], ['undated', 2]]);
    expect(missing).toBe(0);
    expect(pickLots([{ lot_id: 'a', location_id: 'L', free: 2 }], 5, 'fefo', '2026-11-28').missing).toBe(3);
  });

  it('follows FIFO and LIFO when the warehouse uses them', () => {
    const sources = [
      { lot_id: 'new', location_id: 'L', free: 5, lot_created_at: '2026-10-01' },
      { lot_id: 'old', location_id: 'L', free: 5, lot_created_at: '2026-01-01' },
    ];
    expect(pickLots(sources, 3, 'fifo', '2026-11-28').picks[0].lot_id).toBe('old');
    expect(pickLots(sources, 3, 'lifo', '2026-11-28').picks[0].lot_id).toBe('new');
  });

  it('refuses tracked lines without their number, multi-item serial lines and held or expired lots going out', () => {
    expect(moveLotProblem({ quantity: 3 }, 'lot', 'receipt', null, '2026-11-28')).toMatch(/tracked by lot/);
    expect(moveLotProblem({ quantity: 2, lot_id: 's' }, 'serial', 'receipt', { name: 'SN1' }, '2026-11-28')).toMatch(/one item per line/);
    expect(moveLotProblem({ quantity: 1, lot_id: 'l' }, 'lot', 'delivery', { name: 'L1', quality_state: 'quarantined' }, '2026-11-28')).toMatch(/quarantined/);
    expect(moveLotProblem({ quantity: 1, lot_id: 'l' }, 'lot', 'delivery', { name: 'L1', expiry_date: '2026-11-01' }, '2026-11-28')).toMatch(/expired on 2026-11-01/);
    // A held lot may still move inside the warehouse (to the quarantine area) and an untracked product needs nothing.
    expect(moveLotProblem({ quantity: 1, lot_id: 'l' }, 'lot', 'internal', { name: 'L1', quality_state: 'quarantined' }, '2026-11-28')).toBeNull();
    expect(moveLotProblem({ quantity: 4 }, 'none', 'delivery', null, '2026-11-28')).toBeNull();
  });

  it('generates serial numbers keeping the width of the first one, and reads pasted lists', () => {
    expect(serialRange('SN-0098', 3)).toEqual(['SN-0098', 'SN-0099', 'SN-0100']);
    expect(serialRange('BOX', 2)).toEqual(['BOX-1', 'BOX-2']);
    expect(parseLotNames('A1, B2\nA1;C3\n\n')).toEqual(['A1', 'B2', 'C3']);
  });
});

describe('Lots service', () => {
  it('creates a lot with its dates worked out from the product and numbers it from the product prefix', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM products WHERE id = \$1/, () => [product]],
      [/SELECT \* FROM inventory_product_config WHERE product_id = \$1/, () => [{ product_id: 'p1', tracking: 'lot', shelf_life_days: 365, expiry_warn_days: 30, lot_prefix: 'PCM-' }]],
      [/UPDATE inventory_product_config SET lot_next_number/, () => [{ n: 7 }]],
      [/INSERT INTO inventory_lots/, (p) => [{ id: 'l1', product_id: 'p1', kind: p[1], name: p[2], expiry_date: p[5], company_id: null, branch_id: null }]],
      [/SELECT \* FROM inventory_lots WHERE id = \$1/, () => [{ id: 'l1', product_id: 'p1', kind: 'lot', name: 'PCM-00007', company_id: null, branch_id: null }]],
    ]);
    const lot = await build(conn).lots.create(adminCtx, { product_id: 'p1', manufacture_date: '2026-01-01' });
    const insert = conn.calls.find((c) => /INSERT INTO inventory_lots/.test(c.sql))!;
    expect(insert.params.slice(0, 3)).toEqual(['p1', 'lot', 'PCM-00007']);
    expect(insert.params[5]).toBe('2027-01-01');
    expect((lot as Record<string, unknown>).name).toBe('PCM-00007');
  });

  it('refuses a lot for a product that is not tracked', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM products WHERE id = \$1/, () => [product]],
      [/SELECT \* FROM inventory_product_config WHERE product_id = \$1/, () => [{ product_id: 'p1', tracking: 'none' }]],
    ]);
    await expect(build(conn).lots.create(adminCtx, { product_id: 'p1', name: 'L1' })).rejects.toThrow(/not tracked/);
  });

  it('keeps another branch\'s lot out of reach', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_lots WHERE id = \$1/, () => [{ id: 'l1', product_id: 'p1', name: 'L1', company_id: null, branch_id: BRANCH_B2 }]],
    ]);
    await expect(build(conn).lots.get(branchCtx, 'l1')).rejects.toThrow(/not found/);
  });

  it('needs a reason to quarantine, and a recalled lot is released only by ending the recall', async () => {
    const lot = (state: string) => [/SELECT \* FROM inventory_lots WHERE id = \$1/, () => [{ id: 'l1', product_id: 'p1', name: 'L1', quality_state: state, company_id: null, branch_id: null }]] as Route;
    await expect(build(fakeConn([...scopeQueries, lot('available')])).lots.setQuality(adminCtx, 'l1', { quality_state: 'quarantined' }))
      .rejects.toThrow(/Say why/);
    await expect(build(fakeConn([...scopeQueries, lot('recalled')])).lots.setQuality(adminCtx, 'l1', { quality_state: 'available' }))
      .rejects.toThrow(/end the recall/);
    const conn = fakeConn([...scopeQueries, lot('available'),
      [/SELECT \* FROM inventory_product_config WHERE product_id = \$1/, () => [{ product_id: 'p1', tracking: 'lot' }]],
      [/UPDATE inventory_lots SET quality_state/, (p) => [{ id: 'l1', product_id: 'p1', name: 'L1', quality_state: p[0] }]]]);
    await build(conn).lots.setQuality(adminCtx, 'l1', { quality_state: 'quarantined', note: 'Damaged packaging' });
    const upd = conn.calls.find((c) => /UPDATE inventory_lots SET quality_state/.test(c.sql))!;
    expect(upd.params.slice(0, 3)).toEqual(['quarantined', 'Damaged packaging', 'u1']);
  });

  it('splits a receipt line into new serial numbers and cancels the emptied line', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ id: 'tf1', name: 'WH/IN/1', state: 'draft', transfer_type: 'receipt', to_warehouse_id: 'wh1', company_id: null, branch_id: null }]],
      [/SELECT \* FROM inventory_moves WHERE id = \$1 AND transfer_id = \$2/, () => [{ id: 'm1', transfer_id: 'tf1', product_id: 'p1', quantity: '2', state: 'draft', from_location_id: null }]],
      [/FROM products WHERE id = \$1/, () => [product]],
      [/SELECT \* FROM inventory_product_config WHERE product_id = \$1/, () => [{ product_id: 'p1', tracking: 'serial' }]],
      [/INSERT INTO inventory_lots/, (p) => [{ id: `lot-${String(p[2])}`, product_id: 'p1', name: p[2], company_id: null, branch_id: null }]],
      [/SELECT \* FROM inventory_lots WHERE id = \$1/, (p) => [{ id: p[0], product_id: 'p1', name: 'x', company_id: null, branch_id: null }]],
    ]);
    await build(conn).lots.splitMove(adminCtx, 'tf1', 'm1', { lots: [{ lot_name: 'SN1', quantity: 1 }, { lot_name: 'SN2', quantity: 1 }] });
    const copies = conn.calls.filter((c) => /INSERT INTO inventory_moves/.test(c.sql));
    expect(copies.map((c) => [c.params[1], c.params[3]])).toEqual([['lot-SN1', 1], ['lot-SN2', 1]]);
    expect(conn.calls.some((c) => /UPDATE inventory_moves SET state = 'cancelled'/.test(c.sql))).toBe(true);
  });

  it('refuses a serial part of more than one item and lots adding up to more than the line', async () => {
    const routes: Route[] = [
      ...scopeQueries,
      [/SELECT \* FROM inventory_transfers WHERE id = \$1/, () => [{ id: 'tf1', name: 'WH/IN/1', state: 'draft', transfer_type: 'receipt', company_id: null, branch_id: null }]],
      [/SELECT \* FROM inventory_moves WHERE id = \$1 AND transfer_id = \$2/, () => [{ id: 'm1', transfer_id: 'tf1', product_id: 'p1', quantity: '2', state: 'draft' }]],
      [/FROM products WHERE id = \$1/, () => [product]],
    ];
    const serial = fakeConn([...routes, [/SELECT \* FROM inventory_product_config/, () => [{ product_id: 'p1', tracking: 'serial' }]]]);
    await expect(build(serial).lots.splitMove(adminCtx, 'tf1', 'm1', { lots: [{ lot_name: 'SN1', quantity: 2 }] })).rejects.toThrow(/one item/);
    const lot = fakeConn([...routes, [/SELECT \* FROM inventory_product_config/, () => [{ product_id: 'p1', tracking: 'lot' }]]]);
    await expect(build(lot).lots.splitMove(adminCtx, 'tf1', 'm1', { lots: [{ lot_name: 'A', quantity: 3 }] })).rejects.toThrow(/more than the line/);
  });

  it('refuses to turn tracking off while lots still hold stock', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM products WHERE id = \$1/, () => [product]],
      [/SELECT \* FROM inventory_product_config WHERE product_id = \$1/, () => [{ product_id: 'p1', tracking: 'lot' }]],
      [/SELECT COALESCE\(sum\(q.quantity\), 0\) AS qty/, () => [{ qty: '12' }]],
    ]);
    await expect(build(conn).lots.updateTracking(adminCtx, 'p1', { tracking: 'none' })).rejects.toThrow(/still has 12/);
  });
});

describe('Transfers with lots', () => {
  const transfer = (type: string): Route => [/FROM inventory_transfers WHERE id = \$1/, () => [{ id: 'tf1', name: 'WH/OUT/1', state: 'in_progress', transfer_type: type, from_warehouse_id: 'wh1', to_warehouse_id: 'wh1', company_id: null, branch_id: null }]];
  const line = (lot: string | null, qty = '1'): Route => [/FROM inventory_moves m\s+JOIN products/, () => [
    { id: 'm1', product_id: 'p1', product_name: 'Phone', lot_id: lot, from_location_id: 'loc1', to_location_id: null, quantity: qty, unit_cost: '0', cost_price: '10' },
  ]];

  it('will not post a tracked product without its lot', async () => {
    const conn = fakeConn([...scopeQueries, transfer('delivery'), line(null), [/SELECT tracking FROM inventory_product_config/, () => [{ tracking: 'serial' }]]]);
    const s = build(conn);
    await expect(s.transfers.validate(adminCtx, 'tf1')).rejects.toThrow(/tracked by serial number/);
    expect(conn.calls.some((c) => /UPDATE inventory_transfers SET state = 'done'/.test(c.sql))).toBe(false);
    expect(s.valuation.notify).not.toHaveBeenCalled();
  });

  it('will not deliver a quarantined or expired lot', async () => {
    const held = fakeConn([...scopeQueries, transfer('delivery'), line('l1', '3'),
      [/SELECT tracking FROM inventory_product_config/, () => [{ tracking: 'lot' }]],
      [/SELECT name, quality_state, expiry_date FROM inventory_lots/, () => [{ name: 'B-42', quality_state: 'quarantined' }]]]);
    await expect(build(held).transfers.validate(adminCtx, 'tf1')).rejects.toThrow(/B-42 is quarantined/);
    const old = fakeConn([...scopeQueries, transfer('delivery'), line('l1', '3'),
      [/SELECT tracking FROM inventory_product_config/, () => [{ tracking: 'lot' }]],
      [/SELECT name, quality_state, expiry_date FROM inventory_lots/, () => [{ name: 'B-41', quality_state: 'available', expiry_date: '2020-01-01' }]]]);
    await expect(build(old).transfers.validate(adminCtx, 'tf1')).rejects.toThrow(/B-41 expired/);
  });

  it('will not receive a serial number that is already in stock', async () => {
    const conn = fakeConn([...scopeQueries, transfer('receipt'), line('s1'),
      [/SELECT tracking FROM inventory_product_config/, () => [{ tracking: 'serial' }]],
      [/SELECT name, quality_state, expiry_date FROM inventory_lots/, () => [{ name: 'SN-9', quality_state: 'available' }]],
      [/WHERE q.lot_id = \$1 AND loc.usage = 'internal'/, () => [{ qty: '1' }]]]);
    await expect(build(conn).transfers.validate(adminCtx, 'tf1')).rejects.toThrow(/SN-9 is already in stock/);
  });
});
