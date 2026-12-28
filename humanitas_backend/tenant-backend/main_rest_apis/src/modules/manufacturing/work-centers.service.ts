import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable,
  assertCompanyAssignable,
  companyFilter,
  defaultRecordBranch,
  defaultRecordCompany,
  isVisible,
  resolveCompanyScope,
  type CompanyScope,
} from '../../common/records/record-scope';
import { errorCode } from '../../common/errors';
import type { CreateWorkCenterDto, ListWorkCentersQueryDto, UpdateWorkCenterDto } from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class WorkCentersService {
  constructor(private readonly db: DatabaseService) {}

  async list(ctx: CatalogContext, q: ListWorkCentersQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.search ? `%${q.search}%` : null,
      q.active_only ?? false,
    ];
    const where = [
      '($1::text IS NULL OR wc.name ILIKE $1 OR wc.code ILIKE $1)',
      '($2::boolean = false OR wc.active = true)',
    ];
    const f = this.scopeFilter(scope, 'wc', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 100, 500);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_work_centers wc ${w}`, params);
    const data = await conn.query(
      `SELECT wc.* FROM mrp_work_centers wc ${w} ORDER BY wc.name LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    return this.findVisible(conn, scope, id);
  }

  async create(ctx: CatalogContext, dto: CreateWorkCenterDto) {
    const { conn, scope } = await this.open(ctx);
    const company = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, company);
    const branch = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branch);
    try {
      const [row] = await conn.query(
        `INSERT INTO mrp_work_centers
           (name, code, capacity, time_efficiency, oee_target, cost_per_hour, setup_time, cleanup_time,
            description, color, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)
         RETURNING *`,
        [
          dto.name, dto.code ?? null, dto.capacity ?? 1, dto.time_efficiency ?? 100,
          dto.oee_target ?? 90, dto.cost_per_hour ?? 0, dto.setup_time ?? 0, dto.cleanup_time ?? 0,
          dto.description ?? null, dto.color ?? null, company ?? null, branch ?? null,
          ctx.user?.sub ?? null,
        ],
      );
      return row;
    } catch (e) {
      if (errorCode(e) === '23505') throw new ConflictException('A work center with this code already exists');
      throw e;
    }
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateWorkCenterDto) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, id);
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => {
      if (val === undefined) return;
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    push('name', dto.name);
    push('code', dto.code);
    push('active', dto.active);
    push('capacity', dto.capacity);
    push('time_efficiency', dto.time_efficiency);
    push('oee_target', dto.oee_target);
    push('cost_per_hour', dto.cost_per_hour);
    push('setup_time', dto.setup_time);
    push('cleanup_time', dto.cleanup_time);
    push('description', dto.description);
    push('color', dto.color);
    if (!sets.length) return this.get(ctx, id);
    params.push(ctx.user?.sub ?? null);
    sets.push(`updated_by = $${params.length}`);
    sets.push('updated_at = now()');
    try {
      const [row] = await conn.query(
        `UPDATE mrp_work_centers SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
        params,
      );
      return row;
    } catch (e) {
      if (errorCode(e) === '23505') throw new ConflictException('A work center with this code already exists');
      throw e;
    }
  }

  async archive(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, id);
    const [pending] = await conn.query(
      `SELECT count(*)::int AS n FROM mrp_work_orders WHERE work_center_id = $1 AND state NOT IN ('done', 'cancelled')`,
      [id],
    );
    if (Number(pending?.n ?? 0) > 0) {
      throw new BadRequestException('This work center has active work orders; finish or cancel them first');
    }
    await conn.query(
      `UPDATE mrp_work_centers SET active = false, updated_by = $2, updated_at = now() WHERE id = $1`,
      [id, ctx.user?.sub ?? null],
    );
    return { success: true };
  }

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findVisible(conn: { query(sql: string, params?: unknown[]): Promise<Row[]> }, scope: CompanyScope, id: string): Promise<Row> {
    const [row] = await conn.query(`SELECT * FROM mrp_work_centers WHERE id = $1`, [id]);
    if (!row || !isVisible(scope, row.company_id as string | null, row.branch_id as string | null)) {
      throw new NotFoundException('That work center was not found');
    }
    return row;
  }

  private scopeFilter(scope: CompanyScope, alias: string, params: unknown[]): { sql: string; param: string[] } | null {
    const f = companyFilter(scope, alias, params.length + 1);
    return f ? { sql: f.sql, param: f.param } : null;
  }
}
