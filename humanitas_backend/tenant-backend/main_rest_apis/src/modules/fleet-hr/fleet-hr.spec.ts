import 'reflect-metadata';
import type { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { FleetHrBridgeService } from './fleet-hr.service';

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

const ctx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: '', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: ['*'] },
  companyHeader: undefined, branchHeader: undefined,
  client: { platform: 'web', device: 'desktop', info: {} },
} as CatalogContext;

function buildBridge(conn: ReturnType<typeof fakeConn>) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  return { bridge: new FleetHrBridgeService(db), db };
}

describe('FleetHrBridgeService', () => {
  describe('isHrmsAvailable', () => {
    it('returns true when HRMS module is active', async () => {
      const conn = fakeConn([
        [/FROM tenant_modules WHERE module_key IN \('hrms', 'hr'\)/, () => [{ is_active: true }]],
      ]);
      const { bridge } = buildBridge(conn);
      const available = await bridge.isHrmsAvailable('t1');
      expect(available).toBe(true);
    });

    it('returns false when HRMS module is not active', async () => {
      const conn = fakeConn([
        [/FROM tenant_modules WHERE module_key IN \('hrms', 'hr'\)/, () => []],
      ]);
      const { bridge } = buildBridge(conn);
      const available = await bridge.isHrmsAvailable('t1');
      expect(available).toBe(false);
    });
  });

  describe('getDriverCandidates', () => {
    it('returns employees when HRMS is subscribed', async () => {
      const contacts = [{ id: 'ct1', name: 'External Driver', source_type: 'contact' }];
      const employees = [{ id: 'u2', name: 'John Employee', source_type: 'employee' }];

      const conn = fakeConn([
        ...scope,
        // HRMS subscription check
        [/FROM tenant_modules WHERE module_key IN \('hrms', 'hr'\)/, () => [{ is_active: true }]],
        // Contact drivers query
        [/FROM contacts c/, () => contacts],
        // Employee drivers query
        [/FROM users u/, () => employees],
      ]);
      const { bridge } = buildBridge(conn);

      const result = await bridge.getDriverCandidates(ctx);
      expect(result.hrms_available).toBe(true);
      expect(result.contacts).toEqual(contacts);
      expect(result.employees).toEqual(employees);
    });

    it('returns only contacts when HRMS is NOT subscribed', async () => {
      const contacts = [{ id: 'ct1', name: 'External Driver', source_type: 'contact' }];

      const conn = fakeConn([
        ...scope,
        // HRMS subscription check - not subscribed
        [/FROM tenant_modules WHERE module_key IN \('hrms', 'hr'\)/, () => []],
        // Contact drivers query
        [/FROM contacts c/, () => contacts],
      ]);
      const { bridge } = buildBridge(conn);

      const result = await bridge.getDriverCandidates(ctx);
      expect(result.hrms_available).toBe(false);
      expect(result.contacts).toEqual(contacts);
      expect(result.employees).toEqual([]);
    });

    it('applies search filter to both contacts and employees', async () => {
      const conn = fakeConn([
        ...scope,
        [/FROM tenant_modules WHERE module_key IN \('hrms', 'hr'\)/, () => [{ is_active: true }]],
        [/FROM contacts c/, (params: unknown[]) => {
          // Check that search param is included
          expect(params.some((p) => typeof p === 'string' && p.includes('john'))).toBe(true);
          return [];
        }],
        [/FROM users u/, (params: unknown[]) => {
          expect(params.some((p) => typeof p === 'string' && p.includes('john'))).toBe(true);
          return [];
        }],
      ]);
      const { bridge } = buildBridge(conn);

      await bridge.getDriverCandidates(ctx, { search: 'john' });
    });
  });

  describe('onEmployeeDeactivated', () => {
    it('unassigns the employee from fleet vehicles', async () => {
      const conn = fakeConn([
        // Table existence check
        [/information_schema.tables WHERE table_name = 'fleet_vehicles'/, () => [{ exists: true }]],
        // Unassign from vehicles
        [/UPDATE fleet_vehicles SET driver_id = NULL/, () => [
          { id: 'v1', name: 'Toyota Hilux' },
          { id: 'v2', name: 'Ford Ranger' },
        ]],
        // Unassign from active contracts
        [/UPDATE fleet_rental_contracts SET driver_id = NULL/, () => []],
      ]);
      const { bridge } = buildBridge(conn);

      await bridge.onEmployeeDeactivated('t1', 'emp1');

      const vehicleUpdate = conn.calls.find((c) => /UPDATE fleet_vehicles SET driver_id = NULL/.test(c.sql));
      expect(vehicleUpdate).toBeDefined();
      expect(vehicleUpdate!.params[0]).toBe('emp1');

      const contractUpdate = conn.calls.find((c) => /UPDATE fleet_rental_contracts SET driver_id = NULL/.test(c.sql));
      expect(contractUpdate).toBeDefined();
    });

    it('does nothing when fleet_vehicles table does not exist', async () => {
      const conn = fakeConn([
        [/information_schema.tables WHERE table_name = 'fleet_vehicles'/, () => []],
      ]);
      const { bridge } = buildBridge(conn);

      await bridge.onEmployeeDeactivated('t1', 'emp1');

      // Should have only one query (the table check)
      const vehicleUpdate = conn.calls.find((c) => /UPDATE fleet_vehicles/.test(c.sql));
      expect(vehicleUpdate).toBeUndefined();
    });
  });
});
