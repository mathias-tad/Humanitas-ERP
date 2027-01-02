import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { TransfersService } from '../inventory/transfers.service';
import { PurchaseOrdersService } from './purchasing.service';
import { VendorPricesService } from './vendor-prices.service';
import { PurchaseStockService } from '../purchase-stock/purchase-stock.service';
import { registerPurchaseStockHooks } from '../purchase-stock/purchase-stock.hooks';
import {
  ALL_PURCHASE_PERMISSIONS, PURCHASE_ADMIN_ONLY_PERMISSIONS, PURCHASE_EMPLOYEE_PERMISSIONS, PURCHASE_MANAGER_PERMISSIONS,
} from './purchasing.permissions';
import {
  addDays, allocateReceived, defaultPurchaseTax, groupNeedsByVendor, lineAmounts, linesProblem, needsApproval, orderTotals, pickVendorPrice,
  purchaseActions, receiptStatus, remainingReceipts, type VendorPrice,
} from './purchasing.rules';

/**
 * Purchasing (featureslist §3): rules, requests and orders, approval, vendor prices, requests from
 * replenishment, and the Purchasing <-> Inventory bridge (receipts).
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
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;
const buyer = (perms = PURCHASE_EMPLOYEE_PERMISSIONS): CatalogContext =>
  ({ ...admin, user: { ...admin.user, sub: 'u2', role: 'employee', permissions: perms } }) as CatalogContext;

const VENDOR = { id: 'v1', name: 'Awash Mills', legal_name: 'Awash Mills PLC', tin: '0011223344', vat_number: '12345', is_vendor: true, is_active: true,
  payment_terms_days: 30, company_id: 'c1' };
const FLOUR = { id: 'p1', name: 'Flour 50kg', product_type: 'goods', has_variants: false, is_active: true, can_be_purchased: true, company_id: 'c1',
  cost_price: '1800', uom_id: 'u-bag' };
const SERVICE = { id: 'p2', name: 'Transport', product_type: 'service', has_variants: false, is_active: true, company_id: 'c1', cost_price: '0', uom_id: null };
const PRICE = { id: 'vp1', product_id: 'p1', vendor_id: 'v1', sequence: 10, min_quantity: '10', price: '1700', lead_days: 5,
  vendor_product_code: 'AW-F50', vendor_product_name: 'Awash flour 50kg', valid_from: null, valid_to: null, company_id: 'c1' };

const orderRow = (over: Record<string, unknown> = {}) => ({
  id: 'o1', name: 'P00001', state: 'draft', vendor_id: 'v1', vendor_name: 'Awash Mills PLC', vendor_vat_number: '12345', currency: 'ETB',
  amount_untaxed: '17000', amount_tax: '2550', amount_total: '19550', company_id: 'c1', branch_id: null, buyer_id: 'u1', created_by: 'u1',
  warehouse_id: null, date_planned: '2026-12-16', confirmed_at: null, ...over,
});
const LINE = { id: 'l1', order_id: 'o1', display_type: null, product_id: 'p1', name: 'Awash flour 50kg', quantity: '10', unit_price: '1700',
  price_source: 'vendor', discount_percent: '0', tax_code: 'VAT15', pre_tax_value: '17000', tax_amount: '2550', total: '19550', qty_received: '0' };

function common(order = orderRow(), lines: Record<string, unknown>[] = [LINE], settings: Record<string, unknown> = { approval_amount: null, default_lead_days: 7 }): Route[] {
  return [
    ...scope,
    [/FROM contacts WHERE id = \$1/, () => [VENDOR]],
    [/SELECT \* FROM products WHERE id = ANY/, () => [FLOUR, SERVICE]],
    [/FROM product_vendor_prices vp JOIN contacts c/, () => [PRICE]],
    [/INSERT INTO purchase_sequences/, () => [{ prefix: 'P', n: 1 }]],
    [/INSERT INTO purchase_orders/, () => [{ id: 'o1', name: 'P00001' }]],
    [/SELECT \* FROM purchase_orders WHERE id = \$1/, () => [order]],
    [/SELECT \* FROM purchase_order_lines WHERE order_id/, () => lines],
    [/FROM purchase_order_lines l\s+LEFT JOIN products p ON p.id = l.product_id\s+LEFT JOIN uoms/, () => lines],
    [/FROM purchase_settings WHERE company_id = \$1/, () => [settings]],
    [/SELECT id, product_type FROM products WHERE id = ANY/, () => [{ id: 'p1', product_type: 'goods' }]],
  ];
}

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  const hooks = new ModuleHooksService();
  return { service: new PurchaseOrdersService(db, timeline, hooks), hooks, timeline, db };
}

const inserts = (conn: ReturnType<typeof fakeConn>, table: string) =>
  conn.calls.filter((c) => new RegExp(`INSERT INTO ${table}\\b`).test(c.sql)).map((c) => c.params);

describe('Purchasing rules', () => {
  it('charges VAT from a VAT-registered vendor and turnover tax otherwise', () => {
    expect(defaultPurchaseTax('12345', 'goods')).toBe('VAT15');
    expect(defaultPurchaseTax(null, 'goods')).toBe('TOT2');
    expect(defaultPurchaseTax('', 'service')).toBe('TOT10');
    expect(lineAmounts(10, 1700, 0, 'VAT15')).toEqual({ pre_tax_value: 17000, tax_amount: 2550, total: 19550 });
    expect(lineAmounts(3, 100, 10, 'TOT2')).toEqual({ pre_tax_value: 270, tax_amount: 5.4, total: 275.4 });
    expect(orderTotals([{ pre_tax_value: 100, tax_amount: 15 }, { display_type: 'section', pre_tax_value: 999, tax_amount: 9 }, { pre_tax_value: 50.5, tax_amount: 0 }]))
      .toEqual({ amount_untaxed: 150.5, amount_tax: 15, amount_total: 165.5 });
  });

  it('picks the vendor price by validity, minimum quantity and sequence', () => {
    const rows = [
      { ...PRICE, id: 'a', min_quantity: 0, price: 1800, sequence: 10 },
      { ...PRICE, id: 'b', min_quantity: 10, price: 1700, sequence: 10 },
      { ...PRICE, id: 'c', min_quantity: 0, price: 1500, sequence: 10, valid_to: '2026-01-01' },
      { ...PRICE, id: 'd', vendor_id: 'v2', min_quantity: 0, price: 1650, sequence: 5 },
    ] as unknown as VendorPrice[];
    expect(pickVendorPrice(rows, 'v1', 'p1', 12, '2026-12-11')!.id).toBe('b');
    expect(pickVendorPrice(rows, 'v1', 'p1', 5, '2026-12-11')!.id).toBe('a');
    expect(pickVendorPrice(rows, 'v3', 'p1', 5, '2026-12-11')).toBeNull();
    const grouped = groupNeedsByVendor([{ product_id: 'p1', quantity: 20 }, { product_id: 'p9', quantity: 3 }, { product_id: 'p1', quantity: 5 }], rows, '2026-12-11');
    expect(grouped).toEqual({ groups: [{ vendor_id: 'v2', warehouse_id: null, lines: [{ product_id: 'p1', quantity: 25 }] }], withoutVendor: ['p9'] });
    expect(addDays('2026-12-30', 5)).toBe('2027-01-04');
  });

  it('follows approval, receipts and the buttons an order offers', () => {
    expect(needsApproval(50000, 50000)).toBe(true);
    expect(needsApproval(49999, 50000)).toBe(false);
    expect(needsApproval(1e9, null)).toBe(false);
    expect(receiptStatus([{ quantity: 10, qty_received: 0 }, { product_type: 'service', quantity: 1, qty_received: 0 }])).toBe('nothing');
    expect(receiptStatus([{ quantity: 10, qty_received: 4 }])).toBe('partial');
    expect(receiptStatus([{ quantity: 10, qty_received: 12 }])).toBe('full');
    const all = () => true;
    const noApprove = (p: string) => p !== 'approve_purchase_orders';
    expect(purchaseActions('draft', all)).toEqual(['send', 'confirm', 'cancel']);
    expect(purchaseActions('sent', noApprove, { needsApproval: true })).toEqual(['send', 'request_approval', 'cancel']);
    expect(purchaseActions('to_approve', all)).toEqual(['approve', 'cancel']);
    expect(purchaseActions('purchase', all)).toEqual(['lock', 'cancel']);
    expect(purchaseActions('cancel', all)).toEqual(['draft']);
    expect(allocateReceived([{ id: 'a', product_id: 'p1', quantity: 5 }, { id: 'b', product_id: 'p1', quantity: 5 }], { p1: 7 })).toEqual({ a: 5, b: 2 });
    expect(remainingReceipts([
      { product_id: 'p1', quantity: 10, qty_received: 4, unit_cost: 1700 },
      { product_id: 'p1', quantity: 2, qty_received: 0, unit_cost: 1600 },
      { product_id: 'p2', quantity: 1, qty_received: 0, product_type: 'service' },
    ])).toEqual([{ product_id: 'p1', quantity: 8, unit_cost: 1675 }]);
    expect(linesProblem([{ product_id: null, quantity: 1 }])).toMatch(/choose a product/);
    expect(linesProblem([{ display_type: 'note', name: ' ' }])).toMatch(/needs a text/);
  });

  it('gives buyers their own orders and keeps deleting and settings for administrators', () => {
    expect(PURCHASE_MANAGER_PERMISSIONS).toContain('approve_purchase_orders');
    expect(PURCHASE_MANAGER_PERMISSIONS).not.toContain('delete_purchase_orders');
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain('approve_purchase_orders');
    expect(PURCHASE_EMPLOYEE_PERMISSIONS).not.toContain('view_all_purchase_orders');
    expect(PURCHASE_ADMIN_ONLY_PERMISSIONS.every((p) => ALL_PURCHASE_PERMISSIONS.includes(p))).toBe(true);
  });
});

describe('requests for quotation and purchase orders', () => {
  it('prices a new request from the vendor price list and the vendor tax, and numbers it', async () => {
    const conn = fakeConn(common());
    const { service } = build(conn);
    await service.create(admin, { vendor_id: 'v1', lines: [{ product_id: 'p1', quantity: 12 }, { display_type: 'note', name: 'Deliver to gate 2' }] });
    const order = inserts(conn, 'purchase_orders')[0]!;
    expect(order[0]).toBe('P00001');
    expect(order[2]).toBe('Awash Mills PLC');
    expect(order[10]).toBe(30);
    const line = conn.calls.find((c) => /INSERT INTO purchase_order_lines/.test(c.sql))!.params;
    // name, vendor code, quantity, price, source, tax, pre-tax, tax
    expect([line[4], line[5], line[7], line[8], line[9], line[11], line[12], line[13]]).toEqual(['Awash flour 50kg', 'AW-F50', 12, 1700, 'vendor', 'VAT15', 20400, 3060]);
    expect(line[15]).toBe(addDays(new Date().toISOString().slice(0, 10), 5));
    const totals = conn.calls.find((c) => /UPDATE purchase_orders SET amount_untaxed/.test(c.sql))!.params;
    expect(totals.slice(1, 4)).toEqual([20400, 3060, 23460]);
  });

  it('falls back to the product cost below the minimum quantity, and keeps a typed price', async () => {
    const conn = fakeConn(common());
    const { service } = build(conn);
    await service.create(admin, { vendor_id: 'v1', lines: [{ product_id: 'p1', quantity: 2 }, { product_id: 'p1', quantity: 1, unit_price: 1650, tax_code: 'VAT0' }] });
    const lines = inserts(conn, 'purchase_order_lines');
    expect(lines.map((l) => [l![8], l![9], l![11]])).toEqual([[1800, 'cost', 'VAT15'], [1650, 'manual', 'VAT0']]);
  });

  it('sends orders above the approval amount for approval, and confirms them for an approver', async () => {
    const settings = { approval_amount: '10000', default_lead_days: 7 };
    const conn = fakeConn(common(orderRow({ buyer_id: 'u2' }), [LINE], settings));
    const { service, hooks } = build(conn);
    const confirmed = jest.fn(async () => undefined);
    hooks.on('purchase.confirmed', 'test', confirmed);
    await service.confirm(buyer(), 'o1');
    expect(conn.calls.find((c) => /UPDATE purchase_orders SET state = \$2/.test(c.sql))!.params[1]).toBe('to_approve');
    expect(confirmed).not.toHaveBeenCalled();

    const conn2 = fakeConn(common(orderRow({ state: 'to_approve', buyer_id: 'u2' }), [LINE], settings));
    const b = build(conn2);
    b.hooks.on('purchase.confirmed', 'test', confirmed);
    await expect(b.service.confirm(buyer(), 'o1')).rejects.toThrow(/waits for someone who may approve/);
    await b.service.approve(admin, 'o1');
    expect(conn2.calls.some((c) => /SET state = 'purchase', confirmed_at = now\(\)[\s\S]*approved_by = \$2/.test(c.sql))).toBe(true);
    expect(confirmed).toHaveBeenCalledTimes(1);
    const payload = (confirmed.mock.calls[0] as unknown[])[0] as { lines: { product_type: string; unit_price: number }[] };
    expect(payload.lines[0]).toMatchObject({ product_type: 'goods', unit_price: 1700 });
  });

  it('keeps a confirmed order\'s vendor and lines, hides other buyers\' orders and refuses a cancel the bridge vetoes', async () => {
    const conn = fakeConn(common(orderRow({ state: 'purchase', confirmed_at: '2026-12-11' })));
    const { service, hooks } = build(conn);
    await expect(service.update(admin, 'o1', { lines: [] })).rejects.toThrow(/its vendor, lines/);
    hooks.onVeto('purchase.cancel', 'test', async () => 'WH/IN/00001 is already received');
    await expect(service.cancel(admin, 'o1', {})).rejects.toThrow(/already received/);
    const other = fakeConn(common(orderRow({ buyer_id: 'u9', created_by: 'u9' })));
    await expect(build(other).service.get(buyer(), 'o1')).rejects.toThrow(/not found/);
  });

  it('prints with our company as the buyer and the vendor address, and shows the history of a visible order only', async () => {
    const conn = fakeConn([
      [/SELECT \* FROM companies WHERE id = \$1/, () => [{ id: 'c1', legal_name: 'Zion PLC', tin: '0099887766', vat_number: '777', city: 'Addis Ababa', phone: '0911' }]],
      [/SELECT city, subcity, zone, woreda, kebele, house_number, region FROM contacts/, () => [{ city: 'Adama', subcity: null, zone: 'East Shewa' }]],
      ...common(orderRow({ state: 'purchase', confirmed_at: '2026-12-11' })),
    ]);
    const { service, timeline } = build(conn);
    const p = await service.printData(admin, 'o1') as Record<string, any>;
    expect(p.buyer).toMatchObject({ legal_name: 'Zion PLC', tin: '0099887766', vat_number: '777', city: 'Addis Ababa', phone: '0911' });
    expect(p.vendor_address).toMatchObject({ city: 'Adama', zone: 'East Shewa' });
    expect(p.document_title.en).toBe('Purchase Order');
    (timeline as unknown as { list: jest.Mock }).list = jest.fn(async () => ({ data: [] }));
    await service.timelineFor(admin, 'o1', { limit: 20 });
    expect((timeline as unknown as { list: jest.Mock }).list).toHaveBeenCalledWith('t1', 'purchase_order', 'o1', { limit: 20 });
    const other = fakeConn(common(orderRow({ buyer_id: 'u9', created_by: 'u9' })));
    await expect(build(other).service.timelineFor(buyer(), 'o1', {})).rejects.toThrow(/not found/);
  });

  it('lists what is still to arrive (nothing or partly received) under one filter', async () => {
    const conn = fakeConn([[/count\(\*\)::int AS total/, () => [{ total: 0 }]], ...common()]);
    await build(conn).service.list(admin, { kind: 'orders', receipt_status: 'to_receive' });
    const q = conn.calls.find((c) => /count\(\*\)::int AS total FROM purchase_orders/.test(c.sql))!;
    expect(q.sql).toContain("$6 = 'to_receive'");
    expect(q.params[5]).toBe('to_receive');
  });

  it('makes one request per preferred vendor from replenishment needs and names products without a vendor', async () => {
    const conn = fakeConn([
      [/SELECT id, name FROM products WHERE id = ANY/, () => [{ id: 'p2', name: 'Transport' }]],
      ...common(),
    ]);
    const { service } = build(conn);
    const res = await service.rfqsFromNeeds(admin, [{ product_id: 'p1', quantity: 40 }, { product_id: 'p2', quantity: 1 }]);
    expect(res.created).toHaveLength(1);
    expect(res.without_vendor).toEqual([{ product_id: 'p2', name: 'Transport' }]);
    expect(inserts(conn, 'purchase_orders')[0]![9]).toBe('Replenishment');
  });

  it('quotes a line price from the vendor list and marks the contact as a vendor when a price is added', async () => {
    const conn = fakeConn([
      [/SELECT cost_price FROM products WHERE id = \$1/, () => [{ cost_price: '1800' }]],
      [/SELECT id, name, company_id, branch_id, has_variants FROM products WHERE id = \$1/, () => [FLOUR]],
      [/SELECT id, name, company_id, is_active FROM contacts WHERE id = \$1/, () => [VENDOR]],
      [/INSERT INTO product_vendor_prices/, () => [PRICE]],
      ...common(),
    ]);
    const { service, db, timeline } = build(conn);
    const prices = new VendorPricesService(db, timeline, service);
    expect(await prices.quote(admin, 'v1', 'p1', 10)).toMatchObject({ source: 'vendor', unit_price: 1700, vendor_product_code: 'AW-F50' });
    expect(await prices.quote(admin, 'v1', 'p1', 1)).toMatchObject({ source: 'cost', unit_price: 1800 });
    await prices.create(admin, { product_id: 'p1', vendor_id: 'v1', price: 1700, min_quantity: 10 });
    expect(conn.calls.some((c) => /UPDATE contacts SET is_vendor = true/.test(c.sql))).toBe(true);
    await expect(prices.create(admin, { product_id: 'p1', vendor_id: 'v1', price: 1, valid_from: '2026-12-10', valid_to: '2026-12-01' })).rejects.toThrow(/Valid to/);
  });
});

describe('Purchasing <-> Inventory bridge', () => {
  const goods = [{ id: 'l1', product_id: 'p1', quantity: '10', qty_received: '0', unit_price: '1700', discount_percent: '10', product_type: 'goods' }];

  function bridge(routes: Route[]) {
    const conn = fakeConn(routes);
    const transfers = { create: jest.fn(async () => ({ id: 't1', name: 'WH/IN/00001' })), cancel: jest.fn() } as unknown as TransfersService;
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    const orders = { get: jest.fn(async () => orderRow({ state: 'purchase' })), lockIfReceived: jest.fn() } as unknown as PurchaseOrdersService;
    const svc = new PurchaseStockService({ getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService, timeline, transfers, orders);
    return { conn, svc, transfers, timeline, orders };
  }

  it('creates the receipt into the company warehouse at the price after discount', async () => {
    const { conn, svc, transfers } = bridge([
      [/FROM purchase_order_lines l JOIN products p/, () => goods],
      [/FROM inventory_warehouses\s+WHERE COALESCE\(is_active, true\) AND/, () => [{ id: 'wh1', name: 'Main' }]],
    ]);
    await svc.onConfirmed(admin, conn as never, orderRow({ state: 'purchase' }));
    expect(transfers.create).toHaveBeenCalledWith(admin, expect.objectContaining({
      transfer_type: 'receipt', origin: 'P00001', to_warehouse_id: 'wh1', moves: [{ product_id: 'p1', quantity: 10, unit_cost: 1530 }],
    }));
    expect(inserts(conn, 'purchase_order_receipts')[0]!.slice(0, 3)).toEqual(['o1', 't1', false]);
  });

  it('writes received quantities back and makes a backorder for what did not arrive', async () => {
    const { conn, svc, transfers, orders } = bridge([
      [/SELECT purchase_order_id FROM purchase_order_receipts WHERE transfer_id/, () => [{ purchase_order_id: 'o1' }]],
      [/SUM\(CASE WHEN t.transfer_type = 'return_out'/i, () => [{ product_id: 'p1', qty: '6' }]],
      [/FROM purchase_order_lines l JOIN products p/, () => goods],
      [/SELECT \* FROM purchase_orders WHERE id = \$1/, () => [orderRow({ state: 'purchase' })]],
      [/SELECT name, transfer_type FROM inventory_transfers WHERE id = \$1/, () => [{ name: 'WH/IN/00001', transfer_type: 'receipt' }]],
      [/FROM purchase_order_receipts r\s+JOIN inventory_transfers t/, () => [{ transfer_id: 't1', state: 'done', transfer_type: 'receipt', name: 'WH/IN/00001' }]],
      [/FROM inventory_warehouses\s+WHERE COALESCE\(is_active, true\) AND/, () => [{ id: 'wh1', name: 'Main' }]],
    ]);
    await svc.onTransferDone(admin, conn as never, 't1');
    expect(conn.calls.find((c) => /UPDATE purchase_order_lines SET qty_received/.test(c.sql))!.params).toEqual([6, 'l1']);
    expect(transfers.create).toHaveBeenCalledTimes(1);
    expect(inserts(conn, 'purchase_order_receipts')[0]![2]).toBe(true);
    expect(orders.lockIfReceived).toHaveBeenCalled();
  });

  it('refuses to cancel an order whose goods arrived, and plugs into both modules', async () => {
    const { conn, svc } = bridge([
      [/FROM purchase_order_receipts r\s+JOIN inventory_transfers t/, () => [{ transfer_id: 't1', state: 'done', transfer_type: 'receipt', name: 'WH/IN/00001' }]],
    ]);
    expect(await svc.cancelRefusal(conn as never, 'o1')).toMatch(/WH\/IN\/00001 is already received/);
    const hooks = new ModuleHooksService();
    const mto = {} as any;
    const billing = {} as any;
    registerPurchaseStockHooks(hooks, svc, mto, billing);
    expect(hooks.handlers('purchase.confirmed')).toEqual(['purchase_stock']);
    expect(hooks.handlers('inventory.transfer.done')).toEqual(['purchase_stock']);
    expect(hooks.handlers('purchase.cancel')).toEqual(['purchase_stock']);
  });
});

describe('Purchasing migrations', () => {
  const dir = path.join(__dirname, '..', '..', 'migrations', 'tenant');
  it('keeps the tables, the bridge, the scope and the AI knowledge', () => {
    const sql = fs.readFileSync(path.join(dir, '20261211000300_purchasing.sql'), 'utf8');
    for (const t of ['purchase_orders', 'purchase_order_lines', 'product_vendor_prices', 'purchase_settings', 'purchase_sequences']) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${t}`);
    }
    expect(fs.readFileSync(path.join(dir, '20261211000301_purchase_stock.sql'), 'utf8')).toContain('purchase_order_receipts');
    const scopeSql = fs.readFileSync(path.join(dir, '20261211000302_purchasing_scope.sql'), 'utf8');
    for (const t of ['purchase_orders', 'product_vendor_prices', 'purchase_order_lines', 'purchase_order_receipts', 'purchase_settings']) expect(scopeSql).toContain(`'${t}'`);
    const kb = fs.readFileSync(path.join(dir, '20261211000303_ai_knowledge_purchasing.sql'), 'utf8')
      + fs.readFileSync(path.join(dir, '20270117000102_ai_knowledge_purchasing_round3.sql'), 'utf8')
      + fs.readFileSync(path.join(dir, '20270118000102_ai_knowledge_purchasing_round4.sql'), 'utf8');
    for (const p of ALL_PURCHASE_PERMISSIONS) expect(kb).toContain(`"${p}"`);
    expect(kb).toContain('"mobile": [');
  });
});
