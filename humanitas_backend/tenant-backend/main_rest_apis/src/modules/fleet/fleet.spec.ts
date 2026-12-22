import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import type { CatalogContext } from '../../common/records/record-context';
import type { DatabaseService } from '../database/database.service';
import { FleetVehiclesService } from './fleet-vehicles.service';
import { FleetAlertsService } from './fleet-alerts.service';
import { FleetDashboardService } from './fleet-dashboard.service';
import { FleetService, geofenceShapeProblem } from './fleet.service';
import { validateLicenceClasses, calculateSafetyScore } from './fleet-drivers.service';
import { calculatePlanStatus } from './fleet-maintenance.service';
import {
  ALL_FLEET_PERMISSIONS, FLEET_ADMIN_ONLY_PERMISSIONS, FLEET_EMPLOYEE_PERMISSIONS, FLEET_MANAGER_PERMISSIONS,
} from './fleet.permissions';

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

function build(conn: ReturnType<typeof fakeConn>) {
  return { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
}

// ── Permissions ─────────────────────────────────────────────────────────────────

describe('Fleet permissions', () => {
  it('gives managers everything except admin-only permissions', () => {
    expect(FLEET_MANAGER_PERMISSIONS).not.toContain('simulate_fleet');
    expect(FLEET_MANAGER_PERMISSIONS).toContain('view_vehicles');
    expect(FLEET_MANAGER_PERMISSIONS).toContain('create_rentals');
    expect(FLEET_ADMIN_ONLY_PERMISSIONS.every((p) => ALL_FLEET_PERMISSIONS.includes(p))).toBe(true);
  });

  it('gives employees view and basic create permissions only', () => {
    expect(FLEET_EMPLOYEE_PERMISSIONS).toContain('view_vehicles');
    expect(FLEET_EMPLOYEE_PERMISSIONS).toContain('create_fuel_logs');
    expect(FLEET_EMPLOYEE_PERMISSIONS).not.toContain('delete_vehicles');
    expect(FLEET_EMPLOYEE_PERMISSIONS).not.toContain('authorize_gps_devices');
  });

  it('ALL_FLEET_PERMISSIONS has no duplicates', () => {
    expect(new Set(ALL_FLEET_PERMISSIONS).size).toBe(ALL_FLEET_PERMISSIONS.length);
  });
});

// ── Driver licence validation ───────────────────────────────────────────────────

describe('Driver licence validation', () => {
  it('validates Ethiopian licence classes against vehicle category', () => {
    expect(validateLicenceClasses(['B'], 'vehicle')).toEqual({ valid: true });
    expect(validateLicenceClasses(['A1'], 'vehicle')).toMatchObject({ valid: false });
    expect(validateLicenceClasses(['C1'], 'construction')).toEqual({ valid: true });
    expect(validateLicenceClasses(['B'], 'construction')).toMatchObject({ valid: false });
    expect(validateLicenceClasses(['C2'], 'agriculture')).toEqual({ valid: true });
    expect(validateLicenceClasses([], 'vehicle')).toEqual({ valid: true });
    expect(validateLicenceClasses(undefined)).toEqual({ valid: true });
  });
});

// ── Driver safety score ─────────────────────────────────────────────────────────

describe('Driver safety score', () => {
  it('starts at 50 with no incidents', () => {
    expect(calculateSafetyScore([])).toBe(50);
  });

  it('deducts per incident type', () => {
    expect(calculateSafetyScore([{ incident_type: 'accident' }])).toBe(35);
    expect(calculateSafetyScore([{ incident_type: 'fine' }, { incident_type: 'fine' }])).toBe(40);
    expect(calculateSafetyScore([{ incident_type: 'violation' }])).toBe(40);
  });

  it('clamps to 0', () => {
    expect(calculateSafetyScore(Array(10).fill({ incident_type: 'accident' }))).toBe(0);
  });
});

// ── Maintenance plan status ─────────────────────────────────────────────────────

describe('Maintenance plan status', () => {
  it('returns never_serviced when no last_service_date and trigger exists', () => {
    expect(calculatePlanStatus({ trigger_days: 30 })).toBe('never_serviced');
  });

  it('detects overdue by days', () => {
    const thirtyOneDaysAgo = new Date(Date.now() - 31 * 86400000).toISOString().slice(0, 10);
    expect(calculatePlanStatus({ trigger_days: 30, last_service_date: thirtyOneDaysAgo })).toBe('overdue');
  });

  it('detects due_soon by days', () => {
    const twentyEightDaysAgo = new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10);
    expect(calculatePlanStatus({ trigger_days: 30, last_service_date: twentyEightDaysAgo })).toBe('due_soon');
  });

  it('reports on_track when well within window', () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
    expect(calculatePlanStatus({ trigger_days: 30, last_service_date: tenDaysAgo })).toBe('on_track');
  });

  it('detects overdue by km', () => {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    expect(calculatePlanStatus(
      { trigger_km: 5000, last_service_date: yesterday, last_service_km: 10000 }, 15001,
    )).toBe('overdue');
  });

  it('detects due_soon by km', () => {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    expect(calculatePlanStatus(
      { trigger_km: 5000, last_service_date: yesterday, last_service_km: 10000 }, 14600,
    )).toBe('due_soon');
  });

  it('on_track when km well within range', () => {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    expect(calculatePlanStatus(
      { trigger_km: 5000, last_service_date: yesterday, last_service_km: 10000 }, 12000,
    )).toBe('on_track');
  });
});

// ── Vehicle CRUD with scoping ───────────────────────────────────────────────────

describe('FleetVehiclesService', () => {
  function vehicleRoutes(vehicles: Record<string, unknown>[] = []): Route[] {
    return [
      ...scope,
      [/count\(\*\)::int AS total FROM fleet_vehicles/, () => [{ total: vehicles.length }]],
      [/FROM fleet_vehicles v/, () => vehicles],
      [/SELECT \* FROM fleet_vehicles WHERE id = \$1/, (p) => vehicles.filter((v) => v.id === p[0])],
      [/INSERT INTO fleet_vehicles/, () => [{ id: 'v1', name: 'Toyota Hilux', status: 'active', company_id: 'c1' }]],
      [/UPDATE fleet_vehicles SET/, () => [{ id: 'v1', status: 'active', company_id: 'c1' }]],
      [/DELETE FROM fleet_vehicles/, () => []],
      [/SELECT id FROM fleet_vehicles WHERE vin/, () => []],
      [/SELECT id FROM fleet_vehicles WHERE engine_number/, () => []],
    ];
  }

  it('creates a vehicle with company/branch scope', async () => {
    const conn = fakeConn(vehicleRoutes());
    const svc = new FleetVehiclesService(build(conn));
    const result = await svc.create(admin, { make: 'Toyota', model: 'Hilux', plate: 'AA-12345' });
    const insert = conn.calls.find((c) => /INSERT INTO fleet_vehicles/.test(c.sql));
    expect(insert).toBeDefined();
    expect(result).toMatchObject({ id: 'v1' });
  });

  it('refuses a vehicle from another company', async () => {
    const vehicle = { id: 'v1', company_id: 'other_company', branch_id: null, status: 'active' };
    const conn = fakeConn(vehicleRoutes([vehicle]));
    const limited: CatalogContext = {
      ...admin,
      user: { ...admin.user, sub: 'u2', role: 'employee', permissions: ['view_vehicles'] },
    } as CatalogContext;
    const svc = new FleetVehiclesService(build(conn));
    await expect(svc.get(limited, 'v1')).rejects.toThrow();
  });

  it('archives and restores a vehicle', async () => {
    const vehicle = { id: 'v1', company_id: 'c1', branch_id: null, status: 'active' };
    const conn = fakeConn(vehicleRoutes([vehicle]));
    const svc = new FleetVehiclesService(build(conn));
    await svc.archive(admin, 'v1', { reason: 'Sold' });
    expect(conn.calls.some((c) => /UPDATE fleet_vehicles SET status = 'archived'/.test(c.sql))).toBe(true);
    await svc.restore(admin, 'v1');
    expect(conn.calls.some((c) => /UPDATE fleet_vehicles SET status = 'active'/.test(c.sql))).toBe(true);
  });
});

// ── Fleet alerts ────────────────────────────────────────────────────────────────

describe('FleetAlertsService', () => {
  it('acknowledges and resolves alerts', async () => {
    const alert = {
      id: 'a1', vehicle_id: 'v1', alert_type: 'document_expiry', severity: 'high',
      message: 'Insurance expiring', company_id: 'c1', branch_id: null,
    };
    const conn = fakeConn([
      ...scope,
      [/SELECT \* FROM fleet_alerts WHERE id = \$1/, () => [alert]],
      [/UPDATE fleet_alerts SET acknowledged_at/, () => [{ ...alert, acknowledged_at: new Date().toISOString() }]],
      [/UPDATE fleet_alerts SET resolved_at/, () => [{ ...alert, resolved_at: new Date().toISOString() }]],
    ]);
    const svc = new FleetAlertsService(build(conn));
    await svc.acknowledge(admin, 'a1');
    expect(conn.calls.some((c) => /UPDATE fleet_alerts SET acknowledged_at/.test(c.sql))).toBe(true);
    await svc.resolve(admin, 'a1');
    expect(conn.calls.some((c) => /UPDATE fleet_alerts SET resolved_at/.test(c.sql))).toBe(true);
  });

  it('throws on alert from another company', async () => {
    const alert = { id: 'a2', company_id: 'other_company', branch_id: null };
    const conn = fakeConn([
      ...scope,
      [/SELECT \* FROM fleet_alerts WHERE id = \$1/, () => [alert]],
    ]);
    const limited: CatalogContext = {
      ...admin,
      user: { ...admin.user, sub: 'u2', role: 'employee', permissions: ['view_fleet_alerts', 'acknowledge_fleet_alerts'] },
    } as CatalogContext;
    const svc = new FleetAlertsService(build(conn));
    await expect(svc.acknowledge(limited, 'a2')).rejects.toThrow();
  });
});

// ── Fleet dashboard ─────────────────────────────────────────────────────────────

describe('FleetDashboardService', () => {
  it('aggregates dashboard statistics', async () => {
    const conn = fakeConn([
      ...scope,
      [/FROM fleet_vehicles v/, () => [{ total: 10, active: 8, archived: 2 }]],
      [/FROM fleet_vehicle_state s/, () => [{ moving: 3, idle: 2, parked: 2, offline: 1 }]],
      [/FROM fleet_alerts a WHERE/, () => [{ total: 6, critical: 1, high: 2, medium: 2, low: 1 }]],
      [/FROM fleet_maintenance_plans p/, () => [{ overdue: 1, due_today: 0, due_soon: 2 }]],
      [/FROM fleet_costs c WHERE/, () => [{ fuel_cost: 15000, maintenance_cost: 8000, total_cost: 25000 }]],
    ]);
    const svc = new FleetDashboardService(build(conn));
    const stats = await svc.getStats(admin);
    expect(stats).toBeDefined();
    expect(stats.vehicles).toMatchObject({ total: 10, active: 8 });
    expect(stats.live_states).toMatchObject({ moving: 3 });
    expect(stats.alerts).toMatchObject({ total: 6 });
  });
});

// ── FleetService — drivers ──────────────────────────────────────────────────────

describe('FleetService drivers', () => {
  function driverRoutes(): Route[] {
    return [
      ...scope,
      [/count\(\*\)::int AS total FROM fleet_drivers/, () => [{ total: 1 }]],
      [/FROM fleet_drivers d/, () => [{ id: 'd1', name: 'Abebe', company_id: 'c1' }]],
      [/SELECT \* FROM fleet_drivers WHERE id = \$1/, () => [{ id: 'd1', name: 'Abebe', company_id: 'c1', branch_id: null }]],
      [/INSERT INTO fleet_drivers/, () => [{ id: 'd2', name: 'Kebede' }]],
      [/UPDATE fleet_drivers SET/, () => [{ id: 'd1', name: 'Abebe Bekele' }]],
      [/DELETE FROM fleet_drivers/, () => []],
    ];
  }

  it('creates a driver', async () => {
    const conn = fakeConn(driverRoutes());
    const svc = new FleetService(build(conn));
    const result = await svc.createDriver(admin, { name: 'Kebede', licence_number: 'ET-12345' });
    expect(result).toMatchObject({ id: 'd2' });
  });

  it('lists drivers', async () => {
    const conn = fakeConn(driverRoutes());
    const svc = new FleetService(build(conn));
    const result = await svc.listDrivers(admin, {});
    expect(result.meta.total).toBe(1);
    expect(result.data).toHaveLength(1);
  });

  it('refuses driver from another company', async () => {
    const conn = fakeConn([
      ...scope,
      [/SELECT \* FROM fleet_drivers WHERE id = \$1/, () => [{ id: 'd3', company_id: 'other', branch_id: null }]],
    ]);
    const limited: CatalogContext = {
      ...admin,
      user: { ...admin.user, sub: 'u2', role: 'employee', permissions: ['view_drivers'] },
    } as CatalogContext;
    const svc = new FleetService(build(conn));
    await expect(svc.getDriver(limited, 'd3')).rejects.toThrow();
  });
});

// ── FleetService — geofences ────────────────────────────────────────────────────

describe('FleetService geofences', () => {
  it('creates and lists geofences', async () => {
    const conn = fakeConn([
      ...scope,
      [/INSERT INTO fleet_geofences/, () => [{ id: 'gf1', name: 'Warehouse' }]],
      [/count\(\*\)::int AS total FROM fleet_geofences/, () => [{ total: 1 }]],
      [/FROM fleet_geofences gf/, () => [{ id: 'gf1', name: 'Warehouse', company_id: 'c1' }]],
    ]);
    const svc = new FleetService(build(conn));
    await svc.createGeofence(admin, { name: 'Warehouse', type: 'polygon', geometry: { type: 'Polygon', coordinates: [[[38.75, 9.0], [38.76, 9.0], [38.76, 9.01], [38.75, 9.0]]] } });
    const result = await svc.listGeofences(admin, {});
    expect(result.meta.total).toBe(1);
  });

  it('refuses a geofence the tracker could not use, before touching the database', async () => {
    const conn = fakeConn([...scope]);
    const svc = new FleetService(build(conn));
    // An empty polygon (what the old Add dialog could send) and a circle without a centre or radius.
    await expect(svc.createGeofence(admin, { name: 'W', type: 'polygon', geometry: { type: 'Polygon', coordinates: [] } })).rejects.toThrow('at least 3 corners');
    await expect(svc.createGeofence(admin, { name: 'W', type: 'circle' })).rejects.toThrow('no shape');
    await expect(svc.createGeofence(admin, { name: 'W', type: 'circle', geometry: { type: 'Point', coordinates: [38.7, 9] } })).rejects.toThrow('at least 10 m');
    await expect(svc.createGeofence(admin, { name: 'W', type: 'circle', geometry: { type: 'Point', coordinates: [38.7, 95] }, radius_meters: 50 })).rejects.toThrow('centre');
    expect(geofenceShapeProblem('circle', { center: { lat: 9, lon: 38.7 } }, '250.00')).toBeNull();
    expect(geofenceShapeProblem('polygon', [{ lat: 9, lon: 38.7 }, { lat: 9, lon: 38.71 }, { lat: 9.01, lon: 38.71 }], null)).toBeNull();
  });

  it('checks a changed shape against the saved one', async () => {
    const saved = { id: 'gf1', type: 'circle', geometry: { type: 'Point', coordinates: [38.7, 9] }, radius_meters: '500.00', company_id: 'c1', branch_id: null };
    const updates: unknown[][] = [];
    const conn = fakeConn([
      ...scope,
      [/SELECT \* FROM fleet_geofences WHERE id/, () => [saved]],
      [/UPDATE fleet_geofences SET/, (params: unknown[]) => { updates.push(params); return [{ ...saved }]; }],
    ]);
    const svc = new FleetService(build(conn));
    await expect(svc.updateGeofence(admin, 'gf1', { radius_meters: 5 })).rejects.toThrow('at least 10 m');
    await expect(svc.updateGeofence(admin, 'gf1', { type: 'polygon' })).rejects.toThrow('at least 3 corners');
    await svc.updateGeofence(admin, 'gf1', { radius_meters: 750 });
    await svc.updateGeofence(admin, 'gf1', { name: 'Renamed' });
    expect(updates).toHaveLength(2);
  });
});

// ── FleetService — GPS devices ──────────────────────────────────────────────────

describe('FleetService GPS devices', () => {
  it('creates and authorizes a GPS device', async () => {
    const conn = fakeConn([
      ...scope,
      [/INSERT INTO fleet_gps_devices/, () => [{ id: 'gd1', imei: '123456789012345', status: 'pending' }]],
      [/SELECT \* FROM fleet_gps_devices WHERE id = \$1/, () => [{ id: 'gd1', company_id: 'c1', branch_id: null, status: 'pending' }]],
      [/UPDATE fleet_gps_devices SET status = 'authorized'/, () => [{ id: 'gd1', status: 'authorized' }]],
    ]);
    const svc = new FleetService(build(conn));
    await svc.createGpsDevice(admin, { imei: '123456789012345' });
    const authorized = await svc.authorizeGpsDevice(admin, 'gd1');
    expect(authorized).toMatchObject({ status: 'authorized' });
  });
});

// ── Migration files ─────────────────────────────────────────────────────────────

describe('Fleet migrations', () => {
  const dir = path.join(__dirname, '..', '..', 'migrations', 'tenant');

  it('main migration creates all core tables', () => {
    const main = fs.readFileSync(path.join(dir, '20261214000100_fleet.sql'), 'utf8');
    for (const t of [
      'fleet_vehicles', 'fleet_drivers', 'fleet_groups', 'fleet_vehicle_types',
      'fleet_documents', 'fleet_fuel_logs', 'fleet_maintenance_plans', 'fleet_costs',
      'fleet_alerts', 'fleet_settings', 'fleet_incidents',
    ]) {
      expect(main).toContain(`CREATE TABLE IF NOT EXISTS ${t}`);
    }
  });

  it('GPS migration creates telematics tables', () => {
    const gps = fs.readFileSync(path.join(dir, '20261214000101_fleet_gps.sql'), 'utf8');
    for (const t of [
      'fleet_gps_devices', 'fleet_positions', 'fleet_vehicle_state',
      'fleet_trips', 'fleet_geofences', 'fleet_geofence_events',
    ]) {
      expect(gps).toContain(t);
    }
  });

  it('rental migration creates rental tables', () => {
    const rental = fs.readFileSync(path.join(dir, '20261214000102_fleet_rental.sql'), 'utf8');
    for (const t of [
      'fleet_rental_classes', 'fleet_rental_bookings', 'fleet_rental_contracts',
      'fleet_rental_inspections', 'fleet_rental_charges', 'fleet_rental_timesheets',
    ]) {
      expect(rental).toContain(`CREATE TABLE IF NOT EXISTS ${t}`);
    }
  });

  it('scope migration covers owned tables', () => {
    const scopeSql = fs.readFileSync(path.join(dir, '20261214000103_fleet_scope.sql'), 'utf8');
    for (const t of ['fleet_vehicles', 'fleet_drivers', 'fleet_groups', 'fleet_settings']) {
      expect(scopeSql).toContain(`'${t}'`);
    }
  });

  it('gives the roles their fleet permissions through the role defaults (no table of its own)', () => {
    const roles = fs.readFileSync(path.join(__dirname, '..', 'roles', 'roles.service.ts'), 'utf8');
    for (const list of ['ALL_FLEET_PERMISSIONS', 'FLEET_MANAGER_PERMISSIONS', 'FLEET_EMPLOYEE_PERMISSIONS']) expect(roles).toContain(`...${list}`);
    expect(fs.existsSync(path.join(dir, '20261214000104_fleet_permissions.sql'))).toBe(false);
  });

  it('AI knowledge migration references fleet routes and mobile', () => {
    const kb = fs.readFileSync(path.join(dir, '20261214000199_ai_knowledge_fleet.sql'), 'utf8');
    expect(kb).toContain('"view_vehicles"');
    expect(kb).toContain('"mobile"');
  });
});
