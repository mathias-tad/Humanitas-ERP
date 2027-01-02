import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';

type Row = Record<string, unknown>;

interface ProductStandardDto {
  product_id?: string;
  category_id?: string;
  standard_number: string;
  standard_title?: string;
  ies_edition?: string;
  effective_date?: string;
  notes?: string;
}

interface EsMarkAuthorizationDto {
  product_id?: string;
  authorization_number?: string;
  issued_date?: string;
  expiry_date?: string;
  scope_description?: string;
  status?: string;
  notes?: string;
}

interface ConformityCertificateDto {
  product_id?: string;
  certificate_type?: string;
  certificate_number?: string;
  issuing_body?: string;
  issued_date?: string;
  expiry_date?: string;
  status?: string;
  notes?: string;
}

interface MetrologyRecordDto {
  equipment_id?: string;
  instrument_description?: string;
  verification_date?: string;
  next_verification?: string;
  performed_by?: string;
  certificate_number?: string;
  result?: string;
  status?: string;
  notes?: string;
}

interface AccreditedLabResultDto {
  product_id?: string;
  lab_name?: string;
  lab_accreditation_number?: string;
  test_report_number?: string;
  test_date?: string;
  parameters_tested?: string;
  overall_result?: string;
  notes?: string;
}

@Injectable()
export class StandardsService {
  private readonly logger = new Logger(StandardsService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── Product Standards ─────────────────────────────────────────────────

  async listProductStandards(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'ps', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`ps.product_id = $${params.length}`); }
    if (query.category_id) { params.push(query.category_id); where.push(`ps.category_id = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`ps.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`(ps.standard_number ILIKE $${params.length} OR ps.standard_title ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_product_standards ps ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT ps.*, p.name AS product_name
         FROM mrp_product_standards ps
         LEFT JOIN products p ON p.id = ps.product_id
         ${w} ORDER BY ps.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createProductStandard(ctx: CatalogContext, dto: ProductStandardDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_product_standards
         (product_id, category_id, standard_number, standard_title,
          ies_edition, effective_date, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [dto.product_id ?? null, dto.category_id ?? null,
       dto.standard_number, dto.standard_title ?? null,
       dto.ies_edition ?? null, dto.effective_date ?? null, dto.notes ?? null,
       companyId, branchId, userId],
    );
    this.logger.log(`Product standard ${dto.standard_number} created`);
    return row;
  }

  async updateProductStandard(
    ctx: CatalogContext,
    id: string,
    dto: Partial<ProductStandardDto & { status: string }>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = [
      'standard_number', 'standard_title', 'ies_edition',
      'effective_date', 'notes', 'status',
    ] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_product_standards', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_product_standards SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Product standard not found');
    return row;
  }

  async deleteProductStandard(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_product_standards', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(
      `DELETE FROM mrp_product_standards WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params,
    );
    if (!result.length) throw new BadRequestException('Product standard not found');
  }

  // ── ES Mark Authorizations ────────────────────────────────────────────

  async listEsMarkAuthorizations(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'es', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`es.product_id = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`es.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`es.authorization_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_es_mark_authorizations es ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT es.*, p.name AS product_name
         FROM mrp_es_mark_authorizations es
         LEFT JOIN products p ON p.id = es.product_id
         ${w} ORDER BY es.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createEsMarkAuthorization(ctx: CatalogContext, dto: EsMarkAuthorizationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_es_mark_authorizations
         (product_id, authorization_number, issued_date, expiry_date,
          scope_description, status, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [dto.product_id ?? null, dto.authorization_number ?? null,
       dto.issued_date ?? null, dto.expiry_date ?? null,
       dto.scope_description ?? null, dto.status ?? 'pending', dto.notes ?? null,
       companyId, branchId, userId],
    );
    return row;
  }

  async updateEsMarkAuthorization(
    ctx: CatalogContext,
    id: string,
    dto: Partial<EsMarkAuthorizationDto>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = [
      'authorization_number', 'issued_date', 'expiry_date',
      'scope_description', 'status', 'notes',
    ] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const [row] = await conn.query(
      `UPDATE mrp_es_mark_authorizations SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('ES Mark authorization not found');
    return row;
  }

  // ── Conformity Certificates ───────────────────────────────────────────

  async listConformityCertificates(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'cc', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`cc.product_id = $${params.length}`); }
    if (query.certificate_type) { params.push(query.certificate_type); where.push(`cc.certificate_type = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`cc.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`cc.certificate_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_conformity_certificates cc ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT cc.*, p.name AS product_name
         FROM mrp_conformity_certificates cc
         LEFT JOIN products p ON p.id = cc.product_id
         ${w} ORDER BY cc.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createConformityCertificate(ctx: CatalogContext, dto: ConformityCertificateDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_conformity_certificates
         (product_id, certificate_type, certificate_number, issuing_body,
          issued_date, expiry_date, status, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [dto.product_id ?? null, dto.certificate_type ?? 'coc',
       dto.certificate_number ?? null, dto.issuing_body ?? null,
       dto.issued_date ?? null, dto.expiry_date ?? null,
       dto.status ?? 'pending', dto.notes ?? null,
       companyId, branchId, userId],
    );
    return row;
  }

  async updateConformityCertificate(
    ctx: CatalogContext,
    id: string,
    dto: Partial<ConformityCertificateDto>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = [
      'certificate_type', 'certificate_number', 'issuing_body',
      'issued_date', 'expiry_date', 'status', 'notes',
    ] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_conformity_certificates', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_conformity_certificates SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Conformity certificate not found');
    return row;
  }

  async deleteConformityCertificate(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_conformity_certificates', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(
      `DELETE FROM mrp_conformity_certificates WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params,
    );
    if (!result.length) throw new BadRequestException('Conformity certificate not found');
  }

  // ── Metrology Records ─────────────────────────────────────────────────

  async listMetrologyRecords(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'mr', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.equipment_id) { params.push(query.equipment_id); where.push(`mr.equipment_id = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`mr.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`mr.certificate_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_metrology_records mr ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT mr.*, e.name AS equipment_name
         FROM mrp_metrology_records mr
         LEFT JOIN mrp_equipment e ON e.id = mr.equipment_id
         ${w} ORDER BY mr.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createMetrologyRecord(ctx: CatalogContext, dto: MetrologyRecordDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_metrology_records
         (equipment_id, instrument_description, verification_date, next_verification,
          performed_by, certificate_number, result, status, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [dto.equipment_id ?? null, dto.instrument_description ?? null,
       dto.verification_date ?? null, dto.next_verification ?? null,
       dto.performed_by ?? userId, dto.certificate_number ?? null,
       dto.result ?? 'pass', dto.status ?? 'active', dto.notes ?? null,
       companyId, branchId, userId],
    );
    return row;
  }

  async updateMetrologyRecord(
    ctx: CatalogContext,
    id: string,
    dto: Partial<MetrologyRecordDto>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = [
      'instrument_description', 'verification_date', 'next_verification',
      'performed_by', 'certificate_number', 'result', 'status', 'notes',
    ] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_metrology_records', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_metrology_records SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Metrology record not found');
    return row;
  }

  // ── Accredited Lab Results ────────────────────────────────────────────

  async listAccreditedLabResults(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'lr', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`lr.product_id = $${params.length}`); }
    if (query.overall_result) { params.push(query.overall_result); where.push(`lr.overall_result = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`(lr.lab_name ILIKE $${params.length} OR lr.test_report_number ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_accredited_lab_results lr ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT lr.*, p.name AS product_name
         FROM mrp_accredited_lab_results lr
         LEFT JOIN products p ON p.id = lr.product_id
         ${w} ORDER BY lr.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createAccreditedLabResult(ctx: CatalogContext, dto: AccreditedLabResultDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_accredited_lab_results
         (product_id, lab_name, lab_accreditation_number, test_report_number,
          test_date, parameters_tested, overall_result, notes,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [dto.product_id ?? null, dto.lab_name ?? null,
       dto.lab_accreditation_number ?? null, dto.test_report_number ?? null,
       dto.test_date ?? null, dto.parameters_tested ?? null,
       dto.overall_result ?? 'pending', dto.notes ?? null,
       companyId, branchId, userId],
    );
    return row;
  }

  async updateAccreditedLabResult(
    ctx: CatalogContext,
    id: string,
    dto: Partial<AccreditedLabResultDto>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = [
      'lab_name', 'lab_accreditation_number', 'test_report_number',
      'test_date', 'parameters_tested', 'overall_result', 'notes',
    ] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_accredited_lab_results', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_accredited_lab_results SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Accredited lab result not found');
    return row;
  }
}
