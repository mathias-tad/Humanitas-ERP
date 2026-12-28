import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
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
  type Queryable,
} from '../../common/records/record-scope';
import type {
  CreateQualityControlPointDto,
  ListQualityChecksQueryDto,
  ListQualityControlPointsQueryDto,
  RecordQualityCheckDto,
  UpdateQualityControlPointDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class QualityService {
  constructor(private readonly db: DatabaseService) {}

  // ── Control Points ────────────────────────────────────────────────────────

  async listPoints(ctx: CatalogContext, q: ListQualityControlPointsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.search ? `%${q.search}%` : null,
      q.product_id ?? null,
      q.work_center_id ?? null,
      q.active_only ?? false,
    ];
    const where = [
      '($1::text IS NULL OR qcp.name ILIKE $1)',
      '($2::uuid IS NULL OR qcp.product_id = $2)',
      '($3::uuid IS NULL OR qcp.work_center_id = $3)',
      '($4::boolean = false OR qcp.active = true)',
    ];
    const f = this.scopeFilter(scope, 'qcp', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 100, 500);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_quality_control_points qcp ${w}`, params);
    const data = await conn.query(
      `SELECT qcp.*, p.name AS product_name, wc.name AS work_center_name
         FROM mrp_quality_control_points qcp
         LEFT JOIN products p ON p.id = qcp.product_id
         LEFT JOIN mrp_work_centers wc ON wc.id = qcp.work_center_id
         ${w}
         ORDER BY qcp.name
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async getPoint(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const point = await this.findVisiblePoint(conn, scope, id);
    const [product] = point.product_id
      ? await conn.query(`SELECT name FROM products WHERE id = $1`, [point.product_id])
      : [null];
    const [wc] = point.work_center_id
      ? await conn.query(`SELECT name FROM mrp_work_centers WHERE id = $1`, [point.work_center_id])
      : [null];
    return { ...point, product_name: product?.name ?? null, work_center_name: wc?.name ?? null };
  }

  async createPoint(ctx: CatalogContext, dto: CreateQualityControlPointDto) {
    const { conn, scope } = await this.open(ctx);
    const company = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, company);
    const branch = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branch);
    const [row] = await conn.query(
      `INSERT INTO mrp_quality_control_points
         (name, product_id, work_center_id, operation_id, check_type, measure_min, measure_max,
          measure_unit, is_blocking, instructions, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       RETURNING *`,
      [
        dto.name, dto.product_id ?? null, dto.work_center_id ?? null,
        dto.operation_id ?? null, dto.check_type ?? 'pass_fail',
        dto.measure_min ?? null, dto.measure_max ?? null, dto.measure_unit ?? null,
        dto.is_blocking ?? true, dto.instructions ?? null,
        company ?? null, branch ?? null, ctx.user?.sub ?? null,
      ],
    );
    return row;
  }

  async updatePoint(ctx: CatalogContext, id: string, dto: UpdateQualityControlPointDto) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisiblePoint(conn, scope, id);
    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => {
      if (val === undefined) return;
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    push('name', dto.name);
    push('product_id', dto.product_id);
    push('work_center_id', dto.work_center_id);
    push('operation_id', dto.operation_id);
    push('check_type', dto.check_type);
    push('measure_min', dto.measure_min);
    push('measure_max', dto.measure_max);
    push('measure_unit', dto.measure_unit);
    push('is_blocking', dto.is_blocking);
    push('instructions', dto.instructions);
    push('active', dto.active);
    if (!sets.length) return this.getPoint(ctx, id);
    sets.push('updated_at = now()');
    await conn.query(`UPDATE mrp_quality_control_points SET ${sets.join(', ')} WHERE id = $1`, params);
    return this.getPoint(ctx, id);
  }

  async archivePoint(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisiblePoint(conn, scope, id);
    await conn.query(
      `UPDATE mrp_quality_control_points SET active = false, updated_at = now() WHERE id = $1`,
      [id],
    );
    return { success: true };
  }

  // ── Quality Checks ────────────────────────────────────────────────────────

  async listChecks(ctx: CatalogContext, q: ListQualityChecksQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.mo_id ?? null,
      q.work_order_id ?? null,
      q.result ?? null,
    ];
    const where = [
      '($1::uuid IS NULL OR qc.mo_id = $1)',
      '($2::uuid IS NULL OR qc.work_order_id = $2)',
      '($3::text IS NULL OR qc.result = $3)',
    ];
    const f = this.scopeFilter(scope, 'qc', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 100, 500);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_quality_checks qc ${w}`, params);
    const data = await conn.query(
      `SELECT qc.*, qcp.name AS control_point_name, qcp.check_type,
              u.full_name AS checked_by_name, mo.name AS mo_name, p.name AS product_name
         FROM mrp_quality_checks qc
         JOIN mrp_quality_control_points qcp ON qcp.id = qc.control_point_id
         LEFT JOIN users u ON u.id = qc.checked_by
         LEFT JOIN mrp_manufacturing_orders mo ON mo.id = qc.mo_id
         LEFT JOIN products p ON p.id = COALESCE(mo.product_id, qcp.product_id)
         ${w}
         ORDER BY qc.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async recordCheck(ctx: CatalogContext, dto: RecordQualityCheckDto) {
    const { conn, scope } = await this.open(ctx);
    const point = await this.findVisiblePoint(conn, scope, dto.control_point_id);

    if (point.check_type === 'measure' && dto.measure_value == null) {
      throw new BadRequestException('A measurement value is required for this check type');
    }

    let result = dto.result;
    if (point.check_type === 'measure' && dto.measure_value != null) {
      const min = point.measure_min != null ? Number(point.measure_min) : null;
      const max = point.measure_max != null ? Number(point.measure_max) : null;
      if ((min != null && dto.measure_value < min) || (max != null && dto.measure_value > max)) {
        result = 'fail';
      }
    }

    const companyId = (point.company_id as string | null) ?? null;
    const branchId = (point.branch_id as string | null) ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_quality_checks
         (control_point_id, mo_id, work_order_id, result, measure_value, notes,
          checked_by, checked_at, lot_id, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9, $10)
       RETURNING *`,
      [
        dto.control_point_id, dto.mo_id ?? null, dto.work_order_id ?? null,
        result, dto.measure_value ?? null, dto.notes ?? null,
        ctx.user?.sub ?? null, dto.lot_id ?? null, companyId, branchId,
      ],
    );
    return row;
  }

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findVisiblePoint(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [row] = await conn.query(`SELECT * FROM mrp_quality_control_points WHERE id = $1`, [id]);
    if (!row || !isVisible(scope, row.company_id as string | null, row.branch_id as string | null)) {
      throw new NotFoundException('That quality control point was not found');
    }
    return row;
  }

  private scopeFilter(scope: CompanyScope, alias: string, params: unknown[]): { sql: string; param: string[] } | null {
    const f = companyFilter(scope, alias, params.length + 1);
    return f ? { sql: f.sql, param: f.param } : null;
  }
}
