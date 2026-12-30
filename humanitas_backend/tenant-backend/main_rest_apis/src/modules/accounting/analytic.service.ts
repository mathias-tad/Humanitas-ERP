import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { HookConnection } from '../../common/modules/module-hooks.service';
import { companyFilter, defaultRecordBranch, isVisible, resolveCompanyScope, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import type {
  AnalyticAccountsQueryDto, AnalyticPlansQueryDto, BudgetVsActualQueryDto, BudgetsQueryDto,
  CreateAnalyticAccountDto, CreateAnalyticPlanDto, CreateBudgetDto, SetBudgetLinesDto,
  UpdateAnalyticAccountDto, UpdateAnalyticPlanDto, UpdateBudgetDto,
} from './accounting.dto';

type Row = Record<string, any>;

@Injectable()
export class AnalyticService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext): Promise<{ conn: HookConnection; scope: CompanyScope }> {
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as unknown as HookConnection;
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  // ── Analytic plans ────────────────────────────────────────────────────────

  async listPlans(ctx: CatalogContext, q: AnalyticPlansQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'p', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.active === 'true') where.push('p.is_active');
    else if (q.active === 'false') where.push('NOT p.is_active');
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return conn.query(`SELECT p.* FROM account_analytic_plans p ${w} ORDER BY p.name`, params);
  }

  async createPlan(ctx: CatalogContext, dto: CreateAnalyticPlanDto) {
    const { conn, scope } = await this.open(ctx);
    try {
      const [p] = await conn.query(
        `INSERT INTO account_analytic_plans (name, company_id, branch_id, created_by) VALUES ($1, $2, $3, $4) RETURNING *`,
        [dto.name.trim(), scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null, ctx.user?.sub ?? null],
      );
      return p;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`An analytic plan named "${dto.name}" already exists`);
      throw e;
    }
  }

  async updatePlan(ctx: CatalogContext, id: string, dto: UpdateAnalyticPlanDto) {
    const { conn, scope } = await this.open(ctx);
    const [p] = await conn.query(`SELECT * FROM account_analytic_plans WHERE id = $1`, [id]);
    if (!p || !isVisible(scope, p.company_id, p.branch_id)) throw new NotFoundException('That analytic plan was not found');
    try {
      const [u] = await conn.query(
        `UPDATE account_analytic_plans SET name = COALESCE($2, name), is_active = COALESCE($3, is_active), updated_at = now() WHERE id = $1 RETURNING *`,
        [id, dto.name?.trim() ?? null, dto.is_active ?? null],
      );
      return u;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`An analytic plan with that name already exists`);
      throw e;
    }
  }

  // ── Analytic accounts ─────────────────────────────────────────────────────

  async listAccounts(ctx: CatalogContext, q: AnalyticAccountsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'a', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.plan_id) { params.push(q.plan_id); where.push(`a.plan_id = $${params.length}`); }
    if (q.active === 'true') where.push('a.is_active');
    else if (q.active === 'false') where.push('NOT a.is_active');
    if (q.q) { params.push(`%${q.q}%`); where.push(`(a.code ILIKE $${params.length} OR a.name ILIKE $${params.length})`); }
    const limit = Math.min(Math.max(Number(q.limit ?? 50), 1), 200);
    const page = Math.max(Number(q.page ?? 1), 1);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT COUNT(*)::int AS total FROM account_analytic_accounts a ${w}`, params);
    const rows = await conn.query(
      `SELECT a.*, p.name AS plan_name FROM account_analytic_accounts a
         JOIN account_analytic_plans p ON p.id = a.plan_id ${w}
        ORDER BY a.code, a.name LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createAccount(ctx: CatalogContext, dto: CreateAnalyticAccountDto) {
    const { conn, scope } = await this.open(ctx);
    const [plan] = await conn.query(`SELECT * FROM account_analytic_plans WHERE id = $1`, [dto.plan_id]);
    if (!plan || !isVisible(scope, plan.company_id, plan.branch_id)) throw new NotFoundException('That analytic plan was not found');
    try {
      const [a] = await conn.query(
        `INSERT INTO account_analytic_accounts (plan_id, code, name, partner_id, company_id, branch_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [dto.plan_id, dto.code?.trim() ?? null, dto.name.trim(), dto.partner_id ?? null,
          scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null, ctx.user?.sub ?? null],
      );
      return a;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`Analytic account code "${dto.code}" is already used in this plan`);
      throw e;
    }
  }

  async updateAccount(ctx: CatalogContext, id: string, dto: UpdateAnalyticAccountDto) {
    const { conn, scope } = await this.open(ctx);
    const [a] = await conn.query(`SELECT * FROM account_analytic_accounts WHERE id = $1`, [id]);
    if (!a || !isVisible(scope, a.company_id, a.branch_id)) throw new NotFoundException('That analytic account was not found');
    try {
      const [u] = await conn.query(
        `UPDATE account_analytic_accounts SET
           code = COALESCE($2, code), name = COALESCE($3, name),
           partner_id = CASE WHEN $4::boolean THEN $5::uuid ELSE partner_id END,
           is_active = COALESCE($6, is_active), updated_at = now()
         WHERE id = $1 RETURNING *`,
        [id, dto.code?.trim() ?? null, dto.name?.trim() ?? null, dto.partner_id !== undefined, dto.partner_id ?? null, dto.is_active ?? null],
      );
      return u;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`That analytic account code is already used in this plan`);
      throw e;
    }
  }

  async getAccount(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [a] = await conn.query(
      `SELECT a.*, p.name AS plan_name,
              COALESCE(SUM(l.amount) FILTER (WHERE l.amount > 0), 0) AS total_debit,
              COALESCE(SUM(l.amount) FILTER (WHERE l.amount < 0), 0) AS total_credit,
              COALESCE(SUM(l.amount), 0) AS balance
         FROM account_analytic_accounts a
         JOIN account_analytic_plans p ON p.id = a.plan_id
         LEFT JOIN account_analytic_lines l ON l.analytic_id = a.id
        WHERE a.id = $1
        GROUP BY a.id, p.name`,
      [id],
    );
    if (!a || !isVisible(scope, a.company_id, a.branch_id)) throw new NotFoundException('That analytic account was not found');
    return a;
  }

  // ── Budgets ───────────────────────────────────────────────────────────────

  async listBudgets(ctx: CatalogContext, q: BudgetsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'b', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.state && q.state !== 'all') { params.push(q.state); where.push(`b.state = $${params.length}`); }
    if (q.analytic_id) { params.push(q.analytic_id); where.push(`b.analytic_id = $${params.length}`); }
    if (q.q) { params.push(`%${q.q}%`); where.push(`b.name ILIKE $${params.length}`); }
    const limit = Math.min(Math.max(Number(q.limit ?? 50), 1), 200);
    const page = Math.max(Number(q.page ?? 1), 1);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT COUNT(*)::int AS total FROM account_budgets b ${w}`, params);
    const rows = await conn.query(
      `SELECT b.*, b.date_from::text AS date_from, b.date_to::text AS date_to,
              aa.name AS analytic_name
         FROM account_budgets b
         LEFT JOIN account_analytic_accounts aa ON aa.id = b.analytic_id ${w}
        ORDER BY b.date_from DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createBudget(ctx: CatalogContext, dto: CreateBudgetDto) {
    const { conn, scope } = await this.open(ctx);
    if (dto.date_from > dto.date_to) throw new BadRequestException('The start date must be on or before the end date');
    const [b] = await conn.query(
      `INSERT INTO account_budgets (name, date_from, date_to, analytic_id, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *, date_from::text AS date_from, date_to::text AS date_to`,
      [dto.name.trim(), dto.date_from, dto.date_to, dto.analytic_id ?? null,
        scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null, ctx.user?.sub ?? null],
    );
    return b;
  }

  async getBudget(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [b] = await conn.query(
      `SELECT b.*, b.date_from::text AS date_from, b.date_to::text AS date_to,
              aa.name AS analytic_name
         FROM account_budgets b LEFT JOIN account_analytic_accounts aa ON aa.id = b.analytic_id
        WHERE b.id = $1`,
      [id],
    );
    if (!b || !isVisible(scope, b.company_id, b.branch_id)) throw new NotFoundException('That budget was not found');
    const lines: Row[] = await conn.query(
      `SELECT bl.*, bl.date_from::text AS date_from, bl.date_to::text AS date_to,
              a.code AS account_code, a.name AS account_name,
              aa.name AS analytic_name
         FROM account_budget_lines bl
         JOIN account_accounts a ON a.id = bl.account_id
         LEFT JOIN account_analytic_accounts aa ON aa.id = bl.analytic_id
        WHERE bl.budget_id = $1 ORDER BY bl.sequence, bl.date_from`,
      [id],
    );
    return { ...b, lines };
  }

  async updateBudget(ctx: CatalogContext, id: string, dto: UpdateBudgetDto) {
    const { conn, scope } = await this.open(ctx);
    const [b] = await conn.query(`SELECT * FROM account_budgets WHERE id = $1`, [id]);
    if (!b || !isVisible(scope, b.company_id, b.branch_id)) throw new NotFoundException('That budget was not found');
    if (dto.date_from && dto.date_to && dto.date_from > dto.date_to) throw new BadRequestException('The start date must be on or before the end date');
    const [u] = await conn.query(
      `UPDATE account_budgets SET
         name = COALESCE($2, name), date_from = COALESCE($3::date, date_from), date_to = COALESCE($4::date, date_to),
         analytic_id = CASE WHEN $5::boolean THEN $6::uuid ELSE analytic_id END,
         state = COALESCE($7, state), updated_at = now()
       WHERE id = $1
       RETURNING *, date_from::text AS date_from, date_to::text AS date_to`,
      [id, dto.name?.trim() ?? null, dto.date_from ?? null, dto.date_to ?? null,
        dto.analytic_id !== undefined, dto.analytic_id ?? null, dto.state ?? null],
    );
    return u;
  }

  async deleteBudget(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [b] = await conn.query(`SELECT * FROM account_budgets WHERE id = $1`, [id]);
    if (!b || !isVisible(scope, b.company_id, b.branch_id)) throw new NotFoundException('That budget was not found');
    if (b.state !== 'draft') throw new BadRequestException('Only a draft budget can be deleted; cancel it first');
    await conn.query(`DELETE FROM account_budgets WHERE id = $1`, [id]);
    return { deleted: true };
  }

  async setBudgetLines(ctx: CatalogContext, id: string, dto: SetBudgetLinesDto) {
    const { conn, scope } = await this.open(ctx);
    const [b] = await conn.query(`SELECT * FROM account_budgets WHERE id = $1`, [id]);
    if (!b || !isVisible(scope, b.company_id, b.branch_id)) throw new NotFoundException('That budget was not found');
    if (b.state !== 'draft') throw new BadRequestException('Budget lines can only be changed while the budget is in draft');
    await conn.transaction(async (m: Queryable) => {
      await m.query(`DELETE FROM account_budget_lines WHERE budget_id = $1`, [id]);
      let seq = 0;
      for (const l of dto.lines) {
        seq += 1;
        await m.query(
          `INSERT INTO account_budget_lines (budget_id, account_id, analytic_id, date_from, date_to, planned_amount, sequence, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [id, l.account_id, l.analytic_id ?? null, l.date_from, l.date_to, l.planned_amount, seq, b.company_id, b.branch_id],
        );
      }
    });
    return this.getBudget(ctx, id);
  }

  async budgetVsActual(ctx: CatalogContext, q: BudgetVsActualQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'bl', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.budget_id) { params.push(q.budget_id); where.push(`bl.budget_id = $${params.length}`); }
    if (q.analytic_id) { params.push(q.analytic_id); where.push(`bl.analytic_id = $${params.length}`); }
    if (q.from) { params.push(q.from); where.push(`bl.date_to >= $${params.length}::date`); }
    if (q.to) { params.push(q.to); where.push(`bl.date_from <= $${params.length}::date`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await conn.query(
      `SELECT bl.account_id, a.code AS account_code, a.name AS account_name,
              bl.analytic_id, aa.name AS analytic_name,
              bl.date_from::text AS date_from, bl.date_to::text AS date_to,
              bl.planned_amount,
              COALESCE((
                SELECT SUM(i.debit - i.credit)
                  FROM journal_items i
                  JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
                 WHERE i.account_id = bl.account_id
                   AND e.entry_date >= bl.date_from AND e.entry_date <= bl.date_to
                   AND (bl.analytic_id IS NULL OR i.analytic_account_id = bl.analytic_id)
              ), 0) AS actual_amount,
              b.name AS budget_name
         FROM account_budget_lines bl
         JOIN account_budgets b ON b.id = bl.budget_id
         JOIN account_accounts a ON a.id = bl.account_id
         LEFT JOIN account_analytic_accounts aa ON aa.id = bl.analytic_id
        ${w}
        ORDER BY a.code, bl.date_from`,
      params,
    );
    return {
      data: rows.map((r: Row) => ({
        ...r,
        variance: Number(r.actual_amount) - Number(r.planned_amount),
        utilization_pct: Number(r.planned_amount) !== 0
          ? Math.round((Number(r.actual_amount) / Number(r.planned_amount)) * 10000) / 100
          : null,
      })),
    };
  }
}
