import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { PurchaseReturnsService } from './purchase-returns.service';
import {
  ALL_PURCHASE_PERMISSIONS, PURCHASE_RETURN_PERMISSIONS,
  PURCHASE_ADMIN_ONLY_PERMISSIONS, PURCHASE_EMPLOYEE_PERMISSIONS,
} from './purchasing.permissions';
import {
  PURCHASE_RETURN_STATE_LABELS, PURCHASE_RETURN_STATES,
  purchaseReturnActions, validateReturnInspection, type PurchaseReturnState,
} from './purchase-returns.rules';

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
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const VENDOR = {
  id: 'v1', name: 'Awash Mills', legal_name: 'Awash Mills PLC', tin: '0011223344',
  vat_number: '12345', is_vendor: true, is_active: true, phone: '+251911000000',
  email: 'vendor@example.com', company_id: 'c1',
};

const returnRow = (over: Record<string, unknown> = {}) => ({
  id: 'rt1', name: 'RET/2027/00001', state: 'draft',
  vendor_id: 'v1', order_id: null, reason_id: 'r1', reason_notes: 'Defective batch',
  approved_by: null, approved_at: null,
  inspected_by: null, inspected_at: null, inspection_notes: null,
  completed_at: null, completed_by: null, credit_note_id: null,
  cancelled_at: null, cancel_reason: null,
  company_id: 'c1', branch_id: null, created_by: 'u1', ...over,
});

const RETURN_LINE = {
  id: 'rl1', return_id: 'rt1', sequence: 10, product_id: 'p1',
  product_name: 'Flour 50kg', sku: 'FL50', name: 'Flour 50kg',
  quantity: '10', unit_price: '1700', received_qty: '0',
  restock_qty: '0', scrap_qty: '0',
  uom_id: null, uom_name: null, tax_code: 'VAT15',
};

const REASON = { id: 'r1', code: 'DEFECTIVE', name: 'Defective goods', requires_inspection: true, is_active: true };

function commonRoutes(ret = returnRow(), lines: Record<string, unknown>[] = [RETURN_LINE]): Route[] {
  return [
    ...scope,
    [/FROM contacts WHERE id = \$1/, () => [VENDOR]],
    [/INSERT INTO invoice_sequences/, () => [{ prefix: 'RET', n: 1 }]],
    [/INSERT INTO purchase_returns\b/, () => [{ id: 'rt1', name: 'RET/2027/00001' }]],
    [/SELECT r\.\*, c\.name AS vendor_name, rr\.name AS reason_name FROM purchase_returns r/, () => [{ ...ret, vendor_name: VENDOR.name, reason_name: REASON.name }]],
    [/SELECT product_id, quantity, received_qty, restock_qty FROM purchase_return_lines/, () => lines],
    [/SELECT l\.product_id, COALESCE\(p\.name, l\.name\) AS name, l\.quantity FROM purchase_return_lines l/, () => lines],
    [/SELECT r\.credit_note_id, b\.name FROM purchase_returns r/, () => [{ credit_note_id: 'cn1', name: 'BCRE/2027/00001' }]],
    [/SELECT t\.name FROM purchase_returns r JOIN inventory_transfers t/, () => [{ name: 'WH/RET/00001' }]],
    [/FROM purchase_return_lines l/, () => lines],
    [/SELECT id, received_qty FROM purchase_return_lines/, () => lines.map((l) => ({
      id: l.id, received_qty: l.received_qty ?? l.quantity,
    }))],
    [/FROM \(SELECT 1\) one/, () => [{
      vendor_name: VENDOR.name, vendor_phone: VENDOR.phone, vendor_email: VENDOR.email,
      vendor_tin: VENDOR.tin, vendor_vat_number: VENDOR.vat_number,
      reason_name: REASON.name, reason_code: REASON.code, requires_inspection: REASON.requires_inspection,
      approved_by_name: null, inspected_by_name: null, completed_by_name: null,
      credit_note_name: null, order_name: null,
    }]],
    [/FROM purchase_return_reasons rr/, () => [REASON]],
    [/count\(\*\)::int AS total FROM purchase_returns/, () => [{ total: 1 }]],
    [/DELETE FROM purchase_return_lines/, () => []],
    [/INSERT INTO purchase_return_lines/, () => []],
    [/UPDATE purchase_return_lines/, () => []],
    [/DELETE FROM purchase_returns/, () => []],
    [/UPDATE purchase_returns/, () => []],
    [/UPDATE purchase_return_lines SET received_qty = quantity/, () => []],
    [/UPDATE purchase_return_lines SET restock_qty/, () => []],
    [/SELECT id FROM purchase_orders WHERE id = \$1/, () => [{ id: 'po1' }]],
    [/INSERT INTO vendor_bills\b/, () => [{ id: 'cn1', name: 'VCN/2027/00001' }]],
    [/INSERT INTO vendor_bill_lines\b/, () => []],
  ];
}

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn(), list: jest.fn().mockResolvedValue([]) } as unknown as ActivityTimelineService;
  const hooks = { notify: jest.fn().mockResolvedValue(undefined) };
  return { service: new PurchaseReturnsService(db, timeline, hooks as never), timeline, db, hooks };
}

// ── Rules ────────────────────────────────────────────────────────────────────────

describe('Purchase returns — rules', () => {
  it('state labels cover all states', () => {
    for (const s of PURCHASE_RETURN_STATES) expect(PURCHASE_RETURN_STATE_LABELS[s]).toBeDefined();
  });

  it('draft actions include approve and cancel', () => {
    const can = () => true;
    const actions = purchaseReturnActions('draft', false, can);
    expect(actions).toContain('approve');
    expect(actions).toContain('cancel');
    expect(actions).toContain('delete');
    expect(actions).not.toContain('receive');
  });

  it('approved actions include receive and cancel', () => {
    const can = () => true;
    expect(purchaseReturnActions('approved', false, can)).toContain('receive');
    expect(purchaseReturnActions('approved', false, can)).toContain('cancel');
  });

  it('received + needsInspection offers inspect', () => {
    const can = () => true;
    const actions = purchaseReturnActions('received', true, can);
    expect(actions).toContain('inspect');
    expect(actions).not.toContain('complete');
  });

  it('received + no inspection offers complete', () => {
    const can = () => true;
    const actions = purchaseReturnActions('received', false, can);
    expect(actions).toContain('complete');
    expect(actions).not.toContain('inspect');
  });

  it('inspected offers complete', () => {
    expect(purchaseReturnActions('inspected', true, () => true)).toContain('complete');
  });

  it('cancelled offers set_draft', () => {
    expect(purchaseReturnActions('cancel', false, () => true)).toEqual(['set_draft']);
  });

  it('done has no actions', () => {
    expect(purchaseReturnActions('done', false, () => true)).toEqual([]);
  });
});

describe('Purchase returns — validateReturnInspection', () => {
  it('passes when restock + scrap = received', () => {
    const result = validateReturnInspection([
      { id: 'rl1', received_qty: 10, restock_qty: 7, scrap_qty: 3 },
    ]);
    expect(result).toEqual({ ok: true });
  });

  it('fails when restock + scrap < received', () => {
    const result = validateReturnInspection([
      { id: 'rl1', received_qty: 10, restock_qty: 5, scrap_qty: 3 },
    ]);
    expect(result.ok).toBe(false);
  });

  it('fails when restock + scrap > received', () => {
    const result = validateReturnInspection([
      { id: 'rl1', received_qty: 10, restock_qty: 8, scrap_qty: 5 },
    ]);
    expect(result.ok).toBe(false);
  });

  it('fails on negative quantities', () => {
    const result = validateReturnInspection([
      { id: 'rl1', received_qty: 10, restock_qty: -1, scrap_qty: 11 },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/cannot be negative/);
  });

  it('fails on empty lines', () => {
    expect(validateReturnInspection([]).ok).toBe(false);
  });

  it('handles rounding edge cases', () => {
    const result = validateReturnInspection([
      { id: 'rl1', received_qty: 0.3, restock_qty: 0.1, scrap_qty: 0.2 },
    ]);
    expect(result).toEqual({ ok: true });
  });
});

// ── Service ──────────────────────────────────────────────────────────────────────

describe('Purchase returns — service', () => {
  it('creates a draft return', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    const result = await service.create(admin, {
      vendor_id: 'v1',
      reason_id: 'r1',
      reason_notes: 'Defective batch',
      lines: [{ product_id: 'p1', name: 'Flour 50kg', quantity: 10, unit_price: 1700 }],
    });
    expect(result).toBeDefined();
    expect(result.state).toBe('draft');
  });

  it('approves a draft return', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    const result = await service.approve(admin, 'rt1');
    expect(result).toBeDefined();
    const updates = conn.calls.filter((c) => /UPDATE purchase_returns SET state = 'approved'/.test(c.sql));
    expect(updates.length).toBe(1);
  });

  it('throws when approving a non-draft return', async () => {
    const conn = fakeConn(commonRoutes(returnRow({ state: 'approved' })));
    const { service } = build(conn);
    await expect(service.approve(admin, 'rt1')).rejects.toThrow(/only drafts can be approved/);
  });

  it('receives an approved return', async () => {
    const conn = fakeConn(commonRoutes(returnRow({ state: 'approved' })));
    const { service, hooks } = build(conn);
    const result = await service.receive(admin, 'rt1');
    expect(result).toBeDefined();
    // Inventory makes the return transfer (goods out of stock) through the bridge.
    expect(hooks.notify).toHaveBeenCalledWith('purchase.return.send', expect.objectContaining({
      lines: [{ product_id: 'p1', name: 'Flour 50kg', quantity: 10 }],
    }));
    const lineUpdates = conn.calls.filter((c) => /UPDATE purchase_return_lines SET received_qty = quantity/.test(c.sql));
    expect(lineUpdates.length).toBe(1);
  });

  it('throws when receiving a non-approved return', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    await expect(service.receive(admin, 'rt1')).rejects.toThrow(/only approved returns can be sent to the vendor/);
  });

  it('inspects a received return', async () => {
    const receivedLines = [{ ...RETURN_LINE, received_qty: '10' }];
    const conn = fakeConn(commonRoutes(returnRow({ state: 'received' }), receivedLines));
    const { service } = build(conn);
    const result = await service.inspect(admin, 'rt1', {
      lines: [{ id: 'rl1', received_qty: 10, restock_qty: 7, scrap_qty: 3 }],
      inspection_notes: 'Mostly reusable',
    });
    expect(result).toBeDefined();
    const stateUpdates = conn.calls.filter((c) => /UPDATE purchase_returns SET state = 'inspected'/.test(c.sql));
    expect(stateUpdates.length).toBe(1);
  });

  it('throws when inspection totals mismatch', async () => {
    const receivedLines = [{ ...RETURN_LINE, received_qty: '10' }];
    const conn = fakeConn(commonRoutes(returnRow({ state: 'received' }), receivedLines));
    const { service } = build(conn);
    await expect(service.inspect(admin, 'rt1', {
      lines: [{ id: 'rl1', received_qty: 10, restock_qty: 5, scrap_qty: 3 }],
    })).rejects.toThrow(/must equal the quantity sent back/);
  });

  it('completes a received (non-inspection) return and has Invoicing draft the credit note for what was sent back', async () => {
    const receivedLines = [{ ...RETURN_LINE, quantity: '10', received_qty: '10' }];
    const conn = fakeConn(commonRoutes(returnRow({ state: 'received' }), receivedLines));
    const { service, hooks } = build(conn);
    const result = await service.complete(admin, 'rt1');
    expect(result).toBeDefined();
    expect(hooks.notify).toHaveBeenCalledWith('purchase.return.completed', expect.objectContaining({ lines: [{ product_id: 'p1', quantity: 10 }] }));
    // The note is made by the vendor-bills service (taxes, numbering), never written here.
    expect(conn.calls.filter((c) => /INSERT INTO vendor_bills\b/.test(c.sql))).toHaveLength(0);
  });

  it('will not complete before the return transfer is validated', async () => {
    const conn = fakeConn([
      [/FROM inventory_transfers WHERE id = \$1/, () => [{ name: 'WH/RET/00001', state: 'assigned' }]],
      ...commonRoutes(returnRow({ state: 'received', transfer_id: 't1' })),
    ]);
    const { service } = build(conn);
    await expect(service.complete(admin, 'rt1')).rejects.toThrow(/Validate return transfer WH\/RET\/00001/);
  });

  it('completes an inspected return using restock_qty for credit', async () => {
    const inspectedLines = [{ ...RETURN_LINE, quantity: '10', received_qty: '10', restock_qty: '7', scrap_qty: '3' }];
    const conn = fakeConn(commonRoutes(
      returnRow({ state: 'inspected' }),
      inspectedLines,
    ));
    const { service, hooks } = build(conn);
    const result = await service.complete(admin, 'rt1');
    expect(result).toBeDefined();
    // Only what the vendor accepted is credited.
    expect(hooks.notify).toHaveBeenCalledWith('purchase.return.completed', expect.objectContaining({ lines: [{ product_id: 'p1', quantity: 7 }] }));
  });

  it('throws completing when already has credit note', async () => {
    const conn = fakeConn(commonRoutes(returnRow({ state: 'received', credit_note_id: 'cn_old' })));
    const { service } = build(conn);
    await expect(service.complete(admin, 'rt1')).rejects.toThrow(/already has a credit note/);
  });

  it('throws completing a draft', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    await expect(service.complete(admin, 'rt1')).rejects.toThrow(/must be sent to the vendor before it is completed/);
  });

  it('cancels a draft return', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    await service.cancel(admin, 'rt1', { reason: 'Changed mind' });
    const updates = conn.calls.filter((c) => /UPDATE purchase_returns SET state = 'cancel'/.test(c.sql));
    expect(updates.length).toBe(1);
  });

  it('throws when cancelling a done return', async () => {
    const conn = fakeConn(commonRoutes(returnRow({ state: 'done' })));
    const { service } = build(conn);
    await expect(service.cancel(admin, 'rt1', {})).rejects.toThrow(/completed and cannot be cancelled/);
  });

  it('throws when cancelling an already cancelled return', async () => {
    const conn = fakeConn(commonRoutes(returnRow({ state: 'cancel' })));
    const { service } = build(conn);
    await expect(service.cancel(admin, 'rt1', {})).rejects.toThrow(/already cancelled/);
  });

  it('sets a cancelled return back to draft', async () => {
    const conn = fakeConn(commonRoutes(returnRow({ state: 'cancel' })));
    const { service } = build(conn);
    const result = await service.setDraft(admin, 'rt1');
    expect(result).toBeDefined();
    const updates = conn.calls.filter((c) => /UPDATE purchase_returns SET state = 'draft'/.test(c.sql));
    expect(updates.length).toBe(1);
  });

  it('throws setDraft on a non-cancelled return', async () => {
    const conn = fakeConn(commonRoutes(returnRow({ state: 'approved' })));
    const { service } = build(conn);
    await expect(service.setDraft(admin, 'rt1')).rejects.toThrow(/is not cancelled/);
  });

  it('deletes only draft returns', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    const result = await service.remove(admin, 'rt1');
    expect(result.deleted).toBe(true);
  });

  it('throws when deleting a non-draft return', async () => {
    const conn = fakeConn(commonRoutes(returnRow({ state: 'approved' })));
    const { service } = build(conn);
    await expect(service.remove(admin, 'rt1')).rejects.toThrow(/Only draft returns can be deleted/);
  });

  it('lists return reasons', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    const reasons = await service.listReasons(admin);
    expect(reasons).toEqual([REASON]);
  });
});

// ── Permissions ──────────────────────────────────────────────────────────────────

describe('Purchase returns — permissions', () => {
  it('all return permissions are in ALL_PURCHASE_PERMISSIONS', () => {
    for (const p of Object.values(PURCHASE_RETURN_PERMISSIONS)) {
      expect(ALL_PURCHASE_PERMISSIONS).toContain(p);
    }
  });

  it('delete is admin-only', () => {
    expect(PURCHASE_ADMIN_ONLY_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.delete);
  });

  it('buyer cannot approve or inspect returns', () => {
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(PURCHASE_RETURN_PERMISSIONS.approve);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(PURCHASE_RETURN_PERMISSIONS.inspect);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(PURCHASE_RETURN_PERMISSIONS.delete);
  });

  it('buyer can view, create, edit and export returns', () => {
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.view);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.create);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.edit);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(PURCHASE_RETURN_PERMISSIONS.export);
  });
});
