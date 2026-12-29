import 'reflect-metadata';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { SalesPhoneOrdersService } from './sales-phone-orders.service';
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
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'employee', permissions: ['view_phone_orders'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const PHONE_ORDER = { id: 'po1', call_id: null, order_id: null, caller_name: null, caller_phone: '+251911000000',
  transcript: 'Customer wants 50kg teff', notes: 'Follow up tomorrow', ai_draft: null, state: 'draft',
  company_id: 'c1', branch_id: null, created_by: 'u1', created_at: '2026-12-01', updated_at: '2026-12-01' };

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
  return { service: new SalesPhoneOrdersService(db, timeline), timeline };
}

describe('SalesPhoneOrdersService', () => {
  describe('list', () => {
    it('returns paginated results', async () => {
      const conn = fakeConn([
        ...scope,
        [/count\(\*\)::int AS count FROM sales_phone_orders/, () => [{ count: 1 }]],
        [/FROM sales_phone_orders po/, () => [PHONE_ORDER]],
      ]);
      const { service } = build(conn);
      const result = await service.list(admin, {});
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });
  });

  describe('get', () => {
    it('returns a phone order', async () => {
      const conn = fakeConn([
        ...scope,
        [/FROM sales_phone_orders po LEFT JOIN sales_orders/, () => [PHONE_ORDER]],
      ]);
      const { service } = build(conn);
      const result = await service.get(admin, 'po1');
      expect(result.state).toBe('draft');
    });

    it('throws 404 for invisible record', async () => {
      const conn = fakeConn([
        ...scope,
        [/FROM sales_phone_orders po LEFT JOIN sales_orders/, () => [{ ...PHONE_ORDER, company_id: 'other' }]],
      ]);
      const { service } = build(conn);
      await expect(service.get(limited, 'po1')).rejects.toThrow(NotFoundException);
    });
  });

  describe('create', () => {
    it('creates a phone order in draft state', async () => {
      const conn = fakeConn([
        ...scope,
        [/INSERT INTO sales_phone_orders/, () => [{ ...PHONE_ORDER, id: 'po-new' }]],
      ]);
      const { service, timeline } = build(conn);
      const result = await service.create(admin, { notes: 'Customer wants teff' });
      expect(result.id).toBe('po-new');
      expect(timeline.record).toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates notes on a phone order', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_phone_orders WHERE id = \$1/, () => [PHONE_ORDER]],
        [/UPDATE sales_phone_orders SET/, () => []],
        [/FROM sales_phone_orders po LEFT JOIN sales_orders/, () => [{ ...PHONE_ORDER, notes: 'Updated notes' }]],
      ]);
      const { service } = build(conn);
      const result = await service.update(admin, 'po1', { notes: 'Updated notes' });
      expect(result.notes).toBe('Updated notes');
    });

    it('transitions from draft to confirmed', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_phone_orders WHERE id = \$1/, () => [PHONE_ORDER]],
        [/UPDATE sales_phone_orders SET/, () => []],
        [/FROM sales_phone_orders po LEFT JOIN sales_orders/, () => [{ ...PHONE_ORDER, state: 'confirmed' }]],
      ]);
      const { service } = build(conn);
      const result = await service.update(admin, 'po1', { state: 'confirmed' });
      expect(result.state).toBe('confirmed');
    });

    it('rejects invalid state transition', async () => {
      const convertedOrder = { ...PHONE_ORDER, state: 'converted' };
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_phone_orders WHERE id = \$1/, () => [convertedOrder]],
      ]);
      const { service } = build(conn);
      await expect(service.update(admin, 'po1', { state: 'draft' })).rejects.toThrow(BadRequestException);
    });
  });

  describe('linkToOrder', () => {
    it('links a phone order to a sales order', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_phone_orders WHERE id = \$1/, () => [PHONE_ORDER]],
        [/SELECT id, name FROM sales_orders WHERE id = \$1/, () => [{ id: 'o1', name: 'S00001' }]],
        [/UPDATE sales_phone_orders SET order_id/, () => []],
      ]);
      const { service, timeline } = build(conn);
      const result = await service.linkToOrder(admin, 'po1', 'o1');
      expect(result.linked).toBe(true);
      expect(result.order_name).toBe('S00001');
      expect(timeline.record).toHaveBeenCalled();
    });

    it('throws 404 when sales order not found', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_phone_orders WHERE id = \$1/, () => [PHONE_ORDER]],
        [/SELECT id, name FROM sales_orders WHERE id = \$1/, () => []],
      ]);
      const { service } = build(conn);
      await expect(service.linkToOrder(admin, 'po1', 'missing')).rejects.toThrow(NotFoundException);
    });
  });

  describe('requestAiDraft', () => {
    it('marks the phone order for AI drafting', async () => {
      const conn = fakeConn([
        ...scope,
        [/SELECT \* FROM sales_phone_orders WHERE id = \$1/, () => [PHONE_ORDER]],
        [/UPDATE sales_phone_orders SET ai_draft/, () => []],
      ]);
      const { service } = build(conn);
      const result = await service.requestAiDraft(admin, 'po1');
      expect(result.requested).toBe(true);
    });
  });
});
