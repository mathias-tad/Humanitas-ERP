import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { circleCenter, polygonPoints } from './telematics/fleet-geofence.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable, assertCompanyAssignable, companyFilter, defaultRecordBranch, defaultRecordCompany,
  isVisible, resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';

type Row = Record<string, unknown>;
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const today = () => new Date().toISOString().slice(0, 10);

/** Returned rows helper: returns the rows from a RETURNING query. */
export function returnedRows(result: unknown): Row[] {
  if (Array.isArray(result)) return result as Row[];
  return [];
}

/**
 * Why a geofence shape cannot be saved, or null. The tracker can only test a vehicle against a circle with a
 * valid centre and radius, or a polygon of at least 3 valid corners.
 */
export function geofenceShapeProblem(type: unknown, geometry: unknown, radius: unknown): string | null {
  const ok = (p: { lat: number; lon: number }) =>
    Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  if (geometry == null) return 'Draw the geofence on the map: it has no shape';
  if (type === 'polygon') {
    let pts: { lat: number; lon: number }[];
    try { pts = polygonPoints(geometry); } catch { return 'The polygon is not readable'; }
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (pts.length > 1 && first.lat === last.lat && first.lon === last.lon) pts = pts.slice(0, -1);
    if (pts.length < 3) return 'A polygon needs at least 3 corners';
    if (!pts.every(ok)) return 'A polygon corner is not a valid place';
    return null;
  }
  if (!ok(circleCenter(geometry))) return 'The circle centre is not a valid place';
  const r = Number(radius);
  if (!(r >= 10)) return 'The radius must be at least 10 m';
  if (r > 100_000) return 'The radius can be at most 100 km';
  return null;
}

/**
 * Fleet Management — main service for vehicles, groups, vehicle types, documents, fuel logs,
 * EV charging, costs, meter readings, alerts, incidents and settings (featureslist §X).
 *
 * Scope (rule 16): vehicles belong to a company and branch; queries filter by the user's scope.
 * Fleet depends only on Contacts (module map, rule 30).
 */
@Injectable()
export class FleetService {
  constructor(private readonly databaseService: DatabaseService) {}

  // ── Plumbing ─────────────────────────────────────────────────────────────────

  async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  // ── Vehicle Types ─────────────────────────────────────────────────────────────

  async listVehicleTypes(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'vt', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return conn.query(`SELECT * FROM fleet_vehicle_types vt ${w} ORDER BY category, name`, params);
  }

  async createVehicleType(ctx: CatalogContext, dto: { name: string; icon?: string; category?: string }) {
    const { conn } = await this.open(ctx);
    const [row] = await conn.query(
      `INSERT INTO fleet_vehicle_types (name, icon, category, is_custom, company_id, branch_id)
       VALUES ($1, $2, $3, true, $4, $5) RETURNING *`,
      [dto.name, dto.icon ?? null, dto.category ?? 'vehicle', null, null],
    );
    return row;
  }

  // ── Groups ────────────────────────────────────────────────────────────────────

  async listGroups(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'g', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return conn.query(`SELECT * FROM fleet_groups g ${w} ORDER BY name`, params);
  }

  async createGroup(ctx: CatalogContext, dto: { name: string; description?: string; company_id?: string; branch_id?: string }) {
    const { conn, scope } = await this.open(ctx);
    if (dto.company_id) assertCompanyAssignable(scope, dto.company_id);
    if (dto.branch_id) assertBranchAssignable(scope, dto.branch_id);
    const company = dto.company_id ?? defaultRecordCompany(scope) ?? null;
    const branch = dto.branch_id ?? defaultRecordBranch(scope);
    const [row] = await conn.query(
      `INSERT INTO fleet_groups (name, description, company_id, branch_id)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [dto.name, blank(dto.description), company, branch],
    );
    return row;
  }

  // ── Vehicles ──────────────────────────────────────────────────────────────────

  async listVehicles(ctx: CatalogContext, q: {
    search?: string; status?: string; type_id?: string; group_id?: string;
    powertrain?: string; page?: number; limit?: number;
  }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.status ?? 'active',
      q.type_id ?? null,
      q.group_id ?? null,
      q.powertrain ?? null,
      q.search ? `%${q.search.trim()}%` : null,
    ];
    const where = [
      `v.status = $1::fleet_vehicle_status`,
      '($2::uuid IS NULL OR v.type_id = $2)',
      '($3::uuid IS NULL OR v.group_id = $3)',
      '($4::text IS NULL OR v.powertrain::text = $4)',
      '($5::text IS NULL OR v.plate ILIKE $5 OR v.vin ILIKE $5 OR v.make ILIKE $5 OR v.model ILIKE $5)',
    ];
    const f = companyFilter(scope, 'v', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_vehicles v ${w}`, params);
    const data = await conn.query(
      `SELECT v.*, vt.name AS type_name, vt.category, g.name AS group_name
         FROM fleet_vehicles v
         LEFT JOIN fleet_vehicle_types vt ON vt.id = v.type_id
         LEFT JOIN fleet_groups g ON g.id = v.group_id
         ${w}
        ORDER BY v.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async getVehicle(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [v] = await conn.query(
      `SELECT v.*, vt.name AS type_name, vt.category, g.name AS group_name
         FROM fleet_vehicles v
         LEFT JOIN fleet_vehicle_types vt ON vt.id = v.type_id
         LEFT JOIN fleet_groups g ON g.id = v.group_id
        WHERE v.id = $1`, [id],
    );
    if (!v || !isVisible(scope, v.company_id as string, v.branch_id as string)) {
      throw new NotFoundException('Vehicle not found');
    }
    return v;
  }

  async createVehicle(ctx: CatalogContext, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    if (dto.company_id) assertCompanyAssignable(scope, dto.company_id as string);
    if (dto.branch_id) assertBranchAssignable(scope, dto.branch_id as string);
    const company = (dto.company_id as string) ?? defaultRecordCompany(scope) ?? null;
    const branch = (dto.branch_id as string) ?? defaultRecordBranch(scope);
    const actor = ctx.user?.sub ?? null;
    try {
      const [row] = await conn.query(
        `INSERT INTO fleet_vehicles (type_id, group_id, plate, vin, engine_number, make, model, year, color,
                seats, payload_kg, powertrain, tank_capacity_litres, battery_capacity_kwh, tyre_size,
                meter_type, current_odometer_km, current_engine_hours, purchase_date, purchase_price,
                driver_id, department, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $25)
         RETURNING *`,
        [
          dto.type_id ?? null, dto.group_id ?? null, blank(dto.plate), blank(dto.vin), blank(dto.engine_number),
          blank(dto.make), blank(dto.model), dto.year ?? null, blank(dto.color), dto.seats ?? null,
          dto.payload_kg ?? null, dto.powertrain ?? null, dto.tank_capacity_litres ?? null, dto.battery_capacity_kwh ?? null,
          blank(dto.tyre_size), dto.meter_type ?? 'odometer', dto.current_odometer_km ?? 0, dto.current_engine_hours ?? 0,
          dto.purchase_date ?? null, dto.purchase_price ?? null, dto.driver_id ?? null, blank(dto.department),
          company, branch, actor,
        ],
      );
      return row;
    } catch (e) {
      this.rethrow(e);
    }
  }

  async updateVehicle(ctx: CatalogContext, id: string, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const v = await this.getVehicle(ctx, id);
    if ((v.status as string) === 'archived') throw new BadRequestException('This vehicle is archived; restore it first');
    const sets: string[] = [];
    const params: unknown[] = [id];
    const fields = [
      'type_id', 'group_id', 'plate', 'vin', 'engine_number', 'make', 'model', 'year', 'color', 'seats',
      'payload_kg', 'powertrain', 'tank_capacity_litres', 'battery_capacity_kwh', 'tyre_size', 'meter_type',
      'current_odometer_km', 'current_engine_hours', 'purchase_date', 'purchase_price', 'driver_id', 'department',
    ];
    for (const f of fields) {
      if (dto[f] === undefined) continue;
      params.push(['plate', 'vin', 'engine_number', 'make', 'model', 'color', 'tyre_size', 'department'].includes(f) ? blank(dto[f]) : dto[f]);
      sets.push(`${f} = $${params.length}`);
    }
    if (!sets.length) return v;
    params.push(ctx.user?.sub ?? null);
    try {
      const [updated] = await conn.query(
        `UPDATE fleet_vehicles SET ${sets.join(', ')}, updated_by = $${params.length}, updated_at = now() WHERE id = $1 RETURNING *`,
        params,
      );
      return updated;
    } catch (e) {
      this.rethrow(e);
    }
  }

  async archiveVehicle(ctx: CatalogContext, id: string, reason?: string) {
    const { conn } = await this.open(ctx);
    const v = await this.getVehicle(ctx, id);
    if ((v.status as string) === 'archived') throw new BadRequestException('This vehicle is already archived');
    const [updated] = await conn.query(
      `UPDATE fleet_vehicles SET status = 'archived', archive_reason = $2, updated_by = $3, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, blank(reason), ctx.user?.sub ?? null],
    );
    return updated;
  }

  async restoreVehicle(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [v] = await conn.query(`SELECT * FROM fleet_vehicles WHERE id = $1`, [id]);
    if (!v || !isVisible(scope, v.company_id as string, v.branch_id as string)) throw new NotFoundException('Vehicle not found');
    if ((v.status as string) !== 'archived') throw new BadRequestException('This vehicle is not archived');
    const [updated] = await conn.query(
      `UPDATE fleet_vehicles SET status = 'active', archive_reason = NULL, updated_by = $2, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, ctx.user?.sub ?? null],
    );
    return updated;
  }

  async deleteVehicle(ctx: CatalogContext, id: string) {
    await this.getVehicle(ctx, id);
    const { conn } = await this.open(ctx);
    await conn.query(`DELETE FROM fleet_vehicles WHERE id = $1`, [id]);
    return { id, deleted: true };
  }

  removeVehicle(ctx: CatalogContext, id: string) { return this.deleteVehicle(ctx, id); }

  // ── Drivers ──────────────────────────────────────────────────────────────────

  async listDrivers(ctx: CatalogContext, q: { search?: string; status?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.status ?? 'active', q.search ? `%${q.search.trim()}%` : null];
    const where = [
      `dr.status = $1::fleet_driver_status`,
      '($2::text IS NULL OR dr.licence_number ILIKE $2 OR dr.notes ILIKE $2)',
    ];
    const f = companyFilter(scope, 'dr', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_drivers dr ${w}`, params);
    const data = await conn.query(
      `SELECT dr.* FROM fleet_drivers dr ${w} ORDER BY dr.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async getDriver(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [dr] = await conn.query(`SELECT * FROM fleet_drivers WHERE id = $1`, [id]);
    if (!dr || !isVisible(scope, dr.company_id as string, dr.branch_id as string)) throw new NotFoundException('Driver not found');
    return dr;
  }

  async createDriver(ctx: CatalogContext, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    if (dto.company_id) assertCompanyAssignable(scope, dto.company_id as string);
    if (dto.branch_id) assertBranchAssignable(scope, dto.branch_id as string);
    const company = (dto.company_id as string) ?? defaultRecordCompany(scope) ?? null;
    const branch = (dto.branch_id as string) ?? defaultRecordBranch(scope);
    try {
      const [row] = await conn.query(
        `INSERT INTO fleet_drivers (contact_id, employee_id, licence_number, licence_classes, licence_expiry, notes, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [dto.contact_id ?? null, dto.employee_id ?? null, blank(dto.licence_number),
          dto.licence_classes ?? null, dto.licence_expiry ?? null,
          blank(dto.notes), company, branch],
      );
      return row;
    } catch (e) {
      this.rethrow(e);
    }
  }

  async updateDriver(ctx: CatalogContext, id: string, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const dr = await this.getDriver(ctx, id);
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const f of ['contact_id', 'employee_id', 'licence_number', 'licence_classes', 'licence_expiry', 'status', 'notes']) {
      if (dto[f] === undefined) continue;
      if (f === 'licence_classes') params.push(dto[f] ?? null);
      else params.push(['licence_number', 'notes'].includes(f) ? blank(dto[f]) : dto[f]);
      sets.push(`${f} = $${params.length}`);
    }
    if (!sets.length) return dr;
    try {
      const [updated] = await conn.query(
        `UPDATE fleet_drivers SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`,
        params,
      );
      return updated;
    } catch (e) {
      this.rethrow(e);
    }
  }

  async removeDriver(ctx: CatalogContext, id: string) {
    await this.getDriver(ctx, id);
    const { conn } = await this.open(ctx);
    await conn.query(`DELETE FROM fleet_drivers WHERE id = $1`, [id]);
    return { id, deleted: true };
  }

  // ── Documents ─────────────────────────────────────────────────────────────────

  async listDocuments(ctx: CatalogContext, q: { vehicle_id?: string; driver_id?: string; document_type?: string; status?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null, q.driver_id ?? null, q.document_type ?? null, q.status ?? null];
    const where = [
      '($1::uuid IS NULL OR d.vehicle_id = $1)',
      '($2::uuid IS NULL OR d.driver_id = $2)',
      '($3::text IS NULL OR d.document_type::text = $3)',
      '($4::text IS NULL OR d.status::text = $4)',
    ];
    const f = companyFilter(scope, 'd', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_documents d ${w}`, params);
    const data = await conn.query(
      `SELECT d.* FROM fleet_documents d ${w} ORDER BY d.expiry_date ASC NULLS LAST LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async createDocument(ctx: CatalogContext, dto: Row) {
    const { conn } = await this.open(ctx);
    const actor = ctx.user?.sub ?? null;
    const [row] = await conn.query(
      `INSERT INTO fleet_documents (vehicle_id, driver_id, document_type, name, expiry_date, file_url, file_name,
              file_size, alert_days_before, status, notes, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12) RETURNING *`,
      [dto.vehicle_id ?? null, dto.driver_id ?? null, dto.document_type, dto.name, dto.expiry_date ?? null,
        dto.file_url ?? null, dto.file_name ?? null, dto.file_size ?? null, dto.alert_days_before ?? 30,
        dto.status ?? 'valid', blank(dto.notes), actor],
    );
    return row;
  }

  async updateDocument(ctx: CatalogContext, id: string, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const [doc] = await conn.query(`SELECT * FROM fleet_documents WHERE id = $1`, [id]);
    if (!doc || !isVisible(scope, doc.company_id as string, doc.branch_id as string)) throw new NotFoundException('Document not found');
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const f of ['vehicle_id', 'driver_id', 'document_type', 'name', 'expiry_date', 'file_url', 'file_name', 'file_size', 'alert_days_before', 'status', 'notes']) {
      if (dto[f] === undefined) continue;
      params.push(['name', 'notes'].includes(f) ? blank(dto[f]) : dto[f]);
      sets.push(`${f} = $${params.length}`);
    }
    if (!sets.length) return doc;
    params.push(ctx.user?.sub ?? null);
    const [updated] = await conn.query(
      `UPDATE fleet_documents SET ${sets.join(', ')}, updated_by = $${params.length}, updated_at = now() WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  async deleteDocument(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [doc] = await conn.query(`SELECT * FROM fleet_documents WHERE id = $1`, [id]);
    if (!doc || !isVisible(scope, doc.company_id as string, doc.branch_id as string)) throw new NotFoundException('Document not found');
    await conn.query(`DELETE FROM fleet_documents WHERE id = $1`, [id]);
    return { id, deleted: true };
  }

  // ── Meter Readings ────────────────────────────────────────────────────────────

  async createMeterReading(ctx: CatalogContext, dto: { vehicle_id: string; reading_type: string; value: number; source?: string; recorded_at?: string }) {
    const { conn } = await this.open(ctx);
    await this.getVehicle(ctx, dto.vehicle_id);
    const actor = ctx.user?.sub ?? null;
    const [row] = await conn.query(
      `INSERT INTO fleet_meter_readings (vehicle_id, reading_type, value, source, recorded_at, recorded_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [dto.vehicle_id, dto.reading_type, dto.value, dto.source ?? 'manual', dto.recorded_at ?? new Date().toISOString(), actor],
    );
    // Update the vehicle's current readings
    if (dto.reading_type === 'odometer') {
      await conn.query(`UPDATE fleet_vehicles SET current_odometer_km = GREATEST(current_odometer_km, $2), updated_at = now() WHERE id = $1`, [dto.vehicle_id, dto.value]);
    } else {
      await conn.query(`UPDATE fleet_vehicles SET current_engine_hours = GREATEST(current_engine_hours, $2), updated_at = now() WHERE id = $1`, [dto.vehicle_id, dto.value]);
    }
    return row;
  }

  async listMeterReadings(ctx: CatalogContext, q: { vehicle_id?: string; reading_type?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null, q.reading_type ?? null];
    const where = [
      '($1::uuid IS NULL OR mr.vehicle_id = $1)',
      '($2::text IS NULL OR mr.reading_type::text = $2)',
    ];
    const f = companyFilter(scope, 'mr', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_meter_readings mr ${w}`, params);
    const data = await conn.query(
      `SELECT mr.* FROM fleet_meter_readings mr ${w} ORDER BY mr.recorded_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  // ── Fuel Logs ─────────────────────────────────────────────────────────────────

  async listFuelLogs(ctx: CatalogContext, q: { vehicle_id?: string; from?: string; to?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null, q.from ?? null, q.to ?? null];
    const where = [
      '($1::uuid IS NULL OR fl.vehicle_id = $1)',
      '($2::date IS NULL OR fl.logged_at::date >= $2)',
      '($3::date IS NULL OR fl.logged_at::date <= $3)',
    ];
    const f = companyFilter(scope, 'fl', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_fuel_logs fl ${w}`, params);
    const data = await conn.query(
      `SELECT fl.* FROM fleet_fuel_logs fl ${w} ORDER BY fl.logged_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async createFuelLog(ctx: CatalogContext, dto: Row) {
    const { conn } = await this.open(ctx);
    await this.getVehicle(ctx, dto.vehicle_id as string);
    const actor = ctx.user?.sub ?? null;
    const totalCost = dto.total_cost ?? (Number(dto.litres) * Number(dto.price_per_litre ?? 0));
    const [row] = await conn.query(
      `INSERT INTO fleet_fuel_logs (vehicle_id, driver_id, litres, price_per_litre, total_cost, station,
              odometer_km, engine_hours, receipt_url, receipt_file_name, notes, logged_at, logged_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
      [dto.vehicle_id, dto.driver_id ?? null, dto.litres, dto.price_per_litre ?? null, totalCost,
        blank(dto.station), dto.odometer_km ?? null, dto.engine_hours ?? null, dto.receipt_url ?? null,
        dto.receipt_file_name ?? null, blank(dto.notes), dto.logged_at ?? new Date().toISOString(), actor],
    );
    // Update odometer if provided
    if (dto.odometer_km) {
      await conn.query(`UPDATE fleet_vehicles SET current_odometer_km = GREATEST(current_odometer_km, $2), updated_at = now() WHERE id = $1`, [dto.vehicle_id, dto.odometer_km]);
    }
    return row;
  }

  async updateFuelLog(ctx: CatalogContext, id: string, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const [log] = await conn.query(`SELECT * FROM fleet_fuel_logs WHERE id = $1`, [id]);
    if (!log || !isVisible(scope, log.company_id as string, log.branch_id as string)) throw new NotFoundException('Fuel log not found');
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const f of ['vehicle_id', 'driver_id', 'litres', 'price_per_litre', 'total_cost', 'station', 'odometer_km', 'engine_hours', 'receipt_url', 'receipt_file_name', 'notes', 'logged_at']) {
      if (dto[f] === undefined) continue;
      params.push(['station', 'notes'].includes(f) ? blank(dto[f]) : dto[f]);
      sets.push(`${f} = $${params.length}`);
    }
    if (!sets.length) return log;
    const [updated] = await conn.query(
      `UPDATE fleet_fuel_logs SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  async deleteFuelLog(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [log] = await conn.query(`SELECT * FROM fleet_fuel_logs WHERE id = $1`, [id]);
    if (!log || !isVisible(scope, log.company_id as string, log.branch_id as string)) throw new NotFoundException('Fuel log not found');
    await conn.query(`DELETE FROM fleet_fuel_logs WHERE id = $1`, [id]);
    return { id, deleted: true };
  }

  // ── EV Charging Sessions ──────────────────────────────────────────────────────

  async createEvCharging(ctx: CatalogContext, dto: Row) {
    const { conn } = await this.open(ctx);
    await this.getVehicle(ctx, dto.vehicle_id as string);
    const [row] = await conn.query(
      `INSERT INTO fleet_ev_charging_sessions (vehicle_id, start_soc, end_soc, kwh, cost, location, started_at, ended_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [dto.vehicle_id, dto.start_soc ?? null, dto.end_soc ?? null, dto.kwh ?? null, dto.cost ?? null,
        blank(dto.location), dto.started_at ?? null, dto.ended_at ?? null],
    );
    return row;
  }

  // ── Costs ─────────────────────────────────────────────────────────────────────

  async listCosts(ctx: CatalogContext, q: { vehicle_id?: string; cost_type?: string; from?: string; to?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null, q.cost_type ?? null, q.from ?? null, q.to ?? null];
    const where = [
      '($1::uuid IS NULL OR c.vehicle_id = $1)',
      '($2::text IS NULL OR c.cost_type::text = $2)',
      '($3::date IS NULL OR c.date >= $3)',
      '($4::date IS NULL OR c.date <= $4)',
    ];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_costs c ${w}`, params);
    const data = await conn.query(
      `SELECT c.* FROM fleet_costs c ${w} ORDER BY c.date DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async createCost(ctx: CatalogContext, dto: Row) {
    const { conn } = await this.open(ctx);
    await this.getVehicle(ctx, dto.vehicle_id as string);
    const actor = ctx.user?.sub ?? null;
    const [row] = await conn.query(
      `INSERT INTO fleet_costs (vehicle_id, cost_type, amount, description, date, logged_by)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [dto.vehicle_id, dto.cost_type, dto.amount, blank(dto.description), dto.date ?? today(), actor],
    );
    return row;
  }

  // ── Incidents ─────────────────────────────────────────────────────────────────

  async createIncident(ctx: CatalogContext, dto: Row) {
    const { conn } = await this.open(ctx);
    const actor = ctx.user?.sub ?? null;
    const [row] = await conn.query(
      `INSERT INTO fleet_incidents (vehicle_id, driver_id, incident_type, description, date, cost, status, notes, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING *`,
      [dto.vehicle_id ?? null, dto.driver_id ?? null, dto.incident_type, blank(dto.description),
        dto.date ?? today(), dto.cost ?? null, dto.status ?? 'open', blank(dto.notes), actor],
    );
    return row;
  }

  // ── EV Charging (list / update) ──────────────────────────────────────────────

  async listEvCharging(ctx: CatalogContext, q: { vehicle_id?: string; from?: string; to?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null, q.from ?? null, q.to ?? null];
    const where = [
      '($1::uuid IS NULL OR ec.vehicle_id = $1)',
      '($2::timestamptz IS NULL OR ec.started_at >= $2)',
      '($3::timestamptz IS NULL OR ec.started_at <= $3)',
    ];
    const f = companyFilter(scope, 'ec', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_ev_charging_sessions ec ${w}`, params);
    const data = await conn.query(
      `SELECT ec.* FROM fleet_ev_charging_sessions ec ${w} ORDER BY ec.started_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async updateEvCharging(ctx: CatalogContext, id: string, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const [ec] = await conn.query(`SELECT * FROM fleet_ev_charging_sessions WHERE id = $1`, [id]);
    if (!ec || !isVisible(scope, ec.company_id as string, ec.branch_id as string)) throw new NotFoundException('EV charging session not found');
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const fld of ['start_soc', 'end_soc', 'kwh', 'cost', 'location', 'started_at', 'ended_at']) {
      if (dto[fld] === undefined) continue;
      params.push(fld === 'location' ? blank(dto[fld]) : dto[fld]);
      sets.push(`${fld} = $${params.length}`);
    }
    if (!sets.length) return ec;
    const [updated] = await conn.query(
      `UPDATE fleet_ev_charging_sessions SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  // ── Cost (update / remove) ───────────────────────────────────────────────────

  async updateCost(ctx: CatalogContext, id: string, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const [c] = await conn.query(`SELECT * FROM fleet_costs WHERE id = $1`, [id]);
    if (!c || !isVisible(scope, c.company_id as string, c.branch_id as string)) throw new NotFoundException('Cost not found');
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const fld of ['cost_type', 'amount', 'description', 'date']) {
      if (dto[fld] === undefined) continue;
      params.push(fld === 'description' ? blank(dto[fld]) : dto[fld]);
      sets.push(`${fld} = $${params.length}`);
    }
    if (!sets.length) return c;
    const [updated] = await conn.query(
      `UPDATE fleet_costs SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  async removeCost(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [c] = await conn.query(`SELECT * FROM fleet_costs WHERE id = $1`, [id]);
    if (!c || !isVisible(scope, c.company_id as string, c.branch_id as string)) throw new NotFoundException('Cost not found');
    await conn.query(`DELETE FROM fleet_costs WHERE id = $1`, [id]);
    return { id, deleted: true };
  }

  // ── Geofences ────────────────────────────────────────────────────────────────

  async listGeofences(ctx: CatalogContext, q: { page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'gf', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_geofences gf ${w}`, params);
    const data = await conn.query(
      `SELECT gf.* FROM fleet_geofences gf ${w} ORDER BY gf.name LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async createGeofence(ctx: CatalogContext, dto: Row) {
    const problem = geofenceShapeProblem(dto.type ?? 'circle', dto.geometry, dto.radius_meters);
    if (problem) throw new BadRequestException(problem);
    const { conn, scope } = await this.open(ctx);
    const company = (dto.company_id as string) ?? defaultRecordCompany(scope) ?? null;
    const branch = (dto.branch_id as string) ?? defaultRecordBranch(scope);
    const [row] = await conn.query(
      // geometry: a circle is {center: {lat, lon}} with radius_meters; a polygon is [{lat, lon}, ...].
      `INSERT INTO fleet_geofences (name, type, geometry, radius_meters, speed_limit, assigned_vehicles, assigned_groups, time_window, is_active,
              company_id, branch_id)
       VALUES ($1, $2::fleet_geofence_type, $3::jsonb, $4, $5, $6::uuid[], $7::uuid[], $8::jsonb, COALESCE($9, true), $10, $11) RETURNING *`,
      [dto.name, dto.type ?? 'circle', JSON.stringify(dto.geometry ?? null), dto.radius_meters ?? null, dto.speed_limit ?? null,
        dto.assigned_vehicles ?? null, dto.assigned_groups ?? null, dto.time_window === undefined ? null : JSON.stringify(dto.time_window),
        dto.is_active ?? null, company, branch],
    );
    return row;
  }

  async updateGeofence(ctx: CatalogContext, id: string, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const [gf] = await conn.query(`SELECT * FROM fleet_geofences WHERE id = $1`, [id]);
    if (!gf || !isVisible(scope, gf.company_id as string, gf.branch_id as string)) throw new NotFoundException('Geofence not found');
    if (dto.type !== undefined || dto.geometry !== undefined || dto.radius_meters !== undefined) {
      const problem = geofenceShapeProblem(dto.type ?? gf.type, dto.geometry !== undefined ? dto.geometry : gf.geometry, dto.radius_meters !== undefined ? dto.radius_meters : gf.radius_meters);
      if (problem) throw new BadRequestException(problem);
    }
    const sets: string[] = [];
    const params: unknown[] = [id];
    const casts: Record<string, string> = { type: '::fleet_geofence_type', geometry: '::jsonb', time_window: '::jsonb', assigned_vehicles: '::uuid[]', assigned_groups: '::uuid[]' };
    for (const fld of ['name', 'type', 'geometry', 'radius_meters', 'speed_limit', 'assigned_vehicles', 'assigned_groups', 'time_window', 'is_active']) {
      if (dto[fld] === undefined) continue;
      params.push(fld === 'geometry' || fld === 'time_window' ? JSON.stringify(dto[fld]) : dto[fld]);
      sets.push(`${fld} = $${params.length}${casts[fld] ?? ''}`);
    }
    if (!sets.length) return gf;
    const [updated] = await conn.query(
      `UPDATE fleet_geofences SET ${sets.join(', ')}, updated_at = now() WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  async removeGeofence(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [gf] = await conn.query(`SELECT * FROM fleet_geofences WHERE id = $1`, [id]);
    if (!gf || !isVisible(scope, gf.company_id as string, gf.branch_id as string)) throw new NotFoundException('Geofence not found');
    await conn.query(`DELETE FROM fleet_geofences WHERE id = $1`, [id]);
    return { id, deleted: true };
  }

  // ── Trips ────────────────────────────────────────────────────────────────────

  async listTrips(ctx: CatalogContext, q: { vehicle_id?: string; from?: string; to?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null, q.from ?? null, q.to ?? null];
    const where = [
      '($1::uuid IS NULL OR t.vehicle_id = $1)',
      // trips that overlap the range (a trip still going counts until now)
      '($2::timestamptz IS NULL OR COALESCE(t.end_time, now()) >= $2)',
      '($3::timestamptz IS NULL OR t.start_time < $3)',
    ];
    const f = companyFilter(scope, 't', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_trips t ${w}`, params);
    const data = await conn.query(
      `SELECT t.*, v.plate, v.make, v.model FROM fleet_trips t LEFT JOIN fleet_vehicles v ON v.id = t.vehicle_id ${w} ORDER BY t.start_time DESC NULLS LAST LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async getTrip(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [t] = await conn.query(`SELECT * FROM fleet_trips WHERE id = $1`, [id]);
    if (!t || !isVisible(scope, t.company_id as string, t.branch_id as string)) {
      throw new NotFoundException('Trip not found');
    }
    return t;
  }

  // ── Incidents (list / update) ────────────────────────────────────────────────

  async listIncidents(ctx: CatalogContext, q: { vehicle_id?: string; status?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null, q.status ?? null];
    const where = [
      '($1::uuid IS NULL OR i.vehicle_id = $1)',
      '($2::text IS NULL OR i.status::text = $2)',
    ];
    const f = companyFilter(scope, 'i', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_incidents i ${w}`, params);
    const data = await conn.query(
      `SELECT i.* FROM fleet_incidents i ${w} ORDER BY i.date DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async updateIncident(ctx: CatalogContext, id: string, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const [inc] = await conn.query(`SELECT * FROM fleet_incidents WHERE id = $1`, [id]);
    if (!inc || !isVisible(scope, inc.company_id as string, inc.branch_id as string)) throw new NotFoundException('Incident not found');
    const sets: string[] = [];
    const params: unknown[] = [id];
    for (const fld of ['incident_type', 'description', 'date', 'cost', 'status', 'notes']) {
      if (dto[fld] === undefined) continue;
      params.push(['description', 'notes'].includes(fld) ? blank(dto[fld]) : dto[fld]);
      sets.push(`${fld} = $${params.length}`);
    }
    if (!sets.length) return inc;
    params.push(ctx.user?.sub ?? null);
    const [updated] = await conn.query(
      `UPDATE fleet_incidents SET ${sets.join(', ')}, updated_by = $${params.length}, updated_at = now() WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  // ── GPS Devices ──────────────────────────────────────────────────────────────

  async listGpsDevices(ctx: CatalogContext, q: { vehicle_id?: string; status?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null, q.status ?? null];
    const where = [
      '($1::uuid IS NULL OR gd.vehicle_id = $1)',
      '($2::text IS NULL OR gd.status::text = $2)',
    ];
    const f = companyFilter(scope, 'gd', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_gps_devices gd ${w}`, params);
    const data = await conn.query(
      `SELECT gd.* FROM fleet_gps_devices gd ${w} ORDER BY gd.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async createGpsDevice(ctx: CatalogContext, dto: Row) {
    const { conn, scope } = await this.open(ctx);
    const company = (dto.company_id as string) ?? defaultRecordCompany(scope) ?? null;
    const branch = (dto.branch_id as string) ?? defaultRecordBranch(scope);
    const [row] = await conn.query(
      `INSERT INTO fleet_gps_devices (imei, serial, model, protocol, sim_number, sim_carrier, reporting_interval_seconds, name, notes, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, 300), $8, $9, $10, $11) RETURNING *`,
      [dto.imei, blank(dto.serial), blank(dto.model), dto.protocol ?? 'osmand', blank(dto.sim_number), blank(dto.sim_carrier),
        dto.reporting_interval_seconds ?? null, blank(dto.name), blank(dto.notes), company, branch],
    );
    return row;
  }

  async authorizeGpsDevice(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [gd] = await conn.query(`SELECT * FROM fleet_gps_devices WHERE id = $1`, [id]);
    if (!gd || !isVisible(scope, gd.company_id as string, gd.branch_id as string)) throw new NotFoundException('GPS device not found');
    const [updated] = await conn.query(
      `UPDATE fleet_gps_devices SET status = 'authorized', authorized_at = now(), updated_at = now() WHERE id = $1 RETURNING *`,
      [id],
    );
    return updated;
  }

  async revokeGpsDevice(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [gd] = await conn.query(`SELECT * FROM fleet_gps_devices WHERE id = $1`, [id]);
    if (!gd || !isVisible(scope, gd.company_id as string, gd.branch_id as string)) throw new NotFoundException('GPS device not found');
    const [updated] = await conn.query(
      `UPDATE fleet_gps_devices SET status = 'revoked', updated_at = now() WHERE id = $1 RETURNING *`,
      [id],
    );
    return updated;
  }

  async removeGpsDevice(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [gd] = await conn.query(`SELECT * FROM fleet_gps_devices WHERE id = $1`, [id]);
    if (!gd || !isVisible(scope, gd.company_id as string, gd.branch_id as string)) throw new NotFoundException('GPS device not found');
    await conn.query(`DELETE FROM fleet_gps_devices WHERE id = $1`, [id]);
    return { id, deleted: true, imei: gd.imei as string };
  }

  // ── Method aliases (controller naming) ───────────────────────────────────────

  removeDocument(ctx: CatalogContext, id: string) { return this.deleteDocument(ctx, id); }
  removeFuelLog(ctx: CatalogContext, id: string) { return this.deleteFuelLog(ctx, id); }

  // ── Settings ──────────────────────────────────────────────────────────────────

  /**
   * Live map: every active vehicle with a known position, with its live state (moving, idle,
   * parked, offline), in the shape the web and phone maps draw. vehicle_type is the icon family.
   */
  async liveMap(ctx: CatalogContext, vehicleId?: string) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [vehicleId ?? null];
    const where = [`v.status = 'active'`, 's.lat IS NOT NULL', '($1::uuid IS NULL OR v.id = $1)'];
    const f = companyFilter(scope, 'v', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const rows: Row[] = await conn.query(
      `SELECT v.id AS vehicle_id, v.plate, v.make, v.model, vt.icon AS type_icon, vt.category::text AS category, v.powertrain::text AS powertrain,
              s.status::text AS motion_status, s.lat::float8 AS lat, s.lon::float8 AS lng, COALESCE(s.speed, 0)::float8 AS speed,
              COALESCE(s.bearing, 0)::float8 AS heading, COALESCE(s.ignition, false) AS ignition, s.fuel_level::float8 AS fuel_level,
              s.battery_level::float8 AS battery_pct, COALESCE(s.driver_name, dc.name, du.full_name) AS driver_name, s.address, s.last_position_at AS last_contact,
              s.current_trip_id, v.branch_id, g.name AS group_name
         FROM fleet_vehicles v
         JOIN fleet_vehicle_state s ON s.vehicle_id = v.id
         LEFT JOIN fleet_vehicle_types vt ON vt.id = v.type_id
         LEFT JOIN fleet_groups g ON g.id = v.group_id
         LEFT JOIN fleet_drivers d ON d.id = v.driver_id
         LEFT JOIN contacts dc ON dc.id = d.contact_id
         LEFT JOIN users du ON du.id = d.employee_id
        WHERE ${where.join(' AND ')}
        ORDER BY v.plate`,
      params,
    );
    const family = (icon: string | null, category: string | null): string => {
      const i = String(icon ?? '');
      if (['sedan', 'car', 'suv', 'pickup'].includes(i)) return 'car';
      if (['van', 'minibus'].includes(i)) return 'van';
      if (i === 'bus') return 'bus';
      if (i === 'truck') return 'truck';
      if (i === 'motorcycle') return 'motorcycle';
      if (i === 'three_wheeler' || i === 'bajaj') return 'three_wheeler';
      if (i === 'trailer') return 'trailer';
      if (category === 'construction' || category === 'agriculture') return 'construction';
      return 'other';
    };
    return rows.map(({ type_icon, category, ...r }) => ({ ...r, vehicle_type: family(type_icon as string | null, category as string | null) }));
  }

  async liveVehicle(ctx: CatalogContext, vehicleId: string) {
    const [row] = await this.liveMap(ctx, vehicleId);
    if (!row) throw new NotFoundException('No position for this vehicle yet');
    return row;
  }

  async getSettings(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const company = defaultRecordCompany(scope);
    const rows: Row[] = await conn.query(
      `SELECT * FROM fleet_settings WHERE tenant_id = $1 AND (company_id = $2 OR company_id IS NULL) ORDER BY company_id NULLS LAST`,
      [ctx.tenantId, company],
    );
    const settings: Record<string, unknown> = {};
    for (const r of rows) settings[r.key as string] = r.value;
    return settings;
  }

  async updateSetting(ctx: CatalogContext, key: string, value: unknown) {
    const { conn, scope } = await this.open(ctx);
    const company = defaultRecordCompany(scope);
    const [row] = await conn.query(
      `INSERT INTO fleet_settings (tenant_id, company_id, key, value)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), key)
       DO UPDATE SET value = EXCLUDED.value, updated_at = now()
       RETURNING *`,
      [ctx.tenantId, company, key, JSON.stringify(value)],
    );
    return row;
  }

  async updateSettings(ctx: CatalogContext, dto: { key: string; value: unknown }) {
    await this.updateSetting(ctx, dto.key, dto.value);
    return this.getSettings(ctx);
  }

  private rethrow(e: unknown): never {
    const err = e as { code?: string; constraint?: string };
    if (err?.code === '23505') {
      if (err.constraint === 'uq_fleet_vehicles_vin') throw new BadRequestException('Another vehicle already has this VIN');
      if (err.constraint === 'uq_fleet_vehicles_engine') throw new BadRequestException('Another vehicle already has this engine number');
      if (err.constraint === 'uq_fleet_drivers_licence') throw new BadRequestException('Another driver already has this licence number');
    }
    throw e;
  }
}
