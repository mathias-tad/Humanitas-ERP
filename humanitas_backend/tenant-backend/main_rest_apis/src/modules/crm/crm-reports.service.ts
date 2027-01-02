import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, type CompanyScope } from '../../common/records/record-scope';
import { CrmBase } from './crm.base';

/** CRM reports and dashboard KPIs (1.9, 1.10). */
@Injectable()
export class CrmReportsService extends CrmBase {
  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
  ) {
    super();
  }

  /** Executive CRM dashboard (1.10). */
  async dashboard(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const lf = companyFilter(scope, 'l', 1);
    if (lf) params.push(lf.param);

    const [leadStats] = await conn.query(
      `SELECT count(*)::int AS total_leads,
              count(*) FILTER (WHERE l.status IN ('new', 'contacted', 'qualified'))::int AS open_leads,
              count(*) FILTER (WHERE l.created_at >= date_trunc('month', now()))::int AS leads_this_month,
              count(*) FILTER (WHERE l.status = 'converted')::int AS converted_leads
         FROM crm_leads l WHERE l.is_active ${lf ? `AND ${lf.sql}` : ''}`, params);

    const oParams: unknown[] = [];
    const of = companyFilter(scope, 'o', 1);
    if (of) oParams.push(of.param);

    const [dealStats] = await conn.query(
      `SELECT count(*) FILTER (WHERE o.status = 'open')::int AS open_deals,
              count(*) FILTER (WHERE o.status = 'won')::int AS won_deals,
              count(*) FILTER (WHERE o.status = 'lost')::int AS lost_deals,
              count(*) FILTER (WHERE o.status = 'won' AND o.closed_at >= date_trunc('month', now()))::int AS won_this_month,
              COALESCE(sum(o.expected_revenue) FILTER (WHERE o.status = 'open'), 0)::float AS pipeline_value,
              COALESCE(sum(o.expected_revenue) FILTER (WHERE o.status = 'won' AND o.closed_at >= date_trunc('month', now())), 0)::float AS won_revenue_this_month,
              COALESCE(avg(EXTRACT(EPOCH FROM (o.closed_at - o.created_at)) / 86400) FILTER (WHERE o.status = 'won' AND o.closed_at IS NOT NULL), 0)::float AS avg_cycle_days
         FROM crm_opportunities o WHERE o.is_active ${of ? `AND ${of.sql}` : ''}`, oParams);

    // Conversion rate: leads converted / (converted + lost).
    const convertedCount = leadStats?.converted_leads ?? 0;
    const lostLeads = await conn.query(`SELECT count(*)::int AS n FROM crm_leads l WHERE l.is_active AND l.status = 'lost' ${lf ? `AND ${lf.sql}` : ''}`, params);
    const lostCount = lostLeads[0]?.n ?? 0;
    const conversionRate = convertedCount + lostCount > 0 ? Math.round((convertedCount / (convertedCount + lostCount)) * 100) : 0;

    // Win rate: won / (won + lost).
    const wonCount = dealStats?.won_deals ?? 0;
    const lostDealCount = dealStats?.lost_deals ?? 0;
    const winRate = wonCount + lostDealCount > 0 ? Math.round((wonCount / (wonCount + lostDealCount)) * 100) : 0;

    return {
      leads: { ...leadStats, conversion_rate: conversionRate },
      deals: { ...dealStats, win_rate: winRate },
    };
  }

  /** Lead generation and conversion report (1.9). */
  async leadReport(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = ['l.is_active'];
    const f = companyFilter(scope, 'l', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.from) where.push(`l.created_at >= $${params.push(q.from)}`);
    if (q.to) where.push(`l.created_at <= $${params.push(q.to)}`);
    const w = `WHERE ${where.join(' AND ')}`;

    // By source.
    const bySource = await conn.query(
      `SELECT COALESCE(src.name, 'Unknown') AS source, count(*)::int AS total,
              count(*) FILTER (WHERE l.status = 'converted')::int AS converted,
              count(*) FILTER (WHERE l.status = 'lost')::int AS lost
         FROM crm_leads l LEFT JOIN crm_lead_sources src ON src.id = l.source_id ${w}
        GROUP BY src.name ORDER BY total DESC`, params);

    // By month.
    const byMonth = await conn.query(
      `SELECT to_char(l.created_at, 'YYYY-MM') AS month, count(*)::int AS total,
              count(*) FILTER (WHERE l.status = 'converted')::int AS converted
         FROM crm_leads l ${w} GROUP BY 1 ORDER BY 1`, params);

    // By owner.
    const byOwner = await conn.query(
      `SELECT COALESCE(u.full_name, 'Unassigned') AS owner, count(*)::int AS total,
              count(*) FILTER (WHERE l.status = 'converted')::int AS converted,
              count(*) FILTER (WHERE l.status = 'lost')::int AS lost
         FROM crm_leads l LEFT JOIN users u ON u.id = l.owner_id ${w}
        GROUP BY u.full_name ORDER BY total DESC`, params);

    return { by_source: bySource, by_month: byMonth, by_owner: byOwner };
  }

  /** Opportunity analysis (1.9): won/lost, reasons, average deal size, cycle length. */
  async dealReport(ctx: CatalogContext, q: { from?: string; to?: string; pipeline_id?: string }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = ['o.is_active'];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.from) where.push(`o.created_at >= $${params.push(q.from)}`);
    if (q.to) where.push(`o.created_at <= $${params.push(q.to)}`);
    if (q.pipeline_id) where.push(`o.pipeline_id = $${params.push(q.pipeline_id)}`);
    const w = `WHERE ${where.join(' AND ')}`;

    // Won/lost breakdown.
    const [wonLost] = await conn.query(
      `SELECT count(*) FILTER (WHERE o.status = 'won')::int AS won,
              count(*) FILTER (WHERE o.status = 'lost')::int AS lost,
              count(*) FILTER (WHERE o.status = 'open')::int AS open,
              COALESCE(avg(o.expected_revenue) FILTER (WHERE o.status = 'won'), 0)::float AS avg_won_size,
              COALESCE(avg(EXTRACT(EPOCH FROM (o.closed_at - o.created_at)) / 86400) FILTER (WHERE o.status = 'won'), 0)::float AS avg_cycle_days,
              COALESCE(sum(o.expected_revenue) FILTER (WHERE o.status = 'won'), 0)::float AS total_won_revenue
         FROM crm_opportunities o ${w}`, params);

    // Lost reasons.
    const lostReasons = await conn.query(
      `SELECT COALESCE(lr.name, 'No reason') AS reason, count(*)::int AS count
         FROM crm_opportunities o LEFT JOIN crm_lost_reasons lr ON lr.id = o.lost_reason_id
        ${w} AND o.status = 'lost' GROUP BY lr.name ORDER BY count DESC`, params);

    // By month (won revenue).
    const byMonth = await conn.query(
      `SELECT to_char(o.closed_at, 'YYYY-MM') AS month,
              count(*)::int AS won, COALESCE(sum(o.expected_revenue), 0)::float AS revenue
         FROM crm_opportunities o ${w} AND o.status = 'won' AND o.closed_at IS NOT NULL
        GROUP BY 1 ORDER BY 1`, params);

    // By competitor.
    const byCompetitor = await conn.query(
      `SELECT COALESCE(o.competitor, 'Unknown') AS competitor,
              count(*) FILTER (WHERE o.status = 'won')::int AS won,
              count(*) FILTER (WHERE o.status = 'lost')::int AS lost
         FROM crm_opportunities o ${w} AND o.competitor IS NOT NULL
        GROUP BY o.competitor ORDER BY (count(*) FILTER (WHERE o.status = 'lost')) DESC`, params);

    return { summary: wonLost, lost_reasons: lostReasons, by_month: byMonth, by_competitor: byCompetitor };
  }

  /** Rep performance report (1.9). */
  async repPerformance(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = ['o.is_active'];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.from) where.push(`o.created_at >= $${params.push(q.from)}`);
    if (q.to) where.push(`o.created_at <= $${params.push(q.to)}`);
    const w = `WHERE ${where.join(' AND ')}`;

    return conn.query(
      `SELECT COALESCE(u.full_name, 'Unassigned') AS rep,
              count(*)::int AS total_deals,
              count(*) FILTER (WHERE o.status = 'won')::int AS won,
              count(*) FILTER (WHERE o.status = 'lost')::int AS lost,
              COALESCE(sum(o.expected_revenue) FILTER (WHERE o.status = 'won'), 0)::float AS won_revenue,
              COALESCE(avg(EXTRACT(EPOCH FROM (o.closed_at - o.created_at)) / 86400) FILTER (WHERE o.status = 'won'), 0)::float AS avg_cycle_days,
              (SELECT count(*)::int FROM crm_activities a WHERE a.assigned_to = o.owner_id AND a.done_at IS NOT NULL AND a.is_active) AS activities_done
         FROM crm_opportunities o LEFT JOIN users u ON u.id = o.owner_id ${w}
        GROUP BY u.full_name, o.owner_id ORDER BY won_revenue DESC`, params);
  }

  /** Sales velocity = (won deals × avg deal size × win rate) / avg cycle days. */
  async salesVelocity(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const f = companyFilter(scope, 'o', 1);
    if (f) params.push(f.param);
    const [row] = await conn.query(
      `SELECT count(*) FILTER (WHERE o.status = 'open')::int AS open_deals,
              COALESCE(avg(o.expected_revenue) FILTER (WHERE o.status = 'won'), 0)::float AS avg_deal_size,
              CASE WHEN count(*) FILTER (WHERE o.status IN ('won', 'lost')) > 0
                   THEN (count(*) FILTER (WHERE o.status = 'won')::float / count(*) FILTER (WHERE o.status IN ('won', 'lost'))::float * 100)
                   ELSE 0 END AS win_rate,
              COALESCE(avg(EXTRACT(EPOCH FROM (o.closed_at - o.created_at)) / 86400) FILTER (WHERE o.status = 'won'), 1)::float AS avg_cycle_days
         FROM crm_opportunities o WHERE o.is_active ${f ? `AND ${f.sql}` : ''}`, params);
    const velocity = row && row.avg_cycle_days > 0
      ? Math.round(((row.open_deals * row.avg_deal_size * (row.win_rate / 100)) / row.avg_cycle_days) * 100) / 100
      : 0;
    return { ...row, velocity };
  }

  /**
   * One query's parameters: the user's companies (on the alias given) and the date range, numbered
   * for that query alone (a shared list would leave unused or misnumbered parameters).
   */
  private scoped(scope: Parameters<typeof companyFilter>[0], alias: string, q: { from?: string; to?: string }, dateCol?: string) {
    const params: unknown[] = [];
    const parts: string[] = [];
    const f = companyFilter(scope, alias, 1);
    if (f) { params.push(f.param); parts.push(f.sql); }
    if (dateCol && q.from) parts.push(`${dateCol} >= $${params.push(q.from)}`);
    if (dateCol && q.to) parts.push(`${dateCol} <= $${params.push(q.to)}`);
    return { params, sql: parts.length ? ` AND ${parts.join(' AND ')}` : '' };
  }

  /** Customer analysis: by segment, region, revenue and activity (1.9). Orders of the user's companies only. */
  async customerAnalysis(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    // Confirmed orders of the user's companies in the period, per customer.
    const orders = (p: { params: unknown[]; sql: string }) =>
      `(SELECT o.customer_id, count(*)::int AS orders, COALESCE(sum(o.amount_total), 0)::float AS revenue, max(o.order_date) AS last_order
          FROM sales_orders o WHERE o.state IN ('sale', 'done')${p.sql} GROUP BY o.customer_id)`;
    const o1 = this.scoped(scope, 'o', q, 'o.order_date');
    const bySegment = await conn.query(
      `SELECT COALESCE(cc.name, 'Unclassified') AS segment,
              count(DISTINCT c.id)::int AS customers,
              COALESCE(sum(x.revenue), 0)::float AS revenue,
              COALESCE(sum(x.orders), 0)::int AS orders
         FROM contacts c JOIN ${orders(o1)} x ON x.customer_id = c.id
         LEFT JOIN contact_categories cc ON cc.id = c.category_id
        WHERE c.is_active
        GROUP BY cc.name ORDER BY revenue DESC`, o1.params);

    const o2 = this.scoped(scope, 'o', q, 'o.order_date');
    const topCustomers = await conn.query(
      `SELECT c.id, c.name, cc.name AS segment, x.orders AS order_count, x.revenue, x.last_order,
              (SELECT count(*)::int FROM crm_activities a WHERE a.related_type = 'contact' AND a.related_id = c.id AND a.is_active) AS activities
         FROM contacts c JOIN ${orders(o2)} x ON x.customer_id = c.id
         LEFT JOIN contact_categories cc ON cc.id = c.category_id
        WHERE c.is_active
        ORDER BY x.revenue DESC LIMIT 20`, o2.params);

    const o3 = this.scoped(scope, 'o', q, 'o.order_date');
    const byRegion = await conn.query(
      `SELECT COALESCE(c.region, 'Unknown') AS region, count(DISTINCT c.id)::int AS customers, COALESCE(sum(x.revenue), 0)::float AS revenue
         FROM contacts c JOIN ${orders(o3)} x ON x.customer_id = c.id
        WHERE c.is_active
        GROUP BY c.region ORDER BY revenue DESC`, o3.params);

    return { by_segment: bySegment, top_customers: topCustomers, by_region: byRegion };
  }

  /** Sales team performance dashboard (1.10). */
  async teamPerformance(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = ['t.is_active'];
    const f = companyFilter(scope, 't', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;

    const teams = await conn.query(
      `SELECT t.id, t.name,
              (SELECT count(*)::int FROM crm_team_members m WHERE m.team_id = t.id) AS member_count,
              (SELECT count(*)::int FROM crm_opportunities o
                WHERE o.is_active AND o.team_id = t.id AND o.status = 'won'
                ${q.from ? `AND o.closed_at >= $${params.push(q.from)}` : ''}
                ${q.to ? `AND o.closed_at <= $${params.push(q.to)}` : ''}
              ) AS deals_won,
              (SELECT COALESCE(sum(o.expected_revenue), 0)::float FROM crm_opportunities o
                WHERE o.is_active AND o.team_id = t.id AND o.status = 'won'
                ${q.from ? `AND o.closed_at >= $${params.push(q.from)}` : ''}
                ${q.to ? `AND o.closed_at <= $${params.push(q.to)}` : ''}
              ) AS won_revenue,
              (SELECT count(*)::int FROM crm_opportunities o
                WHERE o.is_active AND o.team_id = t.id AND o.status = 'open'
              ) AS open_deals,
              (SELECT COALESCE(sum(o.expected_revenue), 0)::float FROM crm_opportunities o
                WHERE o.is_active AND o.team_id = t.id AND o.status = 'open'
              ) AS pipeline_value,
              (SELECT count(*)::int FROM crm_activities a
                JOIN crm_team_members m ON m.user_id = a.assigned_to AND m.team_id = t.id
                WHERE a.is_active AND a.done_at IS NOT NULL
                ${q.from ? `AND a.done_at >= $${params.push(q.from)}` : ''}
                ${q.to ? `AND a.done_at <= $${params.push(q.to)}` : ''}
              ) AS activities_done
         FROM crm_teams t ${w} ORDER BY won_revenue DESC`, params);

    return { teams };
  }

  /** Customer activity dashboard: recent interactions and engagement metrics (1.10). */
  async customerActivity(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    const p1 = this.scoped(scope, 'a', q, 'a.created_at');
    const byType = await conn.query(
      `SELECT a.activity_type AS type, count(*)::int AS total,
              count(*) FILTER (WHERE a.done_at IS NOT NULL)::int AS completed
         FROM crm_activities a WHERE a.is_active${p1.sql}
        GROUP BY a.activity_type ORDER BY total DESC`, p1.params);

    const p2 = this.scoped(scope, 'a', q, 'a.created_at');
    const byMonth = await conn.query(
      `SELECT to_char(a.created_at, 'YYYY-MM') AS month, count(*)::int AS total,
              count(*) FILTER (WHERE a.done_at IS NOT NULL)::int AS completed
         FROM crm_activities a WHERE a.is_active${p2.sql}
        GROUP BY 1 ORDER BY 1`, p2.params);

    const p3 = this.scoped(scope, 'a', {});
    const [overdue] = await conn.query(
      `SELECT count(*)::int AS total FROM crm_activities a
        WHERE a.is_active AND a.done_at IS NULL AND a.due_at < now()${p3.sql}`, p3.params);

    const p4 = this.scoped(scope, 'a', q, 'a.created_at');
    const topReps = await conn.query(
      `SELECT COALESCE(u.full_name, 'Unassigned') AS rep,
              count(*)::int AS total_activities,
              count(*) FILTER (WHERE a.done_at IS NOT NULL)::int AS completed
         FROM crm_activities a LEFT JOIN users u ON u.id = a.assigned_to
        WHERE a.is_active${p4.sql}
        GROUP BY u.full_name ORDER BY completed DESC LIMIT 10`, p4.params);

    return { by_type: byType, by_month: byMonth, overdue_count: overdue?.total ?? 0, top_reps: topReps };
  }

  /** Full-funnel conversion: lead → opportunity → won. */
  async funnelReport(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const lf = companyFilter(scope, 'l', 1);
    if (lf) params.push(lf.param);
    const dateFilter = (alias: string, col: string) => {
      const parts: string[] = [];
      if (q.from) parts.push(`${alias}.${col} >= $${params.push(q.from)}`);
      if (q.to) parts.push(`${alias}.${col} <= $${params.push(q.to)}`);
      return parts.length ? ` AND ${parts.join(' AND ')}` : '';
    };

    const [leads] = await conn.query(
      `SELECT count(*)::int AS total FROM crm_leads l WHERE l.is_active ${lf ? `AND ${lf.sql}` : ''}${dateFilter('l', 'created_at')}`, params);

    const oParams: unknown[] = [];
    const of = companyFilter(scope, 'o', 1);
    if (of) oParams.push(of.param);
    const [opps] = await conn.query(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE o.status = 'won')::int AS won,
              COALESCE(sum(o.expected_revenue) FILTER (WHERE o.status = 'won'), 0)::float AS won_revenue
         FROM crm_opportunities o WHERE o.is_active ${of ? `AND ${of.sql}` : ''}`, oParams);

    return {
      leads_created: leads?.total ?? 0,
      opportunities_created: opps?.total ?? 0,
      deals_won: opps?.won ?? 0,
      won_revenue: opps?.won_revenue ?? 0,
      lead_to_opp_rate: leads?.total > 0 ? Math.round(((opps?.total ?? 0) / leads.total) * 100) : 0,
      opp_to_won_rate: opps?.total > 0 ? Math.round(((opps?.won ?? 0) / opps.total) * 100) : 0,
    };
  }

  /** Revenue Forecast Matrix: group open deals by probability buckets (Pipeline / Best Case / Committed / Closed). */
  async revenueForecast(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    const { params, sql } = this.scoped(scope, 'o', q, 'o.expected_close_date');

    const rows = await conn.query(
      `SELECT
         CASE
           WHEN COALESCE(o.probability, s.probability) >= 91 THEN 'closed'
           WHEN COALESCE(o.probability, s.probability) >= 61 THEN 'committed'
           WHEN COALESCE(o.probability, s.probability) >= 31 THEN 'best_case'
           ELSE 'pipeline'
         END AS category,
         count(*)::int AS total_deals,
         COALESCE(sum(o.expected_revenue), 0)::float AS total_revenue
       FROM crm_opportunities o
       JOIN crm_stages s ON s.id = o.stage_id
       WHERE o.is_active AND o.status = 'open'${sql}
       GROUP BY 1`,
      params,
    );

    type Bucket = { total_deals: number; total_revenue: number };
    const buckets: { pipeline: Bucket; best_case: Bucket; committed: Bucket; closed: Bucket } = {
      pipeline: { total_deals: 0, total_revenue: 0 },
      best_case: { total_deals: 0, total_revenue: 0 },
      committed: { total_deals: 0, total_revenue: 0 },
      closed: { total_deals: 0, total_revenue: 0 },
    };
    for (const r of rows) {
      const key = String(r.category) as keyof typeof buckets;
      if (buckets[key]) { buckets[key].total_deals = r.total_deals; buckets[key].total_revenue = r.total_revenue; }
    }

    const p2 = this.scoped(scope, 'o', {});
    const [accuracy] = await conn.query(
      `SELECT
         COALESCE(sum(o.expected_revenue) FILTER (WHERE o.status = 'won'), 0)::float AS won_revenue,
         COALESCE(sum(o.expected_revenue) FILTER (WHERE o.status IN ('won', 'open')), 0)::float AS forecasted_revenue
       FROM crm_opportunities o
       WHERE o.is_active AND o.created_at >= (now() - interval '1 year')${p2.sql}`,
      p2.params,
    );
    // Won share of the last year's deals (won / won + still open). Not yet forecast accuracy:
    // that needs snapshots of past forecasts to compare with what closed.
    const historical_accuracy = accuracy?.forecasted_revenue > 0
      ? Math.round((accuracy.won_revenue / accuracy.forecasted_revenue) * 100) : 0;

    return { ...buckets, historical_accuracy, historical_accuracy_basis: 'won_share_last_year' };
  }

  /** Rotting Deals: open opportunities stuck in a stage longer than the threshold. */
  async rottingDeals(ctx: CatalogContext, q: { days_threshold?: number }) {
    const { conn, scope } = await this.open(ctx);
    const threshold = Math.max(q.days_threshold ?? 14, 1);

    const params: unknown[] = [threshold];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f?.param) params.push(f.param);

    return conn.query(
      `SELECT o.id, o.code, o.name, s.name AS stage_name, u.full_name AS owner_name,
              o.expected_revenue::float, o.currency,
              EXTRACT(EPOCH FROM (now() - o.stage_changed_at))::int / 86400 AS days_in_stage,
              (SELECT max(a.created_at) FROM crm_activities a
                WHERE a.related_type = 'opportunity' AND a.related_id = o.id AND a.is_active) AS last_activity_at
         FROM crm_opportunities o
         JOIN crm_stages s ON s.id = o.stage_id
         LEFT JOIN users u ON u.id = o.owner_id
        WHERE o.is_active AND o.status = 'open'
          AND o.stage_changed_at < now() - make_interval(days => $1)
          ${f?.sql ? `AND ${f.sql}` : ''}
        ORDER BY days_in_stage DESC
        LIMIT 100`,
      params,
    );
  }

  /** Customer Cohort Analysis: retention by acquisition period. */
  async cohortReport(ctx: CatalogContext, q: { from?: string; to?: string; granularity?: 'month' | 'quarter' }) {
    const { conn, scope } = await this.open(ctx);
    const gran = q.granularity === 'quarter' ? 'quarter' : 'month';
    const trunc = `date_trunc('${gran}', `;

    const cParams: unknown[] = [];
    const cParts: string[] = ['c.is_active', 'c.is_customer'];
    const cf = companyFilter(scope, 'c', cParams.length + 1);
    if (cf) { cParams.push(cf.param); cParts.push(cf.sql); }
    if (q.from) cParts.push(`c.created_at >= $${cParams.push(q.from)}`);
    if (q.to) cParts.push(`c.created_at <= $${cParams.push(q.to)}`);
    const cWhere = cParts.join(' AND ');

    const oParams = [...cParams];
    const of = companyFilter(scope, 'o', oParams.length + 1);
    if (of) oParams.push(of.param);

    // Cohort size is the whole cohort; each period row counts the cohort's customers who ordered then.
    const rows = await conn.query(
      `WITH cohorts AS (
         SELECT c.id, ${trunc}c.created_at) AS cohort_period
           FROM contacts c WHERE ${cWhere}
       ), sizes AS (
         SELECT cohort_period, count(*)::int AS cohort_size FROM cohorts GROUP BY cohort_period
       )
       SELECT to_char(co.cohort_period, 'YYYY-MM') AS cohort,
              sz.cohort_size,
              to_char(${trunc}o.order_date), 'YYYY-MM') AS order_period,
              count(DISTINCT co.id)::int AS active_customers,
              COALESCE(sum(o.amount_total), 0)::float AS period_revenue
         FROM cohorts co
         JOIN sizes sz ON sz.cohort_period = co.cohort_period
         JOIN sales_orders o ON o.customer_id = co.id AND o.state IN ('sale', 'done')
              ${of?.sql ? `AND ${of.sql}` : ''}
        GROUP BY co.cohort_period, sz.cohort_size, ${trunc}o.order_date)
       UNION ALL
       SELECT to_char(sz.cohort_period, 'YYYY-MM'), sz.cohort_size, NULL, 0, 0
         FROM sizes sz
        ORDER BY 1, 3 NULLS FIRST`,
      oParams,
    );

    return { granularity: gran, cohorts: rows };
  }
}
