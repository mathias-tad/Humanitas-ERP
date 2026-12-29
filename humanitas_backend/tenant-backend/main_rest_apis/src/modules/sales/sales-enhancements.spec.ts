import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { InvoicesService } from '../invoicing/invoices.service';
import type { CatalogContext } from '../../common/records/record-context';
import { SalesPortalService } from './sales-portal.service';
import { SalesTaxRulesService } from './sales-tax-rules.service';
import { SalesPhoneOrdersService } from './sales-phone-orders.service';
import { SalesFxService } from './sales-fx.service';
import { downPaymentAmount, downPaymentDeduction } from './sales.rules';
import {
  ALL_SALES_PERMISSIONS, PORTAL_PERMISSIONS, CARRIER_PERMISSIONS, TAX_RULE_PERMISSIONS,
  PHONE_ORDER_PERMISSIONS, DOWN_PAYMENT_PERMISSIONS,
} from './sales.permissions';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[] = []) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  return { query, calls, transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn({ query })) };
}

const scope: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
];

const admin: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'admin@example.com', tenantId: 't1', tenantSlug: 'test-tenant', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

// ── Down payment rules (pure) ──────────────────────────────────────────────────

describe('downPaymentAmount', () => {
  it('computes a fixed down payment', () => {
    const result = downPaymentAmount({ dp_type: 'fixed', dp_value: 500, order_total: 2000 });
    expect('amount' in result ? result.amount : null).toBe(500);
  });

  it('computes a percentage down payment', () => {
    const result = downPaymentAmount({ dp_type: 'percentage', dp_value: 25, order_total: 2000 });
    expect('amount' in result ? result.amount : null).toBe(500);
  });

  it('returns error for percentage > 100', () => {
    const result = downPaymentAmount({ dp_type: 'percentage', dp_value: 150, order_total: 1000 });
    expect('error' in result).toBe(true);
  });

  it('returns error for fixed > order total', () => {
    const result = downPaymentAmount({ dp_type: 'fixed', dp_value: 3000, order_total: 2000 });
    expect('error' in result).toBe(true);
  });

  it('rounds to 2 decimals', () => {
    const result = downPaymentAmount({ dp_type: 'percentage', dp_value: 33.33, order_total: 100 });
    expect('amount' in result ? result.amount : null).toBe(33.33);
  });
});

describe('downPaymentDeduction', () => {
  it('sums posted down payments', () => {
    const dps = [
      { invoice_state: 'posted', dp_amount: 100 },
      { invoice_state: 'posted', dp_amount: 200 },
      { invoice_state: 'draft', dp_amount: 50 },
    ];
    expect(downPaymentDeduction(dps)).toBe(300);
  });

  it('returns 0 for no down payments', () => {
    expect(downPaymentDeduction([])).toBe(0);
  });
});

// ── Permissions ─────────────────────────────────────────────────────────────────

describe('Sales permissions (rule 27)', () => {
  it('every new permission is in ALL_SALES_PERMISSIONS', () => {
    const all = new Set(ALL_SALES_PERMISSIONS);
    for (const p of Object.values(PORTAL_PERMISSIONS)) expect(all.has(p)).toBe(true);
    for (const p of Object.values(CARRIER_PERMISSIONS)) expect(all.has(p)).toBe(true);
    for (const p of Object.values(TAX_RULE_PERMISSIONS)) expect(all.has(p)).toBe(true);
    for (const p of Object.values(PHONE_ORDER_PERMISSIONS)) expect(all.has(p)).toBe(true);
    for (const p of Object.values(DOWN_PAYMENT_PERMISSIONS)) expect(all.has(p)).toBe(true);
  });

  it('no duplicate permissions', () => {
    const seen = new Set<string>();
    for (const p of ALL_SALES_PERMISSIONS) {
      expect(seen.has(p)).toBe(false);
      seen.add(p);
    }
  });
});

// ── Portal service ──────────────────────────────────────────────────────────────

describe('SalesPortalService', () => {
  const ORDER = { id: 'o1', name: 'S00001', state: 'sent', company_id: 'c1', branch_id: null, salesperson_id: 'u1', created_by: 'u1' };

  function buildPortal(extraRoutes: Route[] = []) {
    const conn = fakeConn([
      ...scope,
      [/FROM sales_orders WHERE id = \$1/, () => [ORDER]],
      [/INSERT INTO sales_portal_tokens/, (p) => [{ id: 'pt1', token: p[1], expires_at: p[2] }]],
      [/FROM sales_portal_tokens WHERE order_id/, () => []],
      ...extraRoutes,
    ]);
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    const invoices = { sellerFor: jest.fn().mockResolvedValue({}) } as unknown as InvoicesService;
    return { svc: new SalesPortalService(db, timeline, invoices), conn, timeline };
  }

  it('generates a portal token for a quotation', async () => {
    const { svc } = buildPortal();
    const result = await svc.generateToken(admin, 'o1');
    expect(result.token).toBeTruthy();
    expect(result.portal_url).toContain('/portal/');
    expect(result.expires_at).toBeTruthy();
  });

  it('refuses to generate a token for a confirmed order', async () => {
    const confirmed = { ...ORDER, state: 'sale' };
    const conn = fakeConn([...scope, [/FROM sales_orders WHERE id = \$1/, () => [confirmed]]]);
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    const invoices = {} as InvoicesService;
    const svc = new SalesPortalService(db, timeline, invoices);
    await expect(svc.generateToken(admin, 'o1')).rejects.toThrow(BadRequestException);
  });

  it('lists tokens for an order (calls the right query)', async () => {
    const { svc, conn } = buildPortal();
    await svc.listTokens(admin, 'o1');
    const tokenQuery = conn.calls.find((c: { sql: string }) => c.sql.includes('sales_portal_tokens') && c.sql.includes('order_id'));
    expect(tokenQuery).toBeTruthy();
  });
});

// ── Tax rules service ───────────────────────────────────────────────────────────

describe('SalesTaxRulesService', () => {
  function buildTaxRules(extraRoutes: Route[] = []) {
    const conn = fakeConn([
      ...scope,
      [/count\(\*\).*FROM sales_tax_rules/, () => [{ count: 2 }]],
      [/SELECT r\.\*/, () => [
        { id: 'tr1', name: 'GST 18%', code: 'GST18', tax_type: 'gst', rate: '18', active: true, is_compound: false, is_group: false, company_id: 'c1' },
        { id: 'tr2', name: 'State Tax', code: 'ST5', tax_type: 'state', rate: '5', active: true, is_compound: false, is_group: false, company_id: 'c1' },
      ]],
      [/SELECT \* FROM sales_tax_rules WHERE id = \$1/, (p) => {
        if (p[0] === 'tr1') return [{ id: 'tr1', name: 'GST 18%', code: 'GST18', tax_type: 'gst', rate: '18', active: true, is_compound: false, is_group: false, company_id: 'c1', branch_id: null }];
        return [];
      }],
      [/FROM sales_tax_rule_components c JOIN sales_tax_rules/, () => []],
      [/SELECT id FROM sales_tax_rules WHERE code/, () => []],
      [/INSERT INTO sales_tax_rules/, () => [{ id: 'tr3', name: 'New', code: 'NEW' }]],
      [/UPDATE sales_tax_rules/, () => []],
      ...extraRoutes,
    ]);
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    return { svc: new SalesTaxRulesService(db, timeline), conn };
  }

  it('lists tax rules with pagination', async () => {
    const { svc } = buildTaxRules();
    const result = await svc.list(admin, { page: 1, limit: 10 });
    expect(result.meta.total).toBe(2);
    expect(result.data).toHaveLength(2);
  });

  it('gets a single tax rule', async () => {
    const { svc } = buildTaxRules();
    const result = await svc.get(admin, 'tr1');
    expect(result.code).toBe('GST18');
  });

  it('throws NotFoundException for missing tax rule', async () => {
    const { svc } = buildTaxRules();
    await expect(svc.get(admin, 'missing')).rejects.toThrow(NotFoundException);
  });

  it('creates a tax rule', async () => {
    const { svc, conn } = buildTaxRules();
    const result = await svc.create(admin, { name: 'New', code: 'NEW', tax_type: 'vat', rate: 10 });
    expect(result.id).toBe('tr3');
    expect(conn.query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO sales_tax_rules'), expect.any(Array));
  });

  it('refuses duplicate tax code', async () => {
    const conn = fakeConn([
      ...scope,
      [/SELECT id FROM sales_tax_rules WHERE code/, () => [{ id: 'existing' }]],
    ]);
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    const svc = new SalesTaxRulesService(db, timeline);
    await expect(svc.create(admin, { name: 'Dup', code: 'GST18', tax_type: 'gst', rate: 18 })).rejects.toThrow(BadRequestException);
  });

  it('computes simple tax', async () => {
    const conn = fakeConn([[/FROM sales_tax_rules WHERE id = \$1/, () => [{ id: 'tr1', rate: '15', is_compound: false, is_group: false, name: 'VAT 15%', code: 'VAT15' }]]]);
    const svc = new SalesTaxRulesService({} as DatabaseService, {} as ActivityTimelineService);
    const result = await svc.computeTax(conn, 'tr1', 1000);
    expect(result.tax_amount).toBe(150);
    expect(result.breakdown).toHaveLength(1);
  });

  it('computes group tax (sum of children)', async () => {
    const conn = fakeConn([
      [/FROM sales_tax_rules WHERE id = \$1/, () => [{ id: 'tr1', rate: '0', is_compound: false, is_group: true, name: 'GST', code: 'GST' }]],
      [/FROM sales_tax_rule_components c JOIN sales_tax_rules/, () => [
        { id: 'c1', rate: '9', name: 'CGST', code: 'CGST9', active: true },
        { id: 'c2', rate: '9', name: 'SGST', code: 'SGST9', active: true },
      ]],
    ]);
    const svc = new SalesTaxRulesService({} as DatabaseService, {} as ActivityTimelineService);
    const result = await svc.computeTax(conn, 'tr1', 1000);
    expect(result.tax_amount).toBe(180);
    expect(result.breakdown).toHaveLength(2);
  });

  it('computes compound tax (cascading)', async () => {
    const conn = fakeConn([
      [/FROM sales_tax_rules WHERE id = \$1/, () => [{ id: 'tr1', rate: '0', is_compound: true, is_group: false, name: 'Compound', code: 'CMP' }]],
      [/FROM sales_tax_rule_components c JOIN sales_tax_rules/, () => [
        { id: 'c1', rate: '10', name: 'Base', code: 'BASE', active: true },
        { id: 'c2', rate: '5', name: 'OnTop', code: 'ONTOP', active: true },
      ]],
    ]);
    const svc = new SalesTaxRulesService({} as DatabaseService, {} as ActivityTimelineService);
    const result = await svc.computeTax(conn, 'tr1', 1000);
    // 10% of 1000 = 100, then 5% of 1100 = 55 → total 155
    expect(result.tax_amount).toBe(155);
    expect(result.breakdown[0].amount).toBe(100);
    expect(result.breakdown[1].amount).toBe(55);
  });
});

// ── Phone orders service ────────────────────────────────────────────────────────

describe('SalesPhoneOrdersService', () => {
  function buildPhoneOrders(extraRoutes: Route[] = []) {
    const conn = fakeConn([
      ...scope,
      [/count\(\*\).*FROM sales_phone_orders/, () => [{ count: 1 }]],
      [/FROM sales_phone_orders po/, () => [{ id: 'po1', state: 'draft', company_id: 'c1', branch_id: null, transcript: 'Test call' }]],
      [/INSERT INTO sales_phone_orders/, () => [{ id: 'po2', state: 'draft' }]],
      [/SELECT \* FROM sales_phone_orders WHERE id = \$1/, (p) => {
        if (p[0] === 'po1') return [{ id: 'po1', state: 'draft', company_id: 'c1', branch_id: null }];
        return [];
      }],
      [/UPDATE sales_phone_orders/, () => []],
      [/SELECT id, name FROM sales_orders WHERE id/, () => [{ id: 'so1', name: 'S00001' }]],
      ...extraRoutes,
    ]);
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    return { svc: new SalesPhoneOrdersService(db, timeline), conn };
  }

  it('creates a phone order', async () => {
    const { svc } = buildPhoneOrders();
    const result = await svc.create(admin, { transcript: 'Customer wants 50kg teff' });
    expect(result.id).toBe('po2');
  });

  it('refuses invalid state transition', async () => {
    const { svc } = buildPhoneOrders();
    await expect(svc.update(admin, 'po1', { state: 'converted' })).rejects.toThrow(BadRequestException);
  });

  it('allows draft -> confirmed', async () => {
    const { svc } = buildPhoneOrders();
    await expect(svc.update(admin, 'po1', { state: 'confirmed' })).resolves.toBeTruthy();
  });

  it('links a phone order to a sales order', async () => {
    const { svc } = buildPhoneOrders();
    const result = await svc.linkToOrder(admin, 'po1', 'so1');
    expect(result.linked).toBe(true);
    expect(result.order_name).toBe('S00001');
  });

  it('throws for missing phone order', async () => {
    const conn = fakeConn([
      ...scope,
      [/FROM sales_phone_orders po/, () => []],
    ]);
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
    const svc = new SalesPhoneOrdersService(db, timeline);
    await expect(svc.get(admin, 'missing')).rejects.toThrow(NotFoundException);
  });
});

// ── FX service ──────────────────────────────────────────────────────────────────

describe('SalesFxService', () => {
  function buildFx(extraRoutes: Route[] = []) {
    const conn = fakeConn([
      ...scope,
      [/SELECT rate, rate_date FROM currency_exchange_rates/, (p) => {
        if (p[0] === 'USD' && p[1] === 'ETB') return [{ rate: '55.5000000000', rate_date: '2027-01-05' }];
        return [];
      }],
      [/count\(\*\).*FROM currency_exchange_rates/, () => [{ count: 1 }]],
      [/SELECT \* FROM currency_exchange_rates/, () => [{ id: 'fx1', from_currency: 'USD', to_currency: 'ETB', rate: '55.5', rate_date: '2027-01-05', source: 'manual' }]],
      [/SELECT id FROM currency_exchange_rates WHERE from_currency/, () => []],
      [/INSERT INTO currency_exchange_rates/, () => [{ id: 'fx2', from_currency: 'USD', to_currency: 'ETB', rate: '56.0', rate_date: '2027-01-06' }]],
      ...extraRoutes,
    ]);
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    return { svc: new SalesFxService(db), conn };
  }

  it('returns rate 1 for same currency', async () => {
    const conn = fakeConn();
    const svc = new SalesFxService({} as DatabaseService);
    const result = await svc.getRate(conn, 'ETB', 'ETB');
    expect(result.rate).toBe(1);
  });

  it('gets an exchange rate', async () => {
    const { conn } = buildFx();
    const svc = new SalesFxService({} as DatabaseService);
    const result = await svc.getRate(conn, 'USD', 'ETB');
    expect(result.rate).toBe(55.5);
  });

  it('throws NotFoundException when no rate exists', async () => {
    const conn = fakeConn([
      [/SELECT rate, rate_date FROM currency_exchange_rates/, () => []],
    ]);
    const svc = new SalesFxService({} as DatabaseService);
    await expect(svc.getRate(conn, 'JPY', 'GBP')).rejects.toThrow(NotFoundException);
  });

  it('converts an amount', async () => {
    const { conn } = buildFx();
    const svc = new SalesFxService({} as DatabaseService);
    const result = await svc.convert(conn, 100, 'USD', 'ETB');
    expect(result.converted_amount).toBe(5550);
    expect(result.rate).toBe(55.5);
  });

  it('same currency conversion returns same amount', async () => {
    const conn = fakeConn();
    const svc = new SalesFxService({} as DatabaseService);
    const result = await svc.convert(conn, 100, 'ETB', 'ETB');
    expect(result.converted_amount).toBe(100);
  });

  it('sets an exchange rate', async () => {
    const { svc } = buildFx();
    const result = await svc.setRate(admin, { from_currency: 'USD', to_currency: 'ETB', rate: 56.0, rate_date: '2027-01-06' });
    expect(result.id).toBe('fx2');
  });

  it('lists exchange rates', async () => {
    const { svc } = buildFx();
    const result = await svc.listRates(admin, {});
    expect(result.meta.total).toBe(1);
  });
});

// ── Scope migration idempotency ─────────────────────────────────────────────────

describe('Scope migration SQL', () => {
  it('the scope migration file exists', () => {
    const fs = require('fs');
    const path = require('path');
    const migPath = path.join(__dirname, '../../migrations/tenant/20270106000101_sales_enhancements_scope.sql');
    expect(fs.existsSync(migPath)).toBe(true);
  });

  it('the scope migration references all new tables', () => {
    const fs = require('fs');
    const path = require('path');
    const sql = fs.readFileSync(path.join(__dirname, '../../migrations/tenant/20270106000101_sales_enhancements_scope.sql'), 'utf8');
    expect(sql).toContain('sales_carriers');
    expect(sql).toContain('sales_phone_orders');
    expect(sql).toContain('sales_order_down_payments');
    expect(sql).toContain('sales_portal_tokens');
    expect(sql).toContain('portal_payment_transactions');
    expect(sql).toContain('payment_providers');
    expect(sql).toContain('currency_exchange_rates');
    expect(sql).toContain('sales_tax_rules');
  });
});
