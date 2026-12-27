import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { companyFilter, defaultRecordBranch, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { COMMISSION_PERMISSIONS, VIEW_ALL_SALES_ORDERS } from './sales.permissions';
import { SALE_ORDER_SOURCE } from './sales-invoicing.service';
import {
  categoryAccelerator,
  computeSplitShare,
  incrementalTieredCommission,
  periodBounds,
  rankLeaderboard,
  round2,
  validateSplits,
  validateTiers,
  type CategoryAccelerator,
  type CommissionBasis,
  type CommissionPeriodType,
  type CommissionTier,
  type SplitInput,
} from './sales-commissions.rules';

type Row = Record<string, any>;
const ADMIN_ROLES = ['owner', 'admin', 'administrator'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface CommissionPlanInput {
  name: string;
  basis?: CommissionBasis;
  period_type?: CommissionPeriodType;
  tiers?: CommissionTier[];
  category_accelerators?: CategoryAccelerator[];
  active_from?: string | null;
  active_to?: string | null;
  is_active?: boolean;
}

export interface AssignPlanInput {
  user_id: string;
  quota_amount?: number;
  effective_from?: string | null;
  effective_to?: string | null;
}

/**
 * Sales Commission & Representative Performance (featureslist §4).
 * Uses only Sales, Invoicing, Products and Contacts/Users tables (AGENTS.md rule 30).
 * Every query applies companyFilter with ONE uuid[] parameter (rule 16).
 */
@Injectable()
export class SalesCommissionsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const seesAll = this.can(ctx, COMMISSION_PERMISSIONS.viewAll);
    /** Salespeople without view_all_sales_orders see the splits of their own orders only. */
    const mine = this.can(ctx, VIEW_ALL_SALES_ORDERS) ? null : (ctx.user?.sub ?? null);
    return { conn, scope, seesAll, mine, userId: ctx.user?.sub ?? null };
  }

  /** Owners, Administrators and '*' hold every permission. */
  private can(ctx: CatalogContext, permission: string): boolean {
    const user = ctx.user;
    if (!user) return false;
    if (ADMIN_ROLES.includes(String(user.role ?? '').toLowerCase())) return true;
    const perms = user.permissions ?? [];
    return perms.includes('*') || perms.includes(permission);
  }

  /** A plan's tiers and accelerators, refused when they do not make sense. */
  private checkPlan(body: Partial<CommissionPlanInput>) {
    if (body.tiers !== undefined) {
      const problem = validateTiers(body.tiers);
      if (problem) throw new BadRequestException(problem);
    }
    if (body.category_accelerators !== undefined) {
      if (!Array.isArray(body.category_accelerators)) throw new BadRequestException('Category accelerators must be a list');
      for (const a of body.category_accelerators) {
        if (!a || !UUID_RE.test(String(a.category_id ?? ''))) throw new BadRequestException('Each accelerator needs a product category');
        const m = Number(a.multiplier);
        if (!Number.isFinite(m) || m <= 0 || m > 10) throw new BadRequestException('An accelerator multiplies by more than 0 and at most 10');
      }
    }
  }

  private applyScope(scope: CompanyScope, alias: string, params: unknown[], where: string[], branchId?: string) {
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
  }

  private ownOrders(mine: string | null, params: unknown[], where: string[]) {
    if (!mine) return;
    const n = params.push(mine);
    where.push(`(so.salesperson_id = $${n} OR so.created_by = $${n})`);
  }

  private cleanDate(v: string | null | undefined, label: string): string | null {
    if (!v) return null;
    if (!DATE_RE.test(v)) throw new BadRequestException(`Invalid ${label}; use YYYY-MM-DD`);
    return v;
  }

  async listPeople(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where = ['u.is_active = true'];
    this.applyScope(scope, 'u', params, where);
    return conn.query(
      `SELECT u.id, COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.email) AS name, u.email
       FROM users u
       WHERE ${where.join(' AND ')}
       ORDER BY name ASC`,
      params,
    );
  }

  async listPlans(ctx: CatalogContext) {
    const { conn, scope, seesAll, userId } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = ['1=1'];
    this.applyScope(scope, 'p', params, where);
    const plans: Row[] = await conn.query(
      `SELECT p.* FROM sales_commission_plans p WHERE ${where.join(' AND ')} ORDER BY p.created_at DESC`,
      params,
    );
    if (!plans.length) return [];
    const aParams: unknown[] = [];
    const aWhere = ['1=1'];
    this.applyScope(scope, 'a', aParams, aWhere);
    // Salespeople see their own quota only.
    if (!seesAll) aWhere.push(`a.user_id = $${aParams.push(userId)}`);
    const assignments: Row[] = await conn.query(
      `SELECT a.*, COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.email) AS user_name
       FROM sales_commission_assignments a
       LEFT JOIN users u ON u.id = a.user_id
       WHERE ${aWhere.join(' AND ')}`,
      aParams,
    );
    const byPlan = new Map<string, Row[]>();
    for (const a of assignments) {
      const list = byPlan.get(a.plan_id) ?? [];
      list.push(a);
      byPlan.set(a.plan_id, list);
    }
    return plans.map((p) => ({ ...p, assignments: byPlan.get(p.id) ?? [] }));
  }

  async createPlan(ctx: CatalogContext, body: CommissionPlanInput) {
    if (!body?.name?.trim()) throw new BadRequestException('Plan name is required');
    const basis: CommissionBasis = body.basis ?? 'invoiced_revenue';
    if (!['invoiced_revenue', 'paid_revenue', 'gross_margin'].includes(basis)) {
      throw new BadRequestException('Invalid commission basis');
    }
    const periodType: CommissionPeriodType = body.period_type ?? 'monthly';
    if (!['monthly', 'quarterly'].includes(periodType)) {
      throw new BadRequestException('Invalid period_type');
    }
    this.checkPlan(body);
    const { conn, scope, userId } = await this.open(ctx);
    const branch = defaultRecordBranch(scope);
    const companyId = scope.companyIds?.[0] ?? null;
    const rows: Row[] = await conn.query(
      `INSERT INTO sales_commission_plans
         (name, basis, period_type, tiers, category_accelerators, active_from, active_to, is_active, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        body.name.trim(),
        basis,
        periodType,
        JSON.stringify(body.tiers ?? [{ min_amount: 0, max_amount: null, rate_percent: 2 }]),
        JSON.stringify(body.category_accelerators ?? []),
        this.cleanDate(body.active_from, 'active_from'),
        this.cleanDate(body.active_to, 'active_to'),
        body.is_active ?? true,
        companyId,
        branch,
        userId,
      ],
    );
    return { ...rows[0], assignments: [] };
  }

  async updatePlan(ctx: CatalogContext, id: string, body: Partial<CommissionPlanInput>) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid plan id');
    if (body.basis !== undefined && !['invoiced_revenue', 'paid_revenue', 'gross_margin'].includes(body.basis)) throw new BadRequestException('Invalid commission basis');
    if (body.period_type !== undefined && !['monthly', 'quarterly'].includes(body.period_type)) throw new BadRequestException('Invalid period_type');
    this.checkPlan(body);
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [id];
    const where = ['p.id = $1'];
    this.applyScope(scope, 'p', params, where);
    const existing: Row[] = await conn.query(`SELECT p.* FROM sales_commission_plans p WHERE ${where.join(' AND ')}`, params);
    if (!existing.length) throw new NotFoundException('Commission plan not found');
    const cur = existing[0];
    const rows: Row[] = await conn.query(
      `UPDATE sales_commission_plans
       SET name = $2, basis = $3, period_type = $4, tiers = $5::jsonb, category_accelerators = $6::jsonb,
           active_from = $7, active_to = $8, is_active = $9, updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [
        id,
        body.name?.trim() || cur.name,
        body.basis ?? cur.basis,
        body.period_type ?? cur.period_type,
        JSON.stringify(body.tiers ?? cur.tiers ?? []),
        JSON.stringify(body.category_accelerators ?? cur.category_accelerators ?? []),
        body.active_from !== undefined ? this.cleanDate(body.active_from, 'active_from') : cur.active_from,
        body.active_to !== undefined ? this.cleanDate(body.active_to, 'active_to') : cur.active_to,
        body.is_active ?? cur.is_active,
      ],
    );
    return rows[0];
  }

  async deletePlan(ctx: CatalogContext, id: string) {
    if (!UUID_RE.test(id)) throw new BadRequestException('Invalid plan id');
    const { conn, scope } = await this.open(ctx);
    const [used] = await conn.query(`SELECT 1 FROM sales_commission_lines WHERE plan_id = $1 LIMIT 1`, [id]);
    if (used) throw new ConflictException('Commissions were computed with this plan; turn it off instead of deleting it');
    const params: unknown[] = [id];
    const where = ['p.id = $1'];
    this.applyScope(scope, 'p', params, where);
    const deleted: Row[] = await conn.query(
      `DELETE FROM sales_commission_plans p WHERE ${where.join(' AND ')} RETURNING p.id`,
      params,
    );
    if (!deleted.length) throw new NotFoundException('Commission plan not found');
    return { deleted: true, id };
  }

  async assignPlanUser(ctx: CatalogContext, planId: string, body: AssignPlanInput) {
    if (!UUID_RE.test(planId) || !UUID_RE.test(body?.user_id ?? '')) {
      throw new BadRequestException('Valid plan_id and user_id are required');
    }
    const { conn, scope } = await this.open(ctx);
    const pParams: unknown[] = [planId];
    const pWhere = ['p.id = $1'];
    this.applyScope(scope, 'p', pParams, pWhere);
    const planRows: Row[] = await conn.query(`SELECT p.id, p.company_id, p.branch_id FROM sales_commission_plans p WHERE ${pWhere.join(' AND ')}`, pParams);
    if (!planRows.length) throw new NotFoundException('Commission plan not found');

    const rows: Row[] = await conn.query(
      `INSERT INTO sales_commission_assignments (plan_id, user_id, quota_amount, effective_from, effective_to, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (plan_id, user_id) DO UPDATE SET
         quota_amount = EXCLUDED.quota_amount,
         effective_from = EXCLUDED.effective_from,
         effective_to = EXCLUDED.effective_to,
         updated_at = CURRENT_TIMESTAMP
       RETURNING *`,
      [
        planId,
        body.user_id,
        round2(Math.max(0, Number(body.quota_amount) || 0)),
        this.cleanDate(body.effective_from, 'effective_from'),
        this.cleanDate(body.effective_to, 'effective_to'),
        planRows[0].company_id,
        planRows[0].branch_id,
      ],
    );
    return rows[0];
  }

  async getOrderSplits(ctx: CatalogContext, orderId: string) {
    if (!UUID_RE.test(orderId)) throw new BadRequestException('Invalid order id');
    const { conn, scope, mine } = await this.open(ctx);
    const oParams: unknown[] = [orderId];
    const oWhere = ['so.id = $1'];
    this.applyScope(scope, 'so', oParams, oWhere);
    this.ownOrders(mine, oParams, oWhere);
    const orders: Row[] = await conn.query(
      `SELECT so.id, so.salesperson_id, COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.email) AS salesperson_name
       FROM sales_orders so
       LEFT JOIN users u ON u.id = so.salesperson_id
       WHERE ${oWhere.join(' AND ')}`,
      oParams,
    );
    if (!orders.length) throw new NotFoundException('Sales order not found');

    const splits: Row[] = await conn.query(
      `SELECT s.id, s.order_id, s.user_id, s.role_label, s.split_percent::float8 AS split_percent,
              COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.email) AS user_name
       FROM sales_order_commission_splits s
       LEFT JOIN users u ON u.id = s.user_id
       WHERE s.order_id = $1
       ORDER BY s.split_percent DESC, s.created_at ASC`,
      [orderId],
    );
    if (splits.length) return splits;
    const o = orders[0];
    return o.salesperson_id
      ? [{ order_id: orderId, user_id: o.salesperson_id, user_name: o.salesperson_name, role_label: 'Account Executive', split_percent: 100 }]
      : [];
  }

  async setOrderSplits(ctx: CatalogContext, orderId: string, splits: SplitInput[]) {
    if (!UUID_RE.test(orderId)) throw new BadRequestException('Invalid order id');
    const check = validateSplits(splits);
    if (!check.ok) throw new BadRequestException(check.error);

    if (splits.some((s) => !UUID_RE.test(String(s.user_id ?? '')))) throw new BadRequestException('Pick a salesperson for each split');
    const { conn, scope, mine } = await this.open(ctx);
    const oParams: unknown[] = [orderId];
    const oWhere = ['so.id = $1'];
    this.applyScope(scope, 'so', oParams, oWhere);
    this.ownOrders(mine, oParams, oWhere);
    const orders: Row[] = await conn.query(
      `SELECT so.id, so.company_id, so.branch_id FROM sales_orders so WHERE ${oWhere.join(' AND ')}`,
      oParams,
    );
    if (!orders.length) throw new NotFoundException('Sales order not found');
    const order = orders[0];
    // Everyone on the split must be an active user of the order's company.
    const people: Row[] = await conn.query(
      `SELECT id FROM users WHERE id = ANY($1::uuid[]) AND is_active = true AND (company_id IS NULL OR $2::uuid IS NULL OR company_id = $2::uuid)`,
      [splits.map((s) => s.user_id), order.company_id ?? null],
    );
    if (people.length !== splits.length) throw new BadRequestException('Everyone on the split must be an active user of the order\'s company');

    await conn.transaction(async (m: Queryable) => {
      await m.query('DELETE FROM sales_order_commission_splits WHERE order_id = $1', [orderId]);
      for (const s of splits) {
        await m.query(
          `INSERT INTO sales_order_commission_splits (order_id, user_id, role_label, split_percent, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [orderId, s.user_id, String(s.role_label || 'Account Executive').slice(0, 80), round2(Number(s.split_percent)), order.company_id, order.branch_id],
        );
      }
    });
    return this.getOrderSplits(ctx, orderId);
  }

  async listPeriods(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where = ['1=1'];
    this.applyScope(scope, 'cp', params, where);
    return conn.query(
      `SELECT cp.*,
              (SELECT COALESCE(SUM(l.commission_amount), 0)::float8 FROM sales_commission_lines l WHERE l.period_id = cp.id) AS total_commission
       FROM sales_commission_periods cp
       WHERE ${where.join(' AND ')}
       ORDER BY cp.start_date DESC`,
      params,
    );
  }

  async computePeriod(ctx: CatalogContext, body: { period_key: string; period_type?: CommissionPeriodType; branch_id?: string }) {
    const periodType: CommissionPeriodType = body.period_type ?? 'monthly';
    const bounds = periodBounds(body.period_key, periodType);
    if (!bounds) throw new BadRequestException('Invalid period_key (use YYYY-MM or YYYY-Q1..Q4)');

    const { conn, scope } = await this.open(ctx);
    const pParams: unknown[] = [body.period_key, periodType];
    const pWhere = ['cp.period_key = $1', 'cp.period_type = $2'];
    this.applyScope(scope, 'cp', pParams, pWhere, body.branch_id);

    let periods: Row[] = await conn.query(`SELECT cp.* FROM sales_commission_periods cp WHERE ${pWhere.join(' AND ')}`, pParams);
    let period = periods[0];
    if (period?.status === 'closed') {
      throw new ConflictException('This commission period is closed and its lines are frozen');
    }
    if (!period) {
      const branch = body.branch_id ?? defaultRecordBranch(scope);
      const companyId = scope.companyIds?.[0] ?? null;
      const inserted: Row[] = await conn.query(
        `INSERT INTO sales_commission_periods (period_key, period_type, start_date, end_date, status, company_id, branch_id)
         VALUES ($1, $2, $3, $4, 'open', $5, $6)
         ON CONFLICT DO NOTHING RETURNING *`,
        [body.period_key, periodType, bounds.start_date, bounds.end_date, companyId, branch],
      );
      period = inserted[0] ?? (await conn.query(`SELECT cp.* FROM sales_commission_periods cp WHERE ${pWhere.join(' AND ')}`, pParams))[0];
      if (!period) throw new ConflictException('The period is being created by someone else; try again');
    }

    // Load plans and assignments in scope
    const planParams: unknown[] = [];
    const planWhere = ['p.is_active = true'];
    this.applyScope(scope, 'p', planParams, planWhere);
    const plans: Row[] = await conn.query(`SELECT p.* FROM sales_commission_plans p WHERE ${planWhere.join(' AND ')}`, planParams);
    const planById = new Map(plans.map((p) => [p.id, p]));

    const aParams: unknown[] = [];
    const aWhere = ['1=1'];
    this.applyScope(scope, 'a', aParams, aWhere);
    const assignments: Row[] = await conn.query(`SELECT a.* FROM sales_commission_assignments a WHERE ${aWhere.join(' AND ')}`, aParams);
    const userPlan = new Map<string, { plan: Row; quota: number }>();
    for (const a of assignments) {
      const plan = planById.get(a.plan_id);
      if (plan && plan.period_type === periodType) {
        userPlan.set(a.user_id, { plan, quota: Number(a.quota_amount || 0) });
      }
    }
    const defaultPlan = plans.find((p) => p.period_type === periodType) ?? plans[0] ?? null;

    // Commissionable events, in date order:
    //  - posted invoices, debit notes (+) and credit notes (-) dated in the period (invoiced and margin plans);
    //  - payments dated in the period on posted invoices and debit notes (paid plans), each paying the
    //    invoice lines in proportion to the invoice total; credit notes reduce paid plans as far as
    //    the invoice they correct was paid by the end of the period.
    const invParams: unknown[] = [bounds.start_date, bounds.end_date];
    const invWhere = [`i.state = 'posted'`, `i.invoice_date >= $1`, `i.invoice_date <= $2`, `i.document_type IN ('INV', 'DEB', 'CRE')`];
    this.applyScope(scope, 'i', invParams, invWhere, body.branch_id);
    const invoiceLines: Row[] = await conn.query(
      `SELECT i.id AS invoice_id, i.document_type, i.invoice_date AS event_date, i.source_model, i.source_id, i.salesperson_id,
              il.pre_tax_value::float8 AS line_pre_tax, CASE WHEN il.price_adjustment THEN 0 ELSE il.quantity END::float8 AS quantity,
              p.category_id, COALESCE(p.cost_price, 0)::float8 AS cost_price,
              CASE WHEN i.document_type = 'CRE' THEN COALESCE((
                SELECT LEAST(1, COALESCE(SUM(pp.amount), 0) / NULLIF(o.amount_total, 0))
                  FROM invoices o LEFT JOIN invoice_payments pp ON pp.invoice_id = o.id AND pp.state = 'posted' AND pp.payment_date <= $2
                 WHERE o.id = i.reversed_invoice_id GROUP BY o.amount_total), 0) ELSE NULL END::float8 AS paid_ratio
         FROM invoices i
         JOIN invoice_lines il ON il.invoice_id = i.id AND il.display_type IS NULL
         LEFT JOIN products p ON p.id = il.product_id
        WHERE ${invWhere.join(' AND ')}
        ORDER BY i.invoice_date ASC, i.id ASC`,
      invParams,
    );
    const payParams: unknown[] = [bounds.start_date, bounds.end_date];
    const payWhere = [`i.state = 'posted'`, `i.document_type IN ('INV', 'DEB')`];
    this.applyScope(scope, 'i', payParams, payWhere, body.branch_id);
    const paymentLines: Row[] = await conn.query(
      `SELECT i.id AS invoice_id, i.document_type, pay.payment_date AS event_date, i.source_model, i.source_id, i.salesperson_id,
              il.pre_tax_value::float8 AS line_pre_tax, CASE WHEN il.price_adjustment THEN 0 ELSE il.quantity END::float8 AS quantity,
              p.category_id, COALESCE(p.cost_price, 0)::float8 AS cost_price,
              LEAST(1, pay.amount / NULLIF(i.amount_total, 0))::float8 AS paid_ratio
         FROM invoice_payments pay
         JOIN invoices i ON i.id = pay.invoice_id
         JOIN invoice_lines il ON il.invoice_id = i.id AND il.display_type IS NULL
         LEFT JOIN products p ON p.id = il.product_id
        WHERE pay.state = 'posted' AND pay.payment_date >= $1 AND pay.payment_date <= $2 AND ${payWhere.join(' AND ')}
        ORDER BY pay.payment_date ASC, pay.id ASC`,
      payParams,
    );
    const events: Array<Row & { kind: 'invoice' | 'payment' }> = [
      ...invoiceLines.map((r: Row) => ({ ...r, kind: 'invoice' as const })),
      ...paymentLines.map((r: Row) => ({ ...r, kind: 'payment' as const })),
    ];
    // Dates come back as Date objects or strings, depending on the driver's settings.
    const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? '').slice(0, 10));
    events.sort((x, y) => day(x.event_date).localeCompare(day(y.event_date)));

    // Order splits for the orders the invoices came from (else the invoice's salesperson gets 100%).
    const orderIds = [...new Set(events.filter((r) => r.source_model === SALE_ORDER_SOURCE && r.source_id).map((r) => String(r.source_id)))];
    const splitsByOrder = new Map<string, Array<{ user_id: string; split_percent: number }>>();
    if (orderIds.length) {
      const spRows: Row[] = await conn.query(
        `SELECT order_id, user_id, split_percent::float8 AS split_percent FROM sales_order_commission_splits WHERE order_id = ANY($1::uuid[])`,
        [orderIds],
      );
      for (const s of spRows) {
        const list = splitsByOrder.get(s.order_id) ?? [];
        list.push({ user_id: s.user_id, split_percent: Number(s.split_percent) });
        splitsByOrder.set(s.order_id, list);
      }
    }

    const cumulativeByUser = new Map<string, number>();
    const totalsByUser = new Map<string, { base: number; margin: number; commission: number; quota: number }>();
    const lineRows: unknown[][] = [];

    for (const row of events) {
      const sign = row.document_type === 'CRE' ? -1 : 1;
      const lineRev = round2(Number(row.line_pre_tax || 0) * sign);
      const lineCost = Number(row.cost_price || 0) > 0 ? round2(Number(row.cost_price) * Number(row.quantity || 0) * sign) : null;
      const lineMargin = lineCost == null ? null : round2(lineRev - lineCost);
      const orderId = row.source_model === SALE_ORDER_SOURCE && row.source_id ? String(row.source_id) : null;

      const splits = (orderId ? splitsByOrder.get(orderId) : undefined) ?? (row.salesperson_id ? [{ user_id: String(row.salesperson_id), split_percent: 100 }] : []);

      for (const sp of splits) {
        const assigned = userPlan.get(sp.user_id);
        const plan = assigned?.plan ?? defaultPlan;
        if (!plan) continue;
        const paidPlan = plan.basis === 'paid_revenue';
        // Payments feed paid plans only; invoices feed the other plans, and credit notes feed both.
        if (row.kind === 'payment' && !paidPlan) continue;
        if (row.kind === 'invoice' && paidPlan && row.document_type !== 'CRE') continue;

        let rawBase = lineRev;
        if (paidPlan) rawBase = round2(lineRev * Number(row.paid_ratio ?? 0));
        else if (plan.basis === 'gross_margin') rawBase = lineMargin ?? lineRev;

        const baseShare = computeSplitShare(rawBase, sp.split_percent);
        if (baseShare === 0) continue;
        // Revenue and margin on the leaderboard count once per invoice, not again for each payment.
        const revShare = row.kind === 'payment' ? 0 : computeSplitShare(lineRev, sp.split_percent);
        const marginShare = row.kind === 'payment' || lineMargin == null ? 0 : computeSplitShare(lineMargin, sp.split_percent);

        const prior = cumulativeByUser.get(sp.user_id) ?? 0;
        const tiers: CommissionTier[] = Array.isArray(plan.tiers) ? plan.tiers : [];
        const { commission: tierComm, effectiveRatePercent } = incrementalTieredCommission(prior, baseShare, tiers);
        cumulativeByUser.set(sp.user_id, round2(prior + baseShare));

        const accel = categoryAccelerator(row.category_id, Array.isArray(plan.category_accelerators) ? plan.category_accelerators : []);
        const finalCommission = round2(tierComm * accel);

        lineRows.push([
          period.id, sp.user_id, plan.id, orderId, row.invoice_id,
          row.document_type === 'CRE' ? 'credit_note' : row.kind === 'payment' ? 'payment' : 'invoice',
          sp.split_percent, baseShare, lineMargin == null ? null : computeSplitShare(lineMargin, sp.split_percent),
          accel, effectiveRatePercent, finalCommission, period.company_id, period.branch_id,
        ]);

        const agg = totalsByUser.get(sp.user_id) ?? { base: 0, margin: 0, commission: 0, quota: assigned?.quota ?? 0 };
        agg.base = round2(agg.base + revShare);
        agg.margin = round2(agg.margin + marginShare);
        agg.commission = round2(agg.commission + finalCommission);
        totalsByUser.set(sp.user_id, agg);
      }
    }

    // Assigned reps with no activity still show on quotas and the leaderboard.
    for (const [uid, assigned] of userPlan.entries()) {
      if (!totalsByUser.has(uid)) totalsByUser.set(uid, { base: 0, margin: 0, commission: 0, quota: assigned.quota });
    }

    // Replace the open period's lines and payouts in one go.
    await conn.transaction(async (m: Queryable) => {
      const [locked] = await m.query(`SELECT status FROM sales_commission_periods WHERE id = $1 FOR UPDATE`, [period.id]);
      if (locked?.status === 'closed') throw new ConflictException('This commission period is closed and its lines are frozen');
      await m.query('DELETE FROM sales_commission_lines WHERE period_id = $1', [period.id]);
      for (const values of lineRows) {
        await m.query(
          `INSERT INTO sales_commission_lines
             (period_id, user_id, plan_id, order_id, invoice_id, source_type, split_percent, base_amount, margin_amount, accelerator_multiplier, rate_percent, commission_amount, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          values,
        );
      }
      await m.query('DELETE FROM sales_commission_payouts WHERE period_id = $1', [period.id]);
      for (const [uid, agg] of totalsByUser.entries()) {
        const attainment = agg.quota > 0 ? round2((agg.base / agg.quota) * 100) : 0;
        await m.query(
          `INSERT INTO sales_commission_payouts
             (period_id, user_id, total_base, total_margin, quota_amount, quota_attainment_percent, commission_amount, status, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'to_pay', $8, $9)`,
          [period.id, uid, agg.base, agg.margin, agg.quota, attainment, agg.commission, period.company_id, period.branch_id],
        );
      }
    });

    return this.getPeriodDetail(ctx, period.id);
  }

  async getPeriodDetail(ctx: CatalogContext, periodId: string) {
    if (!UUID_RE.test(periodId)) throw new BadRequestException('Invalid period id');
    const { conn, scope, seesAll, userId } = await this.open(ctx);
    const params: unknown[] = [periodId];
    const where = ['cp.id = $1'];
    this.applyScope(scope, 'cp', params, where);
    const periods: Row[] = await conn.query(`SELECT cp.* FROM sales_commission_periods cp WHERE ${where.join(' AND ')}`, params);
    if (!periods.length) throw new NotFoundException('Commission period not found');

    const lineParams: unknown[] = [periodId];
    let lineUserClause = '';
    if (!seesAll && userId) {
      lineParams.push(userId);
      lineUserClause = ` AND l.user_id = $${lineParams.length}`;
    }

    const lines: Row[] = await conn.query(
      `SELECT l.*,
              COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.email) AS user_name,
              so.name AS order_name,
              i.name AS invoice_name
       FROM sales_commission_lines l
       LEFT JOIN users u ON u.id = l.user_id
       LEFT JOIN sales_orders so ON so.id = l.order_id
       LEFT JOIN invoices i ON i.id = l.invoice_id
       WHERE l.period_id = $1${lineUserClause}
       ORDER BY l.created_at ASC`,
      lineParams,
    );

    const payouts: Row[] = await conn.query(
      `SELECT py.*,
              COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.email) AS user_name
       FROM sales_commission_payouts py
       LEFT JOIN users u ON u.id = py.user_id
       WHERE py.period_id = $1${lineUserClause.replace('l.user_id', 'py.user_id')}
       ORDER BY py.commission_amount DESC`,
      lineParams,
    );

    return { period: periods[0], lines, payouts };
  }

  async closePeriod(ctx: CatalogContext, periodId: string) {
    if (!UUID_RE.test(periodId)) throw new BadRequestException('Invalid period id');
    const { conn, scope, userId } = await this.open(ctx);
    const params: unknown[] = [periodId, userId];
    const where = ['cp.id = $1'];
    this.applyScope(scope, 'cp', params, where);
    const rows: Row[] = await conn.query(
      `UPDATE sales_commission_periods cp
       SET status = 'closed', closed_at = CURRENT_TIMESTAMP, closed_by = $2, updated_at = CURRENT_TIMESTAMP
       WHERE ${where.join(' AND ')}
       RETURNING cp.*`,
      params,
    );
    if (!rows.length) throw new NotFoundException('Commission period not found');
    return rows[0];
  }

  async markPayoutPaid(ctx: CatalogContext, payoutId: string, body: { paid_date?: string; payment_reference?: string }) {
    if (!UUID_RE.test(payoutId)) throw new BadRequestException('Invalid payout id');
    const { conn, scope, userId } = await this.open(ctx);
    const paidDate = this.cleanDate(body.paid_date, 'paid_date') ?? new Date().toISOString().slice(0, 10);
    const params: unknown[] = [payoutId, paidDate, body.payment_reference?.trim() || null, userId];
    const where = ['py.id = $1', `EXISTS (SELECT 1 FROM sales_commission_periods cp WHERE cp.id = py.period_id AND cp.status = 'closed')`];
    this.applyScope(scope, 'py', params, where);
    const [found] = await conn.query(`SELECT py.id FROM sales_commission_payouts py WHERE py.id = $1`, [payoutId]);
    const rows: Row[] = await conn.query(
      `UPDATE sales_commission_payouts py
       SET status = 'paid', paid_date = $2, payment_reference = $3, paid_by = $4, updated_at = CURRENT_TIMESTAMP
       WHERE ${where.join(' AND ')}
       RETURNING py.*`,
      params,
    );
    if (!rows.length) {
      if (found) throw new ConflictException('Close the period before marking its commissions paid');
      throw new NotFoundException('Payout record not found');
    }
    return rows[0];
  }

  async leaderboard(ctx: CatalogContext, query: { period_key?: string; period_type?: string; branch_id?: string }) {
    const periodType: CommissionPeriodType = query.period_type === 'quarterly' ? 'quarterly' : 'monthly';
    const now = new Date();
    const defaultKey =
      periodType === 'quarterly'
        ? `${now.getUTCFullYear()}-Q${Math.floor(now.getUTCMonth() / 3) + 1}`
        : now.toISOString().slice(0, 7);
    const periodKey = query.period_key || defaultKey;

    const { conn, scope, seesAll, userId } = await this.open(ctx);
    const params: unknown[] = [periodKey, periodType];
    const where = ['cp.period_key = $1', 'cp.period_type = $2'];
    this.applyScope(scope, 'cp', params, where, query.branch_id);

    const rows: Row[] = await conn.query(
      `SELECT py.user_id,
              COALESCE(NULLIF(TRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.email) AS user_name,
              py.total_base::float8 AS revenue,
              py.total_margin::float8 AS margin,
              py.quota_amount::float8 AS quota_amount,
              py.commission_amount::float8 AS commission_earned,
              py.status AS payout_status
       FROM sales_commission_payouts py
       JOIN sales_commission_periods cp ON cp.id = py.period_id
       LEFT JOIN users u ON u.id = py.user_id
       WHERE ${where.join(' AND ')}`,
      params,
    );

    const ranked = rankLeaderboard(
      rows.map((r) => ({
        user_id: r.user_id,
        user_name: r.user_name || 'Salesperson',
        revenue: Number(r.revenue || 0),
        margin: Number(r.margin || 0),
        quota_amount: Number(r.quota_amount || 0),
        commission_earned: Number(r.commission_earned || 0),
        payout_status: r.payout_status,
      })),
    );

    return {
      period_key: periodKey,
      period_type: periodType,
      sees_all: seesAll,
      entries: seesAll ? ranked : ranked.filter((e) => e.user_id === userId),
    };
  }

  async exportPeriodCsv(ctx: CatalogContext, periodId: string): Promise<string> {
    const detail = await this.getPeriodDetail(ctx, periodId);
    const header = ['Salesperson', 'Period', 'Revenue Base', 'Margin', 'Quota', 'Attainment %', 'Commission', 'Status', 'Paid Date', 'Reference'];
    const lines = [header.map(csvCell).join(',')];
    for (const p of detail.payouts) {
      lines.push(
        [
          p.user_name ?? '',
          detail.period.period_key,
          Number(p.total_base ?? 0).toFixed(2),
          Number(p.total_margin ?? 0).toFixed(2),
          Number(p.quota_amount ?? 0).toFixed(2),
          Number(p.quota_attainment_percent ?? 0).toFixed(2),
          Number(p.commission_amount ?? 0).toFixed(2),
          p.status,
          p.paid_date ?? '',
          p.payment_reference ?? '',
        ]
          .map(csvCell)
          .join(','),
      );
    }
    return lines.join('\n');
  }
}
