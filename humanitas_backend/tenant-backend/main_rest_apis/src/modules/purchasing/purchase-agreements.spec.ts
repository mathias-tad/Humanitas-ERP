import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { PurchaseAgreementsService } from './purchase-agreements.service';
import { PurchaseOrdersService } from './purchasing.service';
import {
  ALL_PURCHASE_PERMISSIONS, AGREEMENT_PERMISSIONS, PURCHASE_EMPLOYEE_PERMISSIONS,
} from './purchasing.permissions';
import {
  AGREEMENT_STATE_LABELS, AGREEMENT_TYPE_LABELS, AGREEMENT_STATES, AGREEMENT_TYPES,
  agreementActions, type AgreementState,
} from './purchase-agreements.rules';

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
const buyer = (perms = PURCHASE_EMPLOYEE_PERMISSIONS): CatalogContext =>
  ({ ...admin, user: { ...admin.user, sub: 'u2', role: 'employee', permissions: perms } }) as CatalogContext;

const VENDOR = {
  id: 'v1', name: 'Awash Mills', legal_name: 'Awash Mills PLC', tin: '0011223344',
  vat_number: '12345', is_vendor: true, is_active: true, phone: '+251911000000',
  email: 'vendor@example.com', city: 'Addis Ababa', region: 'AA', company_id: 'c1',
};

const agreementRow = (over: Record<string, unknown> = {}) => ({
  id: 'ag1', name: 'PA/2027/00001', agreement_type: 'blanket', state: 'draft',
  vendor_id: 'v1', buyer_id: 'u1', start_date: '2027-01-01', end_date: '2027-12-31',
  amount_limit: '100000', amount_ordered: '0', currency: 'ETB',
  notes: null, terms: null, confirmed_at: null, confirmed_by: null,
  cancelled_at: null, cancel_reason: null, closed_at: null,
  company_id: 'c1', branch_id: null, created_by: 'u1', ...over,
});

const AGREEMENT_LINE = {
  id: 'al1', agreement_id: 'ag1', sequence: 10, product_id: 'p1',
  product_name: 'Flour 50kg', sku: 'FL50', name: 'Flour 50kg',
  quantity: '100', unit_price: '1700', quantity_ordered: '0',
  uom_id: null, uom_name: null, tax_code: 'VAT15',
};

function commonRoutes(agreement = agreementRow(), lines: Record<string, unknown>[] = [AGREEMENT_LINE]): Route[] {
  return [
    ...scope,
    [/FROM contacts WHERE id = \$1/, () => [VENDOR]],
    [/INSERT INTO invoice_sequences/, () => [{ prefix: 'PA', n: 1 }]],
    [/INSERT INTO purchase_agreements\b/, () => [{ id: 'ag1', name: 'PA/2027/00001' }]],
    [/SELECT \* FROM purchase_agreements WHERE id = \$1/, () => [agreement]],
    [/FROM purchase_agreement_lines l/, () => lines],
    [/SELECT id FROM purchase_agreement_lines WHERE agreement_id/, () => lines],
    [/FROM \(SELECT 1\) one/, () => [{
      buyer_name: 'Admin', vendor_name: VENDOR.name, vendor_phone: VENDOR.phone,
      vendor_email: VENDOR.email, vendor_city: VENDOR.city, vendor_region: VENDOR.region,
      vendor_tin: VENDOR.tin, vendor_vat_number: VENDOR.vat_number, confirmed_by_name: null,
    }]],
    [/FROM purchase_orders WHERE agreement_id/, () => [{ order_count: 0, orders_total: 0 }]],
    [/count\(\*\)::int AS total FROM purchase_agreements/, () => [{ total: 1 }]],
    [/DELETE FROM purchase_agreement_lines/, () => []],
    [/INSERT INTO purchase_agreement_lines/, () => []],
    [/UPDATE purchase_agreement_lines/, () => []],
    [/DELETE FROM purchase_agreements/, () => []],
    [/UPDATE purchase_agreements/, () => []],
  ];
}

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn(), list: jest.fn().mockResolvedValue([]) } as unknown as ActivityTimelineService;
  const purchaseOrders = {
    create: jest.fn().mockResolvedValue({ id: 'po1', name: 'P00001' }),
  } as unknown as PurchaseOrdersService;
  return { service: new PurchaseAgreementsService(db, timeline, purchaseOrders), timeline, db };
}

describe('Purchase agreements — rules', () => {
  it('state labels cover all states', () => {
    for (const s of AGREEMENT_STATES) expect(AGREEMENT_STATE_LABELS[s]).toBeDefined();
  });

  it('type labels cover all types', () => {
    for (const t of AGREEMENT_TYPES) expect(AGREEMENT_TYPE_LABELS[t]).toBeDefined();
  });

  it('agreementActions() returns confirm and cancel for draft', () => {
    const can = () => true;
    const actions = agreementActions('draft', can);
    expect(actions).toContain('confirm');
    expect(actions).toContain('cancel');
    expect(actions).toContain('delete');
    expect(actions).not.toContain('new_order');
  });

  it('agreementActions() returns new_order and close for confirmed', () => {
    const can = () => true;
    const actions = agreementActions('confirmed', can);
    expect(actions).toContain('new_order');
    expect(actions).toContain('close');
    expect(actions).toContain('cancel');
    expect(actions).not.toContain('confirm');
  });

  it('agreementActions() returns set_draft for cancelled', () => {
    const can = () => true;
    expect(agreementActions('cancel', can)).toEqual(['set_draft']);
  });

  it('agreementActions() returns empty for closed', () => {
    expect(agreementActions('closed' as AgreementState, () => true)).toEqual([]);
  });

  it('buyer without confirm cannot confirm a draft', () => {
    const buyerPerms = new Set(PURCHASE_EMPLOYEE_PERMISSIONS);
    const can = (p: string) => buyerPerms.has(p);
    const actions = agreementActions('draft', can);
    expect(actions).not.toContain('confirm');
    expect(actions).not.toContain('cancel');
    expect(actions).not.toContain('delete');
  });
});

describe('Purchase agreements — service', () => {
  it('creates a draft agreement with lines', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    const result = await service.create(admin, {
      agreement_type: 'blanket',
      vendor_id: 'v1',
      lines: [{ product_id: 'p1', name: 'Flour 50kg', quantity: 100, unit_price: 1700 }],
    });
    expect(result).toBeDefined();
    expect(result.state).toBe('draft');
    const inserts = conn.calls.filter((c) => /INSERT INTO purchase_agreements\b/.test(c.sql));
    expect(inserts.length).toBeGreaterThan(0);
  });

  it('confirms a draft agreement', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    const result = await service.confirm(admin, 'ag1');
    expect(result).toBeDefined();
    const updates = conn.calls.filter((c) => /UPDATE purchase_agreements SET state = 'confirmed'/.test(c.sql));
    expect(updates.length).toBe(1);
  });

  it('throws when confirming a non-draft agreement', async () => {
    const conn = fakeConn(commonRoutes(agreementRow({ state: 'confirmed' })));
    const { service } = build(conn);
    await expect(service.confirm(admin, 'ag1')).rejects.toThrow(/only drafts can be confirmed/);
  });

  it('throws when confirming without a vendor', async () => {
    const conn = fakeConn(commonRoutes(agreementRow({ vendor_id: null })));
    const { service } = build(conn);
    await expect(service.confirm(admin, 'ag1')).rejects.toThrow(/Set a vendor/);
  });

  it('throws when confirming without lines', async () => {
    const conn = fakeConn(commonRoutes(agreementRow(), []));
    const { service } = build(conn);
    await expect(service.confirm(admin, 'ag1')).rejects.toThrow(/Add at least one line/);
  });

  it('cancels an agreement with a reason', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    await service.cancel(admin, 'ag1', { reason: 'No budget' });
    const updates = conn.calls.filter((c) => /UPDATE purchase_agreements SET state = 'cancel'/.test(c.sql));
    expect(updates.length).toBe(1);
  });

  it('throws when cancelling a closed agreement', async () => {
    const conn = fakeConn(commonRoutes(agreementRow({ state: 'closed' })));
    const { service } = build(conn);
    await expect(service.cancel(admin, 'ag1', {})).rejects.toThrow(/closed.*cannot be cancelled/);
  });

  it('deletes only draft agreements', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    const result = await service.remove(admin, 'ag1');
    expect(result.deleted).toBe(true);
  });

  it('throws when deleting a confirmed agreement', async () => {
    const conn = fakeConn(commonRoutes(agreementRow({ state: 'confirmed' })));
    const { service } = build(conn);
    await expect(service.remove(admin, 'ag1')).rejects.toThrow(/Only draft agreements can be deleted/);
  });

  it('creates an order from a confirmed agreement', async () => {
    const confirmed = agreementRow({ state: 'confirmed' });
    const routes: Route[] = [
      ...commonRoutes(confirmed),
      [/SELECT l\.\*, p\.name AS product_name FROM purchase_agreement_lines/, () => [AGREEMENT_LINE]],
      [/UPDATE purchase_orders SET agreement_id/, () => []],
      [/UPDATE purchase_agreement_lines SET quantity_ordered/, () => []],
      [/sum\(amount_total\).*FROM purchase_orders WHERE agreement_id/, () => [{ total: 170000 }]],
    ];
    const conn = fakeConn(routes);
    const { service } = build(conn);
    const result = await service.createOrder(admin, 'ag1', {});
    expect(result).toBeDefined();
  });

  it('throws creating order from non-confirmed agreement', async () => {
    const conn = fakeConn(commonRoutes());
    const { service } = build(conn);
    await expect(service.createOrder(admin, 'ag1', {})).rejects.toThrow(/must be confirmed/);
  });
});

describe('Purchase agreements — permissions', () => {
  it('all agreement permissions are in ALL_PURCHASE_PERMISSIONS', () => {
    for (const p of Object.values(AGREEMENT_PERMISSIONS)) {
      expect(ALL_PURCHASE_PERMISSIONS).toContain(p);
    }
  });

  it('buyer cannot confirm or delete agreements', () => {
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(AGREEMENT_PERMISSIONS.confirm);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(AGREEMENT_PERMISSIONS.cancel);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain(AGREEMENT_PERMISSIONS.delete);
  });

  it('buyer can view and export agreements', () => {
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(AGREEMENT_PERMISSIONS.view);
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).toContain(AGREEMENT_PERMISSIONS.export);
  });
});
