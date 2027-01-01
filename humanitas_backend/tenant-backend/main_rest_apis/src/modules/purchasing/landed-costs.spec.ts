import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { ValuationClient } from '../inventory/valuation-client';
import type { CatalogContext } from '../../common/records/record-context';
import { LandedCostsService } from './landed-costs.service';

/**
 * Landed costs (featureslist §3): allocating freight, insurance and customs duties across receipt
 * lines to adjust product valuations.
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

const scope: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
];

const admin: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'tester@example.test', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const draftLc = (over: Record<string, unknown> = {}) => ({
  id: 'lc1', name: null, state: 'draft', vendor_bill_id: null,
  date: '2027-01-01', allocation_method: 'by_value', amount_total: 5000,
  notes: null, company_id: 'c1', branch_id: null,
  posted_at: null, cancelled_at: null, created_at: '2027-01-01', ...over,
});

const postedLc = (over: Record<string, unknown> = {}) =>
  draftLc({ state: 'posted', name: 'LC/2027/00001', posted_at: '2027-01-01T12:00:00Z', ...over });

const costLine = (over: Record<string, unknown> = {}) => ({
  id: 'cl1', landed_cost_id: 'lc1', sequence: 10, name: 'Ocean freight',
  cost_type: 'freight', amount: 5000, vendor_bill_line_id: null, ...over,
});

const receiptRow = (over: Record<string, unknown> = {}) => ({
  id: 'r1', transfer_id: 't1', transfer_name: 'WH/IN/00001', transfer_state: 'done', ...over,
});

const moveRow = (over: Record<string, unknown> = {}) => ({
  id: 'm1', product_id: 'p1', quantity: 100, unit_cost: 50,
  company_id: 'c1', branch_id: null, ...over,
});

function commonRoutes(lc = draftLc(), lines = [costLine()], receipts = [receiptRow()]): Route[] {
  return [
    ...scope,
    [/SELECT \* FROM inventory_landed_costs WHERE id = \$1/, () => [lc]],
    [/FROM inventory_landed_cost_lines WHERE landed_cost_id/, () => lines],
    [/FROM inventory_landed_cost_receipts r\s+LEFT JOIN inventory_transfers/, () => receipts],
    [/FROM inventory_landed_cost_adjustments/, () => []],
    [/INSERT INTO inventory_landed_costs\b/, () => [{ id: 'lc1' }]],
    [/DELETE FROM inventory_landed_cost_lines/, () => []],
    [/INSERT INTO inventory_landed_cost_lines\b/, () => []],
    [/DELETE FROM inventory_landed_cost_receipts/, () => []],
    [/INSERT INTO inventory_landed_cost_receipts\b/, () => []],
    [/UPDATE inventory_landed_costs SET amount_total/, () => []],
    [/INSERT INTO invoice_sequences/, () => [{ prefix: 'LC', n: 1 }]],
    [/UPDATE inventory_landed_costs SET name/, () => []],
    [/INSERT INTO inventory_landed_cost_adjustments/, () => []],
    [/SELECT transfer_id FROM inventory_landed_cost_receipts/, () => [{ transfer_id: 't1' }]],
    [/FROM inventory_moves m\s+JOIN inventory_transfers/, () => [moveRow()]],
  ];
}

function buildService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  const valuation = { notify: jest.fn().mockResolvedValue(true) } as unknown as ValuationClient;
  return { service: new LandedCostsService(db, timeline, valuation), valuation, timeline };
}

const inserts = (conn: ReturnType<typeof fakeConn>, table: string) =>
  conn.calls.filter((c) => new RegExp(`INSERT INTO ${table}\\b`).test(c.sql));

describe('landed costs', () => {
  describe('list', () => {
    it('returns paginated results', async () => {
      const conn = fakeConn([
        ...scope,
        [/count\(\*\)::int AS total/, () => [{ total: 2 }]],
        [/FROM inventory_landed_costs lc/, () => [draftLc(), draftLc({ id: 'lc2' })]],
      ]);
      const { service } = buildService(conn);
      const result = await service.list(admin, {});
      expect(result.meta).toMatchObject({ page: 1, total: 2 });
      expect(result.data).toHaveLength(2);
    });

    it('applies a search filter', async () => {
      const conn = fakeConn([
        ...scope,
        [/count\(\*\)::int AS total/, () => [{ total: 0 }]],
        [/FROM inventory_landed_costs lc/, () => []],
      ]);
      const { service } = buildService(conn);
      await service.list(admin, { search: 'ocean' });
      const countCall = conn.calls.find((c) => /count\(\*\)::int/.test(c.sql));
      expect(countCall?.params[1]).toBe('%ocean%');
    });

    it('applies a state filter', async () => {
      const conn = fakeConn([
        ...scope,
        [/count\(\*\)::int AS total/, () => [{ total: 1 }]],
        [/FROM inventory_landed_costs lc/, () => [postedLc()]],
      ]);
      const { service } = buildService(conn);
      await service.list(admin, { state: 'posted' });
      const countCall = conn.calls.find((c) => /count\(\*\)::int/.test(c.sql));
      expect(countCall?.params[0]).toBe('posted');
    });
  });

  describe('get', () => {
    it('returns detail with lines, receipts and adjustments', async () => {
      const conn = fakeConn(commonRoutes(postedLc()));
      const { service } = buildService(conn);
      const result = await service.get(admin, 'lc1') as Record<string, unknown>;
      expect(result.id).toBe('lc1');
      expect(result.lines).toBeDefined();
      expect(result.receipts).toBeDefined();
    });

    it('throws 404 when not found', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM inventory_landed_costs WHERE id = \$1/, () => []],
      ]);
      const { service } = buildService(conn);
      await expect(service.get(admin, 'nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('inserts a landed cost with lines and receipts', async () => {
      const conn = fakeConn(commonRoutes());
      const { service } = buildService(conn);
      const result = await service.create(admin, {
        date: '2027-01-01',
        allocation_method: 'by_value',
        lines: [{ name: 'Freight', cost_type: 'freight', amount: 5000 }],
        receipt_ids: ['t1'],
      });
      expect(result).toBeDefined();
      expect(inserts(conn, 'inventory_landed_costs')).toHaveLength(1);
      expect(inserts(conn, 'inventory_landed_cost_lines')).toHaveLength(1);
      expect(inserts(conn, 'inventory_landed_cost_receipts')).toHaveLength(1);
    });

    it('refreshes the total after writing lines', async () => {
      const conn = fakeConn(commonRoutes());
      const { service } = buildService(conn);
      await service.create(admin, {
        lines: [{ name: 'Customs', cost_type: 'customs_duty', amount: 3000 }],
      });
      const totalUpdate = conn.calls.find((c) => /UPDATE inventory_landed_costs SET amount_total/.test(c.sql));
      expect(totalUpdate).toBeDefined();
    });
  });

  describe('post', () => {
    it('allocates costs by value across receipt moves and notifies the valuation engine', async () => {
      const conn = fakeConn(commonRoutes());
      const { service, valuation } = buildService(conn);
      const result = await service.post(admin, 'lc1');
      expect(result).toBeDefined();
      // Adjustments inserted
      expect(inserts(conn, 'inventory_landed_cost_adjustments').length).toBeGreaterThan(0);
      // State updated to posted
      const stateUpdate = conn.calls.find((c) => /SET name = \$2, state = 'posted'/.test(c.sql));
      expect(stateUpdate).toBeDefined();
      // Valuation notified
      expect(valuation.notify).toHaveBeenCalledWith('t1', expect.arrayContaining([
        expect.objectContaining({ product_id: 'p1' }),
      ]));
    });

    it('rejects posting a non-draft landed cost', async () => {
      const conn = fakeConn(commonRoutes(postedLc()));
      const { service } = buildService(conn);
      await expect(service.post(admin, 'lc1')).rejects.toThrow(BadRequestException);
    });

    it('rejects posting without cost lines', async () => {
      const conn = fakeConn(commonRoutes(draftLc(), []));
      const { service } = buildService(conn);
      await expect(service.post(admin, 'lc1')).rejects.toThrow(/at least one cost line/i);
    });

    it('rejects posting without receipts', async () => {
      const routes: Route[] = [
        ...scope,
        [/SELECT \* FROM inventory_landed_costs WHERE id = \$1/, () => [draftLc()]],
        [/FROM inventory_landed_cost_lines WHERE landed_cost_id/, () => [costLine()]],
        [/SELECT transfer_id FROM inventory_landed_cost_receipts/, () => []],
      ];
      const conn = fakeConn(routes);
      const { service } = buildService(conn);
      await expect(service.post(admin, 'lc1')).rejects.toThrow(/at least one receipt/i);
    });
  });

  describe('cancel', () => {
    it('sets state to cancelled on a posted landed cost', async () => {
      const conn = fakeConn(commonRoutes(postedLc()));
      const { service } = buildService(conn);
      const result = await service.cancel(admin, 'lc1', { reason: 'Wrong receipts selected' });
      expect(result).toBeDefined();
      const cancelUpdate = conn.calls.find((c) => /SET state = 'cancelled'/.test(c.sql));
      expect(cancelUpdate).toBeDefined();
    });

    it('rejects cancelling an already cancelled landed cost', async () => {
      const conn = fakeConn(commonRoutes(draftLc({ state: 'cancelled' })));
      const { service } = buildService(conn);
      await expect(service.cancel(admin, 'lc1', {})).rejects.toThrow(/already cancelled/i);
    });

    it('rejects cancelling a draft (should be deleted instead)', async () => {
      const conn = fakeConn(commonRoutes());
      const { service } = buildService(conn);
      await expect(service.cancel(admin, 'lc1', {})).rejects.toThrow(/delete/i);
    });
  });

  describe('remove', () => {
    it('deletes a draft landed cost', async () => {
      const conn = fakeConn(commonRoutes());
      const { service } = buildService(conn);
      const result = await service.remove(admin, 'lc1');
      expect(result).toEqual({ id: 'lc1', deleted: true });
      const del = conn.calls.find((c) => /DELETE FROM inventory_landed_costs/.test(c.sql));
      expect(del).toBeDefined();
    });

    it('rejects deleting a posted landed cost', async () => {
      const conn = fakeConn(commonRoutes(postedLc()));
      const { service } = buildService(conn);
      await expect(service.remove(admin, 'lc1')).rejects.toThrow(/cancel it first/i);
    });
  });
});
