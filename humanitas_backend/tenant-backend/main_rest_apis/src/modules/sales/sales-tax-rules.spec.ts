import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { SalesTaxRulesService } from './sales-tax-rules.service';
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
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const limited: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'employee', permissions: ['view_tax_rules'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const VAT_RULE = { id: 'tr1', name: 'GST 10%', code: 'GST10', tax_type: 'gst', rate: '10', active: true,
  is_compound: false, is_group: false, region: 'Karnataka', country_code: 'IN',
  applies_to: 'sale', include_in_price: false, sequence: 10, company_id: 'c1', branch_id: null };

const CGST = { id: 'tr2', name: 'CGST 9%', code: 'CGST9', tax_type: 'gst', rate: '9', active: true,
  is_compound: false, is_group: false, region: null, country_code: 'IN', applies_to: 'sale' };

const SGST = { id: 'tr3', name: 'SGST 9%', code: 'SGST9', tax_type: 'state', rate: '9', active: true,
  is_compound: false, is_group: false, region: 'Karnataka', country_code: 'IN', applies_to: 'sale' };

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
  return { service: new SalesTaxRulesService(db, timeline), timeline };
}

describe('SalesTaxRulesService', () => {
  describe('list', () => {
    it('returns paginated results', async () => {
      const conn = fakeConn([
        ...scope,
        [/count\(\*\)::int AS count FROM sales_tax_rules/, () => [{ count: 1 }]],
        [/FROM sales_tax_rules r.*ORDER BY/, () => [VAT_RULE]],
      ]);
      const { service } = build(conn);
      const result = await service.list(admin, {});
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });

    it('filters by country code', async () => {
      const conn = fakeConn([
        ...scope,
        [/count\(\*\)::int AS count FROM sales_tax_rules/, () => [{ count: 1 }]],
        [/FROM sales_tax_rules r.*ORDER BY/, () => [VAT_RULE]],
      ]);
      const { service } = build(conn);
      const result = await service.list(admin, { country_code: 'IN' });
      expect(result.data).toHaveLength(1);
    });
  });

  describe('get', () => {
    it('returns a tax rule with components', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_tax_rules WHERE id = \$1/, () => [VAT_RULE]],
        [/FROM sales_tax_rule_components c JOIN sales_tax_rules t/, () => []],
      ]);
      const { service } = build(conn);
      const result = await service.get(admin, 'tr1');
      expect(result.name).toBe('GST 10%');
      expect(result.components).toEqual([]);
    });

    it('throws 404 for invisible rule', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_tax_rules WHERE id = \$1/, () => [{ ...VAT_RULE, company_id: 'other' }]],
      ]);
      const { service } = build(conn);
      await expect(service.get(limited, 'tr1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('creates a new tax rule', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT id FROM sales_tax_rules WHERE code = \$1/, () => []],
        [/INSERT INTO sales_tax_rules/, () => [{ ...VAT_RULE, id: 'tr-new' }]],
      ]);
      const { service, timeline } = build(conn);
      const result = await service.create(admin, {
        name: 'GST 10%', code: 'GST10', tax_type: 'gst', rate: 10,
      });
      expect(result.id).toBe('tr-new');
      expect(timeline.record).toHaveBeenCalled();
    });

    it('rejects duplicate code', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT id FROM sales_tax_rules WHERE code = \$1/, () => [{ id: 'existing' }]],
      ]);
      const { service } = build(conn);
      await expect(service.create(admin, {
        name: 'GST 10%', code: 'GST10', tax_type: 'gst', rate: 10,
      })).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('updates a tax rule', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_tax_rules WHERE id = \$1/, () => [VAT_RULE]],
        [/UPDATE sales_tax_rules SET/, () => []],
        [/FROM sales_tax_rule_components c JOIN sales_tax_rules t/, () => []],
      ]);
      const { service, timeline } = build(conn);
      const result = await service.update(admin, 'tr1', { name: 'GST 12%', rate: 12 });
      expect(timeline.record).toHaveBeenCalled();
    });
  });

  describe('archive', () => {
    it('deactivates a tax rule', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_tax_rules WHERE id = \$1/, () => [VAT_RULE]],
        [/UPDATE sales_tax_rules SET active = false/, () => []],
      ]);
      const { service } = build(conn);
      const result = await service.archive(admin, 'tr1');
      expect(result.archived).toBe(true);
    });
  });

  describe('computeTax', () => {
    it('calculates simple percentage tax', async () => {
      const conn = fakeConn([
        [/SELECT \* FROM sales_tax_rules WHERE id = \$1 AND active = true/, () => [VAT_RULE]],
      ]);
      const { service } = build(conn);
      const result = await service.computeTax(conn, 'tr1', 1000);
      expect(result.tax_amount).toBe(100);
      expect(result.breakdown).toHaveLength(1);
      expect(result.breakdown[0].rate).toBe(10);
    });

    it('returns 0 for inactive rule', async () => {
      const conn = fakeConn([
        [/SELECT \* FROM sales_tax_rules WHERE id = \$1 AND active = true/, () => []],
      ]);
      const { service } = build(conn);
      const result = await service.computeTax(conn, 'tr1', 1000);
      expect(result.tax_amount).toBe(0);
    });

    it('calculates group tax (CGST + SGST)', async () => {
      const groupRule = { ...VAT_RULE, is_group: true, rate: '0', name: 'GST Group', code: 'GSTG' };
      const conn = fakeConn([
        [/SELECT \* FROM sales_tax_rules WHERE id = \$1 AND active = true/, () => [groupRule]],
        [/FROM sales_tax_rule_components c JOIN sales_tax_rules t/, () => [CGST, SGST]],
      ]);
      const { service } = build(conn);
      const result = await service.computeTax(conn, 'tr1', 1000);
      expect(result.tax_amount).toBe(180);
      expect(result.breakdown).toHaveLength(2);
      expect(result.breakdown[0].amount).toBe(90);
      expect(result.breakdown[1].amount).toBe(90);
    });

    it('calculates compound tax (stacking)', async () => {
      const compoundRule = { ...VAT_RULE, is_compound: true, rate: '0', name: 'Compound Tax' };
      const tax1 = { ...CGST, name: 'Tax A', rate: '10' };
      const tax2 = { ...SGST, name: 'Tax B', rate: '5' };
      const conn = fakeConn([
        [/SELECT \* FROM sales_tax_rules WHERE id = \$1 AND active = true/, () => [compoundRule]],
        [/FROM sales_tax_rule_components c JOIN sales_tax_rules t/, () => [tax1, tax2]],
      ]);
      const { service } = build(conn);
      const result = await service.computeTax(conn, 'tr1', 1000);
      expect(result.breakdown[0].amount).toBe(100);
      expect(result.breakdown[1].amount).toBe(55);
      expect(result.tax_amount).toBe(155);
    });
  });
});
