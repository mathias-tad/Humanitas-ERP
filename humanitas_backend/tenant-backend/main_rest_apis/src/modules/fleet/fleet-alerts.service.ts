import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, isVisible, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';

type Row = Record<string, unknown>;

@Injectable()
export class FleetAlertsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext): Promise<{ conn: Queryable; scope: CompanyScope }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  async list(ctx: CatalogContext, q: {
    vehicle_id?: string; severity?: string; status?: string; state?: string; from?: string; to?: string; alert_type?: string;
    page?: number; limit?: number;
  }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vehicle_id ?? null, q.severity ?? null, q.from ?? null, q.to ?? null, q.alert_type ?? null];
    const where = [
      '($1::uuid IS NULL OR a.vehicle_id = $1)',
      '($2::text IS NULL OR a.severity::text = $2)',
      '($3::timestamptz IS NULL OR a.created_at >= $3)',
      '($4::timestamptz IS NULL OR a.created_at < $4)',
      '($5::text IS NULL OR a.alert_type = $5)',
    ];
    // The query field is `status` (the DTO); `state` is kept for older callers.
    const state = q.status ?? q.state;
    if (state === 'active') where.push('a.acknowledged_at IS NULL AND a.resolved_at IS NULL');
    else if (state === 'acknowledged') where.push('a.acknowledged_at IS NOT NULL AND a.resolved_at IS NULL');
    else if (state === 'resolved') where.push('a.resolved_at IS NOT NULL');
    const f = companyFilter(scope, 'a', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM fleet_alerts a ${w}`, params);
    const data = await conn.query(
      `SELECT a.* FROM fleet_alerts a ${w} ORDER BY a.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async acknowledge(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [a] = await conn.query(`SELECT * FROM fleet_alerts WHERE id = $1`, [id]);
    if (!a || !isVisible(scope, a.company_id as string, a.branch_id as string)) throw new BadRequestException('Alert not found');
    if (a.acknowledged_at) throw new BadRequestException('Alert already acknowledged');
    const [updated] = await conn.query(
      `UPDATE fleet_alerts SET acknowledged_at = now(), acknowledged_by = $2, updated_at = now() WHERE id = $1 RETURNING *`,
      [id, ctx.user?.sub ?? null]);
    return updated;
  }

  async resolve(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [a] = await conn.query(`SELECT * FROM fleet_alerts WHERE id = $1`, [id]);
    if (!a || !isVisible(scope, a.company_id as string, a.branch_id as string)) throw new BadRequestException('Alert not found');
    if (a.resolved_at) throw new BadRequestException('Alert already resolved');
    const [updated] = await conn.query(
      `UPDATE fleet_alerts SET resolved_at = now(), resolved_by = $2,
        acknowledged_at = COALESCE(acknowledged_at, now()),
        acknowledged_by = COALESCE(acknowledged_by, $2), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, ctx.user?.sub ?? null]);
    return updated;
  }

  async createAlert(conn: Queryable, data: {
    vehicle_id?: string; driver_id?: string; alert_type: string; severity: string; message: string; data?: unknown;
  }) {
    const [a] = await conn.query(
      `INSERT INTO fleet_alerts (vehicle_id, driver_id, alert_type, severity, message, data)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [data.vehicle_id ?? null, data.driver_id ?? null, data.alert_type, data.severity, data.message,
       data.data ? JSON.stringify(data.data) : null],
    );
    return a;
  }
}
