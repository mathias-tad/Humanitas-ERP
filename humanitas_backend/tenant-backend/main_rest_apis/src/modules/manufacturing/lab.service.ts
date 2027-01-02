import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { companyFilter, resolveCompanyScope } from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  CreateLabTestMethodDto,
  UpdateLabTestMethodDto,
  ListLabTestMethodsQueryDto,
  CreateLabSpecificationDto,
  UpdateLabSpecificationDto,
  ListLabSpecificationsQueryDto,
  CreateStabilityStudyDto,
  UpdateStabilityStudyDto,
  ListStabilityStudiesQueryDto,
  CreateStabilityResultDto,
  ListStabilityResultsQueryDto,
  CreateRetainedSampleDto,
  UpdateRetainedSampleDto,
  ListRetainedSamplesQueryDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class LabService {
  private readonly logger = new Logger(LabService.name);
  constructor(private readonly db: DatabaseService) {}

  // ── Test Methods ────────────────────────────────────────────────────────

  async listTestMethods(ctx: CatalogContext, query: ListLabTestMethodsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 't', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    const q = query as unknown as Row;
    if (q.method_type) { params.push(q.method_type); where.push(`t.method_type = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(t.name ILIKE $${params.length} OR t.code ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT t.*
           FROM mrp_lab_test_methods t
         ${w}
         ORDER BY t.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_lab_test_methods t ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async getTestMethod(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(`SELECT * FROM mrp_lab_test_methods WHERE id = $1`, [id]);
    if (!row) throw new NotFoundException('Test method not found');
    return row;
  }

  async createTestMethod(ctx: CatalogContext, dto: CreateLabTestMethodDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;

    const [row] = await conn.query(
      `INSERT INTO mrp_lab_test_methods
         (name, code, method_type, standard_reference, description, equipment_required,
          sample_preparation, procedure, acceptance_criteria, unit_of_measure,
          precision_value, is_accredited, accreditation_body,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16)
       RETURNING *`,
      [
        d.name, d.code ?? null, d.method_type ?? null, d.standard_reference ?? null,
        d.description ?? null, d.equipment_required ?? null,
        d.sample_preparation ?? null, d.procedure ?? null, d.acceptance_criteria ?? null,
        d.unit_of_measure ?? null, d.precision_value ?? null,
        d.is_accredited ?? false, d.accreditation_body ?? null,
        companyId, branchId, userId,
      ],
    );
    return row;
  }

  async updateTestMethod(ctx: CatalogContext, id: string, dto: UpdateLabTestMethodDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (d.name !== undefined) push('name', d.name);
    if (d.code !== undefined) push('code', d.code);
    if (d.method_type !== undefined) push('method_type', d.method_type);
    if (d.standard_reference !== undefined) push('standard_reference', d.standard_reference);
    if (d.description !== undefined) push('description', d.description);
    if (d.equipment_required !== undefined) push('equipment_required', d.equipment_required);
    if (d.sample_preparation !== undefined) push('sample_preparation', d.sample_preparation);
    if (d.procedure !== undefined) push('procedure', d.procedure);
    if (d.acceptance_criteria !== undefined) push('acceptance_criteria', d.acceptance_criteria);
    if (d.unit_of_measure !== undefined) push('unit_of_measure', d.unit_of_measure);
    if (d.precision_value !== undefined) push('precision_value', d.precision_value);
    if (d.is_accredited !== undefined) push('is_accredited', d.is_accredited);
    if (d.accreditation_body !== undefined) push('accreditation_body', d.accreditation_body);

    if (!sets.length) { const [r] = await conn.query(`SELECT * FROM mrp_lab_test_methods WHERE id = $1`, [id]); return r; }
    push('updated_by', ctx.user?.sub ?? null);
    sets.push(`updated_at = now()`);
    const cf = companyFilter(scope, 'mrp_lab_test_methods', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [updated] = await conn.query(
      `UPDATE mrp_lab_test_methods SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`,
      params,
    );
    if (!updated) throw new NotFoundException('Test method not found');
    return updated;
  }

  async deleteTestMethod(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_lab_test_methods', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_lab_test_methods WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new NotFoundException('Test method not found');
  }

  // ── Specifications ──────────────────────────────────────────────────────

  async listSpecifications(ctx: CatalogContext, query: ListLabSpecificationsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 's', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    const q = query as unknown as Row;
    if (q.product_id) { params.push(q.product_id); where.push(`s.product_id = $${params.length}`); }
    if (q.spec_type) { params.push(q.spec_type); where.push(`s.spec_type = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(s.name ILIKE $${params.length} OR s.parameter ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT s.*, p.name AS product_name, tm.name AS test_method_name
           FROM mrp_lab_specifications s
           LEFT JOIN products p ON p.id = s.product_id
           LEFT JOIN mrp_lab_test_methods tm ON tm.id = s.test_method_id
         ${w}
         ORDER BY s.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_lab_specifications s ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async getSpecification(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `SELECT s.*, p.name AS product_name, tm.name AS test_method_name
         FROM mrp_lab_specifications s
         LEFT JOIN products p ON p.id = s.product_id
         LEFT JOIN mrp_lab_test_methods tm ON tm.id = s.test_method_id
        WHERE s.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Specification not found');
    return row;
  }

  async createSpecification(ctx: CatalogContext, dto: CreateLabSpecificationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;

    const [row] = await conn.query(
      `INSERT INTO mrp_lab_specifications
         (product_id, name, spec_type, test_method_id, parameter,
          min_value, max_value, target_value, unit, text_criteria,
          is_critical, effective_from, effective_to,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$16)
       RETURNING *`,
      [
        d.product_id ?? null, d.name, d.spec_type ?? null, d.test_method_id ?? null,
        d.parameter, d.min_value ?? null, d.max_value ?? null, d.target_value ?? null,
        d.unit ?? null, d.text_criteria ?? null, d.is_critical ?? false,
        d.effective_from ?? null, d.effective_to ?? null,
        companyId, branchId, userId,
      ],
    );
    return row;
  }

  async updateSpecification(ctx: CatalogContext, id: string, dto: UpdateLabSpecificationDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (d.product_id !== undefined) push('product_id', d.product_id);
    if (d.name !== undefined) push('name', d.name);
    if (d.spec_type !== undefined) push('spec_type', d.spec_type);
    if (d.test_method_id !== undefined) push('test_method_id', d.test_method_id);
    if (d.parameter !== undefined) push('parameter', d.parameter);
    if (d.min_value !== undefined) push('min_value', d.min_value);
    if (d.max_value !== undefined) push('max_value', d.max_value);
    if (d.target_value !== undefined) push('target_value', d.target_value);
    if (d.unit !== undefined) push('unit', d.unit);
    if (d.text_criteria !== undefined) push('text_criteria', d.text_criteria);
    if (d.is_critical !== undefined) push('is_critical', d.is_critical);
    if (d.effective_from !== undefined) push('effective_from', d.effective_from);
    if (d.effective_to !== undefined) push('effective_to', d.effective_to);

    if (!sets.length) { const [r] = await conn.query(`SELECT * FROM mrp_lab_specifications WHERE id = $1`, [id]); return r; }
    push('updated_by', ctx.user?.sub ?? null);
    sets.push(`updated_at = now()`);
    const cf = companyFilter(scope, 'mrp_lab_specifications', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [updated] = await conn.query(
      `UPDATE mrp_lab_specifications SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`,
      params,
    );
    if (!updated) throw new NotFoundException('Specification not found');
    return updated;
  }

  async deleteSpecification(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_lab_specifications', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_lab_specifications WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new NotFoundException('Specification not found');
  }

  // ── Stability Studies ───────────────────────────────────────────────────

  async listStudies(ctx: CatalogContext, query: ListStabilityStudiesQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'ss', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    const q = query as unknown as Row;
    if (q.product_id) { params.push(q.product_id); where.push(`ss.product_id = $${params.length}`); }
    if (q.status) { params.push(q.status); where.push(`ss.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(ss.study_name ILIKE $${params.length} OR ss.batch_number ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT ss.*, p.name AS product_name
           FROM mrp_stability_studies ss
           LEFT JOIN products p ON p.id = ss.product_id
         ${w}
         ORDER BY ss.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_stability_studies ss ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async getStudy(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `SELECT ss.*, p.name AS product_name
         FROM mrp_stability_studies ss
         LEFT JOIN products p ON p.id = ss.product_id
        WHERE ss.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Stability study not found');

    const results = await conn.query(
      `SELECT sr.*, tm.name AS test_method_name
         FROM mrp_stability_results sr
         LEFT JOIN mrp_lab_test_methods tm ON tm.id = sr.test_method_id
        WHERE sr.study_id = $1
        ORDER BY sr.test_date ASC, sr.time_point ASC`,
      [id],
    );

    return { ...row, results };
  }

  async createStudy(ctx: CatalogContext, dto: CreateStabilityStudyDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;

    const [row] = await conn.query(
      `INSERT INTO mrp_stability_studies
         (product_id, study_name, study_type, batch_number, storage_condition,
          start_date, end_date, protocol_reference, next_test_date,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12)
       RETURNING *`,
      [
        d.product_id, d.study_name, d.study_type ?? null,
        d.batch_number ?? null, d.storage_condition ?? null,
        d.start_date, d.end_date ?? null, d.protocol_reference ?? null,
        d.next_test_date ?? null, companyId, branchId, userId,
      ],
    );
    return row;
  }

  async updateStudy(ctx: CatalogContext, id: string, dto: UpdateStabilityStudyDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (d.study_name !== undefined) push('study_name', d.study_name);
    if (d.study_type !== undefined) push('study_type', d.study_type);
    if (d.batch_number !== undefined) push('batch_number', d.batch_number);
    if (d.storage_condition !== undefined) push('storage_condition', d.storage_condition);
    if (d.start_date !== undefined) push('start_date', d.start_date);
    if (d.end_date !== undefined) push('end_date', d.end_date);
    if (d.protocol_reference !== undefined) push('protocol_reference', d.protocol_reference);
    if (d.next_test_date !== undefined) push('next_test_date', d.next_test_date);
    if (d.status !== undefined) push('status', d.status);

    if (!sets.length) { const [r] = await conn.query(`SELECT * FROM mrp_stability_studies WHERE id = $1`, [id]); return r; }
    push('updated_by', ctx.user?.sub ?? null);
    sets.push(`updated_at = now()`);
    const cf = companyFilter(scope, 'mrp_stability_studies', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [updated] = await conn.query(
      `UPDATE mrp_stability_studies SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`,
      params,
    );
    if (!updated) throw new NotFoundException('Stability study not found');
    return updated;
  }

  async addStudyResult(ctx: CatalogContext, dto: CreateStabilityResultDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;
    const studyId = d.study_id as string;

    const [study] = await conn.query(`SELECT id FROM mrp_stability_studies WHERE id = $1`, [studyId]);
    if (!study) throw new NotFoundException('Stability study not found');

    const [row] = await conn.query(
      `INSERT INTO mrp_stability_results
         (study_id, test_date, time_point, test_method_id, parameter,
          result_value, result_text, unit, passes, notes,
          created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
       RETURNING *`,
      [
        studyId, d.test_date, d.time_point ?? null,
        d.test_method_id ?? null, d.parameter ?? null,
        d.result_value ?? null, d.result_text ?? null,
        d.unit ?? null, d.passes ?? null, d.notes ?? null,
        userId,
      ],
    );
    return row;
  }

  async listStudyResults(ctx: CatalogContext, query: ListStabilityResultsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const studyId = query.study_id;

    const [study] = await conn.query(`SELECT id FROM mrp_stability_studies WHERE id = $1`, [studyId]);
    if (!study) throw new NotFoundException('Stability study not found');

    const rows = await conn.query(
      `SELECT sr.*, tm.name AS test_method_name
         FROM mrp_stability_results sr
         LEFT JOIN mrp_lab_test_methods tm ON tm.id = sr.test_method_id
        WHERE sr.study_id = $1
        ORDER BY sr.test_date ASC, sr.time_point ASC`,
      [studyId],
    );

    return { data: rows, meta: { total: rows.length } };
  }

  // ── Retained Samples ────────────────────────────────────────────────────

  async deleteStudy(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_stability_studies', 2);
    if (cf) params.push(cf.param);
    const [study] = await conn.query(`SELECT id FROM mrp_stability_studies WHERE id = $1${cf ? ` AND ${cf.sql}` : ''}`, params);
    if (!study) throw new NotFoundException('Stability study not found');
    await conn.query(`DELETE FROM mrp_stability_results WHERE study_id = $1`, [id]);
    await conn.query(`DELETE FROM mrp_stability_studies WHERE id = $1`, [id]);
  }

  async listSamples(ctx: CatalogContext, query: ListRetainedSamplesQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'rs', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    const q = query as unknown as Row;
    if (q.product_id) { params.push(q.product_id); where.push(`rs.product_id = $${params.length}`); }
    if (q.status) { params.push(q.status); where.push(`rs.status = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(rs.batch_number ILIKE $${params.length} OR rs.lot_number ILIKE $${params.length} OR rs.storage_location ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT rs.*, p.name AS product_name
           FROM mrp_retained_samples rs
           LEFT JOIN products p ON p.id = rs.product_id
         ${w}
         ORDER BY rs.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_retained_samples rs ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async getSample(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `SELECT rs.*, p.name AS product_name
         FROM mrp_retained_samples rs
         LEFT JOIN products p ON p.id = rs.product_id
        WHERE rs.id = $1`,
      [id],
    );
    if (!row) throw new NotFoundException('Retained sample not found');
    return row;
  }

  async createSample(ctx: CatalogContext, dto: CreateRetainedSampleDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;
    const d = dto as unknown as Row;

    const [row] = await conn.query(
      `INSERT INTO mrp_retained_samples
         (product_id, batch_number, lot_number, quantity, unit,
          storage_location, storage_condition, collection_date,
          expiry_date, retention_period_months,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)
       RETURNING *`,
      [
        d.product_id, d.batch_number, d.lot_number ?? null,
        d.quantity, d.unit ?? null,
        d.storage_location ?? null, d.storage_condition ?? null,
        d.collection_date, d.expiry_date ?? null,
        d.retention_period_months ?? null,
        companyId, branchId, userId,
      ],
    );
    return row;
  }

  async updateSample(ctx: CatalogContext, id: string, dto: UpdateRetainedSampleDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const d = dto as unknown as Row;
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (d.batch_number !== undefined) push('batch_number', d.batch_number);
    if (d.lot_number !== undefined) push('lot_number', d.lot_number);
    if (d.quantity !== undefined) push('quantity', d.quantity);
    if (d.unit !== undefined) push('unit', d.unit);
    if (d.storage_location !== undefined) push('storage_location', d.storage_location);
    if (d.storage_condition !== undefined) push('storage_condition', d.storage_condition);
    if (d.collection_date !== undefined) push('collection_date', d.collection_date);
    if (d.expiry_date !== undefined) push('expiry_date', d.expiry_date);
    if (d.retention_period_months !== undefined) push('retention_period_months', d.retention_period_months);
    if (d.status !== undefined) push('status', d.status);

    if (!sets.length) { const [r] = await conn.query(`SELECT * FROM mrp_retained_samples WHERE id = $1`, [id]); return r; }
    push('updated_by', ctx.user?.sub ?? null);
    sets.push(`updated_at = now()`);
    const cf = companyFilter(scope, 'mrp_retained_samples', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [updated] = await conn.query(
      `UPDATE mrp_retained_samples SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`,
      params,
    );
    if (!updated) throw new NotFoundException('Retained sample not found');
    return updated;
  }

  async deleteSample(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_retained_samples', 2);
    if (cf) params.push(cf.param);
    const result = await conn.query(`DELETE FROM mrp_retained_samples WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING id`, params);
    if (!result.length) throw new NotFoundException('Retained sample not found');
  }
}
