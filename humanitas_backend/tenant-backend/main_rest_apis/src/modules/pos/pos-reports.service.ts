import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { companyFilter, resolveCompanyScope } from '../../common/records/record-scope';
import type { ReportQueryDto } from './pos.dto';

/** A CSV cell for exports: dates as ISO text, plain numbers (refunds and shortages are negative) left as numbers. */
function exportCell(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'number' || (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value))) return String(value);
  return csvCell(value);
}

type Row = Record<string, any>;

/** POS reporting: sales summaries, Z-reports, top products, audit trails. */
@Injectable()
export class PosReportsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /** Sales summary by payment method, cashier, and register. */
  async salesSummary(ctx: CatalogContext, query: ReportQueryDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = [];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (query.from) {
      filters.push(`o.date_order >= $${params.length + 1}`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`o.date_order <= $${params.length + 1}`);
      params.push(query.to);
    }
    if (query.config_id) {
      filters.push(`o.config_id = $${params.length + 1}`);
      params.push(query.config_id);
    }

    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    // Overall totals
    const [totals] = await conn.query(
      `SELECT
         COUNT(DISTINCT o.id) AS order_count,
         COALESCE(SUM(o.amount_total), 0) AS total_sales,
         COALESCE(SUM(o.amount_tax), 0) AS total_tax,
         COALESCE(SUM(o.amount_discount), 0) AS total_discount,
         COALESCE(AVG(o.amount_total), 0) AS avg_order_value
       FROM pos_order o ${where}`,
      params,
    );

    // By payment method
    const byPaymentMethod = await conn.query(
      `SELECT pm.name, pm.type, COALESCE(SUM(p.amount), 0) AS total
         FROM pos_order o
         LEFT JOIN pos_payment p ON p.order_id = o.id
         LEFT JOIN pos_payment_method pm ON pm.id = p.payment_method_id
        ${where}
        GROUP BY pm.id, pm.name, pm.type
        ORDER BY total DESC`,
      params,
    );

    // By cashier
    const byCashier = await conn.query(
      `SELECT u.id, u.first_name, u.last_name, COUNT(o.id) AS order_count, COALESCE(SUM(o.amount_total), 0) AS total
         FROM pos_order o
         LEFT JOIN users u ON u.id = o.user_id
        ${where}
        GROUP BY u.id, u.first_name, u.last_name
        ORDER BY total DESC`,
      params,
    );

    // By register
    const byRegister = await conn.query(
      `SELECT c.id, c.name, COUNT(o.id) AS order_count, COALESCE(SUM(o.amount_total), 0) AS total
         FROM pos_order o
         LEFT JOIN pos_config c ON c.id = o.config_id
        ${where}
        GROUP BY c.id, c.name
        ORDER BY total DESC`,
      params,
    );

    return {
      totals,
      by_payment_method: byPaymentMethod,
      by_cashier: byCashier,
      by_register: byRegister,
    };
  }

  /** Z-Reports: closed sessions with reconciliation data. */
  async zReports(ctx: CatalogContext, query: ReportQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = ['s.state = \'closed\''];
    const f = companyFilter(scope, 's', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (query.from) {
      filters.push(`s.closed_at >= $${params.length + 1}`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`s.closed_at <= $${params.length + 1}`);
      params.push(query.to);
    }
    if (query.config_id) {
      filters.push(`s.config_id = $${params.length + 1}`);
      params.push(query.config_id);
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 40;
    const offset = (page - 1) * limit;
    const where = `WHERE ${filters.join(' AND ')}`;

    const [rows, [{ count }]] = await Promise.all([
      conn.query(
        `SELECT s.*, c.name AS config_name, u.first_name, u.last_name
           FROM pos_session s
           LEFT JOIN pos_config c ON c.id = s.config_id
           LEFT JOIN users u ON u.id = s.user_id
          ${where}
          ORDER BY s.closed_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      ),
      conn.query(`SELECT COUNT(*)::int AS count FROM pos_session s ${where}`, params),
    ]);

    return { data: rows, meta: { page, limit, total: count } };
  }

  /** Top selling products. */
  async topProducts(ctx: CatalogContext, query: ReportQueryDto): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = [`o.state IN ('paid', 'done', 'invoiced')`];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (query.from) {
      filters.push(`o.date_order >= $${params.length + 1}`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`o.date_order <= $${params.length + 1}`);
      params.push(query.to);
    }
    if (query.config_id) {
      filters.push(`o.config_id = $${params.length + 1}`);
      params.push(query.config_id);
    }

    const where = `WHERE ${filters.join(' AND ')}`;

    return conn.query(
      `SELECT l.product_id, l.product_name, l.sku,
              COUNT(DISTINCT o.id) AS order_count,
              SUM(l.quantity) AS total_quantity,
              SUM(l.line_total) AS total_revenue
         FROM pos_order o
         INNER JOIN pos_order_line l ON l.order_id = o.id
        ${where}
        GROUP BY l.product_id, l.product_name, l.sku
        ORDER BY total_revenue DESC
        LIMIT 50`,
      params,
    );
  }

  /** Discount and void audit. */
  async discountAudit(ctx: CatalogContext, query: ReportQueryDto): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = [`(o.amount_discount > 0 OR o.state IN ('refunded', 'cancelled'))`];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (query.from) {
      filters.push(`o.date_order >= $${params.length + 1}`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`o.date_order <= $${params.length + 1}`);
      params.push(query.to);
    }
    if (query.config_id) {
      filters.push(`o.config_id = $${params.length + 1}`);
      params.push(query.config_id);
    }

    const where = `WHERE ${filters.join(' AND ')}`;

    return conn.query(
      `SELECT o.*, c.name AS config_name, u.first_name, u.last_name
         FROM pos_order o
         LEFT JOIN pos_config c ON c.id = o.config_id
         LEFT JOIN users u ON u.id = o.user_id
        ${where}
        ORDER BY o.date_order DESC`,
      params,
    );
  }

  /** Hourly sales breakdown. */
  async hourlySales(ctx: CatalogContext, query: ReportQueryDto): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = [`o.state IN ('paid', 'done', 'invoiced')`];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (query.from) {
      filters.push(`o.date_order >= $${params.length + 1}`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`o.date_order <= $${params.length + 1}`);
      params.push(query.to);
    }
    if (query.config_id) {
      filters.push(`o.config_id = $${params.length + 1}`);
      params.push(query.config_id);
    }

    const where = `WHERE ${filters.join(' AND ')}`;

    return conn.query(
      `SELECT EXTRACT(HOUR FROM o.date_order) AS hour,
              COUNT(o.id) AS order_count,
              COALESCE(SUM(o.amount_total), 0) AS total_sales
         FROM pos_order o
        ${where}
        GROUP BY hour
        ORDER BY hour`,
      params,
    );
  }

  /** Export sales data to CSV. */
  async exportCsv(ctx: CatalogContext, query: ReportQueryDto): Promise<string> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = [];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (query.from) {
      filters.push(`o.date_order >= $${params.length + 1}`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`o.date_order <= $${params.length + 1}`);
      params.push(query.to);
    }
    if (query.config_id) {
      filters.push(`o.config_id = $${params.length + 1}`);
      params.push(query.config_id);
    }

    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    const orders = await conn.query(
      `SELECT o.name, o.date_order, o.state, o.order_type, o.customer_name, o.amount_total, o.amount_tax,
              o.amount_discount, c.name AS config_name, u.first_name || ' ' || u.last_name AS cashier
         FROM pos_order o
         LEFT JOIN pos_config c ON c.id = o.config_id
         LEFT JOIN users u ON u.id = o.user_id
        ${where}
        ORDER BY o.date_order DESC`,
      params,
    );

    const rows = [
      'Receipt,Date,State,Type,Customer,Total,Tax,Discount,Terminal,Cashier',
      ...orders.map((o: Row) =>
        [o.name, o.date_order, o.state, o.order_type, o.customer_name, o.amount_total, o.amount_tax, o.amount_discount, o.config_name, o.cashier]
          .map(exportCell)
          .join(','),
      ),
    ];

    return rows.join('\n');
  }

  /** Export Z-report data to CSV. */
  async exportZReportsCsv(ctx: CatalogContext, query: ReportQueryDto): Promise<string> {
    const { conn, scope } = await this.open(ctx);
    const params: any[] = [];
    const filters: string[] = ['s.state = \'closed\''];
    const f = companyFilter(scope, 's', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (query.from) {
      filters.push(`s.closed_at >= $${params.length + 1}`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`s.closed_at <= $${params.length + 1}`);
      params.push(query.to);
    }
    if (query.config_id) {
      filters.push(`s.config_id = $${params.length + 1}`);
      params.push(query.config_id);
    }

    const where = `WHERE ${filters.join(' AND ')}`;

    const sessions = await conn.query(
      `SELECT s.*, c.name AS config_name, u.first_name || ' ' || u.last_name AS cashier,
              (SELECT COUNT(*)::int FROM pos_order o WHERE o.session_id = s.id) AS order_count
         FROM pos_session s
         LEFT JOIN pos_config c ON c.id = s.config_id
         LEFT JOIN users u ON u.id = s.user_id
        ${where}
        ORDER BY s.closed_at DESC`,
      params,
    );

    const rows = [
      'Terminal,Cashier,Opened,Closed,Opening Balance,Expected Balance,Closing Balance,Difference,Orders',
      ...sessions.map((s: Row) =>
        [s.config_name, s.cashier, s.opened_at, s.closed_at, s.opening_balance, s.expected_balance, s.closing_balance, s.difference, s.order_count ?? 0]
          .map(exportCell)
          .join(','),
      ),
    ];

    return rows.join('\n');
  }
}
