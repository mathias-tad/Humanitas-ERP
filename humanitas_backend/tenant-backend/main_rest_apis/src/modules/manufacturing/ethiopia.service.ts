import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  CreateProductionCertificateDto,
  UpdateProductionCertificateDto,
  ListProductionCertificatesQueryDto,
  CreateLabelTemplateDto,
  UpdateLabelTemplateDto,
  ListLabelTemplatesQueryDto,
  CreateLocalUnitDto,
  UpdateLocalUnitDto,
  ListLocalUnitsQueryDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class EthiopiaManufacturingService {
  private readonly logger = new Logger(EthiopiaManufacturingService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── Production Certificates ──────────────────────────────────────────

  async listCertificates(ctx: CatalogContext, query: ListProductionCertificatesQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'c', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.mo_id) { params.push(query.mo_id); where.push(`c.mo_id = $${params.length}`); }
    if (query.product_id) { params.push(query.product_id); where.push(`c.product_id = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`c.status = $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_production_certificates c ${w}`, params);
    const rows = await conn.query(
      `SELECT c.*, p.name AS product_name FROM mrp_production_certificates c LEFT JOIN products p ON p.id = c.product_id ${w} ORDER BY c.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createCertificate(ctx: CatalogContext, dto: CreateProductionCertificateDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const certNo = await this.nextCertNumber(conn);
    const [cert] = await conn.query(
      `INSERT INTO mrp_production_certificates (certificate_no, mo_id, product_id, production_date, quantity, unit, batch_number, expiry_date, inspector_id, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [certNo, dto.mo_id, dto.product_id, dto.production_date, dto.quantity,
       dto.unit ?? 'unit', dto.batch_number ?? null, dto.expiry_date ?? null,
       dto.inspector_id ?? null, dto.notes ?? null],
    );
    this.logger.log(`Production certificate ${certNo} created`);
    return cert;
  }

  async updateCertificate(ctx: CatalogContext, id: string, dto: UpdateProductionCertificateDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (dto.status !== undefined) push('status', dto.status);
    if (dto.expiry_date !== undefined) push('expiry_date', dto.expiry_date);
    if (dto.notes !== undefined) push('notes', dto.notes);

    if (!sets.length) {
      const [row] = await conn.query(`SELECT * FROM mrp_production_certificates WHERE id = $1`, [id]);
      return row;
    }
    sets.push(`updated_at = now()`);
    const [updated] = await conn.query(
      `UPDATE mrp_production_certificates SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  private async nextCertNumber(conn: { query: (s: string, p?: unknown[]) => Promise<Row[]> }) {
    const [row] = await conn.query(`SELECT certificate_no FROM mrp_production_certificates ORDER BY created_at DESC LIMIT 1`);
    const last = row?.certificate_no as string | undefined;
    const seq = last ? parseInt(last.replace(/^CERT/, ''), 10) + 1 : 1;
    return `CERT${String(seq).padStart(5, '0')}`;
  }

  // ── Label Templates ──────────────────────────────────────────────────

  async listLabelTemplates(ctx: CatalogContext, query: ListLabelTemplatesQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'l', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`l.product_id = $${params.length}`); }
    if (query.label_type) { params.push(query.label_type); where.push(`l.label_type = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`l.name ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_label_templates l ${w}`, params);
    const rows = await conn.query(
      `SELECT l.* FROM mrp_label_templates l ${w} ORDER BY l.name LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createLabelTemplate(ctx: CatalogContext, dto: CreateLabelTemplateDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [tmpl] = await conn.query(
      `INSERT INTO mrp_label_templates (name, product_id, label_type, content_en, content_am, includes_expiry, includes_batch, includes_origin, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [dto.name, dto.product_id ?? null, dto.label_type ?? 'product',
       dto.content_en ?? null, dto.content_am ?? null,
       dto.includes_expiry ?? false, dto.includes_batch ?? false, dto.includes_origin ?? true,
       companyId, branchId],
    );
    this.logger.log(`Label template "${dto.name}" created`);
    return tmpl;
  }

  async updateLabelTemplate(ctx: CatalogContext, id: string, dto: UpdateLabelTemplateDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (dto.name !== undefined) push('name', dto.name);
    if (dto.content_en !== undefined) push('content_en', dto.content_en);
    if (dto.content_am !== undefined) push('content_am', dto.content_am);
    if (dto.includes_expiry !== undefined) push('includes_expiry', dto.includes_expiry);
    if (dto.includes_batch !== undefined) push('includes_batch', dto.includes_batch);
    if (dto.includes_origin !== undefined) push('includes_origin', dto.includes_origin);
    if (dto.active !== undefined) push('active', dto.active);

    if (!sets.length) {
      const [row] = await conn.query(`SELECT * FROM mrp_label_templates WHERE id = $1`, [id]);
      return row;
    }
    sets.push(`updated_at = now()`);
    const [updated] = await conn.query(
      `UPDATE mrp_label_templates SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  async deleteLabelTemplate(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    await conn.query(`DELETE FROM mrp_label_templates WHERE id = $1`, [id]);
  }

  // ── Local Units ──────────────────────────────────────────────────────

  async listLocalUnits(ctx: CatalogContext, query: ListLocalUnitsQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'u', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.category) { params.push(query.category); where.push(`u.category = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(u.local_name ILIKE $${params.length} OR u.international_code ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_local_units u ${w}`, params);
    const rows = await conn.query(
      `SELECT u.* FROM mrp_local_units u ${w} ORDER BY u.local_name LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createLocalUnit(ctx: CatalogContext, dto: CreateLocalUnitDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [unit] = await conn.query(
      `INSERT INTO mrp_local_units (local_name, local_name_am, international_code, conversion_factor, category, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [dto.local_name, dto.local_name_am ?? null, dto.international_code,
       dto.conversion_factor ?? 1, dto.category ?? 'weight', companyId, branchId],
    );
    this.logger.log(`Local unit "${dto.local_name}" (${dto.international_code}) created`);
    return unit;
  }

  async updateLocalUnit(ctx: CatalogContext, id: string, dto: UpdateLocalUnitDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => { params.push(val); sets.push(`${col} = $${params.length}`); };

    if (dto.local_name !== undefined) push('local_name', dto.local_name);
    if (dto.local_name_am !== undefined) push('local_name_am', dto.local_name_am);
    if (dto.international_code !== undefined) push('international_code', dto.international_code);
    if (dto.conversion_factor !== undefined) push('conversion_factor', dto.conversion_factor);
    if (dto.category !== undefined) push('category', dto.category);
    if (dto.active !== undefined) push('active', dto.active);

    if (!sets.length) {
      const [row] = await conn.query(`SELECT * FROM mrp_local_units WHERE id = $1`, [id]);
      return row;
    }
    const [updated] = await conn.query(
      `UPDATE mrp_local_units SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params,
    );
    return updated;
  }

  async deleteLocalUnit(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    await conn.query(`DELETE FROM mrp_local_units WHERE id = $1`, [id]);
  }
}
