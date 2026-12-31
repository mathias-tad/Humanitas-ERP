import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { PriceListsService } from '../products/price-lists.service';
import type { InvoicesService } from '../invoicing/invoices.service';
import { SalesOrdersService } from './sales.service';
import type { SalesTaxClient } from './sales-tax.client';
import {
  changesPrice, creditProblem, defaultTransactionType, deliveryStatus, downPaymentAmount, downPaymentDeduction,
  linesProblem, orderDocumentTitle, overdueProblem, statesOfKind, transitionProblem, validityDate,
} from './sales.rules';
import { ALL_SALES_PERMISSIONS, SALES_EMPLOYEE_PERMISSIONS, SALES_MANAGER_PERMISSIONS } from './sales.permissions';
import { SaleStockService } from '../sale-stock/sale-stock.service';
import { allocateDelivered, remainingMoves } from '../sale-stock/sale-stock.rules';
import { registerSaleStockHooks } from '../sale-stock/sale-stock.hooks';
import type { TransfersService } from '../inventory/transfers.service';
import { SalesInvoicingService } from './sales-invoicing.service';
import { PERMISSION_CATALOG } from '../roles/permission-catalog';

/**
 * Sales (featureslist §4): quotations and sales orders, list prices, taxes from the calculation
 * service, the state machine, the credit check, own-orders visibility, and the Sales-Inventory
 * bridge (delivery on confirmation, delivered quantities, backorders, cancellation).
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
const seller = (perms = SALES_EMPLOYEE_PERMISSIONS): CatalogContext =>
  ({ ...admin, user: { ...admin.user, sub: 'u2', role: 'employee', permissions: perms } }) as CatalogContext;

const CUSTOMER = { id: 'k1', name: 'Abebe Trading', legal_name: 'Abebe Trading PLC', tin: '0012345678', vat_number: null, is_customer: true,
  is_active: true, credit_limit: '1000', payment_terms_days: 30, company_id: 'c1', region: 'Addis Ababa', city: 'Addis Ababa' };
const TEFF = { id: 'p1', name: 'Teff', product_type: 'goods', has_variants: false, is_active: true, can_be_sold: true, company_id: 'c1',
  item_code: 'P0000001', tax_code: 'VAT15', excise_rate: '0', invoice_description: 'Teff 50kg', uom_id: 'kg', mor_code: 'KLG' };
const SERVICE = { ...TEFF, id: 'p2', name: 'Installation', product_type: 'service', item_code: 'P0000002' };

function taxOf(lines: { quantity: number | string; unit_price: number | string; discount_percent?: number | string | null }[]) {
  const out = lines.map((l) => {
    const total = Math.round(Number(l.quantity) * Number(l.unit_price) * 100) / 100;
    const disc = Math.round(total * Number(l.discount_percent ?? 0)) / 100;
    const pre = total - disc;
    const tax = Math.round(pre * 15) / 100;
    return { line_total: String(total), excise_amount: '0', discount_amount: String(disc), pre_tax_value: String(pre), tax_amount: String(tax), total: String(pre + tax), tax_code: 'VAT15' };
  });
  const sum = (k: keyof (typeof out)[number]) => String(out.reduce((s, l) => s + Number(l[k]), 0));
  return { lines: out, totals: { total_amount: sum('line_total'), total_discount: sum('discount_amount'), total_excise: '0', untaxed_amount: sum('pre_tax_value'),
    tax_amount: sum('tax_amount'), grand_total: sum('total'), vat_withheld: '0', income_withholding: '0' } };
}

function build(conn: ReturnType<typeof fakeConn>, opts: { engineDown?: boolean } = {}) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
  const prices = {
    price: jest.fn(async (_c: unknown, q: { quantity: number }) => ({ price: 100, source: 'base', rule_id: null, base_price: 100, price_list_id: 'pl1', currency: 'ETB', quantity: q.quantity, quantity_problem: null })),
    getDefault: jest.fn(async () => ({ id: 'pl1' })),
  } as unknown as PriceListsService;
  const taxes = {
    calculate: jest.fn(async (_t: string, _tt: string, lines: Parameters<typeof taxOf>[0]) => {
      if (opts.engineDown) throw new ServiceUnavailableException('down');
      return taxOf(lines);
    }),
  } as unknown as SalesTaxClient;
  const hooks = new ModuleHooksService();
  const invoices = {
    sellerFor: jest.fn(async () => ({
      legal_name: 'Seller PLC', trade_name: null, tin: '0099887766', vat_number: 'VAT-1',
      city: 'Addis Ababa', phone: '+251911000000', email: 'sales@seller.et',
    })),
  } as unknown as InvoicesService;
  return { service: new SalesOrdersService(db, timeline, prices, taxes, hooks, invoices), hooks, timeline, taxes, prices, db, invoices };
}

const orderRow = (over: Record<string, unknown> = {}) => ({
  id: 'o1', name: 'S00001', state: 'draft', customer_id: 'k1', customer_name: 'Abebe Trading PLC', transaction_type: 'B2B', price_list_id: 'pl1',
  currency: 'ETB', amount_total: '115', totals_stale: false, salesperson_id: 'u1', created_by: 'u1', company_id: 'c1', branch_id: null, confirmed_at: null, ...over,
});

const common = (order: Record<string, unknown>, lines: Record<string, unknown>[] = []): Route[] => [
  ...scope,
  [/FROM contacts WHERE id = \$1/, () => [CUSTOMER]],
  [/FROM eims_codes WHERE list_name = 'region'/, () => [{ code: '13', name: 'Addis Ababa' }]],
  [/FROM products p\s+LEFT JOIN product_categories/, (p) => [TEFF, SERVICE].filter((x) => (p[0] as string[]).includes(x.id))],
  [/FROM price_list_customers|JOIN price_list_customers/, () => []],
  [/FROM price_lists WHERE id = \$1/, () => [{ id: 'pl1', currency: 'ETB', is_active: true }]],
  [/FROM sales_settings/, () => [{ quotation_validity_days: 30, credit_limit_check: 'warn', lock_confirmed_orders: false }]],
  [/INSERT INTO sales_sequences/, () => [{ prefix: 'S', n: 1 }]],
  [/INSERT INTO sales_orders/, () => [{ id: 'o1', name: 'S00001' }]],
  [/SELECT \* FROM sales_orders WHERE id = \$1/, () => [order]],
  [/SELECT \* FROM sales_order_lines WHERE order_id/, () => lines],
  [/FROM sales_order_lines l\s+LEFT JOIN products/, () => lines],
  [/count\(\*\)::int AS n FROM sales_order_lines/, () => [{ n: lines.filter((l) => !l.display_type).length }]],
  [/FROM sales_order_lines l JOIN products p ON p.id = l.product_id\s+WHERE l.order_id = \$1 AND l.display_type IS NULL ORDER BY/, () => lines],
  [/AS open FROM sales_orders/, () => [{ open: '0' }]],
  [/count\(\*\)::int AS total FROM sales_orders/, () => [{ total: 0 }]],
  [/AS quotations/, () => [{ quotations: 0, orders: 0, cancelled: 0, orders_total: '0' }]],
];

describe('Sales rules', () => {
  it('walks the quotation -> order -> locked state machine', () => {
    expect(transitionProblem('draft', 'sale')).toBeNull();
    expect(transitionProblem('sent', 'sale')).toBeNull();
    expect(transitionProblem('sale', 'done')).toBeNull();
    expect(transitionProblem('done', 'sale')).toBeNull();
    expect(transitionProblem('cancel', 'draft')).toBeNull();
    expect(transitionProblem('sale', 'sale')).toMatch(/already confirmed/);
    expect(transitionProblem('done', 'cancel')).toMatch(/unlock it first/);
    expect(transitionProblem('draft', 'done')).toMatch(/cannot be locked/);
    expect(statesOfKind('quotations')).toEqual(['draft', 'sent']);
    expect(statesOfKind('orders')).toEqual(['sale', 'done']);
    expect(statesOfKind()).toBeNull();
  });

  it('checks lines, prices, credit and dates', () => {
    expect(linesProblem([{ product_id: 'p1', quantity: 2 }, { display_type: 'section', name: 'Extras' }])).toBeNull();
    expect(linesProblem([{ product_id: 'p1', quantity: 0 }])).toMatch(/more than zero/);
    expect(linesProblem([{ quantity: 1 }])).toMatch(/choose a product/);
    expect(linesProblem([{ product_id: 'p1', quantity: 1.00001 }])).toMatch(/4 decimals/);
    expect(linesProblem([{ display_type: 'note', name: ' ' }])).toMatch(/needs a text/);
    expect(linesProblem([{ product_id: 'p1', quantity: 1, discount_percent: 120 }])).toMatch(/between 0 and 100/);
    expect(changesPrice({ product_id: 'p1', quantity: 1 }, 100)).toBe(false);
    expect(changesPrice({ product_id: 'p1', quantity: 1, unit_price: 100 }, 100)).toBe(false);
    expect(changesPrice({ product_id: 'p1', quantity: 1, unit_price: 90 }, 100)).toBe(true);
    expect(changesPrice({ product_id: 'p1', quantity: 1, discount_percent: 5 }, 100)).toBe(true);
    expect(creditProblem(null, 5000, 5000)).toBeNull();
    expect(creditProblem('1000', 400, 600)).toBeNull();
    expect(creditProblem('1000', 400, 600.01)).toMatch(/over their credit limit of 1,000.00/);
    expect(validityDate('2026-11-29', 30)).toBe('2026-12-29');
    expect(validityDate('2026-11-29', 0)).toBeNull();
    expect(defaultTransactionType({ tin: '0012345678' })).toBe('B2B');
    expect(defaultTransactionType({ tin: null })).toBe('B2C');
  });

  it('says how much of an order is delivered, services left out', () => {
    expect(deliveryStatus([{ product_type: 'service', quantity: 1, qty_delivered: 0 }])).toBe('none');
    expect(deliveryStatus([{ quantity: 2, qty_delivered: 0 }, { product_type: 'service', quantity: 1, qty_delivered: 0 }])).toBe('nothing');
    expect(deliveryStatus([{ quantity: 2, qty_delivered: 1 }])).toBe('partial');
    expect(deliveryStatus([{ quantity: 2, qty_delivered: 2 }, { display_type: 'note', quantity: 0, qty_delivered: 0 }])).toBe('full');
  });

  it('gives salespeople their own orders at list prices; managers all but the admin-only actions', () => {
    expect(SALES_EMPLOYEE_PERMISSIONS).not.toContain('change_sales_prices');
    expect(SALES_EMPLOYEE_PERMISSIONS).not.toContain('view_all_sales_orders');
    expect(SALES_MANAGER_PERMISSIONS).toContain('view_all_sales_orders');
    expect(SALES_MANAGER_PERMISSIONS).not.toContain('override_sales_credit_limit');
    expect(new Set(ALL_SALES_PERMISSIONS).size).toBe(ALL_SALES_PERMISSIONS.length);
  });

  it('lists every Sales permission in Access Control and in the AI knowledge base, with mobile steps', () => {
    const catalog = new Map(PERMISSION_CATALOG.map((p) => [p.id, p.module]));
    expect(ALL_SALES_PERMISSIONS.filter((p) => catalog.get(p) !== 'sales')).toEqual([]);
    const dir = path.join(__dirname, '..', '..', 'migrations', 'tenant');
    const sql = fs.readFileSync(path.join(dir, '20261129000007_ai_knowledge_sales.sql'), 'utf8');
    // Permissions added later are described with their feature.
    const reportsSql = fs.readFileSync(path.join(dir, '20261210000030_sales_reports.sql'), 'utf8');
    const later = fs.readFileSync(path.join(dir, '20261210000042_sales_order_lifecycle.sql'), 'utf8');
    const commissionsSql = fs.readFileSync(path.join(dir, '20261210000052_ai_knowledge_sales_commissions.sql'), 'utf8');
    const templatesSql = fs.readFileSync(path.join(dir, '20261211000001_sales_quotation_templates.sql'), 'utf8');
    const subscriptionsSql = fs.readFileSync(path.join(dir, '20261211000202_ai_knowledge_subscriptions.sql'), 'utf8');
    const returnsSql = fs.readFileSync(path.join(dir, '20261211000102_ai_knowledge_sales_returns.sql'), 'utf8');
    const enhancementsSql = fs.readFileSync(path.join(dir, '20270106000103_ai_knowledge_sales_enhancements.sql'), 'utf8');
    const combinedSql = `${sql}\n${reportsSql}\n${later}\n${commissionsSql}\n${templatesSql}\n${subscriptionsSql}\n${returnsSql}\n${enhancementsSql}`;
    expect(ALL_SALES_PERMISSIONS.filter((p) => !combinedSql.includes(`"${p}"`))).toEqual([]);
    expect(sql.split('"mobile": [').length - 1).toBe(3);
    expect(reportsSql.split('"mobile": [').length - 1).toBe(1);
    expect(later).toContain('"mobile": [');
    expect(commissionsSql).toContain('"mobile": [');
    expect(templatesSql).toContain('"mobile": [');
    expect(subscriptionsSql).toContain('"mobile": [');
    expect(returnsSql).toContain('"mobile": [');
    expect(enhancementsSql).toContain('"mobile": [');
  });
});

describe('Sales orders service', () => {
  it('creates a quotation at list prices with the product snapshot and the engine\'s taxes', async () => {
    const conn = fakeConn(common(orderRow()));
    const { service, taxes } = build(conn);
    await service.create(admin, { customer_id: 'k1', lines: [{ product_id: 'p1', quantity: 2 }, { display_type: 'section', name: 'Services' }, { product_id: 'p2', quantity: 1 }] });
    const insert = conn.calls.find((c) => /INSERT INTO sales_orders/.test(c.sql))!;
    // B2B (the customer has a TIN), the legal name, 30 days of validity, the customer's payment terms.
    expect(insert.params[0]).toBe('S00001');
    expect(insert.params[2]).toBe('Abebe Trading PLC');
    expect(insert.params[5]).toBe('B2B');
    expect(insert.params[8]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(insert.params[13]).toBe(30);
    const lines = conn.calls.filter((c) => /INSERT INTO sales_order_lines/.test(c.sql));
    expect(lines).toHaveLength(3);
    // Teff: item code, invoice text, MoR unit, VAT15, price 100 from the list; 2 x 100 = 200, VAT 30.
    expect(lines[0].params.slice(3, 17)).toEqual(['p1', 'Teff 50kg', 'P0000001', 'Teff 50kg', 'kg', 'KLG', null, null, 'VAT15', 0, 2, 100, 'base', 0]);
    expect(lines[0].params.slice(17)).toEqual(['200', '0', '0', '200', '30', '230']);
    expect(lines[1].params[2]).toBe('section');
    // Only product lines go to the tax engine.
    expect((taxes.calculate as jest.Mock).mock.calls[0][2]).toHaveLength(2);
    const totals = conn.calls.find((c) => /UPDATE sales_orders SET amount_total_lines/.test(c.sql))!;
    expect(totals.params.slice(0, 6)).toEqual(['300', '0', '0', '300', '45', '345']);
  });

  it('refuses a typed price or a discount without change_sales_prices', async () => {
    const conn = fakeConn(common(orderRow({ salesperson_id: 'u2', created_by: 'u2' })));
    const { service } = build(conn);
    await expect(service.create(seller(), { customer_id: 'k1', lines: [{ product_id: 'p1', quantity: 1, unit_price: 80 }] })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.create(seller(), { customer_id: 'k1', lines: [{ product_id: 'p1', quantity: 1, discount_percent: 10 }] })).rejects.toBeInstanceOf(ForbiddenException);
    await service.create(seller([...SALES_EMPLOYEE_PERMISSIONS, 'change_sales_prices']), { customer_id: 'k1', lines: [{ product_id: 'p1', quantity: 1, unit_price: 80 }] });
    const line = conn.calls.find((c) => /INSERT INTO sales_order_lines/.test(c.sql))!;
    expect(line.params[14]).toBe(80);
    expect(line.params[15]).toBe('manual');
  });

  it('keeps an order with stale totals when the tax engine is down, and will not confirm it', async () => {
    const conn = fakeConn(common(orderRow({ totals_stale: true }), [{ id: 'l1', product_id: 'p1', name: 'Teff', quantity: '1', unit_price: '100', discount_percent: '0', price_source: 'base' }]));
    const { service } = build(conn, { engineDown: true });
    await service.create(admin, { customer_id: 'k1', lines: [{ product_id: 'p1', quantity: 1 }] });
    expect(conn.calls.some((c) => /SET totals_stale = true/.test(c.sql))).toBe(true);
    await expect(service.confirm(admin, 'o1')).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(service.send(admin, 'o1')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('confirms, warns over the credit limit, and announces the order with its lines', async () => {
    const lines = [{ id: 'l1', product_id: 'p1', name: 'Teff', quantity: '12', qty_delivered: '0', product_type: 'goods' }];
    const conn = fakeConn(common(orderRow({ amount_total: '1380' }), lines));
    const { service, hooks } = build(conn);
    const seen: unknown[] = [];
    hooks.on('sale.confirmed', 'test', async (p) => { seen.push(p); });
    const res = await service.confirm(admin, 'o1');
    expect(res.warnings[0]).toMatch(/over their credit limit/);
    const upd = conn.calls.find((c) => /UPDATE sales_orders SET state = \$1, confirmed_at/.test(c.sql))!;
    expect(upd.params[0]).toBe('sale');
    expect(seen).toHaveLength(1);
    expect((seen[0] as { lines: unknown[] }).lines).toEqual([{ id: 'l1', product_id: 'p1', name: 'Teff', quantity: 12, qty_delivered: 0, product_type: 'goods' }]);
  });

  it('will not confirm a B2B order for a customer without what B2B needs, and says what to add', async () => {
    const routes = common(orderRow(), [{ id: 'l1', product_id: 'p1', name: 'Teff', quantity: '1', qty_delivered: '0', product_type: 'goods' }]);
    routes.unshift([/FROM contacts WHERE id = \$1/, () => [{ ...CUSTOMER, region: 'Mars', city: null }]]);
    const { service } = build(fakeConn(routes));
    await expect(service.confirm(admin, 'o1')).rejects.toThrow("B2B needs the customer's region and city; add them to Abebe Trading PLC");
    const b2c = common(orderRow({ transaction_type: 'B2C' }), [{ id: 'l1', product_id: 'p1', name: 'Teff', quantity: '1', qty_delivered: '0', product_type: 'goods' }]);
    b2c.unshift([/FROM contacts WHERE id = \$1/, () => [{ ...CUSTOMER, tin: null, region: null, city: null }]]);
    const { service: s2 } = build(fakeConn(b2c));
    await expect(s2.confirm(admin, 'o1')).resolves.toMatchObject({ warnings: [] });
  });

  it('blocks over the credit limit when the company says so, unless overridden by someone allowed', async () => {
    const lines = [{ id: 'l1', product_id: 'p1', name: 'Teff', quantity: '12', qty_delivered: '0', product_type: 'goods' }];
    const routes = common(orderRow({ amount_total: '1380' }), lines);
    routes.unshift([/FROM sales_settings/, () => [{ quotation_validity_days: 30, credit_limit_check: 'block', lock_confirmed_orders: false }]]);
    const conn = fakeConn(routes);
    const { service } = build(conn);
    await expect(service.confirm(seller([...SALES_EMPLOYEE_PERMISSIONS, 'view_all_sales_orders']), 'o1')).rejects.toThrow(/Ask someone who may override/);
    const ok = await service.confirm(admin, 'o1', { override_credit_limit: true });
    expect(ok.warnings).toHaveLength(1);
  });

  it('keeps a confirmed order\'s customer, prices and lines', async () => {
    const conn = fakeConn(common(orderRow({ state: 'sale', confirmed_at: '2026-11-29' })));
    const { service } = build(conn);
    await expect(service.update(admin, 'o1', { lines: [] })).rejects.toThrow(/keeps its customer, prices and lines \(lines\)/);
    await expect(service.update(admin, 'o1', { price_list_id: 'pl2' })).rejects.toBeInstanceOf(BadRequestException);
    await service.update(admin, 'o1', { notes: 'Deliver after 2pm' });
    expect(conn.calls.some((c) => /UPDATE sales_orders SET notes = \$1/.test(c.sql))).toBe(true);
  });

  it('lets a module built on Sales refuse the cancellation', async () => {
    const conn = fakeConn(common(orderRow({ state: 'sale', confirmed_at: '2026-11-29' })));
    const { service, hooks } = build(conn);
    hooks.onVeto('sale.cancel', 'test', async () => 'WH/OUT/00001 is already delivered');
    await expect(service.cancel(admin, 'o1')).rejects.toThrow(/already delivered/);
    expect(conn.calls.some((c) => /SET state = \$1/.test(c.sql))).toBe(false);
  });

  it('shows salespeople only their own orders', async () => {
    const conn = fakeConn(common(orderRow({ salesperson_id: 'u9', created_by: 'u9' })));
    const { service } = build(conn);
    await expect(service.get(seller(), 'o1')).rejects.toThrow(/not found/);
    conn.query.mockClear();
    await service.list(seller(), { kind: 'quotations' });
    const list = conn.calls.filter((c) => /FROM sales_orders o LEFT JOIN users/.test(c.sql)).pop()!;
    expect(list.sql).toMatch(/o.salesperson_id = \$\d+ OR o.created_by = \$\d+/);
    expect(list.params).toContain('u2');
    // The company filter goes to Postgres as ONE uuid[] parameter (rule 24.30).
    expect(list.params.some((p) => Array.isArray(p) && (p as string[]).includes('c1'))).toBe(true);
  });

  it('deletes only quotations that were never confirmed', async () => {
    const conn = fakeConn(common(orderRow({ state: 'cancel', confirmed_at: '2026-11-29' })));
    const { service } = build(conn);
    await expect(service.remove(admin, 'o1')).rejects.toThrow(/never confirmed/);
  });
});

describe('Sales <-> Inventory bridge', () => {
  it('spreads deliveries over the lines and works out what is left', () => {
    const lines = [{ id: 'a', product_id: 'p1', quantity: 5 }, { id: 'b', product_id: 'p1', quantity: 3 }, { id: 'c', product_id: 'p2', quantity: 2 }];
    expect(allocateDelivered(lines, { p1: 6, p2: 2 })).toEqual({ a: 5, b: 1, c: 2 });
    expect(allocateDelivered(lines, { p1: 10 })).toEqual({ a: 5, b: 5, c: 0 });
    expect(allocateDelivered(lines, { p1: -1 })).toEqual({ a: 0, b: 0, c: 0 });
    expect(remainingMoves([{ ...lines[0], qty_delivered: 5 }, { ...lines[1], qty_delivered: 1 }, { id: 's', product_id: 'p3', quantity: 1, product_type: 'service' }]))
      .toEqual([{ product_id: 'p1', quantity: 2 }]);
  });

  function bridge(conn: ReturnType<typeof fakeConn>) {
    const timeline = { record: jest.fn(), recordChanges: jest.fn() } as unknown as ActivityTimelineService;
    const transfers = {
      create: jest.fn(async () => ({ id: 'tr2', name: 'WH/OUT/00002' })),
      cancel: jest.fn(async () => ({})),
    } as unknown as TransfersService;
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const orders = { get: jest.fn(async () => orderRow({ state: 'sale' })) } as unknown as SalesOrdersService;
    return { svc: new SaleStockService(db, timeline, transfers, orders, new ModuleHooksService()), transfers, timeline };
  }

  const goods = [{ id: 'l1', product_id: 'p1', quantity: '10', qty_delivered: '0', product_type: 'goods' }];

  it('creates the delivery of the goods when an order is confirmed', async () => {
    const conn = fakeConn([
      [/FROM sale_order_deliveries d\s+JOIN inventory_transfers/, () => []],
      [/inventory_stock_routes/, () => goods.map((g) => ({ ...g, line_id: g.id, route_type: null, route_vendor_id: null, route_vendor_name: null }))],
      [/FROM sales_order_lines l JOIN products p/, () => goods],
      [/FROM inventory_warehouses/, () => [{ id: 'w1', name: 'Main', code: 'WH' }]],
    ]);
    const { svc, transfers } = bridge(conn);
    await svc.onConfirmed(admin, conn as never, orderRow({ state: 'sale', commitment_date: '2026-12-05' }));
    expect((transfers.create as jest.Mock).mock.calls[0][1]).toMatchObject({
      transfer_type: 'delivery', origin: 'S00001', partner_contact_id: 'k1', from_warehouse_id: 'w1', scheduled_date: '2026-12-05',
      moves: [{ product_id: 'p1', quantity: 10 }],
    });
    expect(conn.calls.some((c) => /INSERT INTO sale_order_deliveries/.test(c.sql) && c.params[1] === 'tr2')).toBe(true);
  });

  it('does nothing without a warehouse (no Inventory set up)', async () => {
    const conn = fakeConn([
      [/inventory_stock_routes/, () => goods.map((g) => ({ ...g, line_id: g.id, route_type: null, route_vendor_id: null, route_vendor_name: null }))],
      [/FROM sales_order_lines l JOIN products p/, () => goods],
    ]);
    const { svc, transfers, timeline } = bridge(conn);
    await svc.onConfirmed(admin, conn as never, orderRow({ state: 'sale' }));
    expect(transfers.create).not.toHaveBeenCalled();
    expect((timeline.record as jest.Mock).mock.calls[0][1].summary).toMatch(/No warehouse/);
  });

  it('writes delivered quantities back and makes a backorder for the rest', async () => {
    let links = [{ transfer_id: 'tr1', name: 'WH/OUT/00001', state: 'done', step: null, transfer_type: 'delivery' }];
    const conn = fakeConn([
      [/SELECT sale_order_id FROM sale_order_deliveries WHERE transfer_id/, () => [{ sale_order_id: 'o1' }]],
      [/AS qty\s+FROM sale_order_deliveries/, () => [{ product_id: 'p1', qty: '6' }]],
      [/FROM sale_order_deliveries d\s+JOIN inventory_transfers/, () => links],
      [/FROM sales_order_lines l JOIN products p/, () => goods],
      [/SELECT \* FROM sales_orders WHERE id = \$1/, () => [orderRow({ state: 'sale' })]],
      [/SELECT name, transfer_type, reason FROM inventory_transfers/, () => [{ name: 'WH/OUT/00001', transfer_type: 'delivery', reason: null }]],
      [/FROM inventory_warehouses/, () => [{ id: 'w1' }]],
    ]);
    const { svc, transfers } = bridge(conn);
    await svc.onTransferDone(admin, conn as never, 'tr1');
    expect(conn.calls.find((c) => /UPDATE sales_order_lines SET qty_delivered/.test(c.sql))!.params).toEqual([6, 'l1']);
    // goodsLines is read before the update in this fake; the backorder takes what the order still lacks.
    expect((transfers.create as jest.Mock)).toHaveBeenCalledTimes(1);
    links = [...links, { transfer_id: 'tr2', name: 'WH/OUT/00002', state: 'draft', step: null, transfer_type: 'delivery' }];
    await svc.onTransferDone(admin, conn as never, 'tr1');
    // An open delivery is already on its way: no second backorder.
    expect((transfers.create as jest.Mock)).toHaveBeenCalledTimes(1);
  });

  it('refuses to cancel an order whose goods left, and cancels open deliveries of a cancelled one', async () => {
    const conn = fakeConn([[/FROM sale_order_deliveries d\s+JOIN inventory_transfers/, () => [
      { transfer_id: 'tr1', name: 'WH/OUT/00001', state: 'done', step: null, transfer_type: 'delivery' },
      { transfer_id: 'tr2', name: 'WH/OUT/00002', state: 'waiting', step: 'ship', transfer_type: 'delivery' },
      { transfer_id: 'tr3', name: 'WH/PICK/00001', state: 'ready', step: 'pick', transfer_type: 'internal' },
    ]]]);
    const { svc, transfers } = bridge(conn);
    expect(await svc.cancelRefusal(conn as never, 'o1')).toMatch(/WH\/OUT\/00001 is already delivered/);
    await svc.onCancelled(admin, conn as never, 'o1');
    // Only the Ship step is cancelled here; Inventory cancels the rest of its chain.
    expect((transfers.cancel as jest.Mock).mock.calls.map((c: unknown[]) => c[1])).toEqual(['tr2']);
  });

  it('plugs into the Sales and Inventory hooks', () => {
    const hooks = new ModuleHooksService();
    registerSaleStockHooks(hooks, {} as SaleStockService);
    expect(hooks.handlers('sale.confirmed')).toEqual(['sale_stock']);
    expect(hooks.handlers('sale.cancel')).toEqual(['sale_stock']);
    expect(hooks.handlers('sale.cancelled')).toEqual(['sale_stock']);
    expect(hooks.handlers('inventory.transfer.done')).toEqual(['sale_stock']);
  });
});

describe('Sales order printing', () => {
  it('picks the bilingual document title from the order state and cancelled flag', () => {
    expect(orderDocumentTitle('draft')).toEqual({ am: 'ዋጋ ማቅረቢያ', en: 'Quotation', label: 'ዋጋ ማቅረቢያ / Quotation', cancelled: false });
    expect(orderDocumentTitle('sent')).toEqual({ am: 'ዋጋ ማቅረቢያ', en: 'Quotation', label: 'ዋጋ ማቅረቢያ / Quotation', cancelled: false });
    expect(orderDocumentTitle('sale')).toEqual({ am: 'የሽያጭ ትዕዛዝ', en: 'Sales Order', label: 'የሽያጭ ትዕዛዝ / Sales Order', cancelled: false });
    expect(orderDocumentTitle('done')).toEqual({ am: 'የሽያጭ ትዕዛዝ', en: 'Sales Order', label: 'የሽያጭ ትዕዛዝ / Sales Order', cancelled: false });
    expect(orderDocumentTitle('cancel', null)).toEqual({ am: 'ዋጋ ማቅረቢያ', en: 'Quotation', label: 'ዋጋ ማቅረቢያ / Quotation', cancelled: true });
    expect(orderDocumentTitle('cancel', '2026-12-06T10:00:00Z')).toEqual({ am: 'የሽያጭ ትዕዛዝ', en: 'Sales Order', label: 'የሽያጭ ትዕዛዝ / Sales Order', cancelled: true });
  });

  it('returns the order, lines, seller block and document title without IRN/QR', async () => {
    const line = { id: 'l1', product_id: 'p1', product_name: 'Teff', name: 'Teff 50kg', quantity: '2', unit_price: '50', discount_percent: '0', tax_code: 'VAT15', pre_tax_value: '100', tax_amount: '15', total: '115', uom_name: 'kg' };
    const conn = fakeConn(common(orderRow({ state: 'sale', confirmed_at: '2026-12-06T10:00:00Z' }), [line]));
    const { service, invoices } = build(conn);
    const out = await service.printData(admin, 'o1');
    expect((invoices.sellerFor as jest.Mock)).toHaveBeenCalledWith(conn, 'c1');
    expect(out.seller).toMatchObject({ legal_name: 'Seller PLC', tin: '0099887766' });
    expect(out.document_title).toEqual({ am: 'የሽያጭ ትዕዛዝ', en: 'Sales Order', label: 'የሽያጭ ትዕዛዝ / Sales Order', cancelled: false });
    expect(out.lines).toHaveLength(1);
    expect((out as Record<string, unknown>).irn).toBeUndefined();
    expect((out as Record<string, unknown>).eims_signed_qr).toBeUndefined();
  });

  it('refuses printing an order outside the user company or salesperson scope', async () => {
    const conn = fakeConn(common(orderRow({ salesperson_id: 'u1', created_by: 'u1', company_id: 'c1' }), []));
    const { service } = build(conn);
    // A salesperson who may see only their own orders cannot print someone else's.
    await expect(service.printData(seller(), 'o1')).rejects.toThrow(NotFoundException);
  });
});

describe('Sales order lifecycle: reservation and overdue invoices', () => {
  it('describes overdue invoices, and nothing when there are none', () => {
    expect(overdueProblem({ count: 2, amount: 15250.5, oldest_due_date: '2026-10-01', days: 70 }))
      .toBe('The customer has 2 overdue invoices (15,250.50 due, the oldest 70 days overdue)');
    expect(overdueProblem({ count: 0, amount: 0, oldest_due_date: null, days: 0 })).toBeNull();
    expect(overdueProblem(null)).toBeNull();
  });

  const overdueRoutes = (check: string, count = 1): Route[] => [
    [/SELECT id, name, customer_id, company_id FROM sales_orders WHERE id = \$1/, () => [{ id: 'o1', name: 'S00001', customer_id: 'k1', company_id: 'c1' }]],
    [/FROM sales_settings/, () => [{ overdue_check: check, overdue_grace_days: 5 }]],
    [/FROM invoices\s+WHERE customer_id = \$1 AND state = 'posted'/, () => [{ count, amount: count ? '4000' : '0', oldest: count ? '2026-11-01' : null }]],
  ];

  it('stops the dispatch to a customer with overdue invoices when the company blocks it', async () => {
    const conn = fakeConn(overdueRoutes('block'));
    const { service } = build(conn);
    const refusal = await service.dispatchRefusal(seller(SALES_MANAGER_PERMISSIONS), conn, 'o1');
    expect(refusal).toMatch(/1 overdue invoice \(4,000.00 due/);
    expect(refusal).toMatch(/S00001 cannot ship until they are paid/);
    // Grace days and credit notes: only posted, unpaid invoices due more than 5 days ago.
    const q = conn.calls.find((c) => /FROM invoices/.test(c.sql))!;
    expect(q.sql).toMatch(/document_type <> 'CRE'/);
    expect(q.params).toEqual(['k1', 5, 'c1']);
  });

  it('lets people allowed to override ship anyway, and notes it on the order', async () => {
    const conn = fakeConn(overdueRoutes('block'));
    const { service, timeline } = build(conn);
    expect(await service.dispatchRefusal(seller([...SALES_MANAGER_PERMISSIONS, 'override_overdue_dispatch']), conn, 'o1')).toBeNull();
    expect((timeline.record as jest.Mock).mock.calls[0][1].summary).toMatch(/Shipped despite overdue invoices/);
  });

  it('only warns (never stops) when the company warns, and lets paid-up customers through', async () => {
    const warn = fakeConn(overdueRoutes('warn'));
    expect(await build(warn).service.dispatchRefusal(seller(), warn, 'o1')).toBeNull();
    const clean = fakeConn(overdueRoutes('block', 0));
    expect(await build(clean).service.dispatchRefusal(seller(), clean, 'o1')).toBeNull();
  });

  it('asks Sales only for the step that sends an order\'s goods to the customer', async () => {
    const conn = fakeConn([[/FROM sale_order_deliveries WHERE transfer_id = \$1/, () => [{ sale_order_id: 'o1' }]]]);
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    const orders = { dispatchRefusal: jest.fn(async () => 'blocked') } as unknown as SalesOrdersService;
    const svc = new SaleStockService({} as DatabaseService, timeline, {} as TransfersService, orders, new ModuleHooksService());
    expect(await svc.dispatchRefusal(admin, conn as never, 't1', 'delivery', null)).toBe('blocked');
    expect(await svc.dispatchRefusal(admin, conn as never, 't1', 'delivery', 'ship')).toBe('blocked');
    expect(await svc.dispatchRefusal(admin, conn as never, 't1', 'delivery', 'pick')).toBeNull();
    expect(await svc.dispatchRefusal(admin, conn as never, 't1', 'receipt', null)).toBeNull();
    const hooks = new ModuleHooksService();
    registerSaleStockHooks(hooks, svc);
    expect(hooks.handlers('inventory.transfer.validate')).toEqual(['sale_stock']);
  });

  it('creates the delivery from the warehouse with the stock and reserves it at once', async () => {
    const conn = fakeConn([
      [/inventory_stock_routes/, () => [{ line_id: 'l1', product_id: 'p1', quantity: '10', qty_delivered: '0', product_type: 'goods', route_type: null, route_vendor_id: null, route_vendor_name: null }]],
      [/FROM sales_order_lines l JOIN products p ON p.id = l.product_id/, () => [{ id: 'l1', product_id: 'p1', quantity: '10', qty_delivered: '0', product_type: 'goods' }]],
      [/SELECT id, name, code FROM inventory_warehouses/, () => [{ id: 'w1', name: 'Main', code: 'WH' }]],
      [/SELECT id, name, code, branch_id FROM inventory_warehouses/, () => [{ id: 'w1', name: 'Main', code: 'WH', branch_id: null }, { id: 'w2', name: 'Adama', code: 'AD', branch_id: 'b2' }]],
      [/sum\(q\.quantity - q\.reserved_quantity\), 0\) AS free\s+FROM inventory_quants/, () => [{ warehouse_id: 'w1', product_id: 'p1', free: '2' }, { warehouse_id: 'w2', product_id: 'p1', free: '10' }]],
    ]);
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    const transfers = {
      create: jest.fn(async () => ({ id: 'tr9', name: 'AD/OUT/00001' })),
      reserve: jest.fn(async () => ({ availability: { status: 'available', reserved: 10, quantity: 10 } })),
    } as unknown as TransfersService;
    const svc = new SaleStockService({} as DatabaseService, timeline, transfers, {} as SalesOrdersService, new ModuleHooksService());
    await svc.onConfirmed(admin, conn as never, orderRow({ state: 'sale' }));
    expect((transfers.create as jest.Mock).mock.calls[0][1]).toMatchObject({ from_warehouse_id: 'w2', transfer_type: 'delivery' });
    expect(transfers.reserve).toHaveBeenCalledWith(admin, 'tr9');
    const notes = (timeline.record as jest.Mock).mock.calls;
    expect(notes[notes.length - 1][1].summary).toMatch(/AD\/OUT\/00001 created for 1 product; all stock reserved/);
  });
});

describe('Invoice on shipment', () => {
  const doneRoutes: Route[] = [
    [/SELECT sale_order_id FROM sale_order_deliveries WHERE transfer_id = \$1/, () => [{ sale_order_id: 'o1' }]],
    [/SELECT \* FROM sales_orders WHERE id = \$1/, () => [orderRow({ state: 'sale' })]],
    [/SELECT name, transfer_type, reason FROM inventory_transfers WHERE id = \$1/, () => [{ name: 'WH/OUT/00001', transfer_type: 'delivery', reason: null }]],
    // Another delivery is still on its way, so no backorder is made here.
    [/SELECT d\.transfer_id, d\.is_backorder/, () => [{ transfer_id: 't1', state: 'done' }, { transfer_id: 't2', state: 'ready' }]],
  ];
  const bridge = (mode: string, invoicing: SalesInvoicingService) => {
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    const orders = { settingsFor: jest.fn(async () => ({ invoice_on_delivery: mode })) } as unknown as SalesOrdersService;
    return { svc: new SaleStockService({} as DatabaseService, timeline, {} as TransfersService, orders, new ModuleHooksService(), invoicing), timeline };
  };

  it('makes the invoice after a delivery when Sales Settings ask for it', async () => {
    const conn = fakeConn(doneRoutes);
    const invoicing = { invoiceAfterDelivery: jest.fn(async () => ({ id: 'i1', name: 'INV/2026/00001' })) } as unknown as SalesInvoicingService;
    const { svc, timeline } = bridge('post', invoicing);
    await svc.onTransferDone(admin, conn as never, 't1');
    expect(invoicing.invoiceAfterDelivery).toHaveBeenCalledWith(admin, conn, 'o1', 'post');
    expect((timeline.record as jest.Mock).mock.calls.some((c) => /Invoice INV\/2026\/00001 made after delivery WH\/OUT\/00001/.test(String(c[1].summary)))).toBe(true);
  });

  it('notes on the order when the invoice could not be made, and makes none when the setting is off', async () => {
    const failing = { invoiceAfterDelivery: jest.fn(async () => { throw new Error('e-invoicing is down'); }) } as unknown as SalesInvoicingService;
    const a = bridge('draft', failing);
    await a.svc.onTransferDone(admin, fakeConn(doneRoutes) as never, 't1');
    expect((a.timeline.record as jest.Mock).mock.calls.some((c) => /No invoice was made after delivery .*e-invoicing is down/.test(String(c[1].summary)))).toBe(true);
    const unused = { invoiceAfterDelivery: jest.fn() } as unknown as SalesInvoicingService;
    await bridge('off', unused).svc.onTransferDone(admin, fakeConn(doneRoutes) as never, 't1');
    expect(unused.invoiceAfterDelivery).not.toHaveBeenCalled();
  });

  it('invoices what is left after a delivery, once, and keeps a draft when posting fails', async () => {
    const make = (draftWaiting: boolean, post: () => Promise<unknown>) => {
      const conn = fakeConn([
        [/FROM invoices WHERE source_model = \$1 AND source_id = \$2 AND state = 'draft'/, () => (draftWaiting ? [{ id: 'd1' }] : [])],
        [/SELECT state, invoice_policy FROM sales_orders/, () => [{ state: 'sale', invoice_policy: 'delivery' }]],
      ]);
      const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
      const svc = new SalesInvoicingService({} as DatabaseService, timeline, { post: jest.fn(post) } as unknown as InvoicesService, new ModuleHooksService());
      const inner = svc as unknown as { lines: jest.Mock; createInvoice: jest.Mock };
      inner.lines = jest.fn(async () => [{ id: 'l1', display_type: null, quantity: '5', qty_delivered: '3', qty_invoiced: '0' }]);
      inner.createInvoice = jest.fn(async () => ({ id: 'i1', name: null, state: 'draft' }));
      return { svc, conn, timeline, inner };
    };
    const ok = make(false, async () => ({ id: 'i1', name: 'INV/2026/00001', state: 'posted' }));
    expect(await ok.svc.invoiceAfterDelivery(admin, ok.conn as never, 'o1', 'post')).toMatchObject({ state: 'posted' });
    const waiting = make(true, async () => ({}));
    expect(await waiting.svc.invoiceAfterDelivery(admin, waiting.conn as never, 'o1', 'draft')).toBeNull();
    expect(waiting.inner.createInvoice).not.toHaveBeenCalled();
    const down = make(false, async () => { throw new Error('e-invoicing is down'); });
    expect(await down.svc.invoiceAfterDelivery(admin, down.conn as never, 'o1', 'post')).toMatchObject({ id: 'i1', state: 'draft' });
    expect((down.timeline.record as jest.Mock).mock.calls[0][1].summary).toMatch(/could not be posted and stays a draft: e-invoicing is down/);
  });

  it('keeps the setting in the migration', () => {
    const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', 'tenant', '20261210000062_sales_invoice_on_delivery.sql'), 'utf8');
    expect(sql).toMatch(/invoice_on_delivery IN \('off', 'draft', 'post'\)/);
    expect(sql).toContain('ON CONFLICT (module_key, feature_name) DO UPDATE');
  });
});

describe('downPaymentAmount', () => {
  it('calculates a fixed down payment', () => {
    expect(downPaymentAmount({ dp_type: 'fixed', dp_value: 500, order_total: 10000 })).toEqual({ amount: 500 });
  });

  it('calculates a percentage down payment', () => {
    expect(downPaymentAmount({ dp_type: 'percentage', dp_value: 30, order_total: 10000 })).toEqual({ amount: 3000 });
  });

  it('rounds percentage to two decimals', () => {
    expect(downPaymentAmount({ dp_type: 'percentage', dp_value: 33.33, order_total: 1000 })).toEqual({ amount: 333.3 });
  });

  it('rejects zero or negative values', () => {
    expect(downPaymentAmount({ dp_type: 'fixed', dp_value: 0, order_total: 1000 })).toHaveProperty('error');
    expect(downPaymentAmount({ dp_type: 'fixed', dp_value: -10, order_total: 1000 })).toHaveProperty('error');
    expect(downPaymentAmount({ dp_type: 'percentage', dp_value: 0, order_total: 1000 })).toHaveProperty('error');
  });

  it('rejects a percentage above 100', () => {
    expect(downPaymentAmount({ dp_type: 'percentage', dp_value: 101, order_total: 1000 })).toHaveProperty('error');
  });

  it('rejects a fixed amount above the order total', () => {
    expect(downPaymentAmount({ dp_type: 'fixed', dp_value: 15000, order_total: 10000 })).toHaveProperty('error');
  });

  it('allows a fixed amount equal to the order total', () => {
    expect(downPaymentAmount({ dp_type: 'fixed', dp_value: 10000, order_total: 10000 })).toEqual({ amount: 10000 });
  });

  it('allows 100% down payment', () => {
    expect(downPaymentAmount({ dp_type: 'percentage', dp_value: 100, order_total: 5000 })).toEqual({ amount: 5000 });
  });

  it('rejects percentage on a zero-total order', () => {
    expect(downPaymentAmount({ dp_type: 'percentage', dp_value: 50, order_total: 0 })).toHaveProperty('error');
  });
});

describe('downPaymentDeduction', () => {
  it('sums only posted down payment invoices', () => {
    const dps = [
      { dp_amount: 500, invoice_state: 'posted' },
      { dp_amount: 300, invoice_state: 'draft' },
      { dp_amount: 200, invoice_state: 'posted' },
    ];
    expect(downPaymentDeduction(dps)).toBe(700);
  });

  it('returns 0 when no down payments', () => {
    expect(downPaymentDeduction([])).toBe(0);
  });

  it('ignores cancelled invoices', () => {
    expect(downPaymentDeduction([{ dp_amount: 500, invoice_state: 'cancelled' }])).toBe(0);
  });
});
