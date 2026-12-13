import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter, resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';

type Row = Record<string, any>;

/**
 * Fleet <-> HR bridge (featureslist §28). When HRMS is subscribed the driver picker shows
 * employees alongside external contacts. When an employee is deactivated the bridge removes
 * them from any vehicle they drive.
 *
 * This module never imports from the HRMS module code — it reads the `users` table, which
 * is part of the core/common platform (rule 24.24).
 */
@Injectable()
export class FleetHrBridgeService {
  private readonly logger = new Logger(FleetHrBridgeService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  // ── Subscription check ──────────────────────────────────────────────────────

  /**
   * Service-level check whether HRMS is subscribed for a tenant, by looking at
   * the tenant_modules table inside the tenant database.
   */
  async isHrmsAvailable(tenantId: string): Promise<boolean> {
    try {
      const conn = await this.databaseService.getTenantConnectionById(tenantId);
      const rows: Row[] = await conn.query(
        `SELECT is_active FROM tenant_modules WHERE module_key IN ('hrms', 'hr') AND is_active = true LIMIT 1`,
      );
      return rows.length > 0;
    } catch {
      return false;
    }
  }

  // ── Driver candidates ───────────────────────────────────────────────────────

  /**
   * Returns a merged list of driver candidates:
   *  - Always: contacts marked as drivers (from contacts table)
   *  - When HRMS is subscribed: active employees from the users table
   *
   * Both lists are company/branch scoped.
   */
  async getDriverCandidates(
    ctx: CatalogContext,
    filters?: { search?: string; page?: number; limit?: number },
  ): Promise<{ contacts: Row[]; employees: Row[]; hrms_available: boolean }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = filters?.page ?? 1;
    const limit = Math.min(filters?.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    // Always get contacts marked as drivers
    const contacts = await this.getDriverContacts(conn, scope, filters?.search, limit, offset);

    // Check HRMS subscription
    const hrmsAvailable = await this.isHrmsAvailable(ctx.tenantId);

    let employees: Row[] = [];
    if (hrmsAvailable) {
      employees = await this.getEmployeeDrivers(conn, scope, filters?.search, limit, offset);
    }

    return { contacts, employees, hrms_available: hrmsAvailable };
  }

  /**
   * Contacts marked as potential drivers (from the contacts table).
   */
  private async getDriverContacts(
    conn: Queryable,
    scope: CompanyScope,
    search: string | undefined,
    limit: number,
    offset: number,
  ): Promise<Row[]> {
    const params: unknown[] = [limit, offset];
    const conditions: string[] = [`c.is_active = true`];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(c.name ILIKE $${params.length} OR c.email ILIKE $${params.length} OR c.phone ILIKE $${params.length})`);
    }

    const scopeFilter = companyFilter(scope, 'c', params.length + 1);
    if (scopeFilter) {
      conditions.push(scopeFilter.sql);
      params.push(scopeFilter.param);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows: Row[] = await conn.query(
      `SELECT c.id, c.name, c.email, c.phone, 'contact' AS source_type
         FROM contacts c
        ${whereClause}
        ORDER BY c.name
        LIMIT $1 OFFSET $2`,
      params,
    );
    return rows;
  }

  /**
   * Active employees from the users table (shown when HRMS is subscribed).
   * The users table is a core/common table, so we never import from the HRMS module.
   */
  private async getEmployeeDrivers(
    conn: Queryable,
    scope: CompanyScope,
    search: string | undefined,
    limit: number,
    offset: number,
  ): Promise<Row[]> {
    const params: unknown[] = [limit, offset];
    const conditions: string[] = [`u.is_active = true`, `u.role <> 'system'`];

    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }

    const scopeFilter = companyFilter(scope, 'u', params.length + 1);
    if (scopeFilter) {
      conditions.push(scopeFilter.sql);
      params.push(scopeFilter.param);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows: Row[] = await conn.query(
      `SELECT u.id, u.full_name AS name, u.email, u.phone, 'employee' AS source_type
         FROM users u
        ${whereClause}
        ORDER BY u.full_name
        LIMIT $1 OFFSET $2`,
      params,
    );
    return rows;
  }

  // ── Hook handler: employee deactivated ──────────────────────────────────────

  /**
   * When an employee is deactivated or terminated, check if they are assigned as a
   * fleet driver and unassign them from vehicles.
   */
  async onEmployeeDeactivated(tenantId: string, userId: string): Promise<void> {
    try {
      const conn = await this.databaseService.getTenantConnectionById(tenantId);

      // Check if the fleet_vehicles table exists (fleet module may not be fully set up yet)
      const [tableCheck] = await conn.query(
        `SELECT 1 FROM information_schema.tables WHERE table_name = 'fleet_vehicles' LIMIT 1`,
      );
      if (!tableCheck) return;

      // Unassign the employee from any vehicles they are assigned to as driver
      const updated: Row[] = await conn.query(
        `UPDATE fleet_vehicles SET driver_id = NULL, updated_at = now()
          WHERE driver_id = $1
          RETURNING id, name`,
        [userId],
      );

      if (updated.length > 0) {
        this.logger.log(
          `Unassigned deactivated employee ${userId} from ${updated.length} fleet vehicle(s): ${updated.map((v) => v.name).join(', ')}`,
        );
      }

      // Also check active bookings where this employee is the driver
      await conn.query(
        `UPDATE fleet_rental_contracts SET driver_id = NULL, driver_notes = 'Driver deactivated', updated_at = now()
          WHERE driver_id = $1 AND EXISTS (
            SELECT 1 FROM fleet_rental_bookings b WHERE b.contract_id = fleet_rental_contracts.id AND b.status NOT IN ('cancelled', 'completed')
          )`,
        [userId],
      );
    } catch (e) {
      this.logger.warn(`Fleet-HR bridge: failed to unassign deactivated employee ${userId}: ${(e as Error).message}`);
    }
  }
}
