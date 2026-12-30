import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  CreateEquipmentDto,
  UpdateEquipmentDto,
  ListEquipmentQueryDto,
  CreateMaintenanceRequestDto,
  UpdateMaintenanceRequestDto,
  ListMaintenanceRequestsQueryDto,
  CreatePreventiveScheduleDto,
  UpdatePreventiveScheduleDto,
  ListPreventiveSchedulesQueryDto,
  CreateSparePartDto,
  RecordOeeSnapshotDto,
  ListOeeQueryDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class MaintenanceService {
  private readonly logger = new Logger(MaintenanceService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── Equipment ──────────────────────────────────────────────────────────

  async listEquipment(ctx: CatalogContext, query: ListEquipmentQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'e', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.status) { params.push(query.status); where.push(`e.status = $${params.length}`); }
    if (query.category) { params.push(query.category); where.push(`e.category = $${params.length}`); }
    if (query.work_center_id) { params.push(query.work_center_id); where.push(`e.work_center_id = $${params.length}`); }
    if (query.active_only) where.push(`e.active = true`);
    if (query.search) { params.push(`%${query.search}%`); where.push(`(e.name ILIKE $${params.length} OR e.code ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT e.*, wc.name AS work_center_name
           FROM mrp_equipment e
           LEFT JOIN mrp_work_centers wc ON wc.id = e.work_center_id
         ${w}
         ORDER BY e.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_equipment e ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async getEquipment(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [equip] = await conn.query(
      `SELECT e.*, wc.name AS work_center_name
         FROM mrp_equipment e
         LEFT JOIN mrp_work_centers wc ON wc.id = e.work_center_id
        WHERE e.id = $1`,
      [id],
    );
    if (!equip) throw new BadRequestException('Equipment not found');

    const spareParts = await conn.query(
      `SELECT sp.*, p.name AS product_name, p.sku AS product_sku
         FROM mrp_spare_parts sp
         JOIN products p ON p.id = sp.product_id
        WHERE sp.equipment_id = $1`,
      [id],
    );

    return { ...equip, spare_parts: spareParts };
  }

  async createEquipment(ctx: CatalogContext, dto: CreateEquipmentDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [equip] = await conn.query(
      `INSERT INTO mrp_equipment
         (name, code, category, work_center_id, location, serial_number, manufacturer, model,
          purchase_date, warranty_expiry, criticality, notes, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [
        dto.name, dto.code ?? null, dto.category ?? 'machine', dto.work_center_id ?? null,
        dto.location ?? null, dto.serial_number ?? null, dto.manufacturer ?? null, dto.model ?? null,
        dto.purchase_date ?? null, dto.warranty_expiry ?? null, dto.criticality ?? 'medium',
        dto.notes ?? null, companyId, branchId, ctx.user?.sub ?? null,
      ],
    );

    this.logger.log(`Equipment "${dto.name}" created`);
    return equip;
  }

  async updateEquipment(ctx: CatalogContext, id: string, dto: UpdateEquipmentDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    if (dto.name) { params.push(dto.name); sets.push(`name = $${params.length}`); }
    if (dto.code !== undefined) { params.push(dto.code); sets.push(`code = $${params.length}`); }
    if (dto.category) { params.push(dto.category); sets.push(`category = $${params.length}`); }
    if (dto.work_center_id !== undefined) { params.push(dto.work_center_id); sets.push(`work_center_id = $${params.length}`); }
    if (dto.location !== undefined) { params.push(dto.location); sets.push(`location = $${params.length}`); }
    if (dto.status) { params.push(dto.status); sets.push(`status = $${params.length}`); }
    if (dto.criticality) { params.push(dto.criticality); sets.push(`criticality = $${params.length}`); }
    if (dto.active !== undefined) { params.push(dto.active); sets.push(`active = $${params.length}`); }
    if (dto.notes !== undefined) { params.push(dto.notes); sets.push(`notes = $${params.length}`); }

    const [updated] = await conn.query(
      `UPDATE mrp_equipment SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    if (!updated) throw new BadRequestException('Equipment not found');
    return updated;
  }

  async deleteEquipment(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [inUse] = await conn.query(
      `SELECT count(*)::int AS n FROM mrp_maintenance_requests WHERE equipment_id = $1 AND state NOT IN ('done', 'cancelled')`,
      [id],
    );
    if (inUse?.n > 0) throw new BadRequestException('Equipment has active maintenance requests');
    await conn.query(`DELETE FROM mrp_spare_parts WHERE equipment_id = $1`, [id]);
    await conn.query(`DELETE FROM mrp_preventive_schedules WHERE equipment_id = $1`, [id]);
    await conn.query(`DELETE FROM mrp_equipment WHERE id = $1`, [id]);
  }

  // ── Spare Parts ────────────────────────────────────────────────────────

  async addSparePart(ctx: CatalogContext, dto: CreateSparePartDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [part] = await conn.query(
      `INSERT INTO mrp_spare_parts (equipment_id, product_id, min_quantity, notes, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [dto.equipment_id, dto.product_id, dto.min_quantity ?? 1, dto.notes ?? null, companyId, branchId],
    );
    return part;
  }

  async removeSparePart(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    await conn.query(`DELETE FROM mrp_spare_parts WHERE id = $1`, [id]);
  }

  // ── Maintenance Requests ───────────────────────────────────────────────

  async listMaintenanceRequests(ctx: CatalogContext, query: ListMaintenanceRequestsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'mr', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.state) { params.push(query.state); where.push(`mr.state = $${params.length}`); }
    if (query.request_type) { params.push(query.request_type); where.push(`mr.request_type = $${params.length}`); }
    if (query.equipment_id) { params.push(query.equipment_id); where.push(`mr.equipment_id = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(mr.name ILIKE $${params.length} OR mr.description ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT mr.*, e.name AS equipment_name
           FROM mrp_maintenance_requests mr
           JOIN mrp_equipment e ON e.id = mr.equipment_id
         ${w}
         ORDER BY mr.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_maintenance_requests mr ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createMaintenanceRequest(ctx: CatalogContext, dto: CreateMaintenanceRequestDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [equip] = await conn.query(`SELECT id, name, status FROM mrp_equipment WHERE id = $1`, [dto.equipment_id]);
    if (!equip) throw new BadRequestException('Equipment not found');

    const name = await this.nextNumber(conn, 'mrp_maintenance_requests', 'MR');

    const [req] = await conn.query(
      `INSERT INTO mrp_maintenance_requests
         (name, equipment_id, request_type, priority, description, reported_by, assigned_to, scheduled_date,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $6, $6)
       RETURNING *`,
      [
        name, dto.equipment_id, dto.request_type, dto.priority, dto.description,
        ctx.user?.sub ?? null, dto.assigned_to ?? null, dto.scheduled_date ?? null,
        companyId, branchId,
      ],
    );

    this.logger.log(`Maintenance request ${name} created for equipment ${equip.name}`);
    return req;
  }

  async updateMaintenanceRequest(ctx: CatalogContext, id: string, dto: UpdateMaintenanceRequestDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [existing] = await conn.query(`SELECT * FROM mrp_maintenance_requests WHERE id = $1`, [id]);
    if (!existing) throw new BadRequestException('Maintenance request not found');

    const sets: string[] = ['updated_at = now()', 'updated_by = $2'];
    const params: unknown[] = [id, ctx.user?.sub ?? null];

    if (dto.state) { params.push(dto.state); sets.push(`state = $${params.length}`); }
    if (dto.priority) { params.push(dto.priority); sets.push(`priority = $${params.length}`); }
    if (dto.description) { params.push(dto.description); sets.push(`description = $${params.length}`); }
    if (dto.cause !== undefined) { params.push(dto.cause); sets.push(`cause = $${params.length}`); }
    if (dto.resolution !== undefined) { params.push(dto.resolution); sets.push(`resolution = $${params.length}`); }
    if (dto.assigned_to !== undefined) { params.push(dto.assigned_to); sets.push(`assigned_to = $${params.length}`); }
    if (dto.duration_minutes !== undefined) { params.push(dto.duration_minutes); sets.push(`duration_minutes = $${params.length}`); }
    if (dto.cost !== undefined) { params.push(dto.cost); sets.push(`cost = $${params.length}`); }
    if (dto.downtime_minutes !== undefined) { params.push(dto.downtime_minutes); sets.push(`downtime_minutes = $${params.length}`); }

    if (dto.state === 'in_progress') sets.push(`started_at = COALESCE(started_at, now())`);
    if (dto.state === 'done') sets.push(`completed_at = now()`);

    const [updated] = await conn.query(
      `UPDATE mrp_maintenance_requests SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  // ── Preventive Schedules ───────────────────────────────────────────────

  async listPreventiveSchedules(ctx: CatalogContext, query: ListPreventiveSchedulesQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'ps', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.equipment_id) { params.push(query.equipment_id); where.push(`ps.equipment_id = $${params.length}`); }
    if (query.active_only) where.push(`ps.active = true`);
    if (query.search) { params.push(`%${query.search}%`); where.push(`ps.name ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT ps.*, e.name AS equipment_name
           FROM mrp_preventive_schedules ps
           JOIN mrp_equipment e ON e.id = ps.equipment_id
         ${w}
         ORDER BY ps.next_due ASC NULLS LAST
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_preventive_schedules ps ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async createPreventiveSchedule(ctx: CatalogContext, dto: CreatePreventiveScheduleDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const nextDue = new Date();
    nextDue.setDate(nextDue.getDate() + dto.frequency_days);

    const [sched] = await conn.query(
      `INSERT INTO mrp_preventive_schedules
         (name, equipment_id, frequency_days, frequency_hours, instructions, next_due,
          company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [
        dto.name, dto.equipment_id, dto.frequency_days, dto.frequency_hours ?? null,
        dto.instructions ?? null, nextDue.toISOString().slice(0, 10),
        companyId, branchId, ctx.user?.sub ?? null,
      ],
    );

    this.logger.log(`Preventive schedule "${dto.name}" created (every ${dto.frequency_days} days)`);
    return sched;
  }

  async updatePreventiveSchedule(ctx: CatalogContext, id: string, dto: UpdatePreventiveScheduleDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    if (dto.name) { params.push(dto.name); sets.push(`name = $${params.length}`); }
    if (dto.frequency_days) { params.push(dto.frequency_days); sets.push(`frequency_days = $${params.length}`); }
    if (dto.frequency_hours !== undefined) { params.push(dto.frequency_hours); sets.push(`frequency_hours = $${params.length}`); }
    if (dto.instructions !== undefined) { params.push(dto.instructions); sets.push(`instructions = $${params.length}`); }
    if (dto.active !== undefined) { params.push(dto.active); sets.push(`active = $${params.length}`); }
    if (dto.last_performed) {
      params.push(dto.last_performed);
      sets.push(`last_performed = $${params.length}`);
    }

    const [updated] = await conn.query(
      `UPDATE mrp_preventive_schedules SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    if (!updated) throw new BadRequestException('Preventive schedule not found');
    return updated;
  }

  async deletePreventiveSchedule(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    await conn.query(`DELETE FROM mrp_preventive_schedules WHERE id = $1`, [id]);
  }

  async getDueSchedules(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const f = companyFilter(scope, 'ps', 1);
    const params: unknown[] = [];
    const where = [`ps.active = true`, `ps.next_due <= CURRENT_DATE`];
    if (f?.sql) { where.push(f.sql); params.push(f.param); }

    return conn.query(
      `SELECT ps.*, e.name AS equipment_name
         FROM mrp_preventive_schedules ps
         JOIN mrp_equipment e ON e.id = ps.equipment_id
        WHERE ${where.join(' AND ')}
        ORDER BY ps.next_due ASC`,
      params,
    );
  }

  // ── OEE Snapshots ─────────────────────────────────────────────────────

  async listOeeSnapshots(ctx: CatalogContext, query: ListOeeQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'o', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.equipment_id) { params.push(query.equipment_id); where.push(`o.equipment_id = $${params.length}`); }
    if (query.from) { params.push(query.from); where.push(`o.snapshot_date >= $${params.length}`); }
    if (query.to) { params.push(query.to); where.push(`o.snapshot_date <= $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT o.*, e.name AS equipment_name
           FROM mrp_oee_snapshots o
           JOIN mrp_equipment e ON e.id = o.equipment_id
         ${w}
         ORDER BY o.snapshot_date DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_oee_snapshots o ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async recordOeeSnapshot(ctx: CatalogContext, dto: RecordOeeSnapshotDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [snapshot] = await conn.query(
      `INSERT INTO mrp_oee_snapshots
         (equipment_id, snapshot_date, availability, performance, quality_rate,
          planned_time_min, actual_run_min, total_produced, good_produced, notes,
          company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (equipment_id, snapshot_date) DO UPDATE SET
         availability = EXCLUDED.availability, performance = EXCLUDED.performance,
         quality_rate = EXCLUDED.quality_rate, planned_time_min = EXCLUDED.planned_time_min,
         actual_run_min = EXCLUDED.actual_run_min, total_produced = EXCLUDED.total_produced,
         good_produced = EXCLUDED.good_produced, notes = EXCLUDED.notes
       RETURNING *`,
      [
        dto.equipment_id, dto.snapshot_date, dto.availability, dto.performance, dto.quality_rate,
        dto.planned_time_min ?? 0, dto.actual_run_min ?? 0, dto.total_produced ?? 0, dto.good_produced ?? 0,
        dto.notes ?? null, companyId, branchId,
      ],
    );

    return snapshot;
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private async nextNumber(conn: { query: (sql: string, params?: unknown[]) => Promise<Row[]> }, table: string, prefix: string): Promise<string> {
    const [maxRow] = await conn.query(`SELECT name FROM ${table} ORDER BY created_at DESC LIMIT 1`);
    if (maxRow?.name) {
      const num = parseInt(String(maxRow.name).replace(/\D/g, ''), 10);
      return `${prefix}${String((num || 0) + 1).padStart(5, '0')}`;
    }
    return `${prefix}00001`;
  }
}
