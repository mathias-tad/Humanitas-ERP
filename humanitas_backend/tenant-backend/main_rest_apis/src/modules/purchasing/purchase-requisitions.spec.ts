import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { ApprovalsService } from '../approvals/approvals.service';
import type { PurchaseOrdersService } from './purchasing.service';
import type { CatalogContext } from '../../common/records/record-context';
import { PurchaseRequisitionsService } from './purchase-requisitions.service';

/**
 * Purchase requisitions (featureslist §3): internal requests that go through the general-purpose
 * approval workflow before being converted into purchase orders.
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
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1', full_name: 'Test Admin' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
];

const admin: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'tester@example.test', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const draftReq = (over: Record<string, unknown> = {}) => ({
  id: 'r1', name: 'PR/2027/00001', state: 'draft',
  requester_id: 'u1', requester_name: 'Test Admin', department: 'Procurement',
  description: 'Fake supplies needed', priority: 'normal',
  required_date: '2027-02-01', amount_estimated: 15000, currency: 'ETB',
  approval_request_id: null, purchase_order_id: null,
  approved_by: null, approved_at: null, rejected_by: null, rejected_at: null,
  reject_reason: null, cancelled_at: null, cancel_reason: null,
  notes: null, company_id: 'c1', branch_id: null, created_at: '2027-01-01', ...over,
});

const toApproveReq = (over: Record<string, unknown> = {}) =>
  draftReq({ state: 'to_approve', approval_request_id: 'ar1', ...over });

const approvedReq = (over: Record<string, unknown> = {}) =>
  draftReq({ state: 'approved', approved_by: 'u1', approved_at: '2027-01-02', ...over });

const reqLine = (over: Record<string, unknown> = {}) => ({
  id: 'rl1', requisition_id: 'r1', sequence: 10,
  product_id: 'p1', product_name: 'Fake Widget', name: 'Fake Widget', sku: 'FW-001',
  quantity: 100, uom_id: 'u1', uom_name: 'Piece', estimated_price: 150,
  notes: null, ...over,
});

function commonRoutes(req = draftReq(), lines = [reqLine()]): Route[] {
  return [
    ...scope,
    [/SELECT \* FROM purchase_requisitions WHERE id = \$1/, () => [req]],
    [/FROM purchase_requisition_lines l\s+LEFT JOIN products p/, () => lines],
    [/FROM approval_requests WHERE id = \$1/, () => req.approval_request_id ? [{ id: 'ar1', status: 'pending', current_step_order: 1, total_steps: 2, workflow_type: 'purchase_requisition' }] : []],
    [/SELECT ab\.full_name AS approved_by_name/, () => [{ approved_by_name: null, rejected_by_name: null }]],
    [/INSERT INTO invoice_sequences/, () => [{ prefix: 'PR', n: 1 }]],
    [/INSERT INTO purchase_requisitions\b/, () => [{ id: 'r1', name: 'PR/2027/00001' }]],
    [/DELETE FROM purchase_requisition_lines/, () => []],
    [/INSERT INTO purchase_requisition_lines\b/, () => []],
    [/UPDATE purchase_requisition_lines/, () => []],
    [/UPDATE purchase_requisitions/, () => []],
    [/SELECT id FROM purchase_requisition_lines WHERE requisition_id/, () => lines.map((l) => ({ id: l.id }))],
    [/SELECT full_name FROM users WHERE id = \$1/, () => [{ full_name: 'Test Admin' }]],
  ];
}

function buildService(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn(), list: jest.fn() } as unknown as ActivityTimelineService;
  const approvals = {
    submitRequest: jest.fn().mockResolvedValue({ id: 'ar1', status: 'pending' }),
    decideRequest: jest.fn().mockResolvedValue({ id: 'ar1', status: 'approved' }),
  } as unknown as ApprovalsService;
  const purchaseOrders = {
    create: jest.fn().mockResolvedValue({ id: 'po1', name: 'P00001' }),
  } as unknown as PurchaseOrdersService;
  return { service: new PurchaseRequisitionsService(db, timeline, approvals, purchaseOrders), approvals, purchaseOrders, timeline };
}

const inserts = (conn: ReturnType<typeof fakeConn>, table: string) =>
  conn.calls.filter((c) => new RegExp(`INSERT INTO ${table}\\b`).test(c.sql));

describe('purchase requisitions', () => {
  describe('list', () => {
    it('returns paginated results', async () => {
      const conn = fakeConn([
        ...scope,
        [/count\(\*\)::int AS total/, () => [{ total: 2 }]],
        [/FROM purchase_requisitions r\s+/, () => [draftReq(), draftReq({ id: 'r2', name: 'PR/2027/00002' })]],
      ]);
      const { service } = buildService(conn);
      const result = await service.list(admin, {});
      expect(result.meta).toMatchObject({ page: 1, total: 2 });
      expect(result.data).toHaveLength(2);
      expect(result.data[0]).toHaveProperty('state_label', 'Draft');
    });

    it('applies state and requester_id filters', async () => {
      const conn = fakeConn([
        ...scope,
        [/count\(\*\)::int AS total/, () => [{ total: 1 }]],
        [/FROM purchase_requisitions r\s+/, () => [toApproveReq()]],
      ]);
      const { service } = buildService(conn);
      await service.list(admin, { state: 'to_approve', requester_id: 'u1' });
      const countCall = conn.calls.find((c) => /count\(\*\)::int/.test(c.sql));
      expect(countCall?.params[0]).toBe('to_approve');
      expect(countCall?.params[1]).toBe('u1');
    });

    it('applies search filter', async () => {
      const conn = fakeConn([
        ...scope,
        [/count\(\*\)::int AS total/, () => [{ total: 0 }]],
        [/FROM purchase_requisitions r\s+/, () => []],
      ]);
      const { service } = buildService(conn);
      await service.list(admin, { search: 'widget' });
      const countCall = conn.calls.find((c) => /count\(\*\)::int/.test(c.sql));
      expect(countCall?.params[2]).toBe('%widget%');
    });
  });

  describe('get', () => {
    it('returns detail with lines and approval status', async () => {
      const conn = fakeConn(commonRoutes(toApproveReq()));
      const { service } = buildService(conn);
      const result = await service.get(admin, 'r1');
      expect(result.id).toBe('r1');
      expect(result.lines).toBeDefined();
      expect(result.state_label).toBe('To Approve');
    });

    it('throws 404 when not found', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM purchase_requisitions WHERE id = \$1/, () => []],
      ]);
      const { service } = buildService(conn);
      await expect(service.get(admin, 'nonexistent')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('inserts a requisition with lines and generates a sequence number', async () => {
      const conn = fakeConn(commonRoutes());
      const { service } = buildService(conn);
      const result = await service.create(admin, {
        description: 'Fake office supplies',
        department: 'Procurement',
        priority: 'urgent',
        lines: [{ name: 'Fake Pen', quantity: 50, estimated_price: 10 }],
      });
      expect(result).toBeDefined();
      expect(inserts(conn, 'purchase_requisitions')).toHaveLength(1);
      expect(inserts(conn, 'purchase_requisition_lines')).toHaveLength(1);
      // Verify the sequence was used
      const seqInsert = inserts(conn, 'invoice_sequences');
      expect(seqInsert.length).toBeGreaterThan(0);
    });

    it('computes the estimated total from lines', async () => {
      const conn = fakeConn(commonRoutes());
      const { service } = buildService(conn);
      await service.create(admin, {
        lines: [
          { name: 'Item A', quantity: 10, estimated_price: 100 },
          { name: 'Item B', quantity: 5, estimated_price: 200 },
        ],
      });
      const reqInsert = inserts(conn, 'purchase_requisitions')[0];
      // The estimated total parameter: 10*100 + 5*200 = 2000
      expect(reqInsert.params).toContain(2000);
    });
  });

  describe('submit', () => {
    it('changes state to to_approve and calls ApprovalsService.submitRequest', async () => {
      const conn = fakeConn(commonRoutes());
      const { service, approvals } = buildService(conn);
      const result = await service.submit(admin, 'r1');
      expect(result).toBeDefined();
      expect(approvals.submitRequest).toHaveBeenCalledWith('t1', expect.objectContaining({
        workflow_type: 'purchase_requisition',
        entity_type: 'purchase_requisition',
        entity_id: 'r1',
      }));
      const stateUpdate = conn.calls.find((c) => /SET state = 'to_approve'/.test(c.sql));
      expect(stateUpdate).toBeDefined();
    });

    it('rejects submitting a non-draft requisition', async () => {
      const conn = fakeConn(commonRoutes(toApproveReq()));
      const { service } = buildService(conn);
      await expect(service.submit(admin, 'r1')).rejects.toThrow(BadRequestException);
    });

    it('rejects submitting without lines', async () => {
      const conn = fakeConn(commonRoutes(draftReq(), []));
      const { service } = buildService(conn);
      await expect(service.submit(admin, 'r1')).rejects.toThrow(/at least one line/i);
    });
  });

  describe('approve', () => {
    it('changes state to approved and calls ApprovalsService.decideRequest', async () => {
      const conn = fakeConn(commonRoutes(toApproveReq()));
      const { service, approvals } = buildService(conn);
      const result = await service.approve(admin, 'r1');
      expect(result).toBeDefined();
      expect(approvals.decideRequest).toHaveBeenCalledWith(
        't1', 'ar1',
        expect.objectContaining({ id: 'u1' }),
        expect.objectContaining({ action: 'approved' }),
      );
      const stateUpdate = conn.calls.find((c) => /SET state = 'approved'/.test(c.sql));
      expect(stateUpdate).toBeDefined();
    });

    it('rejects approving a non-to_approve requisition', async () => {
      const conn = fakeConn(commonRoutes(draftReq()));
      const { service } = buildService(conn);
      await expect(service.approve(admin, 'r1')).rejects.toThrow(/not waiting for approval/i);
    });
  });

  describe('reject', () => {
    it('changes state to rejected with reason', async () => {
      const conn = fakeConn(commonRoutes(toApproveReq()));
      const { service, approvals } = buildService(conn);
      const result = await service.reject(admin, 'r1', { reason: 'Budget exceeded' });
      expect(result).toBeDefined();
      expect(approvals.decideRequest).toHaveBeenCalledWith(
        't1', 'ar1',
        expect.objectContaining({ id: 'u1' }),
        expect.objectContaining({ action: 'rejected', comments: 'Budget exceeded' }),
      );
      const stateUpdate = conn.calls.find((c) => /SET state = 'rejected'/.test(c.sql));
      expect(stateUpdate).toBeDefined();
      expect(stateUpdate?.params).toContain('Budget exceeded');
    });

    it('rejects rejecting a non-to_approve requisition', async () => {
      const conn = fakeConn(commonRoutes(approvedReq()));
      const { service } = buildService(conn);
      await expect(service.reject(admin, 'r1', { reason: 'No budget' })).rejects.toThrow(/not waiting for approval/i);
    });
  });

  describe('cancel', () => {
    it('cancels with a reason', async () => {
      const conn = fakeConn(commonRoutes(toApproveReq()));
      const { service } = buildService(conn);
      const result = await service.cancel(admin, 'r1', { reason: 'No longer needed' });
      expect(result).toBeDefined();
      const stateUpdate = conn.calls.find((c) => /SET state = 'cancel'/.test(c.sql));
      expect(stateUpdate).toBeDefined();
    });

    it('rejects cancelling a done requisition', async () => {
      const conn = fakeConn(commonRoutes(draftReq({ state: 'done', purchase_order_id: 'po1' })));
      const { service } = buildService(conn);
      await expect(service.cancel(admin, 'r1', {})).rejects.toThrow(/already converted/i);
    });

    it('rejects cancelling an already cancelled requisition', async () => {
      const conn = fakeConn(commonRoutes(draftReq({ state: 'cancel' })));
      const { service } = buildService(conn);
      await expect(service.cancel(admin, 'r1', {})).rejects.toThrow(/already cancelled/i);
    });
  });

  describe('convertToOrder', () => {
    it('creates a PO from an approved requisition and sets state to done', async () => {
      const conn = fakeConn(commonRoutes(approvedReq()));
      const { service, purchaseOrders } = buildService(conn);
      const result = await service.convertToOrder(admin, 'r1', 'v1');
      expect(result).toBeDefined();
      expect(purchaseOrders.create).toHaveBeenCalledWith(admin, expect.objectContaining({
        vendor_id: 'v1',
        origin: 'PR/2027/00001',
        company_id: 'c1',
      }));
      const stateUpdate = conn.calls.find((c) => /SET state = 'done', purchase_order_id/.test(c.sql));
      expect(stateUpdate).toBeDefined();
    });

    it('rejects converting a non-approved requisition', async () => {
      const conn = fakeConn(commonRoutes(toApproveReq()));
      const { service } = buildService(conn);
      await expect(service.convertToOrder(admin, 'r1', 'v1')).rejects.toThrow(/must be approved/i);
    });

    it('rejects converting a requisition that already has a PO', async () => {
      const conn = fakeConn(commonRoutes(approvedReq({ purchase_order_id: 'po-old' })));
      const { service } = buildService(conn);
      await expect(service.convertToOrder(admin, 'r1', 'v1')).rejects.toThrow(/already been converted/i);
    });
  });

  describe('remove', () => {
    it('deletes a draft requisition', async () => {
      const conn = fakeConn(commonRoutes());
      const { service } = buildService(conn);
      const result = await service.remove(admin, 'r1');
      expect(result).toEqual({ id: 'r1', deleted: true });
    });

    it('rejects deleting a non-draft requisition', async () => {
      const conn = fakeConn(commonRoutes(toApproveReq()));
      const { service } = buildService(conn);
      await expect(service.remove(admin, 'r1')).rejects.toThrow(BadRequestException);
    });
  });
});
