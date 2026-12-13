import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter, resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';

type Row = Record<string, any>;

/**
 * Fleet rental reporting queries. Every report is company/branch scoped (rule 16).
 */
@Injectable()
export class FleetRentalReportsService {
  private readonly logger = new Logger(FleetRentalReportsService.name);

  constructor(private readonly databaseService: DatabaseService) {}

  async open(ctx: CatalogContext): Promise<{ conn: Queryable; scope: CompanyScope }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  // ── Utilization Report ──────────────────────────────────────────────────────

  /**
   * Per vehicle/class: total days available, days rented, utilization %, revenue.
   */
  async utilizationReport(
    ctx: CatalogContext,
    filters: { from?: string; to?: string; class_id?: string; branch_id?: string },
  ): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const conditions: string[] = [];

    const from = filters.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const to = filters.to ?? new Date().toISOString().slice(0, 10);
    params.push(from, to);
    conditions.push(`b.start_date <= $2::date`);
    conditions.push(`b.end_date >= $1::date`);
    conditions.push(`b.status NOT IN ('cancelled')`);

    if (filters.class_id) {
      params.push(filters.class_id);
      conditions.push(`EXISTS (SELECT 1 FROM fleet_rental_classes rc WHERE rc.id = $${params.length} AND rc.vehicle_type_id = v.type_id)`);
    }

    const scopeFilter = companyFilter(scope, 'v', params.length + 1);
    if (scopeFilter) {
      conditions.push(scopeFilter.sql);
      params.push(scopeFilter.param);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    // Calculate total days in the reporting period
    const totalDays = Math.max(1, Math.ceil(
      (new Date(to).getTime() - new Date(from).getTime()) / (1000 * 60 * 60 * 24),
    ));

    const rows: Row[] = await conn.query(
      `SELECT
         v.id AS vehicle_id,
         concat_ws(' ', v.make, v.model) AS vehicle_name,
         v.plate AS license_plate,
         vc.name AS class_name,
         COUNT(DISTINCT b.id) AS total_bookings,
         COALESCE(SUM(
           GREATEST(0, LEAST(b.end_date::date, $2::date) - GREATEST(b.start_date::date, $1::date) + 1)
         ), 0)::int AS days_rented,
         ${totalDays} AS days_available,
         COALESCE(SUM(c.amount), 0)::float8 AS revenue
       FROM fleet_vehicles v
       LEFT JOIN LATERAL (SELECT rc.id, rc.name FROM fleet_rental_classes rc WHERE rc.vehicle_type_id = v.type_id ORDER BY rc.created_at LIMIT 1) vc ON true
       LEFT JOIN fleet_rental_bookings b ON b.vehicle_id = v.id AND b.status NOT IN ('cancelled')
         AND b.start_date <= $2::date AND b.end_date >= $1::date
       LEFT JOIN fleet_rental_charges c ON c.booking_id = b.id AND c.charge_type <> 'deposit_refund'
       ${whereClause.replace('WHERE', 'WHERE v.id IS NOT NULL AND')}
       GROUP BY v.id, v.make, v.model, v.plate, vc.name
       ORDER BY revenue DESC NULLS LAST`,
      params,
    );

    return rows.map((r) => ({
      ...r,
      days_rented: Number(r.days_rented),
      days_available: totalDays,
      utilization_pct: Math.round((Number(r.days_rented) / totalDays) * 10000) / 100,
      revenue: Number(r.revenue),
    }));
  }

  // ── Revenue Report ──────────────────────────────────────────────────────────

  /**
   * Revenue by class, branch, period.
   */
  async revenueReport(
    ctx: CatalogContext,
    filters: { from?: string; to?: string; group_by?: 'class' | 'branch' | 'month' },
  ): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];

    const from = filters.from ?? new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const to = filters.to ?? new Date().toISOString().slice(0, 10);
    params.push(from, to);

    const scopeFilter = companyFilter(scope, 'b', params.length + 1);
    const scopeClause = scopeFilter ? ` AND ${scopeFilter.sql}` : '';
    if (scopeFilter) params.push(scopeFilter.param);

    const groupBy = filters.group_by ?? 'class';
    let groupExpr: string;
    let selectExpr: string;
    let orderExpr: string;

    switch (groupBy) {
      case 'branch':
        groupExpr = 'b.branch_id';
        selectExpr = "b.branch_id, 'branch' AS group_type";
        orderExpr = 'revenue DESC';
        break;
      case 'month':
        groupExpr = "date_trunc('month', b.start_date)";
        selectExpr = "date_trunc('month', b.start_date) AS period, 'month' AS group_type";
        orderExpr = 'period';
        break;
      default:
        groupExpr = 'vc.id, vc.name';
        selectExpr = "vc.id AS class_id, vc.name AS class_name, 'class' AS group_type";
        orderExpr = 'revenue DESC';
    }

    const rows: Row[] = await conn.query(
      `SELECT
         ${selectExpr},
         COUNT(DISTINCT b.id) AS total_bookings,
         COALESCE(SUM(c.amount), 0)::float8 AS revenue
       FROM fleet_rental_bookings b
       LEFT JOIN fleet_vehicles v ON v.id = b.vehicle_id
       LEFT JOIN LATERAL (SELECT rc.id, rc.name FROM fleet_rental_classes rc
                           WHERE rc.id = b.class_id OR (b.class_id IS NULL AND rc.vehicle_type_id = v.type_id)
                           ORDER BY (rc.id = b.class_id) DESC, rc.created_at LIMIT 1) vc ON true
       LEFT JOIN fleet_rental_charges c ON c.booking_id = b.id AND c.charge_type <> 'deposit_refund'
       WHERE b.status NOT IN ('cancelled')
         AND b.start_date >= $1::date AND b.end_date <= $2::date
         ${scopeClause}
       GROUP BY ${groupExpr}
       ORDER BY ${orderExpr}`,
      params,
    );
    return rows;
  }

  // ── Idle Assets Report ──────────────────────────────────────────────────────

  /**
   * Vehicles not rented in the last N days.
   */
  async idleAssetsReport(ctx: CatalogContext, daysSinceLastRental = 30): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [daysSinceLastRental];
    const scopeFilter = companyFilter(scope, 'v', params.length + 1);
    const scopeClause = scopeFilter ? ` AND ${scopeFilter.sql}` : '';
    if (scopeFilter) params.push(scopeFilter.param);

    const rows: Row[] = await conn.query(
      `SELECT v.id, concat_ws(' ', v.make, v.model) AS name, v.plate AS license_plate, v.status,
              vc.name AS class_name,
              MAX(b.end_date) AS last_rental_end
         FROM fleet_vehicles v
         LEFT JOIN LATERAL (SELECT rc.id, rc.name FROM fleet_rental_classes rc WHERE rc.vehicle_type_id = v.type_id ORDER BY rc.created_at LIMIT 1) vc ON true
         LEFT JOIN fleet_rental_bookings b ON b.vehicle_id = v.id AND b.status NOT IN ('cancelled')
        WHERE v.status <> 'archived'
          ${scopeClause}
        GROUP BY v.id, v.make, v.model, v.plate, v.status, vc.name
        HAVING MAX(b.end_date) IS NULL OR MAX(b.end_date) < now() - ($1 || ' days')::interval
        ORDER BY last_rental_end ASC NULLS FIRST`,
      params,
    );
    return rows;
  }

  // ── Deposits Report ─────────────────────────────────────────────────────────

  /**
   * Outstanding deposits held (bookings with deposit paid but not yet completed or refunded).
   */
  async depositsReport(ctx: CatalogContext): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const scopeFilter = companyFilter(scope, 'b', params.length + 1);
    const scopeClause = scopeFilter ? `AND ${scopeFilter.sql}` : '';
    if (scopeFilter) params.push(scopeFilter.param);

    const rows: Row[] = await conn.query(
      `SELECT
         b.id AS booking_id,
         b.vehicle_id,
         concat_ws(' ', v.make, v.model) AS vehicle_name,
         v.plate AS license_plate,
         ct.name AS customer_name,
         b.deposit_amount,
         COALESCE(b.deposit_paid, 0)::float8 AS deposit_paid,
         b.status,
         b.start_date,
         b.end_date
       FROM fleet_rental_bookings b
       LEFT JOIN fleet_vehicles v ON v.id = b.vehicle_id
       LEFT JOIN contacts ct ON ct.id = b.customer_id
       WHERE COALESCE(b.deposit_amount, 0) > 0
         AND b.status NOT IN ('cancelled', 'completed')
         ${scopeClause}
       ORDER BY b.deposit_amount DESC`,
      params,
    );
    return rows;
  }

  // ── Damage Report ───────────────────────────────────────────────────────────

  /**
   * Damage costs and recovery from rental inspections and charges.
   */
  async damageReport(
    ctx: CatalogContext,
    filters: { from?: string; to?: string },
  ): Promise<Row[]> {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];

    const from = filters.from ?? new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const to = filters.to ?? new Date().toISOString().slice(0, 10);
    params.push(from, to);

    const scopeFilter = companyFilter(scope, 'c', params.length + 1);
    const scopeClause = scopeFilter ? `AND ${scopeFilter.sql}` : '';
    if (scopeFilter) params.push(scopeFilter.param);

    const rows: Row[] = await conn.query(
      `SELECT
         v.id AS vehicle_id,
         concat_ws(' ', v.make, v.model) AS vehicle_name,
         v.plate AS license_plate,
         COUNT(DISTINCT c.id) AS damage_incidents,
         COALESCE(SUM(c.amount), 0)::float8 AS total_damage_cost,
         COUNT(DISTINCT b.id) AS affected_bookings
       FROM fleet_rental_charges c
       JOIN fleet_rental_bookings b ON b.id = c.booking_id
       JOIN fleet_vehicles v ON v.id = b.vehicle_id
       WHERE c.charge_type = 'damage'
         AND c.created_at >= $1::date AND c.created_at <= $2::date + INTERVAL '1 day'
         ${scopeClause}
       GROUP BY v.id, v.make, v.model, v.plate
       ORDER BY total_damage_cost DESC`,
      params,
    );
    return rows;
  }
}
