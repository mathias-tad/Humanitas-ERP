import 'reflect-metadata';
import { NotFoundException, BadRequestException } from '@nestjs/common';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { SalesCarriersService, buildTrackingUrl } from './sales-carriers.service';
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
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'employee', permissions: ['view_carriers'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

const CARRIER = { id: 'cr1', name: 'Express Courier', code: 'EXP', carrier_type: 'local', is_active: true,
  tracking_url: 'https://track.example.com/{tracking}', config: '{}', company_id: 'c1', branch_id: null, created_at: '2026-01-01' };

function build(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn() } as unknown as ActivityTimelineService;
  return { service: new SalesCarriersService(db, timeline), timeline };
}

describe('buildTrackingUrl', () => {
  it('replaces {tracking} in the URL template', () => {
    expect(buildTrackingUrl('https://track.example.com/{tracking}', 'ABC123')).toBe('https://track.example.com/ABC123');
  });

  it('URL-encodes the tracking number', () => {
    expect(buildTrackingUrl('https://track.example.com/{tracking}', 'AB C&D')).toBe('https://track.example.com/AB%20C%26D');
  });

  it('returns null when no template', () => {
    expect(buildTrackingUrl(null, 'ABC123')).toBeNull();
    expect(buildTrackingUrl(undefined, 'ABC123')).toBeNull();
  });

  it('returns null when no tracking number', () => {
    expect(buildTrackingUrl('https://track.example.com/{tracking}', '')).toBeNull();
  });
});

describe('SalesCarriersService', () => {
  it('lists carriers with pagination', async () => {
    const conn = fakeConn([
      ...scope,
      [/count\(\*\)::int AS total FROM sales_carriers/, () => [{ total: 1 }]],
      [/FROM sales_carriers c[\s\S]*ORDER BY/, () => [CARRIER]],
    ]);
    const { service } = build(conn);
    const result = await service.list(admin, {});
    expect(result.data).toHaveLength(1);
    expect(result.meta.total).toBe(1);
  });

  it('gets a single carrier', async () => {
    const conn = fakeConn([
      ...scope,
      [/SELECT \* FROM sales_carriers WHERE id = \$1/, () => [CARRIER]],
    ]);
    const { service } = build(conn);
    const result = await service.get(admin, 'cr1');
    expect(result.name).toBe('Express Courier');
  });

  it('throws 404 for invisible carrier', async () => {
    const conn = fakeConn([
      ...scope,
      [/SELECT \* FROM sales_carriers WHERE id = \$1/, () => [{ ...CARRIER, company_id: 'other_company' }]],
    ]);
    const { service } = build(conn);
    await expect(service.get(limited, 'cr1')).rejects.toThrow(NotFoundException);
  });

  it('creates a carrier', async () => {
    const conn = fakeConn([
      ...scope,
      [/INSERT INTO sales_carriers/, () => [{ ...CARRIER, id: 'cr2' }]],
    ]);
    const { service } = build(conn);
    const result = await service.create(admin, { name: 'Express Courier', code: 'EXP', carrier_type: 'local' });
    expect(result.id).toBe('cr2');
  });

  it('updates a carrier', async () => {
    const conn = fakeConn([
      ...scope,
      [/SELECT \* FROM sales_carriers WHERE id = \$1/, () => [CARRIER]],
      [/UPDATE sales_carriers SET/, () => [{ ...CARRIER, name: 'Super Express' }]],
    ]);
    const { service } = build(conn);
    const result = await service.update(admin, 'cr1', { name: 'Super Express' });
    expect(result.name).toBe('Super Express');
  });

  it('archives a carrier (toggles is_active)', async () => {
    const conn = fakeConn([
      ...scope,
      [/SELECT \* FROM sales_carriers WHERE id = \$1/, () => [CARRIER]],
      [/UPDATE sales_carriers SET is_active = NOT/, () => []],
    ]);
    const { service } = build(conn);
    const result = await service.archive(admin, 'cr1');
    expect(result.is_active).toBe(false);
  });

  it('assigns a carrier to a delivery', async () => {
    const conn = fakeConn([
      ...scope,
      [/FROM inventory_transfers WHERE id = \$1/, () => [{ id: 'tr1', name: 'WH/OUT/0001', carrier_id: null }]],
      [/SELECT \* FROM sales_carriers WHERE id = \$1/, () => [CARRIER]],
      [/UPDATE inventory_transfers SET carrier_id/, () => []],
    ]);
    const { service, timeline } = build(conn);
    const result = await service.assignToDelivery(admin, 'tr1', 'cr1', 'TRK001');
    expect(result.carrier_name).toBe('Express Courier');
    expect(result.tracking_number).toBe('TRK001');
    expect(result.tracking_url).toBe('https://track.example.com/TRK001');
    expect(timeline.record).toHaveBeenCalled();
  });

  it('throws 404 when delivery not found', async () => {
    const conn = fakeConn([
      ...scope,
      [/FROM inventory_transfers WHERE id = \$1/, () => []],
    ]);
    const { service } = build(conn);
    await expect(service.assignToDelivery(admin, 'tr-missing', 'cr1')).rejects.toThrow(NotFoundException);
  });

  it('returns adapters for known types', () => {
    const conn = fakeConn([]);
    const { service } = build(conn);
    expect(service.adapterFor('local')).toBeDefined();
    expect(service.adapterFor('other')).toBeDefined();
  });

  it('throws for unknown carrier type', () => {
    const conn = fakeConn([]);
    const { service } = build(conn);
    expect(() => service.adapterFor('nonexistent')).toThrow(BadRequestException);
  });

  it('local adapter calculates rate based on weight', async () => {
    const conn = fakeConn([]);
    const { service } = build(conn);
    const adapter = service.adapterFor('local');
    const rate = await adapter.getRate({
      origin: { name: 'WH', address: 'Street 1', city: 'Addis Ababa', country: 'ET' },
      destination: { name: 'Customer', address: 'Street 2', city: 'Dire Dawa', country: 'ET' },
      packages: [{ weight_kg: 10 }],
    });
    expect(rate.amount).toBe(100);
    expect(rate.currency).toBe('ETB');
  });

  it('DHL/FedEx/UPS adapters throw coming soon', async () => {
    const conn = fakeConn([]);
    const { service } = build(conn);
    for (const type of ['dhl', 'fedex', 'ups']) {
      const adapter = service.adapterFor(type);
      await expect(adapter.getRate({
        origin: { name: '', address: '', city: '', country: '' },
        destination: { name: '', address: '', city: '', country: '' },
        packages: [],
      })).rejects.toThrow(BadRequestException);
    }
  });
});
