import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { InvoicesService } from '../invoicing/invoices.service';
import { SalesPortalService, registerPortalPage, getPortalPages } from './sales-portal.service';
import type { CatalogContext } from '../../common/records/record-context';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  return { query, calls };
}

const scope: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }, { id: 'c2' }]],
];

const admin: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 'test-co', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const limited: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 'test-co', role: 'employee', permissions: ['view_sales_orders'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const ORDER_DRAFT = { id: 'o1', name: 'S00001', state: 'draft', customer_id: 'k1', customer_name: 'Abebe Trading PLC',
  company_id: 'c1', branch_id: null, salesperson_id: 'u1', created_by: 'u1', order_date: '2026-12-01',
  validity_date: '2026-12-31', commitment_date: null, currency: 'ETB', customer_reference: null,
  amount_untaxed: '100', amount_tax: '15', amount_total: '115', notes: null, terms: null, confirmed_at: null,
  transaction_type: 'B2B', price_list_id: 'pl1' };

const ORDER_CONFIRMED = { ...ORDER_DRAFT, state: 'sale', confirmed_at: '2026-12-01' };

function build(conn: ReturnType<typeof fakeConn>, masterConn?: ReturnType<typeof fakeConn>) {
  const mc = masterConn ?? fakeConn([[/FROM tenants WHERE slug/, () => [{ id: 't1', database_name: 'tenant_test' }]]]);
  const db = {
    getTenantConnectionById: jest.fn().mockResolvedValue(conn),
    getTenantConnection: jest.fn().mockResolvedValue(conn),
    masterDataSource: { query: mc.query },
  } as unknown as DatabaseService;
  const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
  const invoices = {
    sellerFor: jest.fn(async () => ({
      legal_name: 'Seller PLC', tin: '0099887766', vat_number: 'VAT-1', city: 'Addis Ababa',
    })),
  } as unknown as InvoicesService;
  return { service: new SalesPortalService(db, timeline, invoices), timeline, invoices };
}

describe('registerPortalPage', () => {
  it('registers and retrieves portal pages', () => {
    registerPortalPage('test_page', { path: '/test', label: 'Test', module: 'sales' });
    const pages = getPortalPages();
    expect(pages.find((p) => p.key === 'test_page')).toBeDefined();
  });
});

describe('SalesPortalService', () => {
  describe('generateToken', () => {
    it('creates a token for a draft quotation', async () => {
      const conn = fakeConn([
        ...scope,
        [/FROM sales_orders WHERE id = \$1/, () => [ORDER_DRAFT]],
        [/INSERT INTO sales_portal_tokens/, () => []],
      ]);
      const { service, timeline } = build(conn);
      const result = await service.generateToken(admin, 'o1');
      expect(result.token).toHaveLength(64);
      expect(result.portal_url).toContain('test-co');
      expect(timeline.record).toHaveBeenCalled();
    });

    it('rejects a confirmed order', async () => {
      const conn = fakeConn([
        ...scope,
        [/FROM sales_orders WHERE id = \$1/, () => [ORDER_CONFIRMED]],
      ]);
      const { service } = build(conn);
      await expect(service.generateToken(admin, 'o1')).rejects.toThrow(BadRequestException);
    });

    it('throws 404 for invisible order', async () => {
      const conn = fakeConn([
        ...scope,
        [/FROM sales_orders WHERE id = \$1/, () => [{ ...ORDER_DRAFT, company_id: 'other' }]],
      ]);
      const { service } = build(conn);
      await expect(service.generateToken(limited, 'o1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('listTokens', () => {
    it('returns tokens for an order', async () => {
      const token = { id: 'tk1', token: 'abc123', expires_at: '2027-01-01', used_at: null, signer_name: null, created_at: '2026-12-01' };
      const conn = fakeConn([
        ...scope,
        [/FROM sales_orders WHERE id = \$1/, () => [ORDER_DRAFT]],
        [/FROM sales_portal_tokens WHERE order_id/, () => [token]],
      ]);
      const { service } = build(conn);
      const result = await service.listTokens(admin, 'o1');
      expect(result).toHaveLength(1);
      expect(result[0].token).toBe('abc123');
    });
  });

  describe('getQuoteByToken', () => {
    it('returns quote data for a valid token', async () => {
      const lines = [{ id: 'l1', display_type: null, name: 'Teff', quantity: '10', unit_price: '100', discount_percent: '0',
        line_total: '1000', discount_amount: '0', excise_amount: '0', pre_tax_value: '1000', tax_amount: '150', total: '1150' }];
      const portal = { id: 'tk1', order_id: 'o1', token: 'valid', expires_at: new Date(Date.now() + 86400000).toISOString(), used_at: null };
      const conn = fakeConn([
        [/FROM sales_portal_tokens WHERE token = \$1/, () => [portal]],
        [/FROM sales_orders WHERE id = \$1/, () => [ORDER_DRAFT]],
        [/FROM sales_order_lines l/, () => lines],
        [/FROM sales_order_options op/, () => []],
      ]);
      const { service, invoices } = build(conn);
      const result = await service.getQuoteByToken('test-co', 'valid');
      expect(result.name).toBe('S00001');
      expect(result.lines).toHaveLength(1);
      expect(invoices.sellerFor).toHaveBeenCalled();
    });

    it('throws 404 for invalid token', async () => {
      const conn = fakeConn([
        [/FROM sales_portal_tokens WHERE token = \$1/, () => []],
      ]);
      const { service } = build(conn);
      await expect(service.getQuoteByToken('test-co', 'invalid')).rejects.toThrow(NotFoundException);
    });

    it('rejects expired token', async () => {
      const portal = { id: 'tk1', order_id: 'o1', token: 'expired', expires_at: new Date(Date.now() - 86400000).toISOString(), used_at: null };
      const conn = fakeConn([
        [/FROM sales_portal_tokens WHERE token = \$1/, () => [portal]],
      ]);
      const { service } = build(conn);
      await expect(service.getQuoteByToken('test-co', 'expired')).rejects.toThrow(BadRequestException);
    });

    it('rejects already-used token', async () => {
      const portal = { id: 'tk1', order_id: 'o1', token: 'used', expires_at: new Date(Date.now() + 86400000).toISOString(), used_at: '2026-12-01' };
      const conn = fakeConn([
        [/FROM sales_portal_tokens WHERE token = \$1/, () => [portal]],
      ]);
      const { service } = build(conn);
      await expect(service.getQuoteByToken('test-co', 'used')).rejects.toThrow(BadRequestException);
    });
  });

  describe('acceptQuote', () => {
    it('marks the quote as accepted with signature', async () => {
      const portal = { id: 'tk1', order_id: 'o1', token: 'valid', expires_at: new Date(Date.now() + 86400000).toISOString(), used_at: null };
      const masterConn = fakeConn([[/FROM tenants WHERE slug/, () => [{ id: 't1', database_name: 'tenant_test' }]]]);
      const conn = fakeConn([
        [/FROM sales_portal_tokens WHERE token = \$1/, () => [portal]],
        [/FROM sales_orders WHERE id = \$1/, () => [ORDER_DRAFT]],
        [/UPDATE sales_portal_tokens SET used_at/, () => []],
        [/UPDATE sales_orders SET state = 'sale'/, () => []],
      ]);
      const { service, timeline } = build(conn, masterConn);
      const result = await service.acceptQuote('test-co', 'valid', 'Abebe Kebede', 'base64sig', '127.0.0.1');
      expect(result.accepted).toBe(true);
      expect(result.signer_name).toBe('Abebe Kebede');
      expect(timeline.record).toHaveBeenCalled();
    });

    it('rejects if order is already confirmed', async () => {
      const portal = { id: 'tk1', order_id: 'o1', token: 'valid', expires_at: new Date(Date.now() + 86400000).toISOString(), used_at: null };
      const conn = fakeConn([
        [/FROM sales_portal_tokens WHERE token = \$1/, () => [portal]],
        [/FROM sales_orders WHERE id = \$1/, () => [ORDER_CONFIRMED]],
      ]);
      const { service } = build(conn);
      await expect(service.acceptQuote('test-co', 'valid', 'Abebe', 'sig', '127.0.0.1')).rejects.toThrow(BadRequestException);
    });
  });
});
