import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { csvCell } from '../../common/records/csv';

type Row = Record<string, unknown>;

@Injectable()
export class PurchasingReportsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  async dashboard(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const poWhere: string[] = [];
    const f = companyFilter(scope, 'po', params.length + 1);
    if (f) { params.push(f.param); poWhere.push(f.sql); }
    if (q.from) poWhere.push(`po.order_date >= $${params.push(q.from)}`);
    if (q.to) poWhere.push(`po.order_date <= $${params.push(q.to)}`);

    const poW = poWhere.length ? `AND ${poWhere.join(' AND ')}` : '';

    const [totals] = await conn.query(
      `SELECT
         count(*)::int                                                                                   AS total_orders,
         COALESCE(sum(po.amount_total) FILTER (WHERE po.state NOT IN ('draft','cancel')), 0)::numeric    AS total_value,
         COALESCE(avg(po.amount_total) FILTER (WHERE po.state NOT IN ('draft','cancel')), 0)::numeric    AS avg_order_value,
         count(*) FILTER (WHERE po.state IN ('draft', 'sent'))::int                                      AS pending_orders,
         count(*) FILTER (WHERE po.state = 'purchase' AND po.date_planned IS NOT NULL AND po.date_planned::date < CURRENT_DATE)::int AS overdue_orders,
         count(DISTINCT po.vendor_id) FILTER (WHERE po.state NOT IN ('draft','cancel'))::int             AS active_vendors
       FROM purchase_orders po WHERE 1=1 ${poW}`,
      params,
    );

    const [returnStats] = await conn.query(
      `SELECT count(*)::int AS total_returns
         FROM purchase_returns prt
        WHERE prt.state NOT IN ('draft', 'cancel')`,
      [],
    );
    const totalReturns = Number(returnStats?.total_returns ?? 0);
    const totalOrders = Number(totals?.total_orders ?? 0);
    const returnRate = totalOrders > 0 ? Math.round(totalReturns / totalOrders * 10000) / 100 : 0;

    const ordersSummary = {
      total_orders: Number(totals?.total_orders ?? 0),
      total_value: totals?.total_value ?? 0,
      avg_order_value: totals?.avg_order_value ?? 0,
      total_returns: totalReturns,
      return_rate: returnRate,
      pending_orders: Number(totals?.pending_orders ?? 0),
      overdue_orders: Number(totals?.overdue_orders ?? 0),
    };

    const topVendors = await conn.query(
      `SELECT c.id AS vendor_id, c.name AS vendor_name,
              count(po.id)::int AS order_count,
              COALESCE(sum(po.amount_total), 0)::numeric AS total
         FROM purchase_orders po
         JOIN contacts c ON c.id = po.vendor_id
        WHERE po.state NOT IN ('draft', 'cancel') ${poW}
        GROUP BY c.id, c.name
        ORDER BY total DESC LIMIT 10`,
      params,
    );

    const topProducts = await conn.query(
      `SELECT p.id, p.name, p.sku,
              COALESCE(sum(pol.quantity), 0)::numeric AS total_qty,
              COALESCE(sum(pol.pre_tax_value), 0)::numeric AS total_value
         FROM purchase_order_lines pol
         JOIN purchase_orders po ON po.id = pol.order_id
         LEFT JOIN products p ON p.id = pol.product_id
        WHERE pol.display_type IS NULL AND po.state NOT IN ('draft', 'cancel') ${poW}
        GROUP BY p.id, p.name, p.sku
        ORDER BY total_value DESC LIMIT 10`,
      params,
    );

    const monthlySpend = await conn.query(
      `SELECT to_char(po.order_date, 'YYYY-MM') AS period,
              count(*)::int AS order_count,
              COALESCE(sum(po.amount_total), 0)::numeric AS total
         FROM purchase_orders po
        WHERE po.state NOT IN ('draft', 'cancel') ${poW}
        GROUP BY period ORDER BY period DESC LIMIT 12`,
      params,
    );

    // Requisition stats
    const reqParams: unknown[] = [];
    const reqWhere: string[] = [];
    const rf = companyFilter(scope, 'pr', reqParams.length + 1);
    if (rf) { reqParams.push(rf.param); reqWhere.push(rf.sql); }
    if (q.from) reqWhere.push(`pr.created_at >= $${reqParams.push(q.from)}`);
    if (q.to) reqWhere.push(`pr.created_at <= $${reqParams.push(q.to)}`);
    const reqW = reqWhere.length ? `AND ${reqWhere.join(' AND ')}` : '';

    const [reqTotals] = await conn.query(
      `SELECT
         count(*)::int AS total_requisitions,
         count(*) FILTER (WHERE pr.state = 'to_approve')::int AS pending,
         count(*) FILTER (WHERE pr.state = 'approved')::int AS approved,
         count(*) FILTER (WHERE pr.state = 'rejected')::int AS rejected,
         count(*) FILTER (WHERE pr.state = 'done')::int AS converted
       FROM purchase_requisitions pr WHERE 1=1 ${reqW}`,
      reqParams,
    );

    // Agreement stats
    const agParams: unknown[] = [];
    const agWhere: string[] = [];
    const af = companyFilter(scope, 'pa', agParams.length + 1);
    if (af) { agParams.push(af.param); agWhere.push(af.sql); }
    if (q.from) agWhere.push(`pa.created_at >= $${agParams.push(q.from)}`);
    if (q.to) agWhere.push(`pa.created_at <= $${agParams.push(q.to)}`);
    const agW = agWhere.length ? `AND ${agWhere.join(' AND ')}` : '';

    const [agTotals] = await conn.query(
      `SELECT
         count(*)::int AS total_agreements,
         count(*) FILTER (WHERE pa.agreement_type = 'blanket')::int AS blanket_orders,
         count(*) FILTER (WHERE pa.agreement_type = 'tender')::int AS tenders,
         count(*) FILTER (WHERE pa.state = 'confirmed')::int AS active_agreements
       FROM purchase_agreements pa WHERE 1=1 ${agW}`,
      agParams,
    );

    // Return stats
    const retParams: unknown[] = [];
    const retWhere: string[] = [];
    const rtf = companyFilter(scope, 'prt', retParams.length + 1);
    if (rtf) { retParams.push(rtf.param); retWhere.push(rtf.sql); }
    if (q.from) retWhere.push(`prt.created_at >= $${retParams.push(q.from)}`);
    if (q.to) retWhere.push(`prt.created_at <= $${retParams.push(q.to)}`);
    const retW = retWhere.length ? `AND ${retWhere.join(' AND ')}` : '';

    const [retTotals] = await conn.query(
      `SELECT
         count(*)::int AS total_returns,
         count(*) FILTER (WHERE prt.state NOT IN ('draft','cancel'))::int AS processed_returns
       FROM purchase_returns prt WHERE 1=1 ${retW}`,
      retParams,
    );

    return {
      orders: ordersSummary,
      requisitions: reqTotals ?? {},
      agreements: agTotals ?? {},
      returns: retTotals ?? {},
      top_vendors: topVendors,
      top_products: topProducts,
      monthly_spend: monthlySpend,
    };
  }

  async outstandingPOs(ctx: CatalogContext, q: { from?: string; to?: string; vendor_id?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vendor_id ?? null, q.from ?? null, q.to ?? null];
    const where = [
      "o.state = 'purchase'",
      '($1::uuid IS NULL OR o.vendor_id = $1)',
      '($2::date IS NULL OR o.order_date::date >= $2)',
      '($3::date IS NULL OR o.order_date::date <= $3)',
    ];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM purchase_orders o ${w}`, params);
    const data = await conn.query(
      `SELECT o.id, o.name, o.vendor_id, c.name AS vendor_name, o.amount_total, o.currency,
              o.order_date, o.date_planned,
              CASE WHEN o.date_planned::date < CURRENT_DATE THEN (CURRENT_DATE - o.date_planned::date) ELSE 0 END AS days_overdue
         FROM purchase_orders o
         LEFT JOIN contacts c ON c.id = o.vendor_id
         ${w}
        ORDER BY days_overdue DESC, o.order_date
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async vendorSpendAnalysis(ctx: CatalogContext, q: { from?: string; to?: string; vendor_id?: string }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.vendor_id ?? null, q.from ?? null, q.to ?? null];
    const where = [
      "o.state NOT IN ('draft', 'cancel')",
      '($1::uuid IS NULL OR o.vendor_id = $1)',
      '($2::date IS NULL OR o.order_date::date >= $2)',
      '($3::date IS NULL OR o.order_date::date <= $3)',
    ];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const perVendor = await conn.query(
      `SELECT c.id, c.name, count(o.id)::int AS order_count,
              COALESCE(sum(o.amount_total), 0)::numeric AS total_spent,
              COALESCE(avg(o.amount_total), 0)::numeric AS avg_order_value
         FROM purchase_orders o JOIN contacts c ON c.id = o.vendor_id
         ${w} GROUP BY c.id, c.name ORDER BY total_spent DESC LIMIT 50`,
      params,
    );
    const monthly = await conn.query(
      `SELECT to_char(o.order_date, 'YYYY-MM') AS month,
              count(*)::int AS order_count,
              COALESCE(sum(o.amount_total), 0)::numeric AS total_spent
         FROM purchase_orders o ${w}
        GROUP BY month ORDER BY month DESC LIMIT 24`,
      params,
    );
    return { per_vendor: perVendor, monthly };
  }

  async exportReport(ctx: CatalogContext, q: { from?: string; to?: string; report: string }) {
    const { conn, scope } = await this.open(ctx);

    switch (q.report) {
      case 'orders': return this.exportOrders(conn, scope, q);
      case 'vendors': return this.exportVendorSummary(conn, scope, q);
      case 'products': return this.exportProductSummary(conn, scope, q);
      default: return this.exportOrders(conn, scope, q);
    }
  }

  private async exportOrders(conn: Queryable, scope: CompanyScope, q: { from?: string; to?: string }) {
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'po', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.from) where.push(`po.order_date >= $${params.push(q.from)}`);
    if (q.to) where.push(`po.order_date <= $${params.push(q.to)}`);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await conn.query(
      `SELECT po.name, po.state, c.name AS vendor, po.order_date, po.amount_untaxed, po.amount_tax, po.amount_total, po.currency
         FROM purchase_orders po LEFT JOIN contacts c ON c.id = po.vendor_id ${w} ORDER BY po.order_date DESC`,
      params,
    );

    const header = 'Number,State,Vendor,Date,Untaxed,Tax,Total,Currency\r\n';
    const lines = rows.map((r: Row) =>
      [r.name, r.state, r.vendor, r.order_date, r.amount_untaxed, r.amount_tax, r.amount_total, r.currency]
        .map(csvCell).join(','));
    return header + lines.join('\r\n') + '\r\n';
  }

  private async exportVendorSummary(conn: Queryable, scope: CompanyScope, q: { from?: string; to?: string }) {
    const params: unknown[] = [];
    const where: string[] = ["po.state NOT IN ('draft','cancel')"];
    const f = companyFilter(scope, 'po', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.from) where.push(`po.order_date >= $${params.push(q.from)}`);
    if (q.to) where.push(`po.order_date <= $${params.push(q.to)}`);
    const w = where.join(' AND ');

    const rows = await conn.query(
      `SELECT c.name, c.code, c.tin, count(po.id)::int AS orders, COALESCE(sum(po.amount_total), 0)::numeric AS total_spent,
              COALESCE(avg(po.amount_total), 0)::numeric AS avg_value
         FROM purchase_orders po JOIN contacts c ON c.id = po.vendor_id WHERE ${w}
        GROUP BY c.id, c.name, c.code, c.tin ORDER BY total_spent DESC`,
      params,
    );

    const header = 'Vendor,Code,TIN,Orders,Total Spent,Avg Value\r\n';
    const lines = rows.map((r: Row) =>
      [r.name, r.code, r.tin, r.orders, r.total_spent, r.avg_value].map(csvCell).join(','));
    return header + lines.join('\r\n') + '\r\n';
  }

  private async exportProductSummary(conn: Queryable, scope: CompanyScope, q: { from?: string; to?: string }) {
    const params: unknown[] = [];
    const where: string[] = ["pol.display_type IS NULL", "po.state NOT IN ('draft','cancel')"];
    const f = companyFilter(scope, 'po', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.from) where.push(`po.order_date >= $${params.push(q.from)}`);
    if (q.to) where.push(`po.order_date <= $${params.push(q.to)}`);
    const w = where.join(' AND ');

    const rows = await conn.query(
      `SELECT p.name, p.sku, COALESCE(sum(pol.quantity), 0)::numeric AS total_qty,
              COALESCE(sum(pol.pre_tax_value), 0)::numeric AS total_value,
              count(DISTINCT po.vendor_id)::int AS vendor_count
         FROM purchase_order_lines pol
         JOIN purchase_orders po ON po.id = pol.order_id
         LEFT JOIN products p ON p.id = pol.product_id
        WHERE ${w}
        GROUP BY p.id, p.name, p.sku ORDER BY total_value DESC`,
      params,
    );

    const header = 'Product,SKU,Total Qty,Total Value,Vendors\r\n';
    const lines = rows.map((r: Row) =>
      [r.name, r.sku, r.total_qty, r.total_value, r.vendor_count].map(csvCell).join(','));
    return header + lines.join('\r\n') + '\r\n';
  }
}
