import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';

type Row = Record<string, unknown>;

interface BatchRecordDto {
  mo_id?: string;
  batch_number: string;
  product_id?: string;
  record_type?: string;
  notes?: string;
}

interface CleaningLogDto {
  equipment_id?: string;
  work_center_id?: string;
  cleaning_type: string;
  product_before?: string;
  product_after?: string;
  started_at: string;
  performed_by?: string;
}

interface EnvironmentalMonitoringDto {
  location: string;
  monitoring_type: string;
  reading_value?: number;
  unit?: string;
  min_limit?: number;
  max_limit?: number;
  result?: string;
  read_by?: string;
  iot_device_id?: string;
  work_center_id?: string;
  notes?: string;
}

interface CalibrationRecordDto {
  equipment_id: string;
  calibration_type: string;
  calibrated_at: string;
  next_calibration?: string;
  performed_by?: string;
  performed_by_external?: string;
  certificate_number?: string;
  standard_used?: string;
  standard_traceable_to?: string;
  result: string;
  notes?: string;
}

interface ProductRegistrationDto {
  product_id?: string;
  registration_type?: string;
  registration_number?: string;
  issuing_authority?: string;
  issue_date?: string;
  expiry_date?: string;
  status?: string;
  notes?: string;
}

interface DeviationLogDto {
  source_type?: string;
  source_id?: string;
  description: string;
  severity?: string;
  capa_id?: string;
}

@Injectable()
export class ComplianceService {
  private readonly logger = new Logger(ComplianceService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── Batch Records ─────────────────────────────────────────────────────

  async listBatchRecords(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'br', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.mo_id) { params.push(query.mo_id); where.push(`br.mo_id = $${params.length}`); }
    if (query.product_id) { params.push(query.product_id); where.push(`br.product_id = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`br.status = $${params.length}`); }
    if (query.record_type) { params.push(query.record_type); where.push(`br.record_type = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`br.batch_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_batch_records br ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT br.*, p.name AS product_name
         FROM mrp_batch_records br
         LEFT JOIN products p ON p.id = br.product_id
         ${w} ORDER BY br.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createBatchRecord(ctx: CatalogContext, dto: BatchRecordDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_batch_records
         (mo_id, batch_number, product_id, record_type, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [dto.mo_id ?? null, dto.batch_number, dto.product_id ?? null,
       dto.record_type ?? 'gmp', dto.notes ?? null,
       companyId, branchId, userId],
    );
    this.logger.log(`Batch record ${dto.batch_number} created`);
    return row;
  }

  async updateBatchRecord(
    ctx: CatalogContext,
    id: string,
    dto: Partial<BatchRecordDto & { status: string }>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = ['batch_number', 'record_type', 'notes', 'status'] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_batch_records', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_batch_records SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Batch record not found');
    return row;
  }

  async approveBatchRecord(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const userId = ctx.user?.sub ?? null;
    const params: unknown[] = [id, userId];
    const cf = companyFilter(scope, 'mrp_batch_records', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_batch_records
         SET status = 'approved', approved_by = $2, approved_at = now(), updated_at = now()
       WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`,
      params,
    );
    if (!row) throw new BadRequestException('Batch record not found');
    return row;
  }

  async deleteBatchRecord(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_batch_records', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(
      `DELETE FROM mrp_batch_records WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params,
    );
    if (!result.length) throw new BadRequestException('Batch record not found');
  }

  // ── Cleaning Logs ─────────────────────────────────────────────────────

  async listCleaningLogs(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'cl', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.equipment_id) { params.push(query.equipment_id); where.push(`cl.equipment_id = $${params.length}`); }
    if (query.work_center_id) { params.push(query.work_center_id); where.push(`cl.work_center_id = $${params.length}`); }
    if (query.cleaning_type) { params.push(query.cleaning_type); where.push(`cl.cleaning_type = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`cl.status = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_cleaning_logs cl ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT cl.* FROM mrp_cleaning_logs cl ${w} ORDER BY cl.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createCleaningLog(ctx: CatalogContext, dto: CleaningLogDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_cleaning_logs
         (equipment_id, work_center_id, cleaning_type, product_before, product_after,
          started_at, performed_by, company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [dto.equipment_id ?? null, dto.work_center_id ?? null,
       dto.cleaning_type, dto.product_before ?? null, dto.product_after ?? null,
       dto.started_at, dto.performed_by ?? userId,
       companyId, branchId, userId],
    );
    return row;
  }

  async updateCleaningLog(
    ctx: CatalogContext,
    id: string,
    dto: Partial<CleaningLogDto & { completed_at: string; notes: string }>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = ['cleaning_type', 'product_before', 'product_after', 'started_at', 'completed_at', 'notes'] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_cleaning_logs', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_cleaning_logs SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Cleaning log not found');
    return row;
  }

  async verifyCleaningLog(
    ctx: CatalogContext,
    id: string,
    dto: { result: string },
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const userId = ctx.user?.sub ?? null;
    const params: unknown[] = [id, userId, dto.result];
    const cf = companyFilter(scope, 'mrp_cleaning_logs', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_cleaning_logs
         SET status = 'verified', result = $3, verified_by = $2, verified_at = now(), updated_at = now()
       WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`,
      params,
    );
    if (!row) throw new BadRequestException('Cleaning log not found');
    return row;
  }

  async deleteCleaningLog(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_cleaning_logs', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_cleaning_logs WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new BadRequestException('Cleaning log not found');
  }

  // ── Environmental Monitoring ──────────────────────────────────────────

  async listEnvironmentalMonitoring(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'em', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.work_center_id) { params.push(query.work_center_id); where.push(`em.work_center_id = $${params.length}`); }
    if (query.monitoring_type) { params.push(query.monitoring_type); where.push(`em.monitoring_type = $${params.length}`); }
    if (query.result) { params.push(query.result); where.push(`em.result = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_environmental_monitoring em ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT em.* FROM mrp_environmental_monitoring em ${w} ORDER BY em.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createEnvironmentalMonitoring(ctx: CatalogContext, dto: EnvironmentalMonitoringDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_environmental_monitoring
         (location, monitoring_type, reading_value, unit, min_limit, max_limit, result,
          read_by, iot_device_id, work_center_id, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [dto.location, dto.monitoring_type, dto.reading_value ?? null, dto.unit ?? null,
       dto.min_limit ?? null, dto.max_limit ?? null, dto.result ?? 'pending',
       dto.read_by ?? userId, dto.iot_device_id ?? null, dto.work_center_id ?? null,
       dto.notes ?? null, companyId, branchId, userId],
    );
    return row;
  }

  // ── Calibration Records ───────────────────────────────────────────────

  async listCalibrationRecords(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'cr', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.equipment_id) { params.push(query.equipment_id); where.push(`cr.equipment_id = $${params.length}`); }
    if (query.result) { params.push(query.result); where.push(`cr.result = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`cr.certificate_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_calibration_records cr ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT cr.*, e.name AS equipment_name
         FROM mrp_calibration_records cr
         LEFT JOIN mrp_equipment e ON e.id = cr.equipment_id
         ${w} ORDER BY cr.calibrated_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createCalibrationRecord(ctx: CatalogContext, dto: CalibrationRecordDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_calibration_records
         (equipment_id, calibration_type, calibrated_at, next_calibration, performed_by,
          performed_by_external, certificate_number, standard_used, standard_traceable_to,
          result, notes, company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [dto.equipment_id, dto.calibration_type, dto.calibrated_at,
       dto.next_calibration ?? null, dto.performed_by ?? userId,
       dto.performed_by_external ?? null, dto.certificate_number ?? null,
       dto.standard_used ?? null, dto.standard_traceable_to ?? null,
       dto.result, dto.notes ?? null,
       companyId, branchId, userId],
    );
    this.logger.log(`Calibration record created for equipment ${dto.equipment_id}`);
    return row;
  }

  async updateCalibrationRecord(
    ctx: CatalogContext,
    id: string,
    dto: Partial<CalibrationRecordDto>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = [
      'calibration_type', 'calibrated_at', 'next_calibration', 'performed_by',
      'performed_by_external', 'certificate_number', 'standard_used',
      'standard_traceable_to', 'result', 'notes',
    ] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_calibration_records', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_calibration_records SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Calibration record not found');
    return row;
  }

  // ── Product Registrations ─────────────────────────────────────────────

  async listProductRegistrations(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'pr', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`pr.product_id = $${params.length}`); }
    if (query.registration_type) { params.push(query.registration_type); where.push(`pr.registration_type = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`pr.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`pr.registration_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_product_registrations pr ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT pr.*, p.name AS product_name
         FROM mrp_product_registrations pr
         LEFT JOIN products p ON p.id = pr.product_id
         ${w} ORDER BY pr.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createProductRegistration(ctx: CatalogContext, dto: ProductRegistrationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_product_registrations
         (product_id, registration_type, registration_number, issuing_authority,
          issue_date, expiry_date, status, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [dto.product_id ?? null, dto.registration_type ?? 'drug',
       dto.registration_number ?? null, dto.issuing_authority ?? 'EFDA',
       dto.issue_date ?? null, dto.expiry_date ?? null,
       dto.status ?? 'pending', dto.notes ?? null,
       companyId, branchId, userId],
    );
    return row;
  }

  async updateProductRegistration(
    ctx: CatalogContext,
    id: string,
    dto: Partial<ProductRegistrationDto>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = [
      'registration_type', 'registration_number', 'issuing_authority',
      'issue_date', 'expiry_date', 'status', 'notes',
    ] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_product_registrations', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_product_registrations SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Product registration not found');
    return row;
  }

  async deleteProductRegistration(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_product_registrations', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(
      `DELETE FROM mrp_product_registrations WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params,
    );
    if (!result.length) throw new BadRequestException('Product registration not found');
  }

  // ── Deviation Logs ────────────────────────────────────────────────────

  async listDeviationLogs(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'dl', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.source_type) { params.push(query.source_type); where.push(`dl.source_type = $${params.length}`); }
    if (query.severity) { params.push(query.severity); where.push(`dl.severity = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`dl.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`dl.description ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_deviation_logs dl ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT dl.* FROM mrp_deviation_logs dl ${w} ORDER BY dl.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createDeviationLog(ctx: CatalogContext, dto: DeviationLogDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_deviation_logs
         (source_type, source_id, description, severity, capa_id,
          company_id, branch_id, reported_by, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [dto.source_type ?? null, dto.source_id ?? null,
       dto.description, dto.severity ?? 'minor', dto.capa_id ?? null,
       companyId, branchId, userId, userId],
    );
    return row;
  }

  async updateDeviationLog(
    ctx: CatalogContext,
    id: string,
    dto: Partial<DeviationLogDto & { status: string; root_cause: string; corrective_action: string; preventive_action: string }>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = [
      'source_type', 'description', 'severity', 'status',
      'root_cause', 'corrective_action', 'preventive_action',
    ] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_deviation_logs', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_deviation_logs SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Deviation log not found');
    return row;
  }
}
