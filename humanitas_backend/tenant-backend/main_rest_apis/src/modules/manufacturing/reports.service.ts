import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter,
  resolveCompanyScope,
  type CompanyScope,
} from '../../common/records/record-scope';
import type { MrpReportQueryDto } from './manufacturing.dto';

type Row = Record<string, unknown>;
const n = (v: unknown) => Number(v ?? 0);
const round2 = (v: number) => Math.round(v * 100) / 100;

@Injectable()
export class MrpReportsService {
  constructor(private readonly db: DatabaseService) {}

  async productionSummary(ctx: CatalogContext, q: MrpReportQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const { from, to } = this.window(q);
    const params: unknown[] = [from, to, q.product_id ?? null, q.state ?? null];
    const where = [
      '($3::uuid IS NULL OR mo.product_id = $3)',
      '($4::text IS NULL OR mo.state = $4)',
      'mo.created_at >= $1::date',
      "mo.created_at < $2::date + interval '1 day'",
    ];
    const f = this.scopeFilter(scope, 'mo', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;

    const summary = await conn.query(
      `SELECT mo.state, count(*)::int AS count,
              sum(mo.quantity)::numeric AS total_planned,
              sum(mo.quantity_produced)::numeric AS total_produced
         FROM mrp_manufacturing_orders mo ${w}
         GROUP BY mo.state ORDER BY mo.state`,
      params,
    );

    const byProduct = await conn.query(
      `SELECT p.id AS product_id, p.name AS product_name, p.sku,
              count(*)::int AS order_count,
              sum(mo.quantity)::numeric AS total_planned,
              sum(mo.quantity_produced)::numeric AS total_produced
         FROM mrp_manufacturing_orders mo
         JOIN products p ON p.id = mo.product_id
         ${w}
         GROUP BY p.id, p.name, p.sku
         ORDER BY sum(mo.quantity_produced) DESC
         LIMIT 50`,
      params,
    );

    const totalPlanned = summary.reduce((s: number, r: Row) => s + n(r.total_planned), 0);
    const totalProduced = summary.reduce((s: number, r: Row) => s + n(r.total_produced), 0);
    const totalOrders = summary.reduce((s: number, r: Row) => s + n(r.count), 0);

    return {
      from, to,
      totals: {
        orders: totalOrders,
        planned_quantity: round2(totalPlanned),
        produced_quantity: round2(totalProduced),
        yield_rate: totalPlanned > 0 ? round2((totalProduced / totalPlanned) * 100) : 0,
      },
      by_state: summary,
      by_product: byProduct,
    };
  }

  async yieldAndScrap(ctx: CatalogContext, q: MrpReportQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const { from, to } = this.window(q);
    const params: unknown[] = [from, to, q.product_id ?? null];
    const where = [
      "mo.state = 'done'",
      '($3::uuid IS NULL OR mo.product_id = $3)',
      'mo.date_finished >= $1::date',
      "mo.date_finished < $2::date + interval '1 day'",
    ];
    const f = this.scopeFilter(scope, 'mo', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;

    const data = await conn.query(
      `SELECT p.id AS product_id, p.name AS product_name, p.sku,
              count(*)::int AS completed_orders,
              sum(mo.quantity)::numeric AS planned,
              sum(mo.quantity_produced)::numeric AS produced,
              COALESCE(sum(sc.scrap_qty), 0)::numeric AS scrapped
         FROM mrp_manufacturing_orders mo
         JOIN products p ON p.id = mo.product_id
         LEFT JOIN LATERAL (
           SELECT sum(s.quantity) AS scrap_qty
             FROM mrp_scrap_orders s
            WHERE s.mo_id = mo.id AND s.state = 'done'
         ) sc ON true
         ${w}
         GROUP BY p.id, p.name, p.sku
         ORDER BY sum(mo.quantity_produced) DESC
         LIMIT 100`,
      params,
    );

    const rows = (data as Row[]).map((r) => {
      const planned = n(r.planned);
      const produced = n(r.produced);
      const scrapped = n(r.scrapped);
      return {
        ...r,
        planned: round2(planned),
        produced: round2(produced),
        scrapped: round2(scrapped),
        yield_rate: planned > 0 ? round2((produced / planned) * 100) : 0,
        scrap_rate: (produced + scrapped) > 0 ? round2((scrapped / (produced + scrapped)) * 100) : 0,
      };
    });

    return { from, to, data: rows };
  }

  async wipReport(ctx: CatalogContext, q: MrpReportQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.product_id ?? null];
    const where = [
      "mo.state IN ('confirmed', 'progress')",
      '($1::uuid IS NULL OR mo.product_id = $1)',
    ];
    const f = this.scopeFilter(scope, 'mo', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;

    const data = await conn.query(
      `SELECT mo.id, mo.name, mo.state, mo.priority,
              p.name AS product_name, p.sku,
              mo.quantity AS planned, mo.quantity_produced AS produced,
              mo.date_planned, mo.date_start, mo.date_deadline,
              (SELECT count(*)::int FROM mrp_work_orders wo WHERE wo.mo_id = mo.id AND wo.state NOT IN ('done', 'cancelled')) AS pending_work_orders,
              (SELECT count(*)::int FROM mrp_work_orders wo WHERE wo.mo_id = mo.id AND wo.state = 'done') AS completed_work_orders
         FROM mrp_manufacturing_orders mo
         JOIN products p ON p.id = mo.product_id
         ${w}
         ORDER BY mo.priority = 'urgent' DESC, mo.priority = 'high' DESC, mo.date_deadline NULLS LAST, mo.date_planned NULLS LAST
         LIMIT 500`,
      params,
    );

    const rows = data as Row[];
    const totalPlanned = rows.reduce((s, r) => s + n(r.planned), 0);
    const totalProduced = rows.reduce((s, r) => s + n(r.produced), 0);

    return {
      totals: {
        orders: rows.length,
        planned_quantity: round2(totalPlanned),
        produced_quantity: round2(totalProduced),
        completion_rate: totalPlanned > 0 ? round2((totalProduced / totalPlanned) * 100) : 0,
      },
      by_state: {
        confirmed: rows.filter((r) => r.state === 'confirmed').length,
        progress: rows.filter((r) => r.state === 'progress').length,
      },
      by_priority: {
        urgent: rows.filter((r) => r.priority === 'urgent').length,
        high: rows.filter((r) => r.priority === 'high').length,
        normal: rows.filter((r) => r.priority === 'normal').length,
        low: rows.filter((r) => r.priority === 'low').length,
      },
      data: rows,
    };
  }

  async workCenterLoad(ctx: CatalogContext, q: MrpReportQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.work_center_id ?? null];
    const where = [
      '($1::uuid IS NULL OR wo.work_center_id = $1)',
      "wo.state NOT IN ('cancelled')",
    ];
    const f = this.scopeFilter(scope, 'wo', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;

    const data = await conn.query(
      `SELECT wc.id AS work_center_id, wc.name AS work_center_name, wc.capacity, wc.oee_target,
              count(*)::int AS total_work_orders,
              count(*) FILTER (WHERE wo.state = 'done')::int AS completed,
              count(*) FILTER (WHERE wo.state IN ('pending', 'ready', 'progress'))::int AS active,
              COALESCE(sum(wo.duration_expected), 0)::numeric AS total_expected_minutes,
              COALESCE(sum(wo.duration_actual), 0)::numeric AS total_actual_minutes,
              COALESCE(sum(wo.duration_actual) FILTER (WHERE wo.state = 'done'), 0)::numeric AS completed_actual_minutes,
              COALESCE(sum(wo.duration_expected) FILTER (WHERE wo.state = 'done'), 0)::numeric AS completed_expected_minutes
         FROM mrp_work_orders wo
         JOIN mrp_work_centers wc ON wc.id = wo.work_center_id
         ${w}
         GROUP BY wc.id, wc.name, wc.capacity, wc.oee_target
         ORDER BY wc.name`,
      params,
    );

    const rows = (data as Row[]).map((r) => {
      const expectedDone = n(r.completed_expected_minutes);
      const actualDone = n(r.completed_actual_minutes);
      return {
        ...r,
        efficiency: expectedDone > 0 ? round2((expectedDone / actualDone) * 100) : null,
      };
    });

    return { data: rows };
  }

  async combinedReport(ctx: CatalogContext, q: MrpReportQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const { from, to } = this.window(q);
    const params: unknown[] = [from, to];
    const where: string[] = [
      'mo.created_at >= $1::date',
      "mo.created_at < $2::date + interval '1 day'",
    ];
    const f = this.scopeFilter(scope, 'mo', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;

    const summary = await conn.query(
      `SELECT
         count(*)::int AS total_orders,
         count(*) FILTER (WHERE mo.state = 'done')::int AS completed,
         count(*) FILTER (WHERE mo.state = 'progress')::int AS in_progress,
         count(*) FILTER (WHERE mo.state IN ('draft', 'confirmed'))::int AS planned,
         COALESCE(sum(mo.quantity_produced), 0)::numeric AS total_produced
       FROM mrp_manufacturing_orders mo ${w}`,
      params,
    );
    const s = summary[0] || {};
    const totalOrders = n(s.total_orders);
    const completionRate = totalOrders > 0 ? round2((n(s.completed) / totalOrders) * 100) : 0;

    const scrapParams: unknown[] = [from, to];
    const scrapWhere = ["so.state = 'done'", 'so.created_at >= $1::date', "so.created_at < $2::date + interval '1 day'"];
    const scrapF = this.scopeFilter(scope, 'so', scrapParams);
    if (scrapF) { scrapParams.push(scrapF.param); scrapWhere.push(scrapF.sql); }
    const [scrapRow] = await conn.query(
      `SELECT COALESCE(sum(so.quantity), 0)::numeric AS total FROM mrp_scrap_orders so WHERE ${scrapWhere.join(' AND ')}`,
      scrapParams,
    );
    const totalProduced = n(s.total_produced);
    const totalScrapped = n(scrapRow?.total);
    const yieldRate = totalProduced + totalScrapped > 0
      ? round2((totalProduced / (totalProduced + totalScrapped)) * 100) : 100;

    const byProduct = await conn.query(
      `SELECT p.id AS product_id, p.name AS product_name,
              COALESCE(sum(mo.quantity_produced), 0)::numeric AS quantity_produced,
              COALESCE(sum(mo.quantity), 0)::numeric AS quantity_planned
         FROM mrp_manufacturing_orders mo JOIN products p ON p.id = mo.product_id
         ${w} GROUP BY p.id, p.name ORDER BY sum(mo.quantity_produced) DESC LIMIT 20`,
      params,
    );

    const wcParams: unknown[] = [];
    const wcWhere: string[] = ["wo.state NOT IN ('cancelled')"];
    const wcF = this.scopeFilter(scope, 'wo', wcParams);
    if (wcF) { wcParams.push(wcF.param); wcWhere.push(wcF.sql); }
    const oeeData = await conn.query(
      `SELECT wc.id AS work_center_id, wc.name AS work_center_name,
              wc.oee_target AS oee
         FROM mrp_work_centers wc WHERE wc.active = TRUE
         ORDER BY wc.name LIMIT 20`,
      [],
    );

    return {
      production_summary: {
        total_orders: n(s.total_orders),
        completed: n(s.completed),
        in_progress: n(s.in_progress),
        planned: n(s.planned),
        completion_rate: completionRate,
      },
      yield_scrap: {
        total_produced: totalProduced,
        total_scrapped: totalScrapped,
        yield_rate: yieldRate,
      },
      cost_variance: { planned_cost: 0, actual_cost: 0, variance: 0, variance_pct: 0 },
      production_by_product: (byProduct as Row[]).map((r) => ({
        product_id: r.product_id, product_name: r.product_name,
        quantity_produced: n(r.quantity_produced), quantity_planned: n(r.quantity_planned),
      })),
      oee_by_work_center: (oeeData as Row[]).map((r) => ({
        work_center_id: r.work_center_id, work_center_name: r.work_center_name,
        availability: 0, performance: 0, quality: 0, oee: n(r.oee),
      })),
    };
  }

  async overview(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = this.scopeFilter(scope, 'mo', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [kpis] = await conn.query(
      `SELECT
         count(*) FILTER (WHERE mo.state = 'progress')::int AS orders_in_progress,
         count(*) FILTER (WHERE mo.state IN ('draft', 'confirmed'))::int AS orders_planned,
         count(*) FILTER (WHERE mo.state = 'done' AND mo.date_finished >= now() - interval '30 days')::int AS orders_done_30d,
         count(*) FILTER (WHERE mo.state IN ('confirmed', 'progress') AND mo.date_deadline < now())::int AS late_orders
       FROM mrp_manufacturing_orders mo ${w}`,
      params,
    );

    const recentParams = [...params];
    const recentWhere = [...where];
    const recentW = recentWhere.length ? `WHERE ${recentWhere.join(' AND ')}` : '';
    const recent = await conn.query(
      `SELECT mo.*, p.name AS product_name, p.sku AS product_sku
         FROM mrp_manufacturing_orders mo
         JOIN products p ON p.id = mo.product_id
         ${recentW}
         ORDER BY mo.created_at DESC LIMIT 10`,
      recentParams,
    );

    const oeeParams: unknown[] = [];
    const oeeWhere: string[] = [];
    const oeeF = this.scopeFilter(scope, 'wc', oeeParams);
    if (oeeF) { oeeParams.push(oeeF.param); oeeWhere.push(oeeF.sql); }
    oeeWhere.push('wc.active = TRUE');
    const oeeW = `WHERE ${oeeWhere.join(' AND ')}`;
    const [oeeRow] = await conn.query(
      `SELECT avg(wc.oee_target)::numeric AS oee_avg FROM mrp_work_centers wc ${oeeW}`,
      oeeParams,
    );

    const scrapParams: unknown[] = [];
    const scrapWhere: string[] = ["so.state = 'done'"];
    const scrapF = this.scopeFilter(scope, 'so', scrapParams);
    if (scrapF) { scrapParams.push(scrapF.param); scrapWhere.push(scrapF.sql); }
    const scrapW = `WHERE ${scrapWhere.join(' AND ')}`;
    const [scrapRow] = await conn.query(
      `SELECT sum(so.quantity)::numeric AS total_scrap FROM mrp_scrap_orders so ${scrapW}`, scrapParams,
    );
    const [totalProduced] = await conn.query(
      `SELECT sum(mo.quantity_produced)::numeric AS total FROM mrp_manufacturing_orders mo ${w}`, params,
    );
    const totalProd = n(totalProduced?.total);
    const scrapRate = totalProd > 0 ? round2((n(scrapRow?.total_scrap) / totalProd) * 100) : null;

    return {
      kpis: {
        orders_in_progress: n(kpis?.orders_in_progress),
        orders_planned: n(kpis?.orders_planned),
        orders_done_30d: n(kpis?.orders_done_30d),
        late_orders: n(kpis?.late_orders),
        oee_avg: oeeRow?.oee_avg ? round2(Number(oeeRow.oee_avg)) : null,
        scrap_rate: scrapRate,
      },
      recent_orders: recent,
    };
  }

  async qualityAnalytics(ctx: CatalogContext, q: MrpReportQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const { from, to } = this.window(q);

    const ncParams: unknown[] = [from, to];
    const ncWhere = [`nc.created_at >= $1::date`, `nc.created_at < $2::date + interval '1 day'`];
    const ncF = this.scopeFilter(scope, 'nc', ncParams);
    if (ncF) { ncParams.push(ncF.param); ncWhere.push(ncF.sql); }
    const ncW = `WHERE ${ncWhere.join(' AND ')}`;

    const ncByType = await conn.query(
      `SELECT nc.nc_type, nc.severity, count(*)::int AS count
         FROM mrp_non_conformances nc ${ncW}
         GROUP BY nc.nc_type, nc.severity ORDER BY count DESC`,
      ncParams,
    );

    const ncByState = await conn.query(
      `SELECT nc.state, count(*)::int AS count
         FROM mrp_non_conformances nc ${ncW}
         GROUP BY nc.state ORDER BY count DESC`,
      ncParams,
    );

    const capaParams: unknown[] = [from, to];
    const capaWhere = [`c.created_at >= $1::date`, `c.created_at < $2::date + interval '1 day'`];
    const capaF = this.scopeFilter(scope, 'c', capaParams);
    if (capaF) { capaParams.push(capaF.param); capaWhere.push(capaF.sql); }
    const capaW = `WHERE ${capaWhere.join(' AND ')}`;

    const capaStats = await conn.query(
      `SELECT c.capa_type, c.state, count(*)::int AS count
         FROM mrp_capa c ${capaW}
         GROUP BY c.capa_type, c.state ORDER BY count DESC`,
      capaParams,
    );

    return { from, to, non_conformances: { by_type_severity: ncByType, by_state: ncByState }, capa: capaStats };
  }

  async maintenanceAnalytics(ctx: CatalogContext, q: MrpReportQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const { from, to } = this.window(q);

    const mrParams: unknown[] = [from, to];
    const mrWhere = [`mr.created_at >= $1::date`, `mr.created_at < $2::date + interval '1 day'`];
    const mrF = this.scopeFilter(scope, 'mr', mrParams);
    if (mrF) { mrParams.push(mrF.param); mrWhere.push(mrF.sql); }
    const mrW = `WHERE ${mrWhere.join(' AND ')}`;

    const byType = await conn.query(
      `SELECT mr.request_type, mr.state, count(*)::int AS count
         FROM mrp_maintenance_requests mr ${mrW}
         GROUP BY mr.request_type, mr.state ORDER BY count DESC`,
      mrParams,
    );

    const mttrData = await conn.query(
      `SELECT e.name AS equipment_name,
              avg(EXTRACT(EPOCH FROM (mr.completed_at - mr.started_at)) / 3600)::numeric(10,2) AS mttr_hours,
              count(*)::int AS completed_count
         FROM mrp_maintenance_requests mr
         JOIN mrp_equipment e ON e.id = mr.equipment_id
         ${mrW} AND mr.state = 'done' AND mr.started_at IS NOT NULL AND mr.completed_at IS NOT NULL
         GROUP BY e.name ORDER BY mttr_hours DESC LIMIT 20`,
      mrParams,
    );

    const dueCount = await conn.query(
      `SELECT count(*)::int AS due_count
         FROM mrp_preventive_schedules ps
         WHERE ps.active = true AND ps.next_due <= CURRENT_DATE`,
    );

    return {
      from, to,
      by_type_state: byType,
      mttr: mttrData,
      overdue_preventive: n(dueCount[0]?.due_count),
    };
  }

  async oeeTrend(ctx: CatalogContext, q: MrpReportQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const { from, to } = this.window(q);

    const params: unknown[] = [from, to];
    const where = [`o.snapshot_date >= $1::date`, `o.snapshot_date <= $2::date`];
    const f = this.scopeFilter(scope, 'o', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;

    const trend = await conn.query(
      `SELECT o.snapshot_date, e.name AS equipment_name,
              o.availability::numeric, o.performance::numeric, o.quality_rate::numeric, o.oee::numeric
         FROM mrp_oee_snapshots o
         JOIN mrp_equipment e ON e.id = o.equipment_id
         ${w} ORDER BY o.snapshot_date, e.name`,
      params,
    );

    const avgByEquipment = await conn.query(
      `SELECT e.name AS equipment_name,
              avg(o.availability)::numeric(5,4) AS avg_availability,
              avg(o.performance)::numeric(5,4) AS avg_performance,
              avg(o.quality_rate)::numeric(5,4) AS avg_quality,
              avg(o.oee)::numeric(5,4) AS avg_oee,
              count(*)::int AS data_points
         FROM mrp_oee_snapshots o
         JOIN mrp_equipment e ON e.id = o.equipment_id
         ${w} GROUP BY e.name ORDER BY avg_oee DESC`,
      params,
    );

    return { from, to, trend, by_equipment: avgByEquipment };
  }

  private window(q: MrpReportQueryDto) {
    const today = new Date().toISOString().slice(0, 10);
    const to = q.to ?? today;
    const from = q.from ?? new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10);
    return { from, to };
  }

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private scopeFilter(scope: CompanyScope, alias: string, params: unknown[]): { sql: string; param: string[] } | null {
    const f = companyFilter(scope, alias, params.length + 1);
    return f ? { sql: f.sql, param: f.param } : null;
  }
}
