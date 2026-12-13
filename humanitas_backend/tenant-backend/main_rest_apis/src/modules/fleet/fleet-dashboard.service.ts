import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';

@Injectable()
export class FleetDashboardService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext): Promise<{ conn: Queryable; scope: CompanyScope }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  async getStats(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);

    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'v', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const vWhere = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [vehicles] = await conn.query(
      `SELECT
         count(*)::int AS total,
         count(*) FILTER (WHERE v.status = 'active')::int AS active,
         count(*) FILTER (WHERE v.status = 'archived')::int AS archived
       FROM fleet_vehicles v ${vWhere}`, params);

    const stateParams: unknown[] = [];
    const stateWhere: string[] = [];
    const sf = companyFilter(scope, 's', stateParams.length + 1);
    if (sf) { stateParams.push(sf.param); stateWhere.push(sf.sql); }
    const sWhere = stateWhere.length ? `WHERE ${stateWhere.join(' AND ')}` : '';
    const [states] = await conn.query(
      `SELECT
         count(*) FILTER (WHERE s.status = 'moving')::int  AS moving,
         count(*) FILTER (WHERE s.status = 'idle')::int    AS idle,
         count(*) FILTER (WHERE s.status = 'parked')::int  AS parked,
         count(*) FILTER (WHERE s.status = 'offline')::int AS offline
       FROM fleet_vehicle_state s ${sWhere}`, stateParams);

    const alertParams: unknown[] = [];
    const alertWhere: string[] = ['a.resolved_at IS NULL'];
    const af = companyFilter(scope, 'a', alertParams.length + 1);
    if (af) { alertParams.push(af.param); alertWhere.push(af.sql); }
    const [alerts] = await conn.query(
      `SELECT
         count(*)::int AS total,
         count(*) FILTER (WHERE a.severity = 'critical')::int AS critical,
         count(*) FILTER (WHERE a.severity = 'high')::int     AS high,
         count(*) FILTER (WHERE a.severity = 'medium')::int   AS medium,
         count(*) FILTER (WHERE a.severity = 'low')::int      AS low
       FROM fleet_alerts a WHERE ${alertWhere.join(' AND ')}`, alertParams);

    const maintParams: unknown[] = [];
    const maintWhere: string[] = [];
    const mf = companyFilter(scope, 'p', maintParams.length + 1);
    if (mf) { maintParams.push(mf.param); maintWhere.push(mf.sql); }
    const mWhere = maintWhere.length ? `WHERE ${maintWhere.join(' AND ')}` : '';
    const [maintenance] = await conn.query(
      `SELECT
         count(*) FILTER (WHERE p.status = 'overdue')::int   AS overdue,
         count(*) FILTER (WHERE p.status = 'due_today')::int AS due_today,
         count(*) FILTER (WHERE p.status = 'due_soon')::int  AS due_soon
       FROM fleet_maintenance_plans p ${mWhere}`, maintParams);

    const costStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);
    const costParams: unknown[] = [costStart];
    const costWhere: string[] = ['c.date >= $1'];
    const cf = companyFilter(scope, 'c', costParams.length + 1);
    if (cf) { costParams.push(cf.param); costWhere.push(cf.sql); }
    const [costs] = await conn.query(
      `SELECT
         COALESCE(sum(c.amount) FILTER (WHERE c.cost_type = 'fuel'), 0)::numeric        AS fuel_cost,
         COALESCE(sum(c.amount) FILTER (WHERE c.cost_type = 'maintenance'), 0)::numeric  AS maintenance_cost,
         COALESCE(sum(c.amount), 0)::numeric                                             AS total_cost
       FROM fleet_costs c WHERE ${costWhere.join(' AND ')}`, costParams);

    return {
      vehicles: vehicles ?? { total: 0, active: 0, archived: 0 },
      live_states: states ?? { moving: 0, idle: 0, parked: 0, offline: 0 },
      alerts: alerts ?? { total: 0, critical: 0, high: 0, medium: 0, low: 0 },
      maintenance: maintenance ?? { overdue: 0, due_today: 0, due_soon: 0 },
      costs_this_month: costs ?? { fuel_cost: 0, maintenance_cost: 0, total_cost: 0 },
    };
  }
}
