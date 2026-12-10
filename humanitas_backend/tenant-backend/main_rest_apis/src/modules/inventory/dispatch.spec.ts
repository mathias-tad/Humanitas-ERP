import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { TransfersService } from './transfers.service';
import { ValuationClient } from './valuation-client';
import { DeliveryProofsService } from './proofs.service';
import { needsDispatchScan, packBreakdown, shipmentTotals, unitMeasures, unscannedLines } from './dispatch.rules';
import { cleanPosition, takesProof } from './proofs.rules';

/**
 * Delivery dispatch (featureslist §4): weights and packages on the picking list and packing slip,
 * scan verification before goods leave, and proof of delivery.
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

const scopeQueries: Route[] = [
  [/FROM users WHERE id = \$1/, () => [{ company_id: 'c1' }]],
  [/FROM user_company_access WHERE user_id = \$1/, () => [{ company_id: 'c1', is_default: true }]],
  [/FROM companies WHERE COALESCE\(is_active, true\) LIMIT 2/, () => [{ id: 'c1' }]],
];

const ctx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: 'c1', branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
};

const db = (conn: ReturnType<typeof fakeConn>) => ({ getTenantConnectionById: jest.fn().mockResolvedValue(conn) }) as unknown as DatabaseService;
const timeline = () => ({ record: jest.fn() }) as unknown as ActivityTimelineService;
const DELIVERY = { id: 'tf1', name: 'WH/OUT/00001', state: 'in_progress', transfer_type: 'delivery', step: null, from_warehouse_id: 'wh1', company_id: 'c1', branch_id: null, chain_id: null };

describe('dispatch rules', () => {
  const packs = [
    { product_id: 'p1', name: 'Unit', level: 'unit', quantity: 1, weight_kg: 0.5, length_cm: 10, width_cm: 10, height_cm: 10 },
    { product_id: 'p1', name: 'Case of 12', level: 'case', quantity: 12, weight_kg: 6.5 },
    { product_id: 'p1', name: 'Pallet of 480', level: 'pallet', quantity: 480 },
  ];

  it('takes a unit weight and volume from the Unit packaging, else from a bigger one', () => {
    expect(unitMeasures(packs)).toEqual({ weight_kg: 0.5, volume_m3: 0.001 });
    expect(unitMeasures([{ product_id: 'p1', name: 'Case of 12', level: 'case', quantity: 12, weight_kg: 6, length_cm: 30, width_cm: 20, height_cm: 20 }]))
      .toEqual({ weight_kg: 0.5, volume_m3: 0.001 });
    expect(unitMeasures([])).toEqual({ weight_kg: null, volume_m3: null });
  });

  it('breaks a quantity into whole packages for the picker', () => {
    expect(packBreakdown(507, packs)).toBe('1 × Pallet of 480 + 2 × Case of 12 + 3 units');
    expect(packBreakdown(24, packs)).toBe('2 × Case of 12');
    expect(packBreakdown(5, packs)).toBeNull();
  });

  it('adds up the shipment, with a weight only when every line has one', () => {
    expect(shipmentTotals([
      { quantity: 2, weight_kg: 1, volume_m3: 0.002, result_package_id: 'k1' },
      { quantity: 3, weight_kg: 1.5, volume_m3: 0.003, result_package_id: 'k1' },
    ])).toEqual({ quantity: 5, weight_kg: 2.5, weight_known_kg: 2.5, volume_m3: 0.005, packages: 1 });
    expect(shipmentTotals([{ quantity: 1, weight_kg: 1, volume_m3: null }, { quantity: 1, weight_kg: null, volume_m3: null }]))
      .toMatchObject({ weight_kg: null, weight_known_kg: 1, volume_m3: null, packages: 0 });
  });

  it('checks scanning on the Pack step, or on the last step when the warehouse does not pack', () => {
    expect(needsDispatchScan({ transfer_type: 'delivery', step: null }, false)).toBe(true);
    expect(needsDispatchScan({ transfer_type: 'delivery', step: 'pack' }, true)).toBe(true);
    expect(needsDispatchScan({ transfer_type: 'delivery', step: 'ship' }, true)).toBe(false);
    expect(needsDispatchScan({ transfer_type: 'delivery', step: 'ship' }, false)).toBe(true);
    expect(needsDispatchScan({ transfer_type: 'delivery', step: 'pick' }, false)).toBe(false);
    expect(needsDispatchScan({ transfer_type: 'receipt', step: null }, false)).toBe(false);
    expect(unscannedLines([
      { product_name: 'Teff', quantity: '5', picked_quantity: '3', state: 'ready' },
      { product_name: 'Oil', quantity: '2', picked_quantity: '2', state: 'ready' },
      { product_name: 'Salt', quantity: '1', picked_quantity: null, state: 'ready' },
      { product_name: 'Gone', quantity: '1', picked_quantity: null, state: 'cancelled' },
    ])).toEqual(['Teff: 3 of 5 scanned', 'Salt: 0 of 1 scanned']);
  });

  it('takes proof only on deliveries that left, and keeps a valid position only', () => {
    expect(takesProof({ transfer_type: 'delivery', step: null, state: 'done' })).toBeNull();
    expect(takesProof({ transfer_type: 'delivery', step: 'ship', state: 'ready' })).toBeNull();
    expect(takesProof({ transfer_type: 'delivery', step: 'pick', state: 'done' })).toMatch(/deliveries to customers/);
    expect(takesProof({ transfer_type: 'receipt', step: null, state: 'done' })).toMatch(/deliveries to customers/);
    expect(takesProof({ transfer_type: 'delivery', step: null, state: 'cancelled' })).toMatch(/cancelled/);
    expect(cleanPosition('9.0301234', '38.7400001')).toEqual({ latitude: 9.030123, longitude: 38.74 });
    expect(cleanPosition('120', '38')).toEqual({ latitude: null, longitude: null });
    expect(cleanPosition(undefined, '')).toEqual({ latitude: null, longitude: null });
  });
});

describe('dispatch in Inventory', () => {
  const validateRoutes = (scanRequired: boolean, picked: string | null): Route[] => [
    ...scopeQueries,
    [/FROM inventory_transfers WHERE id = \$1/, () => [DELIVERY]],
    [/SELECT \* FROM inventory_settings WHERE company_id = \$1/, () => [{ company_id: 'c1', dispatch_scan_required: scanRequired }]],
    [/SELECT m\.quantity, m\.picked_quantity, m\.state, p\.name AS product_name/, () => [{ quantity: '5', picked_quantity: picked, state: 'ready', product_name: 'Teff' }]],
  ];

  it('refuses to send goods that were not all scanned when scan verification is on', async () => {
    const conn = fakeConn(validateRoutes(true, '3'));
    const s = new TransfersService(db(conn), timeline(), { notify: jest.fn() } as unknown as ValuationClient);
    await expect(s.validate(ctx, 'tf1')).rejects.toThrow(/Scan every item before it leaves .*Teff: 3 of 5 scanned/);
    expect(conn.calls.some((c) => /UPDATE inventory_quants SET quantity/.test(c.sql))).toBe(false);
  });

  it('does not ask for scans when the setting is off', async () => {
    const conn = fakeConn(validateRoutes(false, null));
    const s = new TransfersService(db(conn), timeline(), { notify: jest.fn() } as unknown as ValuationClient);
    await s.validate(ctx, 'tf1').catch(() => undefined);
    expect(conn.calls.some((c) => /m\.picked_quantity, m\.state, p\.name AS product_name/.test(c.sql))).toBe(false);
  });

  it('prints weights, volumes and whole packages with the shipment totals', async () => {
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_transfers WHERE id = \$1/, () => [{ ...DELIVERY, state: 'ready' }]],
      [/FROM inventory_moves m\s+JOIN products p/, () => [{ id: 'm1', product_id: 'p1', product_name: 'Teff', quantity: '26', state: 'ready' }]],
      [/FROM product_packagings WHERE product_id = ANY/, () => [
        { product_id: 'p1', name: 'Unit', level: 'unit', quantity: '1', weight_kg: '1.0000', is_active: true },
        { product_id: 'p1', name: 'Case of 12', level: 'case', quantity: '12', weight_kg: '12.5', is_active: true },
      ]],
    ]);
    const r = await new TransfersService(db(conn), timeline(), { notify: jest.fn() } as unknown as ValuationClient).printData(ctx, 'tf1');
    expect(r.moves[0]).toMatchObject({ unit_weight_kg: 1, weight_kg: 26, pack_breakdown: '2 × Case of 12 + 2 units' });
    expect(r.totals).toMatchObject({ quantity: 26, weight_kg: 26 });
  });

  it('records who received the goods with their signature, then photos', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0]);
    let proof: Record<string, unknown> | null = null;
    const conn = fakeConn([
      ...scopeQueries,
      [/FROM inventory_transfers WHERE id = \$1/, () => [{ ...DELIVERY, state: 'done' }]],
      [/INSERT INTO inventory_delivery_proofs/, (p) => { proof = { recipient_name: p[1], photo_paths: [] }; return []; }],
      [/FROM inventory_delivery_proofs d LEFT JOIN users/, () => (proof ? [proof] : [])],
      [/UPDATE inventory_delivery_proofs SET photo_paths/, () => []],
    ]);
    const svc = new DeliveryProofsService(db(conn), timeline());
    const written: string[] = [];
    svc.uploadsRoot = () => '/tmp/pod-test-uploads';
    await expect(svc.addPhoto(ctx, 'tf1', { data: jpg })).rejects.toThrow(/signature first/);
    await expect(svc.sign(ctx, 'tf1', { data: png }, { recipient_name: '  ' })).rejects.toThrow(/name of the person/);
    await expect(svc.sign(ctx, 'tf1', null, { recipient_name: 'Almaz' })).rejects.toThrow(/must sign/);
    await expect(svc.sign(ctx, 'tf1', { data: Buffer.from('not a picture') }, { recipient_name: 'Almaz' })).rejects.toThrow(/PNG or JPEG/);
    const r = await svc.sign(ctx, 'tf1', { data: png }, { recipient_name: ' Almaz Bekele ', latitude: '9.03', longitude: '38.74' });
    expect(r).toMatchObject({ recipient_name: 'Almaz Bekele' });
    const insert = conn.calls.find((c) => /INSERT INTO inventory_delivery_proofs/.test(c.sql))!;
    expect(String(insert.params[4])).toMatch(/^\/uploads\/delivery-proofs\/t1\/sig.*\.png$/);
    expect(insert.params.slice(5, 7)).toEqual([9.03, 38.74]);
    written.push(String(insert.params[4]));
    await svc.addPhoto(ctx, 'tf1', { data: jpg });
    expect(String(conn.calls.find((c) => /UPDATE inventory_delivery_proofs SET photo_paths/.test(c.sql))!.params[1])).toMatch(/\.jpg$/);
    const pick = fakeConn([...scopeQueries, [/FROM inventory_transfers WHERE id = \$1/, () => [{ ...DELIVERY, step: 'pick', state: 'done' }]]]);
    await expect(new DeliveryProofsService(db(pick), timeline()).sign(ctx, 'tf1', { data: png }, { recipient_name: 'A' })).rejects.toThrow(/deliveries to customers/);
  });
});
