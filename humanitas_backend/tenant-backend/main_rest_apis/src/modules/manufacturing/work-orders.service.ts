import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter,
  isVisible,
  resolveCompanyScope,
  type CompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import type { ListWorkOrdersQueryDto, UpdateWorkOrderDto } from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class WorkOrdersService {
  constructor(private readonly db: DatabaseService) {}

  async list(ctx: CatalogContext, q: ListWorkOrdersQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.search ? `%${q.search}%` : null,
      q.mo_id ?? null,
      q.work_center_id ?? null,
      q.state ?? null,
    ];
    const where = [
      '($1::text IS NULL OR wo.name ILIKE $1)',
      '($2::uuid IS NULL OR wo.mo_id = $2)',
      '($3::uuid IS NULL OR wo.work_center_id = $3)',
      '($4::text IS NULL OR wo.state = $4)',
    ];
    const f = this.scopeFilter(scope, 'wo', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 100, 500);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_work_orders wo ${w}`, params);
    const data = await conn.query(
      `SELECT wo.*, wc.name AS work_center_name, mo.name AS mo_name, p.name AS product_name
         FROM mrp_work_orders wo
         JOIN mrp_work_centers wc ON wc.id = wo.work_center_id
         JOIN mrp_manufacturing_orders mo ON mo.id = wo.mo_id
         JOIN products p ON p.id = mo.product_id
         ${w}
         ORDER BY wo.sequence, wo.created_at
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const wo = await this.findVisible(conn, scope, id);
    const timeLogs = await conn.query(
      `SELECT tl.*, u.full_name AS operator_name
         FROM mrp_work_order_time_logs tl LEFT JOIN users u ON u.id = tl.operator_id
        WHERE tl.work_order_id = $1 ORDER BY tl.date_start DESC`,
      [id],
    );
    const [wc] = await conn.query(`SELECT name FROM mrp_work_centers WHERE id = $1`, [wo.work_center_id]);
    const [moRow] = await conn.query(`SELECT name FROM mrp_manufacturing_orders WHERE id = $1`, [wo.mo_id]);
    return { ...wo, work_center_name: wc?.name, mo_name: moRow?.name, time_logs: timeLogs };
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateWorkOrderDto) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, id);
    const sets: string[] = [];
    const params: unknown[] = [id];
    if (dto.notes !== undefined) { params.push(dto.notes); sets.push(`notes = $${params.length}`); }
    if (dto.operator_id !== undefined) { params.push(dto.operator_id); sets.push(`operator_id = $${params.length}`); }
    if (!sets.length) return this.get(ctx, id);
    sets.push('updated_at = now()');
    await conn.query(`UPDATE mrp_work_orders SET ${sets.join(', ')} WHERE id = $1`, params);
    return this.get(ctx, id);
  }

  async start(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const wo = await this.findVisible(conn, scope, id);
    if (wo.state !== 'pending' && wo.state !== 'ready') {
      throw new BadRequestException('Only pending or ready work orders can be started');
    }
    await conn.query(
      `UPDATE mrp_work_orders SET state = 'progress', date_start = COALESCE(date_start, now()), updated_at = now() WHERE id = $1`,
      [id],
    );
    await conn.query(
      `INSERT INTO mrp_work_order_time_logs (work_order_id, operator_id, company_id, branch_id)
       VALUES ($1, $2, $3, $4)`,
      [id, ctx.user?.sub ?? null, wo.company_id ?? null, wo.branch_id ?? null],
    );
    return this.get(ctx, id);
  }

  async pause(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const wo = await this.findVisible(conn, scope, id);
    if (wo.state !== 'progress') {
      throw new BadRequestException('Only in-progress work orders can be paused');
    }
    const [openLog] = await conn.query(
      `SELECT id FROM mrp_work_order_time_logs WHERE work_order_id = $1 AND date_end IS NULL ORDER BY date_start DESC LIMIT 1`,
      [id],
    );
    if (openLog) {
      await conn.query(
        `UPDATE mrp_work_order_time_logs SET date_end = now(),
           duration_minutes = EXTRACT(EPOCH FROM (now() - date_start)) / 60
         WHERE id = $1`,
        [openLog.id],
      );
    }
    await conn.query(
      `UPDATE mrp_work_orders SET state = 'ready', updated_at = now() WHERE id = $1`,
      [id],
    );
    await this.updateActualDuration(conn, id);
    return this.get(ctx, id);
  }

  async finish(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const wo = await this.findVisible(conn, scope, id);
    if (wo.state !== 'progress' && wo.state !== 'ready') {
      throw new BadRequestException('Only in-progress or ready work orders can be finished');
    }
    const [openLog] = await conn.query(
      `SELECT id FROM mrp_work_order_time_logs WHERE work_order_id = $1 AND date_end IS NULL ORDER BY date_start DESC LIMIT 1`,
      [id],
    );
    if (openLog) {
      await conn.query(
        `UPDATE mrp_work_order_time_logs SET date_end = now(),
           duration_minutes = EXTRACT(EPOCH FROM (now() - date_start)) / 60
         WHERE id = $1`,
        [openLog.id],
      );
    }
    await this.updateActualDuration(conn, id);
    await conn.query(
      `UPDATE mrp_work_orders SET state = 'done', date_finished = now(), updated_at = now() WHERE id = $1`,
      [id],
    );
    return this.get(ctx, id);
  }

  private async updateActualDuration(conn: Queryable, workOrderId: string) {
    await conn.query(
      `UPDATE mrp_work_orders SET duration_actual = COALESCE(
         (SELECT sum(duration_minutes) FROM mrp_work_order_time_logs WHERE work_order_id = $1 AND date_end IS NOT NULL), 0
       ) WHERE id = $1`,
      [workOrderId],
    );
  }

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findVisible(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [row] = await conn.query(`SELECT * FROM mrp_work_orders WHERE id = $1`, [id]);
    if (!row || !isVisible(scope, row.company_id as string | null, row.branch_id as string | null)) {
      throw new NotFoundException('That work order was not found');
    }
    return row;
  }

  private scopeFilter(scope: CompanyScope, alias: string, params: unknown[]): { sql: string; param: string[] } | null {
    const f = companyFilter(scope, alias, params.length + 1);
    return f ? { sql: f.sql, param: f.param } : null;
  }
}
