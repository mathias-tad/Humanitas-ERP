import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { InvoicesService } from '../invoicing/invoices.service';
import { SubscriptionsService } from './subscriptions.service';
import { ALL_SALES_PERMISSIONS } from './sales.permissions';
import { PERMISSION_CATALOG } from '../roles/permission-catalog';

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

const CUSTOMER = { id: 'k1', name: 'Abebe Trading', is_customer: true, is_active: true, company_id: 'c1' };
const TEFF = { id: 'p1', name: 'Teff', item_code: 'P001', invoice_description: 'Teff 50kg', uom_id: 'kg', mor_code: 'KLG',
  nature_of_supply: null, harmonization_code: null, tax_code: 'VAT15', excise_rate: '0', sales_price: '100' };

const subRow = (over: Record<string, unknown> = {}) => ({
  id: 's1', name: 'SUB/2026/00001', state: 'active', customer_id: 'k1', plan_id: null,
  recurrence_unit: 'month', recurrence_every: 1, billing_mode: 'advance', invoice_mode: 'draft',
  start_date: '2026-01-01', end_date: null, next_invoice_date: '2026-02-01',
  auto_renew: true, renewal_days: 30, transaction_type: 'B2B', currency: 'ETB', payment_terms_days: 0,
  salesperson_id: 'u1', mrr: '250', company_id: 'c1', branch_id: null, ...over,
});

const subLine = (over: Record<string, unknown> = {}) => ({
  id: 'sl1', subscription_id: 's1', sequence: 10, display_type: null, product_id: 'p1',
  name: 'Teff', item_code: 'P001', invoice_description: 'Teff 50kg', uom_id: 'kg', unit_code: 'KLG',
  nature_of_supply: null, harmonization_code: null, tax_code: 'VAT15', excise_rate: '0',
  quantity: '2', unit_price: '100', discount_percent: '0', ...over,
});

const common = (sub: Record<string, unknown>, lines: Record<string, unknown>[] = [subLine()]): Route[] => [
  ...scope,
  [/FROM contacts WHERE id = \$1/, () => [CUSTOMER]],
  [/FROM products p\s+LEFT JOIN uoms/, (p) => [TEFF].filter((x) => (p[0] as string[])?.includes(x.id) ?? true)],
  [/FROM subscription_plans WHERE id = \$1/, () => [{ id: 'plan1', recurrence_unit: 'month', recurrence_every: 1, billing_mode: 'advance', invoice_mode: 'draft', auto_renew: true, renewal_days: 30, minimum_term_months: 0, is_active: true }]],
  [/INSERT INTO subscription_sequences/, () => [{ n: 1 }]],
  [/INSERT INTO subscriptions/, () => [{ id: 's1' }]],
  [/SELECT \* FROM subscriptions WHERE id = \$1/, () => [sub]],
  [/FROM subscription_lines WHERE subscription_id = \$1 AND display_type IS NULL ORDER BY sequence/, () => lines.filter((l) => !l.display_type)],
  [/FROM subscription_lines WHERE subscription_id = \$1 ORDER BY sequence/, () => lines],
  [/FROM subscription_lines WHERE subscription_id = \$1 AND display_type IS NULL$/, () => lines.filter((l) => !l.display_type)],
  [/FROM subscription_invoices si JOIN/, () => []],
  [/FROM subscription_invoices WHERE subscription_id = \$1 AND period_start/, () => []],
  [/SELECT name FROM contacts WHERE id/, () => [{ name: 'Abebe Trading' }]],
  [/COUNT\(\*\)::int AS total FROM subscriptions/, () => [{ total: 1 }]],
  [/FROM subscriptions s LEFT JOIN contacts/, () => [sub]],
  [/INSERT INTO subscription_mrr_log/, () => [{ id: 'ml1' }]],
  [/UPDATE subscriptions SET/, () => [sub]],
  [/INSERT INTO subscription_invoices/, () => [{ id: 'si1' }]],
  [/SELECT mrr FROM subscriptions WHERE id/, () => [{ mrr: '250' }]],
  [/DELETE FROM subscription_lines/, () => []],
  [/INSERT INTO subscription_lines/, () => [{ id: 'sl1' }]],
  [/UPDATE subscriptions SET mrr/, () => []],
  [/FROM subscription_plans/, () => []],
];

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
  const hooks = new ModuleHooksService();
  const invoices = {
    createFromSource: jest.fn(async () => ({ id: 'inv1', amount_total: '250' })),
    post: jest.fn(async () => ({ id: 'inv1' })),
  } as unknown as InvoicesService;
  const service = new SubscriptionsService(db, timeline, hooks, invoices);
  service.onModuleInit();
  return { service, timeline, hooks, invoices, db };
}

describe('Subscriptions service', () => {
  it('lists subscriptions with pagination', async () => {
    const conn = fakeConn(common(subRow()));
    const { service } = build(conn);
    const result = await service.list(admin, { page: 1, limit: 40 });
    expect(result.meta.total).toBe(1);
    expect(result.data).toHaveLength(1);
  });

  it('creates a subscription with product lines', async () => {
    const conn = fakeConn(common(subRow({ state: 'draft' })));
    const { service } = build(conn);
    const result = await service.create(admin, {
      customer_id: 'k1', start_date: '2026-01-01',
      lines: [{ product_id: 'p1', quantity: 2, unit_price: 100 }],
    });
    expect(result).toBeTruthy();
    const insert = conn.calls.find((c) => /INSERT INTO subscriptions/.test(c.sql));
    expect(insert).toBeTruthy();
    const lineInsert = conn.calls.find((c) => /INSERT INTO subscription_lines/.test(c.sql));
    expect(lineInsert).toBeTruthy();
  });

  it('activate assigns a number, moves to active, and logs new MRR', async () => {
    const conn = fakeConn(common(subRow({ state: 'draft', name: null })));
    const { service, timeline } = build(conn);
    await service.activate(admin, 's1');
    const update = conn.calls.find((c) => /UPDATE subscriptions SET state = 'active'/.test(c.sql));
    expect(update).toBeTruthy();
    const mrrLog = conn.calls.find((c) => /INSERT INTO subscription_mrr_log/.test(c.sql));
    expect(mrrLog).toBeTruthy();
    expect(mrrLog!.params).toContain('new');
    expect(timeline.record).toHaveBeenCalled();
  });

  it('activate from paused logs reactivation', async () => {
    const conn = fakeConn(common(subRow({ state: 'paused', name: 'SUB/2026/00001' })));
    const { service } = build(conn);
    await service.activate(admin, 's1');
    const mrrLog = conn.calls.find((c) => /INSERT INTO subscription_mrr_log/.test(c.sql));
    expect(mrrLog!.params).toContain('reactivation');
  });

  it('pause moves active to paused', async () => {
    const conn = fakeConn(common(subRow({ state: 'active' })));
    const { service, timeline } = build(conn);
    await service.pause(admin, 's1');
    const update = conn.calls.find((c) => /UPDATE subscriptions SET state = 'paused'/.test(c.sql));
    expect(update).toBeTruthy();
    expect(timeline.record).toHaveBeenCalled();
  });

  it('pause rejects a draft subscription', async () => {
    const conn = fakeConn(common(subRow({ state: 'draft' })));
    const { service } = build(conn);
    await expect(service.pause(admin, 's1')).rejects.toThrow(BadRequestException);
  });

  it('close requires a close_reason and logs churn MRR', async () => {
    const conn = fakeConn(common(subRow({ state: 'active', mrr: '250' })));
    const { service } = build(conn);
    await service.close(admin, 's1', { close_reason: 'customer_request' });
    const update = conn.calls.find((c) => /UPDATE subscriptions SET state = 'closed'/.test(c.sql));
    expect(update).toBeTruthy();
    const mrrLog = conn.calls.find((c) => /INSERT INTO subscription_mrr_log/.test(c.sql) && c.sql.includes("'churn'"));
    expect(mrrLog).toBeTruthy();
    expect(Number(mrrLog!.params[2])).toBeLessThan(0);
  });

  it('close rejects a draft subscription', async () => {
    const conn = fakeConn(common(subRow({ state: 'draft' })));
    const { service } = build(conn);
    await expect(service.close(admin, 's1', { close_reason: 'customer_request' })).rejects.toThrow(BadRequestException);
  });

  it('generateInvoice creates an invoice via createFromSource and records the period', async () => {
    const conn = fakeConn(common(subRow({ state: 'active', next_invoice_date: '2026-02-01' })));
    const { service, invoices } = build(conn);
    await service.generateInvoice(admin, 's1');
    expect(invoices.createFromSource).toHaveBeenCalledTimes(1);
    const src = (invoices.createFromSource as jest.Mock).mock.calls[0][1];
    expect(src.source_model).toBe('subscription');
    expect(src.customer_id).toBe('k1');
    const periodInsert = conn.calls.find((c) => /INSERT INTO subscription_invoices/.test(c.sql));
    expect(periodInsert).toBeTruthy();
    const nextUpdate = conn.calls.find((c) => /UPDATE subscriptions SET next_invoice_date/.test(c.sql));
    expect(nextUpdate).toBeTruthy();
  });

  it('generateInvoice rejects duplicate period', async () => {
    const routes: Route[] = [
      ...common(subRow({ state: 'active', next_invoice_date: '2026-02-01' })),
    ];
    const idx = routes.findIndex(([re]) => re.toString().includes('subscription_invoices WHERE subscription_id = \\$1 AND period_start'));
    if (idx >= 0) routes[idx] = [/FROM subscription_invoices WHERE subscription_id = \$1 AND period_start/, () => [{ id: 'existing' }]];
    const conn = fakeConn(routes);
    const { service } = build(conn);
    await expect(service.generateInvoice(admin, 's1')).rejects.toThrow(/already exists/);
  });

  it('generateInvoice rejects paused subscriptions', async () => {
    const conn = fakeConn(common(subRow({ state: 'paused' })));
    const { service } = build(conn);
    await expect(service.generateInvoice(admin, 's1')).rejects.toThrow(BadRequestException);
  });

  it('remove only works on drafts', async () => {
    const conn = fakeConn([
      ...common(subRow({ state: 'active' })),
      [/DELETE FROM subscriptions/, () => []],
    ]);
    const { service } = build(conn);
    await expect(service.remove(admin, 's1')).rejects.toThrow(/draft/);
  });

  it('remove succeeds on a draft', async () => {
    const conn = fakeConn([
      ...common(subRow({ state: 'draft' })),
      [/DELETE FROM subscriptions/, () => []],
    ]);
    const { service } = build(conn);
    const result = await service.remove(admin, 's1');
    expect(result.deleted).toBe(true);
  });

  it('upsellDownsell logs expansion MRR movement', async () => {
    const updatedRoutes: Route[] = [
      ...common(subRow({ state: 'active', mrr: '250' })),
    ];
    const idx = updatedRoutes.findIndex(([re]) => re.toString().includes('SELECT mrr FROM subscriptions'));
    if (idx >= 0) updatedRoutes[idx] = [/SELECT mrr FROM subscriptions WHERE id/, () => [{ mrr: '400' }]];
    const conn = fakeConn(updatedRoutes);
    const { service } = build(conn);
    await service.upsellDownsell(admin, 's1', { lines: [{ product_id: 'p1', quantity: 4, unit_price: 100 }] });
    const mrrLog = conn.calls.find((c) => /INSERT INTO subscription_mrr_log/.test(c.sql) && c.params.includes('expansion'));
    expect(mrrLog).toBeTruthy();
  });

  it('renew only works from to_renew state', async () => {
    const conn = fakeConn(common(subRow({ state: 'active' })));
    const { service } = build(conn);
    await expect(service.renew(admin, 's1')).rejects.toThrow(/to renew/);
  });

  it('renew moves to_renew back to active for one more term and leaves the MRR alone', async () => {
    const conn = fakeConn(common(subRow({ state: 'to_renew', end_date: '2026-12-31', mrr: '250', recurrence_unit: 'year' })));
    const { service } = build(conn);
    await service.renew(admin, 's1');
    const update = conn.calls.find((c) => /UPDATE subscriptions SET state = 'active'/.test(c.sql));
    expect(update!.params[0]).toBe('2027-12-31');
    // Still billing throughout: a renewal is not a reactivation.
    expect(conn.calls.find((c) => /INSERT INTO subscription_mrr_log/.test(c.sql))).toBeUndefined();
  });

  it('activate after a renewal (to_renew) logs no MRR movement', async () => {
    const conn = fakeConn(common(subRow({ state: 'to_renew' })));
    const { service } = build(conn);
    await service.activate(admin, 's1');
    expect(conn.calls.find((c) => /INSERT INTO subscription_mrr_log/.test(c.sql))).toBeUndefined();
  });

  it('pause takes the MRR off (contraction) and closing a paused one logs no churn', async () => {
    const conn = fakeConn(common(subRow({ state: 'active', mrr: '250' })));
    const { service } = build(conn);
    await service.pause(admin, 's1');
    const log = conn.calls.find((c) => /INSERT INTO subscription_mrr_log/.test(c.sql));
    expect(log!.sql).toContain("'contraction'");
    expect(Number(log!.params[2])).toBe(-250);

    const conn2 = fakeConn(common(subRow({ state: 'paused', mrr: '250' })));
    await build(conn2).service.close(admin, 's1', { close_reason: 'customer_request' });
    expect(conn2.calls.find((c) => /INSERT INTO subscription_mrr_log/.test(c.sql))).toBeUndefined();
  });

  it('activate in arrears sets the first invoice at the end of the first period', async () => {
    const conn = fakeConn(common(subRow({ state: 'draft', name: null, billing_mode: 'arrears', next_invoice_date: null, start_date: '2026-01-15' })));
    const { service } = build(conn);
    await service.activate(admin, 's1');
    const update = conn.calls.find((c) => /UPDATE subscriptions SET state = 'active'/.test(c.sql));
    expect(update!.params).toContain('2026-02-15');
  });

  it('in arrears the invoice covers the period that just ended', async () => {
    const conn = fakeConn(common(subRow({ billing_mode: 'arrears', next_invoice_date: '2026-03-01' })));
    const { service } = build(conn);
    await service.generateInvoice(admin, 's1');
    const period = conn.calls.find((c) => /INSERT INTO subscription_invoices/.test(c.sql));
    expect(period!.params.slice(2, 4)).toEqual(['2026-02-01', '2026-03-01']);
  });

  it('claims the period before invoicing, so a second run on the same period stops', async () => {
    const routes: Route[] = [
      [/UPDATE subscriptions SET next_invoice_date = \$1, updated_at = now\(\) WHERE id = \$2 AND next_invoice_date/, () => []],
      ...common(subRow({ next_invoice_date: '2026-02-01' })),
    ];
    const conn = fakeConn(routes);
    const { service, invoices } = build(conn);
    await expect(service.generateInvoice(admin, 's1')).rejects.toThrow(/being invoiced already/);
    expect(invoices.createFromSource).not.toHaveBeenCalled();
  });

  it('gives the period back and notes the error when the invoice cannot be made', async () => {
    const conn = fakeConn(common(subRow({ next_invoice_date: '2026-02-01' })));
    const { service, invoices } = build(conn);
    (invoices.createFromSource as jest.Mock).mockRejectedValueOnce(new Error('Customer has no TIN'));
    await expect(service.generateInvoice(admin, 's1')).rejects.toThrow(/no TIN/);
    const back = conn.calls.find((c) => /last_invoice_error = \$2/.test(c.sql));
    expect(back!.params[0]).toBe('2026-02-01');
    expect(back!.params[1]).toContain('no TIN');
  });

  it('a posting failure keeps the draft and is noted, not swallowed', async () => {
    const conn = fakeConn(common(subRow({ next_invoice_date: '2026-02-01', invoice_mode: 'post' })));
    const { service, invoices, timeline } = build(conn);
    (invoices.post as jest.Mock).mockRejectedValueOnce(new Error('E-invoicing service is down'));
    await service.generateInvoice(admin, 's1');
    const err = conn.calls.find((c) => /SET last_invoice_error = \$1, updated_at = now\(\) WHERE id = \$2/.test(c.sql));
    expect(String(err!.params[0])).toContain('E-invoicing service is down');
    const notes = (timeline.record as jest.Mock).mock.calls.map((c) => JSON.stringify(c));
    expect(notes.some((n) => n.includes('stays a draft'))).toBe(true);
  });

  it('prorates the last period to the end of the contract and stops after it', async () => {
    const conn = fakeConn(common(subRow({ next_invoice_date: '2026-06-01', end_date: '2026-06-16' })));
    const { service, invoices } = build(conn);
    await service.generateInvoice(admin, 's1');
    const period = conn.calls.find((c) => /INSERT INTO subscription_invoices/.test(c.sql));
    expect(period!.params[4]).toBe(true);
    expect(Number(period!.params[5])).toBe(0.5);
    expect(invoices.createFromSource).toHaveBeenCalledTimes(1);

    const after = fakeConn(common(subRow({ next_invoice_date: '2026-07-01', end_date: '2026-06-16' })));
    await expect(build(after).service.generateInvoice(admin, 's1')).rejects.toThrow(/contract ended/);
  });

  it('MRR counts the line discount', async () => {
    const conn = fakeConn(common(subRow({ state: 'draft' }), [subLine({ discount_percent: '10' })]));
    const { service } = build(conn);
    await service.update(admin, 's1', { lines: [{ product_id: 'p1', quantity: 2, unit_price: 100, discount_percent: 10 }] } as any);
    const mrr = conn.calls.find((c) => /UPDATE subscriptions SET mrr = \$1/.test(c.sql));
    expect(Number(mrr!.params[0])).toBe(180);
  });

  it('the daily run acts as the company, so multi-company tenants get their invoices', async () => {
    const conn = fakeConn([
      [/FROM subscriptions WHERE state IN \('active', 'to_renew'\)\s+AND \(next_invoice_date/, () => [subRow({ company_id: 'c2' })]],
      ...common(subRow({ company_id: 'c2' })),
    ]);
    const { service, invoices } = build(conn);
    await service.processTenantSubscriptions('t1');
    expect(invoices.createFromSource).toHaveBeenCalledTimes(1);
    const ctx = (invoices.createFromSource as jest.Mock).mock.calls[0][0];
    expect(ctx.user.permissions).toEqual(['*']);
  });

  it('the daily run tells the salesperson about the invoice and about contracts that ended', async () => {
    const conn = fakeConn([
      [/FROM subscriptions WHERE state IN \('active', 'to_renew'\)\s+AND \(next_invoice_date/, () => [subRow()]],
      [/FROM subscriptions WHERE state IN \('active', 'to_renew'\) AND end_date IS NOT NULL AND end_date < \$1/, () => [subRow({ end_date: '2026-01-31' })]],
      ...common(subRow()),
    ]);
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const notifications = { createNotification: jest.fn(async (..._args: unknown[]) => ({})) };
    const invoices = { createFromSource: jest.fn(async () => ({ id: 'inv1', name: 'INV/2026/00007' })), post: jest.fn() } as unknown as InvoicesService;
    const service = new SubscriptionsService(db, { record: jest.fn() } as unknown as ActivityTimelineService, new ModuleHooksService(), invoices, notifications as any);
    await service.processTenantSubscriptions('t1');
    const types = notifications.createNotification.mock.calls.map((c: unknown[]) => (c[2] as { type: string }).type);
    expect(types).toEqual(['subscription_invoice_generated', 'subscription_expired']);
    expect(notifications.createNotification.mock.calls[0][1]).toBe('u1');
  });
});

describe('Subscription permissions in the catalog', () => {
  it('every subscription permission is in the catalog', () => {
    const catalogIds = new Set(PERMISSION_CATALOG.map((p) => p.id));
    const subPerms = ['view_subscriptions', 'edit_subscriptions', 'close_subscriptions', 'invoice_subscriptions', 'export_subscriptions'];
    for (const perm of subPerms) {
      expect(catalogIds.has(perm)).toBe(true);
    }
  });

  it('subscription AI knowledge migration includes all permissions', () => {
    const dir = path.join(__dirname, '..', '..', 'migrations', 'tenant');
    const sql = fs.readFileSync(path.join(dir, '20261211000202_ai_knowledge_subscriptions.sql'), 'utf8');
    for (const perm of ['view_subscriptions', 'edit_subscriptions', 'close_subscriptions', 'invoice_subscriptions']) {
      expect(sql).toContain(`"${perm}"`);
    }
  });
});
