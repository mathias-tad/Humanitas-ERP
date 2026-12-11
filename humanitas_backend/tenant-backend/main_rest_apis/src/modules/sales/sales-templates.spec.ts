import 'reflect-metadata';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { PriceListsService } from '../products/price-lists.service';
import type { InvoicesService } from '../invoicing/invoices.service';
import { SalesOrdersService } from './sales.service';
import type { SalesTaxClient } from './sales-tax.client';
import { SalesTemplatesService } from './sales-templates.service';
import { lineMargin, optionsProblem, orderMargin, templateLinesProblem, templateToOrder, validityDate } from './sales.rules';
import { SALES_EMPLOYEE_PERMISSIONS, SALES_MANAGER_PERMISSIONS } from './sales.permissions';

/**
 * Quotation templates, optional products and line margins (featureslist §4): the rules, a quotation
 * made from a template, taking an optional product, and who sees margins.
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
  const templates = { find: jest.fn() } as unknown as SalesTemplatesService;
  return { service: new SalesOrdersService(db, timeline, prices, taxes, hooks, invoices, templates), hooks, timeline, taxes, prices, db, invoices, templates };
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


const today = () => new Date().toISOString().slice(0, 10);
const OPTION = { id: '0f000000-0000-4000-8000-000000000001', order_id: 'o1', product_id: 'p2', name: 'Installation', quantity: '1', unit_price: '100', price_source: 'base', discount_percent: '0' };
const TEFF_LINE = { id: 'l1', order_id: 'o1', display_type: null, product_id: 'p1', name: 'Teff 50kg', quantity: '2', unit_price: '100', price_source: 'base',
  discount_percent: '0', pre_tax_value: '200', qty_delivered: '0', qty_invoiced: '0', product_type: 'goods' };
const inserts = (conn: ReturnType<typeof fakeConn>, table: string) =>
  conn.calls.filter((c) => new RegExp(`INSERT INTO ${table}\\b`).test(c.sql)).map((c) => c.params);

describe('margins, optional products and templates (rules)', () => {
  it('works out the margin of a line and of the order, leaving out products without a cost', () => {
    expect(lineMargin(200, 60, 2)).toEqual({ cost: 120, margin: 80, margin_percent: 40 });
    expect(lineMargin('100', '0', 1)).toBeNull();
    expect(lineMargin(0, 10, 1)).toEqual({ cost: 10, margin: -10, margin_percent: null });
    expect(orderMargin([
      { pre_tax_value: 200, margin: { cost: 120, margin: 80 } },
      { pre_tax_value: 50, margin: null },
    ])).toEqual({ cost: 120, margin: 80, margin_percent: 40, lines_without_cost: 1 });
  });

  it('checks optional products and template lines', () => {
    expect(optionsProblem([{ product_id: 'p1', quantity: 1 }])).toBeNull();
    expect(optionsProblem([{ product_id: null, quantity: 1 }])).toMatch(/choose a product/);
    expect(optionsProblem([{ product_id: 'p1', quantity: 0 }])).toMatch(/more than zero/);
    expect(optionsProblem(Array.from({ length: 51 }, () => ({ product_id: 'p1' })))).toMatch(/at most 50/);
    expect(templateLinesProblem([{ display_type: 'section', name: 'Kit' }, { product_id: 'p1', quantity: 2, is_optional: true }])).toBeNull();
    expect(templateLinesProblem([{ display_type: 'note', name: 'x', is_optional: true }])).toMatch(/cannot be optional/);
    expect(templateLinesProblem([{ display_type: 'section', name: ' ' }])).toMatch(/needs a text/);
    expect(templateLinesProblem([{ product_id: 'p1', discount_percent: 101 }])).toMatch(/between 0 and 100/);
  });

  it('turns a template into lines and optional products', () => {
    expect(templateToOrder([
      { display_type: 'section', is_optional: false, product_id: null, name: 'Kit', quantity: 0, discount_percent: 0 },
      { display_type: null, is_optional: false, product_id: 'p1', name: null, quantity: '2', discount_percent: '5' },
      { display_type: null, is_optional: true, product_id: 'p2', name: 'Setup', quantity: '1', discount_percent: '0' },
    ])).toEqual({
      lines: [{ display_type: 'section', name: 'Kit' }, { product_id: 'p1', quantity: 2, discount_percent: 5 }],
      options: [{ product_id: 'p2', name: 'Setup', quantity: 1, discount_percent: 0 }],
    });
  });

  it('lets managers, not salespeople, see margins and manage templates', () => {
    expect(SALES_MANAGER_PERMISSIONS).toEqual(expect.arrayContaining(['view_sales_margins', 'manage_quotation_templates']));
    expect(SALES_EMPLOYEE_PERMISSIONS).not.toContain('view_sales_margins');
    expect(SALES_EMPLOYEE_PERMISSIONS).not.toContain('manage_quotation_templates');
  });
});

describe('quotations with templates and optional products', () => {
  it('fills a new quotation from a template: lines, optional products, validity and terms', async () => {
    const conn = fakeConn(common(orderRow()));
    const { service, templates } = build(conn);
    (templates.find as jest.Mock).mockResolvedValue({
      id: 't1', name: 'Standard kit', is_active: true, validity_days: 10, notes: null, terms: 'Paid in 30 days',
      lines: [
        { display_type: 'section', is_optional: false, product_id: null, name: 'Kit', quantity: 0, discount_percent: 0 },
        { display_type: null, is_optional: false, product_id: 'p1', name: null, quantity: '2', discount_percent: '0' },
        { display_type: null, is_optional: true, product_id: 'p2', name: null, quantity: '1', discount_percent: '0' },
      ],
    });
    await service.create(admin, { customer_id: 'k1', template_id: 't1' });
    const order = inserts(conn, 'sales_orders')[0]!;
    expect(order[8]).toBe(validityDate(today(), 10));
    expect(order[15]).toBe('Paid in 30 days');
    expect(order[20]).toBe('t1');
    expect(inserts(conn, 'sales_order_lines').map((p) => p![3])).toEqual([null, 'p1']);
    const options = inserts(conn, 'sales_order_options');
    expect(options.map((p) => [p![2], p![5]])).toEqual([['p2', 100]]);
  });

  it('refuses an archived template', async () => {
    const conn = fakeConn(common(orderRow()));
    const { service, templates } = build(conn);
    (templates.find as jest.Mock).mockResolvedValue({ id: 't1', name: 'Old', is_active: false, lines: [] });
    await expect(service.create(admin, { customer_id: 'k1', template_id: 't1' })).rejects.toThrow(/archived/);
  });

  it('moves an optional product into the lines when the customer takes it', async () => {
    const conn = fakeConn([
      [/SELECT \* FROM sales_order_options WHERE order_id/, () => [OPTION]],
      ...common(orderRow(), [TEFF_LINE]),
    ]);
    const { service } = build(conn);
    await service.addOption(admin, 'o1', OPTION.id);
    expect(inserts(conn, 'sales_order_lines').map((p) => p![3])).toEqual(['p1', 'p2']);
    expect(conn.calls.some((c) => /DELETE FROM sales_order_options WHERE order_id/.test(c.sql))).toBe(true);
    expect(inserts(conn, 'sales_order_options')).toEqual([]);
    await expect(service.addOption(admin, 'o1', '0f000000-0000-4000-8000-000000000999')).rejects.toThrow(/not on this quotation/);
  });

  it('keeps optional products as they are once the order is confirmed', async () => {
    const conn = fakeConn(common(orderRow({ state: 'sale', confirmed_at: '2026-12-01' }), [TEFF_LINE]));
    const { service } = build(conn);
    await expect(service.update(admin, 'o1', { options: [] })).rejects.toThrow(BadRequestException);
    await expect(service.addOption(admin, 'o1', OPTION.id)).rejects.toThrow(/optional products are added while it is a quotation/);
  });

  it('shows cost and margin only to people allowed to see margins', async () => {
    const conn = fakeConn([
      [/SELECT id, cost_price FROM products/, () => [{ id: 'p1', cost_price: '60' }]],
      ...common(orderRow(), [TEFF_LINE]),
    ]);
    const { service } = build(conn);
    const full = await service.get(admin, 'o1') as Record<string, any>;
    expect(full.lines[0].margin).toEqual({ cost: 120, margin: 80, margin_percent: 40 });
    expect(full.margin).toMatchObject({ margin: 80, margin_percent: 40 });
    const own = await service.get({ ...admin, user: { ...admin.user, permissions: SALES_EMPLOYEE_PERMISSIONS, role: 'employee' } } as CatalogContext, 'o1') as Record<string, any>;
    expect(own.margin).toBeUndefined();
    expect(own.lines[0].margin).toBeUndefined();
  });
});

describe('quotation templates', () => {
  const tplConn = (used: boolean) => fakeConn([
    ...scope,
    [/SELECT \* FROM sales_quotation_templates WHERE id = \$1/, () => [{ id: 't1', name: 'Kit', company_id: 'c1', branch_id: null, is_active: true }]],
    [/FROM sales_quotation_template_lines l LEFT JOIN products/, () => []],
    [/SELECT 1 FROM sales_orders WHERE template_id/, () => (used ? [{ '?column?': 1 }] : [])],
    [/FROM products WHERE id = ANY/, () => [{ id: 'p1', name: 'Teff', company_id: 'c1', branch_id: null, is_active: true, can_be_sold: true, has_variants: false }]],
    [/INSERT INTO sales_quotation_templates/, () => [{ id: 't1' }]],
  ]);
  const svc = (conn: ReturnType<typeof fakeConn>) => new SalesTemplatesService(
    { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService,
    { record: jest.fn() } as unknown as ActivityTimelineService,
  );

  it('saves lines in order and refuses products that are not sold', async () => {
    const conn = tplConn(false);
    await svc(conn).create(admin, { name: 'Kit', validity_days: 15, lines: [
      { display_type: 'section', name: 'Kit' }, { product_id: 'p1', quantity: 2 }, { product_id: 'p1', quantity: 1, is_optional: true },
    ] });
    expect(inserts(conn, 'sales_quotation_template_lines').map((p) => [p![1], p![2], p![3], p![4]])).toEqual([
      [10, false, 'section', null], [20, false, null, 'p1'], [30, true, null, 'p1'],
    ]);
    await expect(svc(tplConn(false)).create(admin, { name: 'Bad', lines: [{ product_id: 'p9', quantity: 1 }] })).rejects.toThrow(/not found/);
    await expect(svc(tplConn(false)).create(admin, { name: ' ', lines: [] })).rejects.toThrow(/name/);
  });

  it('archives a template quotations use and deletes one nobody used', async () => {
    const used = tplConn(true);
    expect(await svc(used).remove(admin, 't1')).toEqual({ id: 't1', archived: true });
    expect(used.calls.some((c) => /DELETE FROM sales_quotation_templates/.test(c.sql))).toBe(false);
    const unused = tplConn(false);
    expect(await svc(unused).remove(admin, 't1')).toEqual({ id: 't1', deleted: true });
  });
});
