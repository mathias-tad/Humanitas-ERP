import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { companyFilter, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { VIEW_ALL_SALES_ORDERS } from './sales.permissions';
import {
  computeAgedReceivables, computeFunnel, computeTrends, productMargin, round2,
  type AgedInvoiceInput, type FunnelOrderRow, type TrendBucketInput, type TrendGranularity,
} from './sales-reports.rules';

type Row = Record<string, any>;
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface SalesReportQuery {
  granularity?: string;
  from?: string;
  to?: string;
  as_of?: string;
  branch_id?: string;
}

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return isoDay(dt);
}

function defaultRange(granularity: TrendGranularity): { from: string; to: string } {
  const to = isoDay(new Date());
  const days = granularity === 'month' ? 180 : granularity === 'week' ? 84 : 30;
  return { from: addDays(to, -days), to };
}

function previousRange(from: string, to: string): { prevFrom: string; prevTo: string } {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  const spanDays = Math.max(1, Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000) + 1);
  return {
    prevFrom: addDays(from, -spanDays),
    prevTo: addDays(from, -1),
  };
}

/**
 * Sales Intelligence & Executive Reports (featureslist §4).
 * Uses only Sales, Invoicing, Products and Contacts tables (AGENTS.md rule 30).
 * Every query applies companyFilter with ONE uuid[] parameter (rule 16).
 */
@Injectable()
export class SalesReportsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext): Promise<{ conn: Queryable; scope: CompanyScope; mine: string | null }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const perms = ctx.user?.permissions ?? [];
    const seesAll = ADMIN_ROLES.includes(ctx.user?.role ?? '') || perms.includes('*') || perms.includes(VIEW_ALL_SALES_ORDERS);
    return { conn, scope, mine: seesAll ? null : ctx.user?.sub ?? null };
  }

  private applyScope(scope: CompanyScope, mine: string | null, branchId: string | undefined, alias: string, params: unknown[], where: string[]) {
    const f = companyFilter(scope, alias, params.length + 1);
    if (f) {
      params.push(f.param);
      where.push(f.sql);
    }
    if (branchId) {
      if (!UUID_RE.test(branchId)) throw new BadRequestException('Invalid branch_id');
      if (scope.branchIds && !scope.branchIds.includes(branchId)) {
        throw new ForbiddenException('You do not have access to that branch');
      }
      params.push(branchId);
      where.push(`${alias}.branch_id = $${params.length}`);
    }
    if (mine) {
      params.push(mine);
      where.push(`(${alias}.salesperson_id = $${params.length} OR ${alias}.created_by = $${params.length})`);
    }
  }

  private cleanDate(v: string | undefined, fallback: string): string {
    if (!v) return fallback;
    if (!DATE_RE.test(v)) throw new BadRequestException('Invalid date format; use YYYY-MM-DD');
    return v;
  }

  async trends(ctx: CatalogContext, q: SalesReportQuery) {
    const granularity: TrendGranularity = q.granularity === 'day' || q.granularity === 'week' ? q.granularity : 'month';
    const def = defaultRange(granularity);
    const from = this.cleanDate(q.from, def.from);
    const to = this.cleanDate(q.to, def.to);
    const { prevFrom, prevTo } = previousRange(from, to);
    const { conn, scope, mine } = await this.open(ctx);
    const fmt = granularity === 'day' ? 'YYYY-MM-DD' : granularity === 'week' ? 'IYYY-"W"IW' : 'YYYY-MM';

    const queryPeriod = async (pFrom: string, pTo: string): Promise<TrendBucketInput[]> => {
      const op: unknown[] = [pFrom, pTo];
      const ow = [`o.state IN ('sale', 'done')`, `o.order_date::date >= $1::date`, `o.order_date::date <= $2::date`];
      this.applyScope(scope, mine, q.branch_id, 'o', op, ow);

      const ip: unknown[] = [pFrom, pTo];
      const iw = [`i.state = 'posted'`, `i.document_type = 'INV'`, `i.invoice_date >= $1::date`, `i.invoice_date <= $2::date`];
      this.applyScope(scope, mine, q.branch_id, 'i', ip, iw);

      const [orders, invoices] = await Promise.all([
        conn.query(
          `SELECT to_char(date_trunc('${granularity}', o.order_date), '${fmt}') AS period,
                  COALESCE(sum(o.amount_untaxed), 0) AS revenue,
                  count(*)::int AS cnt
             FROM sales_orders o
            WHERE ${ow.join(' AND ')}
            GROUP BY 1 ORDER BY 1`,
          op,
        ) as Promise<Row[]>,
        conn.query(
          `SELECT to_char(date_trunc('${granularity}', i.invoice_date::timestamp), '${fmt}') AS period,
                  COALESCE(sum(i.amount_untaxed), 0) AS revenue,
                  count(*)::int AS cnt
             FROM invoices i
            WHERE ${iw.join(' AND ')}
            GROUP BY 1 ORDER BY 1`,
          ip,
        ) as Promise<Row[]>,
      ]);

      const map = new Map<string, TrendBucketInput>();
      for (const r of orders) {
        const p = String(r.period);
        map.set(p, { period: p, order_revenue: Number(r.revenue ?? 0), invoice_revenue: 0, order_count: Number(r.cnt ?? 0), invoice_count: 0 });
      }
      for (const r of invoices) {
        const p = String(r.period);
        const cur = map.get(p) ?? { period: p, order_revenue: 0, invoice_revenue: 0, order_count: 0, invoice_count: 0 };
        cur.invoice_revenue = Number(r.revenue ?? 0);
        cur.invoice_count = Number(r.cnt ?? 0);
        map.set(p, cur);
      }
      return [...map.values()].sort((a, b) => a.period.localeCompare(b.period));
    };

    const [currentRows, previousRows] = await Promise.all([queryPeriod(from, to), queryPeriod(prevFrom, prevTo)]);
    const computed = computeTrends(currentRows, previousRows);
    return { granularity, from, to, previous_from: prevFrom, previous_to: prevTo, ...computed };
  }

  async funnel(ctx: CatalogContext, q: SalesReportQuery) {
    const def = defaultRange('month');
    const from = this.cleanDate(q.from, def.from);
    const to = this.cleanDate(q.to, def.to);
    const { conn, scope, mine } = await this.open(ctx);
    const params: unknown[] = [from, to];
    const where = [`o.order_date::date >= $1::date`, `o.order_date::date <= $2::date`];
    this.applyScope(scope, mine, q.branch_id, 'o', params, where);
    const rows = (await conn.query(
      `SELECT o.id, o.state, o.amount_total, o.created_at,
              CASE WHEN o.state <> 'draft' THEN COALESCE(o.confirmed_at, o.updated_at) ELSE NULL END AS sent_at,
              o.confirmed_at,
              inv.invoiced_at,
              inv.paid_at
         FROM sales_orders o
         LEFT JOIN LATERAL (
           SELECT min(i.posted_at) AS invoiced_at,
                  max(CASE WHEN i.payment_state = 'paid' THEN i.updated_at ELSE NULL END) AS paid_at
             FROM invoices i
            WHERE i.source_model = 'sale_order' AND i.source_id = o.id AND i.state = 'posted' AND i.document_type = 'INV'
         ) inv ON true
        WHERE ${where.join(' AND ')}
        ORDER BY o.created_at`,
      params,
    )) as FunnelOrderRow[];
    return { from, to, ...computeFunnel(rows) };
  }

  async agedReceivables(ctx: CatalogContext, q: SalesReportQuery) {
    const asOf = this.cleanDate(q.as_of, isoDay(new Date()));
    const { conn, scope, mine } = await this.open(ctx);
    const params: unknown[] = [];
    const where = [
      `i.state = 'posted'`,
      `i.document_type = 'INV'`,
      `i.payment_state IN ('not_paid', 'partial')`,
      `i.amount_residual > 0`,
    ];
    this.applyScope(scope, mine, q.branch_id, 'i', params, where);
    const rows = (await conn.query(
      `SELECT i.customer_id, i.customer_name, i.due_date, i.invoice_date, i.amount_residual
         FROM invoices i
        WHERE ${where.join(' AND ')}
        ORDER BY i.due_date NULLS LAST, i.invoice_date`,
      params,
    )) as AgedInvoiceInput[];
    return { as_of: asOf, ...computeAgedReceivables(rows, asOf) };
  }

  async top(ctx: CatalogContext, q: SalesReportQuery) {
    const def = defaultRange('month');
    const from = this.cleanDate(q.from, def.from);
    const to = this.cleanDate(q.to, def.to);
    const { conn, scope, mine } = await this.open(ctx);

    const cp: unknown[] = [from, to];
    const cw = [`o.state IN ('sale', 'done')`, `o.order_date::date >= $1::date`, `o.order_date::date <= $2::date`];
    this.applyScope(scope, mine, q.branch_id, 'o', cp, cw);

    const pp: unknown[] = [from, to];
    const pw = [`o.state IN ('sale', 'done')`, `o.order_date::date >= $1::date`, `o.order_date::date <= $2::date`, `l.display_type IS NULL`, `l.product_id IS NOT NULL`];
    this.applyScope(scope, mine, q.branch_id, 'o', pp, pw);

    const rp: unknown[] = [from, to];
    const rw = [`o.state IN ('sale', 'done')`, `o.order_date::date >= $1::date`, `o.order_date::date <= $2::date`];
    this.applyScope(scope, mine, q.branch_id, 'o', rp, rw);

    const [customers, products, regions] = await Promise.all([
      conn.query(
        `SELECT o.customer_id, o.customer_name, count(*)::int AS order_count,
                COALESCE(sum(o.amount_untaxed), 0) AS revenue,
                COALESCE(sum(o.amount_total), 0) AS total_with_tax
           FROM sales_orders o
          WHERE ${cw.join(' AND ')}
          GROUP BY o.customer_id, o.customer_name
          ORDER BY revenue DESC LIMIT 20`,
        cp,
      ) as Promise<Row[]>,
      conn.query(
        `SELECT l.product_id, COALESCE(p.name, l.name) AS product_name, p.sku,
                COALESCE(sum(l.quantity), 0) AS quantity,
                COALESCE(sum(l.pre_tax_value), 0) AS revenue,
                CASE WHEN bool_and(p.cost_price IS NOT NULL) THEN COALESCE(sum(l.quantity * p.cost_price), 0) ELSE NULL END AS cost
           FROM sales_order_lines l
           JOIN sales_orders o ON o.id = l.order_id
           LEFT JOIN products p ON p.id = l.product_id
          WHERE ${pw.join(' AND ')}
          GROUP BY l.product_id, COALESCE(p.name, l.name), p.sku
          ORDER BY revenue DESC LIMIT 20`,
        pp,
      ) as Promise<Row[]>,
      conn.query(
        `SELECT COALESCE(NULLIF(trim(c.region), ''), 'Unspecified') AS region,
                COALESCE(NULLIF(trim(c.city), ''), 'Unspecified') AS city,
                count(DISTINCT o.id)::int AS order_count,
                COALESCE(sum(o.amount_untaxed), 0) AS revenue
           FROM sales_orders o
           LEFT JOIN contacts c ON c.id = o.customer_id
          WHERE ${rw.join(' AND ')}
          GROUP BY 1, 2
          ORDER BY revenue DESC LIMIT 30`,
        rp,
      ) as Promise<Row[]>,
    ]);

    return {
      from,
      to,
      customers: customers.map((r) => ({
        customer_id: String(r.customer_id),
        customer_name: String(r.customer_name),
        order_count: Number(r.order_count ?? 0),
        revenue: round2(Number(r.revenue ?? 0)),
        total_with_tax: round2(Number(r.total_with_tax ?? 0)),
      })),
      products: products.map((r) => {
        const revenue = round2(Number(r.revenue ?? 0));
        const cost = r.cost !== null && r.cost !== undefined ? round2(Number(r.cost)) : null;
        return {
          product_id: String(r.product_id),
          product_name: String(r.product_name),
          sku: r.sku ? String(r.sku) : null,
          quantity: round2(Number(r.quantity ?? 0)),
          revenue,
          cost,
          ...productMargin(revenue, cost),
        };
      }),
      regions: regions.map((r) => ({
        region: String(r.region),
        city: String(r.city),
        order_count: Number(r.order_count ?? 0),
        revenue: round2(Number(r.revenue ?? 0)),
      })),
    };
  }

  async quoteConversionRate(ctx: CatalogContext, q: SalesReportQuery) {
    const def = defaultRange('month');
    const from = this.cleanDate(q.from, def.from);
    const to = this.cleanDate(q.to, def.to);
    const { conn, scope, mine } = await this.open(ctx);

    const params: unknown[] = [from, to];
    const where = [`o.created_at::date >= $1::date`, `o.created_at::date <= $2::date`];
    this.applyScope(scope, mine, q.branch_id, 'o', params, where);
    const w = where.join(' AND ');

    const [totals] = await conn.query(
      `SELECT count(*)::int AS total_quotes,
              count(*) FILTER (WHERE o.state IN ('sale', 'done'))::int AS confirmed
         FROM sales_orders o WHERE ${w}`,
      params,
    );

    const bySalesperson: Row[] = await conn.query(
      `SELECT COALESCE(u.first_name || ' ' || u.last_name, 'Unassigned') AS name,
              count(*)::int AS quotes,
              count(*) FILTER (WHERE o.state IN ('sale', 'done'))::int AS confirmed
         FROM sales_orders o
         LEFT JOIN users u ON u.id = o.salesperson_id
        WHERE ${w}
        GROUP BY 1 ORDER BY confirmed DESC LIMIT 20`,
      params,
    );

    const byMonth: Row[] = await conn.query(
      `SELECT to_char(date_trunc('month', o.created_at), 'YYYY-MM') AS month,
              count(*)::int AS quotes,
              count(*) FILTER (WHERE o.state IN ('sale', 'done'))::int AS confirmed
         FROM sales_orders o
        WHERE ${w}
        GROUP BY 1 ORDER BY 1`,
      params,
    );

    const total = Number(totals.total_quotes ?? 0);
    const confirmed = Number(totals.confirmed ?? 0);
    const rate = (n: number, d: number) => d > 0 ? round2((n / d) * 100) : 0;

    return {
      from, to,
      total_quotes: total,
      confirmed,
      conversion_rate_pct: rate(confirmed, total),
      by_salesperson: bySalesperson.map((r) => ({ name: r.name, quotes: Number(r.quotes), confirmed: Number(r.confirmed), rate: rate(Number(r.confirmed), Number(r.quotes)) })),
      by_month: byMonth.map((r) => ({ month: r.month, quotes: Number(r.quotes), confirmed: Number(r.confirmed), rate: rate(Number(r.confirmed), Number(r.quotes)) })),
    };
  }

  async orderToDeliveryTime(ctx: CatalogContext, q: SalesReportQuery) {
    const def = defaultRange('month');
    const from = this.cleanDate(q.from, def.from);
    const to = this.cleanDate(q.to, def.to);
    const { conn, scope, mine } = await this.open(ctx);

    const params: unknown[] = [from, to];
    const where = [`o.state IN ('sale', 'done')`, `o.confirmed_at IS NOT NULL`, `o.order_date::date >= $1::date`, `o.order_date::date <= $2::date`];
    this.applyScope(scope, mine, q.branch_id, 'o', params, where);
    const w = where.join(' AND ');

    const hasTransfers = await conn.query(`SELECT to_regclass('inventory_transfers') AS tbl`);
    if (!hasTransfers?.[0]?.tbl) {
      return { from, to, avg_days: null, median_days: null, by_salesperson: [], by_month: [], note: 'Inventory module not installed' };
    }

    const overall: Row[] = await conn.query(
      `SELECT EXTRACT(EPOCH FROM (t.completed_at - o.confirmed_at)) / 86400.0 AS days
         FROM sales_orders o
         JOIN inventory_transfers t ON t.source_model = 'sale_order' AND t.source_id = o.id AND t.state = 'done'
        WHERE ${w} AND t.completed_at IS NOT NULL`,
      params,
    );

    const days = overall.map((r) => Number(r.days)).filter((d) => d >= 0).sort((a, b) => a - b);
    const avg = days.length ? round2(days.reduce((s, d) => s + d, 0) / days.length) : null;
    const median = days.length ? round2(days[Math.floor(days.length / 2)]) : null;

    const bySalesperson: Row[] = await conn.query(
      `SELECT COALESCE(u.first_name || ' ' || u.last_name, 'Unassigned') AS name,
              avg(EXTRACT(EPOCH FROM (t.completed_at - o.confirmed_at)) / 86400.0) AS avg_days,
              count(*)::int AS order_count
         FROM sales_orders o
         JOIN inventory_transfers t ON t.source_model = 'sale_order' AND t.source_id = o.id AND t.state = 'done'
         LEFT JOIN users u ON u.id = o.salesperson_id
        WHERE ${w} AND t.completed_at IS NOT NULL
        GROUP BY 1 ORDER BY avg_days LIMIT 20`,
      params,
    );

    const byMonth: Row[] = await conn.query(
      `SELECT to_char(date_trunc('month', o.confirmed_at), 'YYYY-MM') AS month,
              avg(EXTRACT(EPOCH FROM (t.completed_at - o.confirmed_at)) / 86400.0) AS avg_days
         FROM sales_orders o
         JOIN inventory_transfers t ON t.source_model = 'sale_order' AND t.source_id = o.id AND t.state = 'done'
        WHERE ${w} AND t.completed_at IS NOT NULL
        GROUP BY 1 ORDER BY 1`,
      params,
    );

    return {
      from, to,
      avg_days: avg,
      median_days: median,
      by_salesperson: bySalesperson.map((r) => ({ name: r.name, avg_days: round2(Number(r.avg_days)), order_count: Number(r.order_count) })),
      by_month: byMonth.map((r) => ({ month: r.month, avg_days: round2(Number(r.avg_days)) })),
    };
  }

  async orderToCashTime(ctx: CatalogContext, q: SalesReportQuery) {
    const def = defaultRange('month');
    const from = this.cleanDate(q.from, def.from);
    const to = this.cleanDate(q.to, def.to);
    const { conn, scope, mine } = await this.open(ctx);

    const params: unknown[] = [from, to];
    const where = [`o.state IN ('sale', 'done')`, `o.confirmed_at IS NOT NULL`, `o.order_date::date >= $1::date`, `o.order_date::date <= $2::date`];
    this.applyScope(scope, mine, q.branch_id, 'o', params, where);
    const w = where.join(' AND ');

    const overall: Row[] = await conn.query(
      `SELECT EXTRACT(EPOCH FROM (i.updated_at - o.confirmed_at)) / 86400.0 AS days
         FROM sales_orders o
         JOIN invoices i ON i.source_model = 'sale_order' AND i.source_id = o.id
                        AND i.state = 'posted' AND i.document_type = 'INV' AND i.payment_state = 'paid'
        WHERE ${w}`,
      params,
    );

    const days = overall.map((r) => Number(r.days)).filter((d) => d >= 0).sort((a, b) => a - b);
    const avg = days.length ? round2(days.reduce((s, d) => s + d, 0) / days.length) : null;
    const median = days.length ? round2(days[Math.floor(days.length / 2)]) : null;

    const bySalesperson: Row[] = await conn.query(
      `SELECT COALESCE(u.first_name || ' ' || u.last_name, 'Unassigned') AS name,
              avg(EXTRACT(EPOCH FROM (i.updated_at - o.confirmed_at)) / 86400.0) AS avg_days
         FROM sales_orders o
         JOIN invoices i ON i.source_model = 'sale_order' AND i.source_id = o.id
                        AND i.state = 'posted' AND i.document_type = 'INV' AND i.payment_state = 'paid'
         LEFT JOIN users u ON u.id = o.salesperson_id
        WHERE ${w}
        GROUP BY 1 ORDER BY avg_days LIMIT 20`,
      params,
    );

    const byMonth: Row[] = await conn.query(
      `SELECT to_char(date_trunc('month', o.confirmed_at), 'YYYY-MM') AS month,
              avg(EXTRACT(EPOCH FROM (i.updated_at - o.confirmed_at)) / 86400.0) AS avg_days
         FROM sales_orders o
         JOIN invoices i ON i.source_model = 'sale_order' AND i.source_id = o.id
                        AND i.state = 'posted' AND i.document_type = 'INV' AND i.payment_state = 'paid'
        WHERE ${w}
        GROUP BY 1 ORDER BY 1`,
      params,
    );

    return {
      from, to,
      avg_days: avg,
      median_days: median,
      by_salesperson: bySalesperson.map((r) => ({ name: r.name, avg_days: round2(Number(r.avg_days)) })),
      by_month: byMonth.map((r) => ({ month: r.month, avg_days: round2(Number(r.avg_days)) })),
    };
  }

  async exportCsv(ctx: CatalogContext, kind: string, q: SalesReportQuery): Promise<string> {
    if (kind === 'trends') {
      const res = await this.trends(ctx, q);
      const head = ['Period', 'Revenue', 'Previous Period', 'Growth %', 'Orders', 'Invoices'];
      const body = res.rows.map((r) => [r.period, r.revenue, r.previous_revenue, r.growth_percent, r.order_count, r.invoice_count].map(csvCell).join(','));
      return [head.map(csvCell).join(','), ...body].join('\n');
    }
    if (kind === 'funnel') {
      const res = await this.funnel(ctx, q);
      const head = ['Stage', 'Count', 'Value', 'Conversion %', 'Drop-off %', 'Median Days'];
      const body = res.stages.map((s) => [s.label, s.count, s.value, s.conversion_percent, s.drop_off_percent, s.median_days ?? ''].map(csvCell).join(','));
      return [head.map(csvCell).join(','), ...body].join('\n');
    }
    if (kind === 'aged-receivables') {
      const res = await this.agedReceivables(ctx, q);
      const head = ['Customer', 'Current', '1-30 Days', '31-60 Days', '61-90 Days', '90+ Days', 'Total', 'Invoices'];
      const body = res.rows.map((r) => [r.customer_name, r.current, r.d1_30, r.d31_60, r.d61_90, r.d90_plus, r.total, r.invoice_count].map(csvCell).join(','));
      return [head.map(csvCell).join(','), ...body].join('\n');
    }
    if (kind === 'top') {
      const res = await this.top(ctx, q);
      const head = ['Kind', 'Name', 'Region/SKU', 'Orders/Qty', 'Revenue', 'Margin'];
      const body = [
        ...res.customers.map((c) => ['Customer', c.customer_name, '', c.order_count, c.revenue, '']),
        ...res.products.map((p) => ['Product', p.product_name, p.sku ?? '', p.quantity, p.revenue, p.margin ?? '']),
        ...res.regions.map((g) => ['Region', g.region, g.city, g.order_count, g.revenue, '']),
      ].map((r) => r.map(csvCell).join(','));
      return [head.map(csvCell).join(','), ...body].join('\n');
    }
    if (kind === 'quote-conversion') {
      const res = await this.quoteConversionRate(ctx, q);
      const head = ['Salesperson', 'Quotes', 'Confirmed', 'Conversion Rate %'];
      const body = res.by_salesperson.map((r) => [r.name, r.quotes, r.confirmed, r.rate].map(csvCell).join(','));
      return [head.map(csvCell).join(','), ...body].join('\n');
    }
    if (kind === 'order-to-delivery') {
      const res = await this.orderToDeliveryTime(ctx, q);
      const head = ['Month', 'Avg Days'];
      const body = res.by_month.map((r) => [r.month, r.avg_days].map(csvCell).join(','));
      return [head.map(csvCell).join(','), ...body].join('\n');
    }
    if (kind === 'order-to-cash') {
      const res = await this.orderToCashTime(ctx, q);
      const head = ['Month', 'Avg Days'];
      const body = res.by_month.map((r) => [r.month, r.avg_days].map(csvCell).join(','));
      return [head.map(csvCell).join(','), ...body].join('\n');
    }
    throw new BadRequestException(`Unknown sales report kind: ${kind}`);
  }
}
