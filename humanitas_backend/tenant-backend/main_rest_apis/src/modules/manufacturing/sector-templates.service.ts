import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';

type Row = Record<string, unknown>;

@Injectable()
export class SectorTemplatesService {
  private readonly logger = new Logger(SectorTemplatesService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── Sector Templates (catalog — no company/branch scope) ──────────────

  async listTemplates(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    const where: string[] = [];

    if (query.search) {
      params.push(`%${query.search as string}%`);
      where.push(`(st.sector_name ILIKE $${params.length} OR st.sector_key ILIKE $${params.length})`);
    }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_sector_templates st ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT st.* FROM mrp_sector_templates st ${w} ORDER BY st.sector_name LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createTemplate(ctx: CatalogContext, dto: Record<string, unknown>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `INSERT INTO mrp_sector_templates
         (sector_name, sector_key, description, is_active, bom_template, work_center_template, quality_template, company_id, branch_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [dto.name ?? dto.sector_name, dto.sector ?? dto.sector_key,
       dto.description ?? null, dto.is_active ?? true,
       dto.bom_template ?? null, dto.work_center_template ?? null, dto.quality_template ?? null,
       dto.company_id ?? null, dto.branch_id ?? null],
    );
    this.logger.log(`Sector template ${dto.name ?? dto.sector_name} created`);
    return row;
  }

  async getTemplate(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [row] = await conn.query(
      `SELECT st.* FROM mrp_sector_templates st WHERE st.id = $1`, [id],
    );
    if (!row) throw new BadRequestException('Sector template not found');
    return row;
  }

  async updateTemplate(ctx: CatalogContext, id: string, dto: Record<string, unknown>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fieldMap: Record<string, string> = {
      name: 'sector_name', sector: 'sector_key',
      description: 'description', is_active: 'is_active',
      bom_template: 'bom_template', work_center_template: 'work_center_template',
      quality_template: 'quality_template', version: 'version',
    };
    for (const [key, col] of Object.entries(fieldMap)) {
      if (dto[key] !== undefined) { params.push(dto[key] as unknown); sets.push(`${col} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_sector_templates', params.length + 1);
    const scopeWhere = cf ? ` AND ${cf.sql}` : '';
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_sector_templates SET ${sets.join(', ')} WHERE id = $1${scopeWhere} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Sector template not found');
    return row;
  }
}
