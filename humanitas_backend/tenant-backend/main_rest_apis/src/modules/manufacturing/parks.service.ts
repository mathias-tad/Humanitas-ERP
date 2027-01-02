import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';

interface PageQuery { page?: number; limit?: number; search?: string }
interface ParkRegistrationDto { park_name: string; registration_number?: string; zone?: string; shed_number?: string; area_sqm?: number; lease_start?: string; lease_end?: string; status?: string; notes?: string }

@Injectable()
export class ParksService {
  constructor(private readonly db: DatabaseService) {}

  // ── Park Registrations ────────────────────────────────────────────────

  async listRegistrations(ctx: CatalogContext, query: PageQuery & { status?: string }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'pr', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.status) { params.push(query.status); where.push(`pr.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(pr.park_name ILIKE $${params.length} OR pr.registration_number ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(`SELECT pr.* FROM mrp_park_registrations pr ${w} ORDER BY pr.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_park_registrations pr ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createRegistration(ctx: CatalogContext, dto: ParkRegistrationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_park_registrations
         (park_name, registration_number, zone, shed_number, area_sqm, lease_start, lease_end, status, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [dto.park_name, dto.registration_number ?? null, dto.zone ?? null,
       dto.shed_number ?? null, dto.area_sqm ?? null, dto.lease_start ?? null, dto.lease_end ?? null,
       dto.status ?? 'active', dto.notes ?? null,
       companyId, branchId, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateRegistration(ctx: CatalogContext, id: string, dto: Partial<ParkRegistrationDto>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields: (keyof ParkRegistrationDto)[] = ['park_name', 'registration_number', 'zone', 'shed_number', 'area_sqm', 'lease_start', 'lease_end', 'status', 'notes'];
    for (const f of fields) {
      if (dto[f] !== undefined) { params.push(dto[f] as unknown); sets.push(`${f} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_park_registrations', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [row] = await conn.query(`UPDATE mrp_park_registrations SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`, params);
    if (!row) throw new BadRequestException('Park registration not found');
    return row;
  }

  async deleteRegistration(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_park_registrations', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_park_registrations WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new BadRequestException('Park registration not found');
  }

  // ── Park Reports ──────────────────────────────────────────────────────

  async listReports(ctx: CatalogContext, query: PageQuery & { park_id?: string; report_type?: string; status?: string }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'rp', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.park_id) { params.push(query.park_id); where.push(`rp.park_id = $${params.length}`); }
    if (query.report_type) { params.push(query.report_type); where.push(`rp.report_type = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`rp.status = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT rp.*, pr.park_name FROM mrp_park_reports rp
         LEFT JOIN mrp_park_registrations pr ON pr.id = rp.park_id
         ${w} ORDER BY rp.period_start DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_park_reports rp ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createReport(ctx: CatalogContext, dto: Record<string, unknown>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const parkId = (dto.park_id ?? dto.park_registration_id) as string;

    const [row] = await conn.query(
      `INSERT INTO mrp_park_reports
         (park_id, report_type, period_start, period_end, data, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [parkId, (dto.report_type as string) ?? 'production', dto.period_start, dto.period_end,
       JSON.stringify(dto.data ?? {}), dto.notes ?? null,
       companyId, branchId, ctx.user?.sub ?? null],
    );
    return row;
  }

  async updateReport(ctx: CatalogContext, id: string, dto: Record<string, unknown>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    if (dto.report_type !== undefined) { params.push(dto.report_type); sets.push(`report_type = $${params.length}`); }
    if (dto.data !== undefined) { params.push(JSON.stringify(dto.data)); sets.push(`data = $${params.length}`); }
    if (dto.notes !== undefined) { params.push(dto.notes); sets.push(`notes = $${params.length}`); }
    if (dto.status !== undefined) { params.push(dto.status); sets.push(`status = $${params.length}`); }

    const cf = companyFilter(scope, 'mrp_park_reports', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [row] = await conn.query(`UPDATE mrp_park_reports SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`, params);
    if (!row) throw new BadRequestException('Park report not found');
    return row;
  }

  async submitReport(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_park_reports', 2);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_park_reports SET status = 'submitted', submitted = true, submitted_at = now(), updated_at = now()
       WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`,
      params);
    if (!row) throw new BadRequestException('Park report not found');
    return row;
  }

  async deleteReport(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_park_reports', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_park_reports WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new BadRequestException('Park report not found');
  }

  // ── Effluent Logs ─────────────────────────────────────────────────────

  async listEffluentLogs(ctx: CatalogContext, query: PageQuery & { park_id?: string; effluent_type?: string; compliant?: boolean }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'el', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.park_id) { params.push(query.park_id); where.push(`el.park_id = $${params.length}`); }
    if (query.effluent_type) { params.push(query.effluent_type); where.push(`el.effluent_type = $${params.length}`); }
    if (query.compliant !== undefined) { params.push(query.compliant); where.push(`el.compliant = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(`SELECT el.* FROM mrp_effluent_logs el ${w} ORDER BY el.log_date DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_effluent_logs el ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createEffluentLog(ctx: CatalogContext, dto: Record<string, unknown>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const compliant = dto.compliant ?? (dto.permitted_limit !== undefined && dto.permitted_limit !== null
      ? Number(dto.measured_value) <= Number(dto.permitted_limit) : null);

    const [row] = await conn.query(
      `INSERT INTO mrp_effluent_logs
         (park_id, work_center_id, log_date, effluent_type, parameter, measured_value, unit,
          permitted_limit, compliant, monitored_by, notes,
          company_id, branch_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [dto.park_id ?? null, dto.work_center_id ?? null, dto.log_date, dto.effluent_type,
       dto.parameter ?? null, dto.measured_value ?? null, dto.unit ?? null,
       dto.permitted_limit ?? null, compliant, ctx.user?.sub ?? null, dto.notes ?? null,
       companyId, branchId],
    );
    return row;
  }
}
