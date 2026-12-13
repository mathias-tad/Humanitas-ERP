import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter, defaultRecordBranch, defaultRecordCompany,
  isVisible, resolveCompanyScope,
} from '../../common/records/record-scope';

type Row = Record<string, unknown>;
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);

/**
 * Vehicle-specific logic: CRUD, archive/restore, assignment history,
 * tabs data (documents, fuel, maintenance, costs per vehicle).
 * Takes DatabaseService directly so it can be unit-tested without FleetService.
 */
@Injectable()
export class FleetVehiclesService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  // ── CRUD ────────────────────────────────────────────────────────────────────

  async list(ctx: CatalogContext, q: { status?: string; group_id?: string; type_id?: string; search?: string; powertrain?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'v', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.status) { params.push(q.status); where.push(`v.status::text = $${params.length}`); }
    else { where.push(`v.status = 'active'`); }
    if (q.group_id) { params.push(q.group_id); where.push(`v.group_id = $${params.length}`); }
    if (q.type_id) { params.push(q.type_id); where.push(`v.type_id = $${params.length}`); }
    if (q.powertrain) { params.push(q.powertrain); where.push(`v.powertrain::text = $${params.length}`); }
    if (q.search) {
      params.push(`%${q.search}%`);
      where.push(`(v.plate ILIKE $${params.length} OR v.vin ILIKE $${params.length} OR v.make ILIKE $${params.length} OR v.model ILIKE $${params.length})`);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(200, Math.max(1, q.limit ?? 40));
    const offset = (page - 1) * limit;
    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT v.*, vt.name AS type_name, vt.category, g.name AS group_name
           FROM fleet_vehicles v
           LEFT JOIN fleet_vehicle_types vt ON vt.id = v.type_id
           LEFT JOIN fleet_groups g ON g.id = v.group_id
         ${w} ORDER BY v.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      ),
      conn.query(`SELECT count(*)::int AS total FROM fleet_vehicles v ${w}`, params),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [row] = await conn.query(`SELECT * FROM fleet_vehicles WHERE id = $1`, [id]);
    if (!row || !isVisible(scope, row.company_id as string, row.branch_id as string)) {
      throw new NotFoundException('Vehicle not found');
    }
    return row;
  }

  async create(ctx: CatalogContext, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const companyId = defaultRecordCompany(scope);
    const branchId = defaultRecordBranch(scope);
    if (dto.vin) {
      const [dup] = await conn.query(`SELECT id FROM fleet_vehicles WHERE vin = $1`, [dto.vin]);
      if (dup) throw new BadRequestException('A vehicle with this VIN already exists');
    }
    if (dto.engine_number) {
      const [dup] = await conn.query(`SELECT id FROM fleet_vehicles WHERE engine_number = $1`, [dto.engine_number]);
      if (dup) throw new BadRequestException('A vehicle with this engine number already exists');
    }
    const [row] = await conn.query(
      `INSERT INTO fleet_vehicles
         (plate, make, model, year, vin, engine_number, color, seats,
          powertrain, tank_capacity_litres, battery_capacity_kwh, tyre_size,
          payload_kg, meter_type, current_odometer_km, current_engine_hours,
          purchase_date, purchase_price,
          type_id, group_id, department, status, company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25) RETURNING *`,
      [
        blank(dto.plate), blank(dto.make), blank(dto.model), dto.year ?? null,
        blank(dto.vin), blank(dto.engine_number), blank(dto.color), dto.seats ?? null,
        dto.powertrain ?? 'petrol', dto.tank_capacity_litres ?? null,
        dto.battery_capacity_kwh ?? null, blank(dto.tyre_size),
        dto.payload_kg ?? null, dto.meter_type ?? 'odometer',
        dto.current_odometer_km ?? 0, dto.current_engine_hours ?? 0,
        dto.purchase_date ?? null, dto.purchase_price ?? null,
        dto.type_id ?? null, dto.group_id ?? null, blank(dto.department),
        'active', companyId, branchId, ctx.user?.sub ?? null,
      ],
    );
    return row;
  }

  async update(ctx: CatalogContext, id: string, dto: Row) {
    const { conn } = await this.open(ctx);
    const vehicle = await this.get(ctx, id);
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };
    for (const col of [
      'plate', 'make', 'model', 'color', 'tyre_size', 'department',
      'vin', 'engine_number',
    ]) {
      if (dto[col] !== undefined) push(col, blank(dto[col]));
    }
    for (const col of [
      'year', 'seats', 'payload_kg', 'tank_capacity_litres', 'battery_capacity_kwh',
      'current_odometer_km', 'current_engine_hours', 'purchase_price',
    ]) {
      if (dto[col] !== undefined) push(col, dto[col]);
    }
    if (dto.powertrain !== undefined) push('powertrain', dto.powertrain);
    if (dto.meter_type !== undefined) push('meter_type', dto.meter_type);
    if (dto.type_id !== undefined) push('type_id', dto.type_id);
    if (dto.group_id !== undefined) push('group_id', dto.group_id);
    if (dto.driver_id !== undefined) push('driver_id', dto.driver_id);
    if (dto.purchase_date !== undefined) push('purchase_date', dto.purchase_date);
    if (dto.status !== undefined) push('status', dto.status);
    if (dto.archive_reason !== undefined) push('archive_reason', blank(dto.archive_reason));
    if (sets.length === 0) return vehicle;
    push('updated_by', ctx.user?.sub ?? null);
    push('updated_at', new Date().toISOString());
    const [row] = await conn.query(
      `UPDATE fleet_vehicles SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params,
    );
    return row;
  }

  async archive(ctx: CatalogContext, id: string, dto: Row) {
    await this.get(ctx, id);
    const { conn } = await this.open(ctx);
    const [row] = await conn.query(
      `UPDATE fleet_vehicles SET status = 'archived', archive_reason = $2, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, blank(dto.reason) ?? blank(dto.archive_reason) ?? null],
    );
    return row;
  }

  async restore(ctx: CatalogContext, id: string) {
    await this.get(ctx, id);
    const { conn } = await this.open(ctx);
    const [row] = await conn.query(
      `UPDATE fleet_vehicles SET status = 'active', archive_reason = NULL, updated_at = now() WHERE id = $1 RETURNING *`,
      [id],
    );
    return row;
  }

  async remove(ctx: CatalogContext, id: string) {
    await this.get(ctx, id);
    const { conn } = await this.open(ctx);
    await conn.query(`DELETE FROM fleet_vehicles WHERE id = $1`, [id]);
    return { id };
  }

  // ── Vehicle detail tabs ─────────────────────────────────────────────────────

  /** All tabs data for a vehicle detail page. */
  async vehicleTabs(ctx: CatalogContext, vehicleId: string) {
    const { conn } = await this.open(ctx);
    const vehicle = await this.get(ctx, vehicleId);

    const [documents, fuelLogs, serviceLogs, costs, assignments, alerts, incidents] = await Promise.all([
      conn.query(`SELECT * FROM fleet_documents WHERE vehicle_id = $1 ORDER BY expiry_date ASC NULLS LAST LIMIT 20`, [vehicleId]),
      conn.query(`SELECT * FROM fleet_fuel_logs WHERE vehicle_id = $1 ORDER BY logged_at DESC LIMIT 20`, [vehicleId]),
      conn.query(`SELECT * FROM fleet_service_logs WHERE vehicle_id = $1 ORDER BY service_date DESC LIMIT 20`, [vehicleId]),
      conn.query(`SELECT * FROM fleet_costs WHERE vehicle_id = $1 ORDER BY date DESC LIMIT 20`, [vehicleId]),
      conn.query(
        `SELECT da.*, d.licence_number, d.licence_classes
           FROM fleet_driver_assignments da
           LEFT JOIN fleet_drivers d ON d.id::text = da.driver_id::text
          WHERE da.vehicle_id = $1 ORDER BY da.assigned_from DESC LIMIT 20`, [vehicleId]),
      conn.query(`SELECT * FROM fleet_alerts WHERE vehicle_id = $1 AND resolved_at IS NULL ORDER BY created_at DESC LIMIT 20`, [vehicleId]),
      conn.query(`SELECT * FROM fleet_incidents WHERE vehicle_id = $1 ORDER BY date DESC LIMIT 20`, [vehicleId]),
    ]);

    return { vehicle, documents, fuelLogs, serviceLogs, costs, assignments, alerts, incidents };
  }

  /** Assignment history for a vehicle. */
  async assignmentHistory(ctx: CatalogContext, vehicleId: string) {
    const { conn } = await this.open(ctx);
    await this.get(ctx, vehicleId);
    return conn.query(
      `SELECT da.*, d.licence_number, d.licence_classes
         FROM fleet_driver_assignments da
         LEFT JOIN fleet_drivers d ON d.id::text = da.driver_id::text
        WHERE da.vehicle_id = $1 ORDER BY da.assigned_from DESC`, [vehicleId]);
  }

  /** Assign a driver to a vehicle, closing the previous assignment. */
  async assignDriver(ctx: CatalogContext, vehicleId: string, driverId: string) {
    const { conn } = await this.open(ctx);
    await this.get(ctx, vehicleId);
    const actor = ctx.user?.sub ?? null;
    // Close current assignment
    await conn.query(
      `UPDATE fleet_driver_assignments SET assigned_to = now(), updated_at = now()
        WHERE vehicle_id = $1 AND assigned_to IS NULL`, [vehicleId]);
    // Create new assignment
    const [row] = await conn.query(
      `INSERT INTO fleet_driver_assignments (vehicle_id, driver_id, assigned_from, assigned_by)
       VALUES ($1, $2, now(), $3) RETURNING *`,
      [vehicleId, driverId, actor],
    );
    // Update vehicle's current driver
    await conn.query(`UPDATE fleet_vehicles SET driver_id = $2, updated_at = now() WHERE id = $1`, [vehicleId, driverId]);
    return row;
  }

  /** Unassign the current driver. */
  async unassignDriver(ctx: CatalogContext, vehicleId: string) {
    const { conn } = await this.open(ctx);
    await this.get(ctx, vehicleId);
    await conn.query(
      `UPDATE fleet_driver_assignments SET assigned_to = now(), updated_at = now()
        WHERE vehicle_id = $1 AND assigned_to IS NULL`, [vehicleId]);
    await conn.query(`UPDATE fleet_vehicles SET driver_id = NULL, updated_at = now() WHERE id = $1`, [vehicleId]);
    return { vehicleId, driver_id: null };
  }
}
