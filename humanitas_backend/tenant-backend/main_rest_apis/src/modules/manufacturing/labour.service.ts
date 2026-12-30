import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  ClockInDto,
  ClockOutDto,
  LabourSummaryQueryDto,
  ListLabourQueryDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class LabourService {
  private readonly logger = new Logger(LabourService.name);

  constructor(private readonly db: DatabaseService) {}

  async clockIn(ctx: CatalogContext, dto: ClockInDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const operatorId = dto.operator_id ?? ctx.user?.sub ?? null;

    const [wo] = await conn.query(
      `SELECT wo.id, wo.mo_id, wo.work_center_id, wo.state
         FROM mrp_work_orders wo WHERE wo.id = $1`,
      [dto.work_order_id],
    );
    if (!wo) throw new BadRequestException('Work order not found');
    if (wo.state === 'done' || wo.state === 'cancelled') {
      throw new BadRequestException('Cannot clock in on a done or cancelled work order');
    }

    const [openEntry] = await conn.query(
      `SELECT id FROM mrp_labour_entries
        WHERE operator_id = $1 AND clock_out IS NULL LIMIT 1`,
      [operatorId],
    );
    if (openEntry) {
      throw new BadRequestException('Operator already has an open clock-in. Clock out first.');
    }

    const hourlyRate = dto.hourly_rate ?? (operatorId ? await this.getDefaultRate(conn, operatorId, wo.work_center_id as string) : 0);

    const [entry] = await conn.query(
      `INSERT INTO mrp_labour_entries
         (work_order_id, mo_id, work_center_id, operator_id, clock_in, hourly_rate, notes,
          company_id, branch_id)
       VALUES ($1, $2, $3, $4, now(), $5, $6, $7, $8) RETURNING *`,
      [
        dto.work_order_id, wo.mo_id, wo.work_center_id,
        operatorId, hourlyRate, dto.notes ?? null,
        companyId, branchId,
      ],
    );

    this.logger.log(`Operator ${operatorId} clocked in on WO ${dto.work_order_id}`);
    return entry;
  }

  async clockOut(ctx: CatalogContext, entryId: string, dto: ClockOutDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [entry] = await conn.query(
      `SELECT * FROM mrp_labour_entries WHERE id = $1`, [entryId],
    );
    if (!entry) throw new BadRequestException('Labour entry not found');
    if (entry.clock_out) throw new BadRequestException('Already clocked out');

    const sets = ['clock_out = now()', 'updated_at = now()'];
    const params: unknown[] = [entryId];
    if (dto.notes != null) { params.push(dto.notes); sets.push(`notes = $${params.length}`); }

    const [updated] = await conn.query(
      `UPDATE mrp_labour_entries SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, params,
    );

    this.logger.log(`Operator ${entry.operator_id} clocked out (entry ${entryId})`);
    return updated;
  }

  async list(ctx: CatalogContext, query: ListLabourQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'le', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.work_order_id) { params.push(query.work_order_id); where.push(`le.work_order_id = $${params.length}`); }
    if (query.mo_id) { params.push(query.mo_id); where.push(`le.mo_id = $${params.length}`); }
    if (query.operator_id) { params.push(query.operator_id); where.push(`le.operator_id = $${params.length}`); }
    if (query.from) { params.push(query.from); where.push(`le.clock_in >= $${params.length}`); }
    if (query.to) { params.push(query.to); where.push(`le.clock_in <= $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT le.*,
                u.first_name || ' ' || u.last_name AS operator_name,
                wo.name AS work_order_name,
                wc.name AS work_center_name,
                mo.name AS mo_name
           FROM mrp_labour_entries le
           JOIN users u ON u.id = le.operator_id
           JOIN mrp_work_orders wo ON wo.id = le.work_order_id
           JOIN mrp_work_centers wc ON wc.id = le.work_center_id
           JOIN mrp_manufacturing_orders mo ON mo.id = le.mo_id
         ${w}
         ORDER BY le.clock_in DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(
        `SELECT count(*)::int AS total FROM mrp_labour_entries le ${w}`,
        params.slice(0, -2),
      ),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async deleteEntry(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [entry] = await conn.query(`SELECT id FROM mrp_labour_entries WHERE id = $1`, [id]);
    if (!entry) throw new BadRequestException('Labour entry not found');
    await conn.query(`DELETE FROM mrp_labour_entries WHERE id = $1`, [id]);
  }

  async summary(ctx: CatalogContext, query: LabourSummaryQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const f = companyFilter(scope, 'ls', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.operator_id) { params.push(query.operator_id); where.push(`ls.operator_id = $${params.length}`); }
    if (query.month) { params.push(query.month); where.push(`ls.period_month = $${params.length}::timestamptz`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await conn.query(
      `SELECT ls.* FROM mrp_labour_summary ls ${w}
       ORDER BY ls.period_month DESC, ls.operator_name`,
      params,
    );
    return rows;
  }

  private async getDefaultRate(conn: { query: (sql: string, params?: unknown[]) => Promise<Row[]> }, operatorId: string, workCenterId: string): Promise<number> {
    const [wc] = await conn.query(
      `SELECT cost_per_hour FROM mrp_work_centers WHERE id = $1`, [workCenterId],
    );
    return Number(wc?.cost_per_hour ?? 0);
  }
}
