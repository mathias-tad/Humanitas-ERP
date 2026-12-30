import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, isVisible, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import type { HookConnection } from '../../common/modules/module-hooks.service';
import { DatabaseService } from '../database/database.service';
import { cents, fromCents } from './accounting.rules';
import { AccountingService } from './accounting.service';
import { LedgerService } from './ledger.service';
import {
  STARTER_CATEGORIES, acquisitionEntryLines, basisProblem, billLineAssetCost, depreciationEntryLines, depreciationSchedule,
  disposalEntryLines, monthStart, nextAssetCode, type AssetMethod,
} from './fixed-assets.rules';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const num = (v: unknown) => Number(fromCents(cents(v as number)));
const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

export interface CategoryInput {
  name: string;
  method: AssetMethod;
  rate?: number | null;
  life_months?: number | null;
  asset_account_id: string;
  depreciation_account_id: string;
  expense_account_id: string;
  journal_id?: string | null;
  is_active?: boolean;
}

export interface AssetInput {
  name: string;
  category_id: string;
  acquisition_date: string;
  depreciation_start?: string | null;
  cost: number;
  salvage_value?: number | null;
  opening_depreciation?: number | null;
  method?: AssetMethod | null;
  rate?: number | null;
  life_months?: number | null;
  quantity?: number | null;
  serial_number?: string | null;
  location?: string | null;
  custodian_id?: string | null;
  custodian_name?: string | null;
  warranty_until?: string | null;
  partner_id?: string | null;
  counterpart_account_id?: string | null;
  notes?: string | null;
}

/** Fields that describe the asset and may change at any time (not its value). */
const DESCRIPTIVE = ['name', 'quantity', 'serial_number', 'location', 'custodian_id', 'custodian_name', 'warranty_until', 'partner_id', 'notes'] as const;
const FINANCIAL = ['category_id', 'acquisition_date', 'depreciation_start', 'cost', 'salvage_value', 'opening_depreciation', 'method', 'rate', 'life_months', 'counterpart_account_id'] as const;

/**
 * Fixed assets (featureslist §6): the asset register, monthly depreciation posted to the ledger,
 * disposals with their gain or loss, and the register report checked against the ledger. An asset
 * bought on a vendor bill is linked to the bill line, and the Invoicing bridge posts that line to
 * the asset account instead of an expense. The database guards posted depreciation (rule 24).
 */
@Injectable()
export class FixedAssetsService {
  private readonly logger = new Logger(FixedAssetsService.name);
  private running = false;

  constructor(
    private readonly accounting: AccountingService,
    private readonly ledger: LedgerService,
    private readonly databaseService: DatabaseService,
  ) {}

  // ── Categories ───────────────────────────────────────────────────────────────────

  /** Starter categories (Ethiopian tax rates) for every chart that has accounting set up and none yet. */
  private async ensureStarters(conn: Queryable, scope: CompanyScope) {
    const charts = new Set<string | null>([null]);
    for (const c of scope.companyIds ?? []) charts.add(await this.ledger.chartCompany(conn, c));
    for (const chart of charts) {
      const [has] = await conn.query(`SELECT 1 FROM account_asset_categories WHERE company_id IS NOT DISTINCT FROM $1 LIMIT 1`, [chart]);
      if (has) continue;
      const [set] = await conn.query(`SELECT 1 FROM account_settings WHERE company_id IS NOT DISTINCT FROM $1 LIMIT 1`, [chart]);
      if (!set) continue;
      const accounts: Row[] = await conn.query(`SELECT id, code FROM account_accounts WHERE company_id IS NOT DISTINCT FROM $1`, [chart]);
      const byCode = new Map(accounts.map((a) => [a.code, a.id]));
      const [misc] = await conn.query(`SELECT id FROM account_journals WHERE company_id IS NOT DISTINCT FROM $1 AND code = 'MISC'`, [chart]);
      for (const s of STARTER_CATEGORIES) {
        const [a, d, e] = [byCode.get(s.asset), byCode.get(s.depreciation), byCode.get(s.expense)];
        if (!a || !d || !e) continue;
        await conn.query(
          `INSERT INTO account_asset_categories (name, method, rate, asset_account_id, depreciation_account_id, expense_account_id, journal_id, preset, company_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING`,
          [s.name, s.method, s.rate, a, d, e, misc?.id ?? null, s.preset, chart],
        );
      }
    }
  }

  async listCategories(ctx: CatalogContext) {
    const { conn, scope } = await this.accounting.open(ctx);
    await this.ensureStarters(conn, scope);
    const f = companyFilter(scope, 'c', 1);
    return conn.query(
      `SELECT c.*, a.code AS asset_account_code, a.name AS asset_account_name, d.code AS depreciation_account_code,
              d.name AS depreciation_account_name, x.code AS expense_account_code, x.name AS expense_account_name,
              j.code AS journal_code,
              (SELECT COUNT(*)::int FROM account_assets s WHERE s.category_id = c.id AND s.state NOT IN ('cancelled')) AS asset_count
         FROM account_asset_categories c
         JOIN account_accounts a ON a.id = c.asset_account_id
         JOIN account_accounts d ON d.id = c.depreciation_account_id
         JOIN account_accounts x ON x.id = c.expense_account_id
         LEFT JOIN account_journals j ON j.id = c.journal_id
        ${f ? `WHERE ${f.sql}` : ''} ORDER BY c.is_active DESC, c.name`,
      f ? [f.param] : [],
    );
  }

  private async categoryRow(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [c] = await conn.query(
      `SELECT c.*, j.code AS journal_code FROM account_asset_categories c LEFT JOIN account_journals j ON j.id = c.journal_id WHERE c.id = $1`,
      [id],
    );
    if (!c || !isVisible(scope, c.company_id, c.branch_id)) throw new NotFoundException('That asset category was not found');
    return c;
  }

  /** The accounts of a category must be active accounts of one chart, of the right kinds. */
  private async checkCategoryAccounts(conn: Queryable, dto: Pick<CategoryInput, 'asset_account_id' | 'depreciation_account_id' | 'expense_account_id' | 'journal_id'>) {
    const ids = [dto.asset_account_id, dto.depreciation_account_id, dto.expense_account_id];
    if (new Set(ids).size !== 3) throw new BadRequestException('The asset, accumulated depreciation and expense accounts must be three different accounts');
    const rows: Row[] = await conn.query(`SELECT id, code, account_type, company_id, is_active FROM account_accounts WHERE id = ANY($1::uuid[])`, [ids]);
    const by = new Map(rows.map((r) => [r.id, r]));
    const a = by.get(dto.asset_account_id); const d = by.get(dto.depreciation_account_id); const e = by.get(dto.expense_account_id);
    if (!a || !d || !e) throw new BadRequestException('One of the accounts was not found');
    if (![a, d, e].every((r) => r.is_active)) throw new BadRequestException('The accounts must be active');
    if (!(a.company_id === d.company_id && d.company_id === e.company_id)) throw new BadRequestException('The three accounts must be in the same chart');
    if (!['asset_fixed', 'asset_non_current'].includes(a.account_type)) throw new BadRequestException(`${a.code} is not a fixed or non-current asset account`);
    if (!['asset_fixed', 'asset_non_current'].includes(d.account_type)) throw new BadRequestException(`${d.code} is not a fixed or non-current asset account (accumulated depreciation is shown under assets)`);
    if (!['expense_depreciation', 'expense', 'expense_direct_cost'].includes(e.account_type)) throw new BadRequestException(`${e.code} is not an expense account`);
    if (dto.journal_id) {
      const [j] = await conn.query(`SELECT company_id FROM account_journals WHERE id = $1 AND is_active`, [dto.journal_id]);
      if (!j || j.company_id !== a.company_id) throw new BadRequestException('The journal must be an active journal of the same chart');
    }
    return a.company_id as string | null;
  }

  async createCategory(ctx: CatalogContext, dto: CategoryInput) {
    const { conn, scope } = await this.accounting.open(ctx);
    const problem = basisProblem({ cost: 1, method: dto.method, rate: dto.rate ?? null, life_months: dto.life_months ?? null, depreciation_start: today() });
    if (problem) throw new BadRequestException(problem);
    const chart = await this.checkCategoryAccounts(conn, dto);
    if (chart && !isVisible(scope, chart)) throw new BadRequestException('That chart is not in your companies');
    let journal = dto.journal_id ?? null;
    if (!journal) {
      const [m] = await conn.query(`SELECT id FROM account_journals WHERE company_id IS NOT DISTINCT FROM $1 AND code = 'MISC'`, [chart]);
      journal = m?.id ?? null;
    }
    try {
      const [c] = await conn.query(
        `INSERT INTO account_asset_categories (name, method, rate, life_months, asset_account_id, depreciation_account_id, expense_account_id, journal_id, company_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
        [dto.name.trim(), dto.method, dto.rate ?? null, dto.life_months ?? null, dto.asset_account_id, dto.depreciation_account_id, dto.expense_account_id, journal, chart, ctx.user?.sub ?? null],
      );
      return this.categoryRow(conn, scope, c.id);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ConflictException('A category with that name already exists');
      throw e;
    }
  }

  async updateCategory(ctx: CatalogContext, id: string, dto: Partial<CategoryInput>) {
    const { conn, scope } = await this.accounting.open(ctx);
    const c = await this.categoryRow(conn, scope, id);
    const next = { ...c, ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) } as Row;
    const problem = basisProblem({ cost: 1, method: next.method, rate: next.rate ?? null, life_months: next.life_months ?? null, depreciation_start: today() });
    if (problem) throw new BadRequestException(problem);
    const accountsChange = ['asset_account_id', 'depreciation_account_id', 'expense_account_id'].some((k) => dto[k as keyof CategoryInput] !== undefined && dto[k as keyof CategoryInput] !== c[k]);
    if (accountsChange) {
      const [used] = await conn.query(
        `SELECT 1 FROM account_asset_lines l JOIN account_assets a ON a.id = l.asset_id WHERE a.category_id = $1 AND l.state = 'posted' LIMIT 1`, [id]);
      if (used) throw new BadRequestException('Assets of this category are depreciated in the books: its accounts cannot change (make a new category)');
      const chart = await this.checkCategoryAccounts(conn, next as CategoryInput);
      if (chart !== c.company_id) throw new BadRequestException('The accounts must stay in the same chart');
    } else if (dto.journal_id !== undefined) {
      await this.checkCategoryAccounts(conn, next as CategoryInput);
    }
    try {
      await conn.query(
        `UPDATE account_asset_categories SET name = $2, method = $3, rate = $4, life_months = $5, asset_account_id = $6,
                depreciation_account_id = $7, expense_account_id = $8, journal_id = $9, is_active = $10, updated_at = now() WHERE id = $1`,
        [id, String(next.name).trim(), next.method, next.rate ?? null, next.life_months ?? null, next.asset_account_id, next.depreciation_account_id,
          next.expense_account_id, next.journal_id ?? null, next.is_active ?? true],
      );
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ConflictException('A category with that name already exists');
      throw e;
    }
    return this.categoryRow(conn, scope, id);
  }

  // ── Assets ───────────────────────────────────────────────────────────────────────

  private readonly assetSelect = `
    SELECT a.*, a.acquisition_date::text AS acquisition_date, a.depreciation_start::text AS depreciation_start,
           a.disposal_date::text AS disposal_date, a.warranty_until::text AS warranty_until,
           c.name AS category_name, c.company_id AS chart_id, c.asset_account_id, c.depreciation_account_id, c.expense_account_id, c.journal_id,
           c.method AS category_method, c.total_units AS category_total_units,
           j.code AS journal_code, p.name AS partner_name, b.name AS bill_name,
           COALESCE((SELECT SUM(l.amount) FROM account_asset_lines l WHERE l.asset_id = a.id AND l.state = 'posted'), 0) AS posted_depreciation,
           (SELECT MIN(l.date)::text FROM account_asset_lines l WHERE l.asset_id = a.id AND l.state = 'planned') AS next_depreciation
      FROM account_assets a
      JOIN account_asset_categories c ON c.id = a.category_id
      LEFT JOIN account_journals j ON j.id = c.journal_id
      LEFT JOIN contacts p ON p.id = a.partner_id
      LEFT JOIN vendor_bills b ON b.id = a.vendor_bill_id`;

  private shape(r: Row) {
    const cost = cents(r.cost);
    const done = cents(r.opening_depreciation) + cents(r.posted_depreciation);
    return {
      ...r,
      cost: num(r.cost), salvage_value: num(r.salvage_value), opening_depreciation: num(r.opening_depreciation),
      posted_depreciation: num(r.posted_depreciation), sale_amount: r.sale_amount === null ? null : num(r.sale_amount),
      rate: r.rate === null ? null : Number(r.rate), quantity: Number(r.quantity),
      accumulated: Number(fromCents(done)), book_value: Number(fromCents(cost - done)),
    };
  }

  private async assetRow(conn: Queryable, scope: CompanyScope, id: string, lock = false): Promise<Row> {
    if (lock) await conn.query(`SELECT 1 FROM account_assets WHERE id = $1 FOR UPDATE`, [id]);
    const [a] = await conn.query(`${this.assetSelect} WHERE a.id = $1`, [id]);
    if (!a || !isVisible(scope, a.company_id, a.branch_id)) throw new NotFoundException('That asset was not found');
    return a;
  }

  async listAssets(ctx: CatalogContext, q: { state?: string; category_id?: string; q?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
    const f = companyFilter(scope, 'a', 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q.state === 'active') where.push(`a.state IN ('running', 'closed')`);
    else if (q.state) add('a.state = ?', q.state);
    else where.push(`a.state <> 'cancelled'`);
    if (q.category_id) add('a.category_id = ?', q.category_id);
    if (q.q) add(`(a.name ILIKE ? OR a.code ILIKE $${params.length + 1} OR a.serial_number ILIKE $${params.length + 1} OR a.location ILIKE $${params.length + 1} OR a.custodian_name ILIKE $${params.length + 1})`, `%${q.q}%`);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const page = Math.max(Number(q.page) || 1, 1);
    const [rows, [{ total }], totals] = await Promise.all([
      conn.query(`${this.assetSelect} ${w} ORDER BY a.acquisition_date DESC, a.code DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`, params),
      conn.query(`SELECT COUNT(*)::int AS total FROM account_assets a ${w}`, params),
      conn.query(
        `SELECT COALESCE(SUM(a.cost), 0) AS cost,
                COALESCE(SUM(a.opening_depreciation + COALESCE((SELECT SUM(l.amount) FROM account_asset_lines l WHERE l.asset_id = a.id AND l.state = 'posted'), 0)), 0) AS accumulated,
                COUNT(*) FILTER (WHERE a.state = 'draft')::int AS drafts,
                (SELECT COUNT(*)::int FROM account_asset_lines l JOIN account_assets x ON x.id = l.asset_id
                  WHERE l.state = 'planned' AND l.date <= CURRENT_DATE AND x.state = 'running' AND x.id IN (SELECT a.id FROM account_assets a ${w})) AS due_lines
           FROM account_assets a ${w ? `${w} AND` : 'WHERE'} a.state IN ('running', 'closed')`,
        params,
      ),
    ]);
    const t = totals[0];
    return {
      data: rows.map((r: Row) => this.shape(r)),
      meta: { total, page, limit, pages: Math.ceil(total / limit) },
      totals: {
        cost: num(t.cost), accumulated: num(t.accumulated), book_value: Number(fromCents(cents(t.cost) - cents(t.accumulated))),
        drafts: t.drafts, due_lines: t.due_lines,
      },
    };
  }

  async getAsset(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const a = await this.assetRow(conn, scope, id);
    const lines: Row[] = await conn.query(
      `SELECT l.id, l.sequence, l.date::text AS date, l.amount, l.cumulative, l.book_value, l.state, l.entry_id, e.name AS entry_name,
              (e.reversed_by_id IS NOT NULL) AS entry_reversed
         FROM account_asset_lines l LEFT JOIN journal_entries e ON e.id = l.entry_id
        WHERE l.asset_id = $1 AND l.state <> 'cancelled' ORDER BY l.date`,
      [id],
    );
    const entries: Row[] = await conn.query(
      `SELECT id, name, entry_date::text AS date, source_model, (reversed_by_id IS NOT NULL) AS reversed
         FROM journal_entries WHERE id = ANY($1::uuid[]) ORDER BY entry_date`,
      [[a.acquisition_entry_id, a.disposal_entry_id].filter(Boolean)],
    );
    return {
      ...this.shape(a),
      lines: lines.map((l) => ({ ...l, amount: num(l.amount), cumulative: num(l.cumulative), book_value: num(l.book_value) })),
      entries,
      needs_review: lines.some((l) => l.entry_reversed),
    };
  }

  /** Lookup by code or serial number (asset tags scanned on mobile). */
  async lookup(ctx: CatalogContext, code: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const c = code.trim();
    if (!c) throw new BadRequestException('Scan or type an asset code');
    const rows: Row[] = await conn.query(
      `SELECT a.id, a.company_id, a.branch_id FROM account_assets a WHERE (upper(a.code) = upper($1) OR a.serial_number = $1) AND a.state <> 'cancelled' ORDER BY a.created_at DESC`,
      [c],
    );
    const hit = rows.find((r) => isVisible(scope, r.company_id, r.branch_id));
    if (!hit) throw new NotFoundException(`No asset with the code or serial number ${c}`);
    return this.getAsset(ctx, hit.id);
  }

  private async checkAccountInChart(conn: Queryable, accountId: string, chart: string | null, what: string) {
    const [acc] = await conn.query(`SELECT id, is_active FROM account_accounts WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2`, [accountId, chart]);
    if (!acc || !acc.is_active) throw new BadRequestException(`${what} must be an active account of the category's chart`);
  }

  private basisOf(dto: Row, c: Row) {
    return {
      cost: dto.cost, salvage_value: dto.salvage_value ?? 0, opening_depreciation: dto.opening_depreciation ?? 0,
      method: (dto.method ?? c.method) as AssetMethod,
      rate: dto.rate !== undefined && dto.rate !== null ? dto.rate : dto.method && dto.method !== c.method ? null : c.rate,
      life_months: dto.life_months !== undefined ? dto.life_months : dto.method && dto.method !== c.method ? null : c.life_months,
      depreciation_start: monthStart(day(dto.depreciation_start) ?? day(dto.acquisition_date)!),
    };
  }

  async createAsset(ctx: CatalogContext, dto: AssetInput, bill?: { bill_id: string; line_id: string; partner_id: string | null }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const c = await this.categoryRow(conn, scope, dto.category_id);
    if (!c.is_active) throw new BadRequestException('That category is archived');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dto.acquisition_date ?? '')) throw new BadRequestException('The acquisition date is missing');
    const basis = this.basisOf(dto as Row, c);
    const problem = basisProblem(basis);
    if (problem) throw new BadRequestException(problem);
    if (basis.depreciation_start < monthStart(dto.acquisition_date)) throw new BadRequestException('Depreciation cannot start before the month the asset was acquired');
    if (dto.counterpart_account_id) {
      if (bill) throw new BadRequestException('An asset from a vendor bill is posted by the bill');
      await this.checkAccountInChart(conn, dto.counterpart_account_id, c.company_id, 'The account paid from');
      if (dto.counterpart_account_id === c.asset_account_id) throw new BadRequestException('The account paid from cannot be the asset account');
    }
    return conn.transaction(async (m) => {
      const year = Number(dto.acquisition_date.slice(0, 4));
      await m.query(`SELECT pg_advisory_xact_lock(hashtext('account_assets_code'), $1)`, [year]);
      // One numbering per tenant (the company is filled from the user when the chart is shared).
      const used: Row[] = await m.query(`SELECT code FROM account_assets WHERE code LIKE $1`, [`AST/${year}/%`]);
      const code = nextAssetCode(year, used.map((u) => u.code));
      try {
        const [a] = await m.query(
          `INSERT INTO account_assets (code, name, category_id, acquisition_date, depreciation_start, cost, salvage_value, opening_depreciation,
                                       method, rate, life_months, quantity, serial_number, location, custodian_id, custodian_name, warranty_until,
                                       partner_id, vendor_bill_id, vendor_bill_line_id, counterpart_account_id, notes, company_id, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24) RETURNING id`,
          [
            code, dto.name.trim(), c.id, dto.acquisition_date, basis.depreciation_start, basis.cost, basis.salvage_value, basis.opening_depreciation,
            basis.method, basis.rate ?? null, basis.life_months ?? null, dto.quantity ?? 1, dto.serial_number?.trim() || null, dto.location?.trim() || null,
            dto.custodian_id ?? null, dto.custodian_name?.trim() || null, dto.warranty_until || null, bill?.partner_id ?? dto.partner_id ?? null,
            bill?.bill_id ?? null, bill?.line_id ?? null, dto.counterpart_account_id ?? null, dto.notes ?? null, c.company_id, ctx.user?.sub ?? null,
          ],
        );
        return a.id as string;
      } catch (e) {
        if ((e as { code?: string; constraint?: string }).code === '23505') {
          if ((e as { constraint?: string }).constraint === 'uq_account_assets_bill_line') throw new ConflictException('That vendor bill line already has an asset');
          throw new ConflictException('That asset code is taken; try again');
        }
        throw e;
      }
    }).then((id) => this.getAsset(ctx, id));
  }

  /** Posted vendor bill lines that are not an asset yet (to make assets of them). */
  async billLines(ctx: CatalogContext, q?: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const params: unknown[] = [];
    const where = [`b.state = 'posted'`, `l.display_type IS NULL`,
      `NOT EXISTS (SELECT 1 FROM account_assets a WHERE a.vendor_bill_line_id = l.id AND a.state <> 'cancelled')`];
    const f = companyFilter(scope, 'b', 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    if (q?.trim()) { params.push(`%${q.trim()}%`); where.push(`(l.name ILIKE $${params.length} OR b.name ILIKE $${params.length} OR v.name ILIKE $${params.length} OR p.name ILIKE $${params.length})`); }
    const rows: Row[] = await conn.query(
      `SELECT l.id, l.name, l.quantity, l.pre_tax_value, l.tax_amount, l.tax_code, b.id AS bill_id, b.name AS bill_name, b.bill_date::text AS bill_date,
              v.name AS vendor_name, p.name AS product_name, b.company_id
         FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill_id
         LEFT JOIN contacts v ON v.id = b.vendor_id LEFT JOIN products p ON p.id = l.product_id
        WHERE ${where.join(' AND ')} ORDER BY b.bill_date DESC, b.name DESC, l.sequence LIMIT 60`,
      params,
    );
    return rows.map((r) => ({ ...r, quantity: Number(r.quantity), cost: billLineAssetCost(r as never) }));
  }

  /** An asset from a posted vendor bill line: the bill's entry moves the line to the asset account at the next posting run. */
  async createFromBillLine(ctx: CatalogContext, dto: { bill_line_id: string; category_id: string; name?: string | null; depreciation_start?: string | null; salvage_value?: number | null }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [l] = await conn.query(
      `SELECT l.*, b.id AS bill_id, b.name AS bill_name, b.state AS bill_state, b.bill_date::text AS bill_date, b.vendor_id, b.company_id AS bill_company_id,
              b.branch_id AS bill_branch_id, p.name AS product_name
         FROM vendor_bill_lines l JOIN vendor_bills b ON b.id = l.bill_id LEFT JOIN products p ON p.id = l.product_id WHERE l.id = $1`,
      [dto.bill_line_id],
    );
    if (!l || !isVisible(scope, l.bill_company_id, l.bill_branch_id)) throw new NotFoundException('That vendor bill line was not found');
    if (l.bill_state !== 'posted') throw new BadRequestException(`${l.bill_name} is not posted`);
    if (l.display_type) throw new BadRequestException('A section or note line is not an asset');
    const c = await this.categoryRow(conn, scope, dto.category_id);
    const chart = await this.ledger.chartCompany(conn, l.bill_company_id ?? null);
    if (chart !== (c.company_id ?? null)) throw new BadRequestException("The category belongs to another company's chart than the bill");
    return this.createAsset(ctx, {
      name: (dto.name?.trim() || l.name || l.product_name || l.bill_name).slice(0, 200),
      category_id: c.id, acquisition_date: l.bill_date, depreciation_start: dto.depreciation_start ?? null,
      cost: billLineAssetCost(l), salvage_value: dto.salvage_value ?? 0, quantity: Number(l.quantity),
    }, { bill_id: l.bill_id, line_id: l.id, partner_id: l.vendor_id ?? null });
  }

  async updateAsset(ctx: CatalogContext, id: string, dto: Partial<AssetInput>) {
    const { conn, scope } = await this.accounting.open(ctx);
    const a = await this.assetRow(conn, scope, id);
    const numeric = new Set(['cost', 'salvage_value', 'opening_depreciation', 'rate', 'life_months']);
    const differs = (k: (typeof FINANCIAL)[number]) => {
      const v = dto[k]; const o = a[k];
      if (v === undefined) return false;
      if (numeric.has(k)) return (v === null || v === ('' as never)) !== (o === null) || (v !== null && o !== null && Number(v) !== Number(o));
      if (k === 'depreciation_start') return String(v ?? '').slice(0, 7) !== String(o ?? '').slice(0, 7);
      if (k === 'acquisition_date') return String(v ?? '').slice(0, 10) !== String(o ?? '').slice(0, 10);
      return String(v ?? '') !== String(o ?? '');
    };
    const financial = FINANCIAL.filter(differs);
    if (financial.length && a.state !== 'draft') throw new BadRequestException(`Only a draft asset's value can change (${financial.join(', ')}); set it back to draft first`);
    if (a.state === 'cancelled' || a.state === 'disposed') throw new BadRequestException('A disposed or cancelled asset cannot change');
    const next: Row = { ...a, ...Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) };
    const c = await this.categoryRow(conn, scope, next.category_id);
    if (financial.length) {
      const basis = this.basisOf({ ...next, method: next.method, rate: next.rate, life_months: next.life_months }, c);
      const problem = basisProblem(basis);
      if (problem) throw new BadRequestException(problem);
      if (a.vendor_bill_line_id && (dto.cost !== undefined && cents(dto.cost) !== cents(a.cost))) throw new BadRequestException('The cost of an asset from a vendor bill is the bill line: change the bill');
      if (a.vendor_bill_line_id && dto.category_id && c.company_id !== a.company_id) throw new BadRequestException('The category must be of the same chart');
      if (next.counterpart_account_id) await this.checkAccountInChart(conn, next.counterpart_account_id, c.company_id, 'The account paid from');
      next.depreciation_start = basis.depreciation_start;
      next.method = basis.method; next.rate = basis.rate ?? null; next.life_months = basis.life_months ?? null;
    }
    const sets = [...DESCRIPTIVE, ...FINANCIAL];
    await conn.query(
      `UPDATE account_assets SET ${sets.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`,
      [id, ...sets.map((k) => (typeof next[k] === 'string' ? (next[k] as string).trim() || null : next[k] ?? null))],
    );
    return this.getAsset(ctx, id);
  }

  async deleteAsset(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const a = await this.assetRow(conn, scope, id);
    if (a.state !== 'draft') throw new BadRequestException('Only a draft asset can be deleted');
    await conn.query(`DELETE FROM account_assets WHERE id = $1`, [id]);
    return { deleted: true };
  }

  /** Draft -> running: the schedule is made and, for an asset not from a bill, the acquisition is posted when an account is given. */
  async confirm(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    await conn.transaction(async (m) => {
      const a = await this.assetRow(m, scope, id, true);
      if (a.state !== 'draft') throw new BadRequestException('Only a draft asset can be confirmed');
      const schedule = depreciationSchedule({
        cost: a.cost, salvage_value: a.salvage_value, opening_depreciation: a.opening_depreciation, method: a.method,
        rate: a.rate, life_months: a.life_months, depreciation_start: a.depreciation_start,
      });
      await m.query(`DELETE FROM account_asset_lines WHERE asset_id = $1 AND state = 'planned'`, [id]);
      for (const l of schedule) {
        await m.query(
          `INSERT INTO account_asset_lines (asset_id, sequence, date, amount, cumulative, book_value, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [id, l.sequence, l.date, l.amount, l.cumulative, l.book_value, a.company_id, a.branch_id],
        );
      }
      let acquisition: string | null = null;
      if (a.counterpart_account_id && !a.vendor_bill_line_id) {
        acquisition = await this.ledger.record(m, {
          journalCode: a.journal_code ?? 'MISC', date: a.acquisition_date, ref: `${a.code} ${a.name}`.slice(0, 300),
          partnerId: a.partner_id ?? null, companyId: a.company_id ?? null, branchId: a.branch_id ?? null,
          lines: acquisitionEntryLines({ asset_account_id: a.asset_account_id, counterpart_account_id: a.counterpart_account_id, label: `${a.code} ${a.name}`.slice(0, 300) }, a.cost),
          source: { model: 'asset_acquisition', id: a.id, version: `v1|${fromCents(cents(a.cost))}` }, userId: ctx.user?.sub ?? null,
        });
      }
      await m.query(
        `UPDATE account_assets SET state = $2, acquisition_entry_id = $3, updated_at = now() WHERE id = $1`,
        [id, schedule.length ? 'running' : 'closed', acquisition],
      );
    });
    return this.getAsset(ctx, id);
  }

  /** Running -> draft, only before any depreciation is posted (the acquisition entry is reversed). */
  async resetToDraft(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    await conn.transaction(async (m) => {
      const a = await this.assetRow(m, scope, id, true);
      if (!['running', 'closed'].includes(a.state)) throw new BadRequestException('Only a confirmed asset can go back to draft');
      if (cents(a.posted_depreciation) > 0) throw new BadRequestException('Depreciation of this asset is in the books: it cannot go back to draft');
      if (a.acquisition_entry_id) await this.ledger.reverse(m, a.acquisition_entry_id, today(), `${a.code} back to draft`, ctx.user?.sub ?? null);
      await m.query(`DELETE FROM account_asset_lines WHERE asset_id = $1 AND state <> 'posted'`, [id]);
      await m.query(`UPDATE account_assets SET state = 'draft', acquisition_entry_id = NULL, updated_at = now() WHERE id = $1`, [id]);
    });
    return this.getAsset(ctx, id);
  }

  /** Posts one planned line in `m` (the line is locked and checked again). */
  private async postLine(m: Queryable, lineId: string, userId: string | null): Promise<boolean> {
    const [l] = await m.query(
      `SELECT l.*, l.date::text AS date, a.code, a.name, a.state AS asset_state, a.company_id AS asset_company_id, a.branch_id AS asset_branch_id,
              c.expense_account_id, c.depreciation_account_id, j.code AS journal_code
         FROM account_asset_lines l JOIN account_assets a ON a.id = l.asset_id JOIN account_asset_categories c ON c.id = a.category_id
         LEFT JOIN account_journals j ON j.id = c.journal_id
        WHERE l.id = $1 FOR UPDATE OF l`,
      [lineId],
    );
    if (!l || l.state !== 'planned' || l.asset_state !== 'running') return false;
    const label = `${l.code} ${l.name} depreciation ${l.date.slice(0, 7)}`.slice(0, 300);
    const entryId = await this.ledger.record(m, {
      journalCode: l.journal_code ?? 'MISC', date: l.date, ref: label, companyId: l.asset_company_id ?? null, branchId: l.asset_branch_id ?? null,
      lines: depreciationEntryLines({ expense_account_id: l.expense_account_id, depreciation_account_id: l.depreciation_account_id, label }, l.amount),
      source: { model: 'asset_depreciation', id: l.id, version: `v1|${fromCents(cents(l.amount))}` }, userId,
    });
    await m.query(`UPDATE account_asset_lines SET state = 'posted', entry_id = $2 WHERE id = $1`, [lineId, entryId]);
    await m.query(
      `UPDATE account_assets SET state = 'closed', updated_at = now()
        WHERE id = $1 AND state = 'running' AND NOT EXISTS (SELECT 1 FROM account_asset_lines WHERE asset_id = $1 AND state = 'planned')`,
      [l.asset_id],
    );
    return true;
  }

  /** Posts the depreciation due up to a date (month ends), for all running assets or the ones given. */
  async postDepreciation(ctx: CatalogContext, dto: { up_to?: string | null; asset_ids?: string[] | null }) {
    const { conn, scope } = await this.accounting.open(ctx);
    return this.runDepreciation(conn, scope, (dto.up_to ?? today()).slice(0, 10), dto.asset_ids ?? null, ctx.user?.sub ?? null);
  }

  private async runDepreciation(conn: HookConnection, scope: CompanyScope | null, upTo: string, assetIds: string[] | null, userId: string | null) {
    if (upTo > today()) throw new BadRequestException('Depreciation can be posted up to today, not in the future');
    const params: unknown[] = [upTo];
    const where = [`l.state = 'planned'`, `a.state = 'running'`, `l.date <= $1::date`];
    if (assetIds?.length) { params.push(assetIds); where.push(`a.id = ANY($${params.length}::uuid[])`); }
    const f = scope ? companyFilter(scope, 'a', params.length + 1) : null;
    if (f) { params.push(f.param); where.push(f.sql); }
    const due: Row[] = await conn.query(
      `SELECT l.id, a.id AS asset_id, a.code FROM account_asset_lines l JOIN account_assets a ON a.id = l.asset_id
        WHERE ${where.join(' AND ')} ORDER BY a.code, l.date`,
      params,
    );
    let posted = 0;
    const problems: { asset_id: string; code: string; problem: string }[] = [];
    const failed = new Set<string>();
    for (const d of due) {
      if (failed.has(d.asset_id)) continue;
      try {
        if (await conn.transaction((m) => this.postLine(m, d.id, userId))) posted += 1;
      } catch (e) {
        failed.add(d.asset_id);
        problems.push({ asset_id: d.asset_id, code: d.code, problem: errorMessage(e) });
      }
    }
    return { posted, problems };
  }

  /** Every day after midnight: depreciation due is posted for companies with auto-post on (ENABLE_CRON). */
  @Cron('15 1 * * *')
  async tick(): Promise<void> {
    if (process.env.ENABLE_CRON !== 'true' || this.running) return;
    this.running = true;
    try {
      for (const t of (await this.databaseService.getAllTenants()) ?? []) {
        try {
          const conn = (await this.databaseService.getTenantConnection(t.database_name)) as unknown as HookConnection;
          const [ready] = await conn.query(`SELECT to_regclass('public.account_asset_lines') IS NOT NULL AS ok`);
          if (!ready?.ok) continue;
          const [auto] = await conn.query(`SELECT bool_or(auto_post) AS on FROM account_settings`);
          if (!auto?.on) continue;
          const r = await this.runDepreciation(conn, null, today(), null, null);
          if (r.problems.length) this.logger.warn(`${t.slug}: ${r.problems.length} asset(s) not depreciated, e.g. ${r.problems[0].problem}`);
        } catch (e) {
          this.logger.warn(`Depreciation skipped for ${t.slug}: ${errorMessage(e)}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** Sale or scrap: depreciation up to the month before is posted, the rest of the schedule cancelled, the disposal posted. */
  async dispose(ctx: CatalogContext, id: string, dto: { date: string; type: 'sale' | 'scrap'; sale_amount?: number | null; proceeds_account_id?: string | null; notes?: string | null }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const date = dto.date?.slice(0, 10);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('The disposal date is missing');
    if (date > today()) throw new BadRequestException('The disposal date cannot be in the future');
    const sale = dto.type === 'sale' ? cents(dto.sale_amount ?? 0) : 0;
    if (dto.type === 'sale' && sale <= 0) throw new BadRequestException('Give the sale price (or choose scrap)');
    await conn.transaction(async (m) => {
      let a = await this.assetRow(m, scope, id, true);
      if (!['running', 'closed'].includes(a.state)) throw new BadRequestException('Only a confirmed asset can be disposed of');
      if (date < a.acquisition_date) throw new BadRequestException('The disposal date is before the acquisition');
      const settings = await this.ledger.settings(m, a.company_id ?? null);
      if (settings?.lock_date && date <= settings.lock_date) throw new BadRequestException(`The period up to ${settings.lock_date} is locked; choose a later date`);
      if (sale > 0 && dto.proceeds_account_id) await this.checkAccountInChart(m, dto.proceeds_account_id, a.chart_id ?? null, 'The account the money went to');
      const catchUp: Row[] = await m.query(
        `SELECT id FROM account_asset_lines WHERE asset_id = $1 AND state = 'planned' AND date < $2::date ORDER BY date`, [id, monthStart(date)]);
      for (const l of catchUp) await this.postLine(m, l.id, ctx.user?.sub ?? null);
      await m.query(`UPDATE account_asset_lines SET state = 'cancelled' WHERE asset_id = $1 AND state = 'planned'`, [id]);
      a = await this.assetRow(m, scope, id);
      const defaults = await this.ledger.defaults(m, a.company_id ?? null);
      const label = `${a.code} ${a.name}`.slice(0, 250);
      const { lines } = (() => {
        try {
          return disposalEntryLines({
            label, cost: a.cost, accumulated: fromCents(cents(a.opening_depreciation) + cents(a.posted_depreciation)), sale_amount: fromCents(sale),
            asset_account_id: a.asset_account_id, depreciation_account_id: a.depreciation_account_id, proceeds_account_id: dto.proceeds_account_id ?? null,
            gain_account_id: defaults.asset_gain, loss_account_id: defaults.asset_loss,
          });
        } catch (e) { throw new BadRequestException(errorMessage(e)); }
      })();
      const entryId = await this.ledger.record(m, {
        journalCode: a.journal_code ?? 'MISC', date, ref: `${label} ${dto.type === 'sale' ? 'sold' : 'scrapped'}`, partnerId: a.partner_id ?? null,
        companyId: a.company_id ?? null, branchId: a.branch_id ?? null, lines,
        source: { model: 'asset_disposal', id: a.id, version: `v1|${date}|${fromCents(sale)}` }, userId: ctx.user?.sub ?? null,
      });
      await m.query(
        `UPDATE account_assets SET state = 'disposed', disposal_date = $2, disposal_type = $3, sale_amount = $4, proceeds_account_id = $5,
                disposal_entry_id = $6, notes = COALESCE($7, notes), updated_at = now() WHERE id = $1`,
        [id, date, dto.type, dto.type === 'sale' ? fromCents(sale) : null, dto.type === 'sale' ? dto.proceeds_account_id ?? null : null, entryId, dto.notes ?? null],
      );
    });
    return this.getAsset(ctx, id);
  }

  /** Undo a disposal: its entry is reversed and the rest of the schedule comes back. */
  async undoDisposal(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    await conn.transaction(async (m) => {
      const a = await this.assetRow(m, scope, id, true);
      if (a.state !== 'disposed') throw new BadRequestException('This asset is not disposed of');
      await this.ledger.reverse(m, a.disposal_entry_id, today(), `${a.code} disposal undone`, ctx.user?.sub ?? null);
      await m.query(
        `UPDATE account_asset_lines SET state = 'planned'
          WHERE id IN (SELECT DISTINCT ON (date) id FROM account_asset_lines WHERE asset_id = $1 AND state = 'cancelled' AND date >= $2::date
                        AND NOT EXISTS (SELECT 1 FROM account_asset_lines p WHERE p.asset_id = $1 AND p.state <> 'cancelled' AND p.date = account_asset_lines.date)
                        ORDER BY date, created_at DESC)`,
        [id, monthStart(a.disposal_date)],
      );
      const [left] = await m.query(`SELECT COUNT(*)::int AS n FROM account_asset_lines WHERE asset_id = $1 AND state = 'planned'`, [id]);
      await m.query(
        `UPDATE account_assets SET state = $2, disposal_date = NULL, disposal_type = NULL, sale_amount = NULL, proceeds_account_id = NULL,
                disposal_entry_id = NULL, updated_at = now() WHERE id = $1`,
        [id, left.n ? 'running' : 'closed'],
      );
    });
    return this.getAsset(ctx, id);
  }

  // ── Report ───────────────────────────────────────────────────────────────────────

  /**
   * Register and movement for a period, per category: cost and depreciation at the start,
   * additions, depreciation of the period, disposals, at the end; the book value; the next 12
   * months' planned depreciation; the disposals of the period; and the register against the
   * ledger balances of the categories' accounts at the end date.
   */
  async report(ctx: CatalogContext, q: { from?: string; to?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const to = (q.to ?? today()).slice(0, 10);
    const from = (q.from ?? `${to.slice(0, 4)}-01-01`).slice(0, 10);
    if (from > to) throw new BadRequestException('The start date is after the end date');
    const f = companyFilter(scope, 'a', 3);
    const scoped = f ? `AND ${f.sql}` : '';
    const params = f ? [from, to, f.param] : [from, to];
    // Per asset: what it was at the day before `from` and at `to`.
    const assets: Row[] = await conn.query(
      `SELECT a.id, a.code, a.name, a.category_id, c.name AS category_name, a.cost, a.opening_depreciation, a.acquisition_date::text AS acquisition_date,
              a.disposal_date::text AS disposal_date, a.disposal_type, a.sale_amount, a.state,
              COALESCE((SELECT SUM(l.amount) FROM account_asset_lines l WHERE l.asset_id = a.id AND l.state = 'posted' AND l.date < $1::date), 0) AS dep_before,
              COALESCE((SELECT SUM(l.amount) FROM account_asset_lines l WHERE l.asset_id = a.id AND l.state = 'posted' AND l.date BETWEEN $1::date AND $2::date), 0) AS dep_period,
              c.asset_account_id, c.depreciation_account_id
         FROM account_assets a JOIN account_asset_categories c ON c.id = a.category_id
        WHERE a.state IN ('running', 'closed', 'disposed') AND a.acquisition_date <= $2::date ${scoped}
        ORDER BY c.name, a.code`,
      params,
    );
    type Bucket = { category_id: string; category_name: string; cost_open: number; additions: number; cost_disposed: number; cost_close: number;
      dep_open: number; dep_period: number; dep_disposed: number; dep_close: number; count: number };
    const buckets = new Map<string, Bucket>();
    const disposals: Row[] = [];
    for (const a of assets) {
      const b = buckets.get(a.category_id) ?? { category_id: a.category_id, category_name: a.category_name, cost_open: 0, additions: 0, cost_disposed: 0, cost_close: 0, dep_open: 0, dep_period: 0, dep_disposed: 0, dep_close: 0, count: 0 };
      buckets.set(a.category_id, b);
      const cost = cents(a.cost);
      const opening = cents(a.opening_depreciation);
      const before = cents(a.dep_before);
      const period = cents(a.dep_period);
      const goneBefore = a.disposal_date && a.disposal_date < from;
      if (goneBefore) continue;
      const inBefore = a.acquisition_date < from;
      const goneInPeriod = a.disposal_date && a.disposal_date <= to;
      if (inBefore) { b.cost_open += cost; b.dep_open += opening + before; } else { b.additions += cost; b.dep_period += opening; }
      b.dep_period += period;
      if (goneInPeriod) {
        const acc = opening + before + period;
        b.cost_disposed += cost; b.dep_disposed += acc;
        disposals.push({ id: a.id, code: a.code, name: a.name, category_name: a.category_name, date: a.disposal_date, type: a.disposal_type,
          cost: fromCents(cost), accumulated: fromCents(acc), book_value: fromCents(cost - acc),
          sale_amount: a.sale_amount === null ? null : num(a.sale_amount), gain: Number(fromCents(cents(a.sale_amount ?? 0) - (cost - acc))) });
      } else {
        b.count += 1;
      }
    }
    const rows = [...buckets.values()].map((b) => {
      b.cost_close = b.cost_open + b.additions - b.cost_disposed;
      b.dep_close = b.dep_open + b.dep_period - b.dep_disposed;
      return b;
    });
    const money = (b: Bucket) => ({
      category_id: b.category_id, category_name: b.category_name, count: b.count,
      cost_open: Number(fromCents(b.cost_open)), additions: Number(fromCents(b.additions)), cost_disposed: Number(fromCents(b.cost_disposed)), cost_close: Number(fromCents(b.cost_close)),
      dep_open: Number(fromCents(b.dep_open)), dep_period: Number(fromCents(b.dep_period)), dep_disposed: Number(fromCents(b.dep_disposed)), dep_close: Number(fromCents(b.dep_close)),
      book_open: Number(fromCents(b.cost_open - b.dep_open)), book_close: Number(fromCents(b.cost_close - b.dep_close)),
    });
    const total = rows.reduce((t, b) => {
      for (const k of ['cost_open', 'additions', 'cost_disposed', 'cost_close', 'dep_open', 'dep_period', 'dep_disposed', 'dep_close', 'count'] as const) t[k] += b[k];
      return t;
    }, { category_id: '', category_name: 'Total', cost_open: 0, additions: 0, cost_disposed: 0, cost_close: 0, dep_open: 0, dep_period: 0, dep_disposed: 0, dep_close: 0, count: 0 } as Bucket);

    // Planned depreciation of the next 12 months, per month and category.
    const forecast: Row[] = await conn.query(
      `SELECT to_char(l.date, 'YYYY-MM') AS month, c.name AS category_name, SUM(l.amount) AS amount
         FROM account_asset_lines l JOIN account_assets a ON a.id = l.asset_id JOIN account_asset_categories c ON c.id = a.category_id
        WHERE l.state = 'planned' AND a.state = 'running' AND l.date > $2::date AND l.date <= ($2::date + interval '12 months') ${scoped}
          AND $1::date IS NOT NULL
        GROUP BY 1, 2 ORDER BY 1, 2`,
      params,
    );

    // Register against the ledger at `to`: the categories' asset and accumulated depreciation accounts.
    const accIds = [...new Set(assets.flatMap((a) => [a.asset_account_id, a.depreciation_account_id]))];
    const ledger: Row[] = accIds.length
      ? await conn.query(
        `SELECT ac.id, ac.code, ac.name, COALESCE(SUM(i.debit - i.credit), 0) AS balance
           FROM account_accounts ac
           LEFT JOIN journal_items i ON i.account_id = ac.id
           LEFT JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted' AND e.entry_date <= $2::date
          WHERE ac.id = ANY($1::uuid[]) AND (i.id IS NULL OR e.id IS NOT NULL)
          GROUP BY ac.id, ac.code, ac.name ORDER BY ac.code`,
        [accIds, to],
      )
      : [];
    const assetAccounts = new Set(assets.map((a) => a.asset_account_id));
    const ledgerCost = ledger.filter((l) => assetAccounts.has(l.id)).reduce((s, l) => s + cents(l.balance), 0);
    const ledgerDep = -ledger.filter((l) => !assetAccounts.has(l.id)).reduce((s, l) => s + cents(l.balance), 0);
    return {
      from, to,
      categories: rows.map(money),
      total: money(total),
      forecast: forecast.map((r) => ({ ...r, amount: num(r.amount) })),
      disposals,
      ledger_check: {
        accounts: ledger.map((l) => ({ ...l, balance: num(l.balance) })),
        register_cost: Number(fromCents(total.cost_close)), ledger_cost: Number(fromCents(ledgerCost)),
        register_depreciation: Number(fromCents(total.dep_close)), ledger_depreciation: Number(fromCents(ledgerDep)),
        cost_difference: Number(fromCents(ledgerCost - total.cost_close)), depreciation_difference: Number(fromCents(ledgerDep - total.dep_close)),
      },
    };
  }

  // ── Revaluations (IAS 16) and impairment (IAS 36) ──────────────────────────

  async revalueAsset(ctx: CatalogContext, id: string, dto: {
    date: string; new_cost: number; new_salvage?: number | null;
    kind: 'revaluation' | 'impairment'; reason?: string | null;
    recoverable_amount?: number | null;
  }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const a = await this.assetRow(conn, scope, id);
    if (!['running', 'closed'].includes(a.state)) throw new BadRequestException('Only a confirmed asset can be revalued');
    const oldCost = Number(a.cost);
    const oldSalvage = Number(a.salvage_value ?? 0);
    const newCost = dto.new_cost;
    const newSalvage = dto.new_salvage ?? oldSalvage;
    if (newCost <= 0) throw new BadRequestException('The new cost must be more than zero');
    if (newCost === oldCost && newSalvage === oldSalvage) throw new BadRequestException('Nothing changed');
    const diffCents = cents(newCost) - cents(oldCost);
    const defaults = await this.ledger.defaults(conn, a.company_id ?? null);
    const surplusAccount = defaults.revaluation_surplus;
    const impairmentAccount = defaults.impairment_loss;
    if (!surplusAccount || !impairmentAccount) {
      throw new BadRequestException('Set the Revaluation surplus (3300) and Impairment losses (6630) default accounts first (Accounting -> Settings)');
    }
    const existingSurplus = cents(a.revaluation_surplus ?? 0);
    const label = `${a.code} ${dto.kind === 'impairment' ? 'impairment' : 'revaluation'}`;
    const lines: { account_id: string; debit: number; credit: number; label: string }[] = [];
    let surplusDelta = 0;
    let pnlDelta = 0;

    if (dto.kind === 'revaluation') {
      if (diffCents > 0) {
        // IAS 16.39: increase goes to P&L to the extent it reverses a previous P&L decrease,
        // then the remainder goes to OCI (revaluation surplus).
        const [{ unreversed_pl }] = await conn.query(
          `SELECT COALESCE(-SUM(pnl_delta), 0) AS unreversed_pl FROM account_asset_revaluations WHERE asset_id = $1`,
          [id],
        );
        const unreversedPnlLoss = Math.max(0, cents(unreversed_pl));
        const toPnl = Math.min(diffCents, unreversedPnlLoss);
        const toOci = diffCents - toPnl;
        lines.push({ account_id: a.asset_account_id, debit: diffCents / 100, credit: 0, label });
        if (toPnl > 0) lines.push({ account_id: defaults.asset_gain, debit: 0, credit: toPnl / 100, label });
        if (toOci > 0) lines.push({ account_id: surplusAccount, debit: 0, credit: toOci / 100, label });
        surplusDelta = toOci;
        pnlDelta = toPnl;
      } else {
        const absDiff = -diffCents;
        const fromSurplus = Math.min(absDiff, existingSurplus);
        const toPnl = absDiff - fromSurplus;
        lines.push({ account_id: a.asset_account_id, debit: 0, credit: absDiff / 100, label });
        if (fromSurplus > 0) lines.push({ account_id: surplusAccount, debit: fromSurplus / 100, credit: 0, label });
        if (toPnl > 0) lines.push({ account_id: defaults.asset_loss, debit: toPnl / 100, credit: 0, label });
        surplusDelta = -fromSurplus;
        pnlDelta = -toPnl;
      }
    } else {
      const absDiff = -diffCents;
      if (absDiff <= 0) throw new BadRequestException('An impairment must reduce the carrying amount');
      const fromSurplus = Math.min(absDiff, existingSurplus);
      const toPnl = absDiff - fromSurplus;
      lines.push({ account_id: a.asset_account_id, debit: 0, credit: absDiff / 100, label });
      if (fromSurplus > 0) lines.push({ account_id: surplusAccount, debit: fromSurplus / 100, credit: 0, label });
      if (toPnl > 0) lines.push({ account_id: impairmentAccount, debit: toPnl / 100, credit: 0, label });
      surplusDelta = -fromSurplus;
      pnlDelta = -toPnl;
    }

    const carryingAmount = oldCost - Number(a.opening_depreciation ?? 0) - Number(a.posted_depreciation ?? 0);
    let entryId: string | null = null;
    await conn.transaction(async (m) => {
      if (lines.length) {
        entryId = await this.ledger.record(m, {
          journalCode: a.journal_code ?? 'MISC', date: dto.date, ref: label, partnerId: null,
          companyId: a.company_id ?? null, branchId: a.branch_id ?? null, lines,
          source: { model: 'asset_revaluation', id, version: `v2|${dto.date}|${newCost}` }, userId: ctx.user?.sub ?? null,
        });
      }
      await m.query(
        `UPDATE account_assets SET cost = $2, salvage_value = $3, revaluation_surplus = revaluation_surplus + $4, updated_at = now() WHERE id = $1`,
        [id, newCost, newSalvage, surplusDelta / 100],
      );
      await m.query(
        `INSERT INTO account_asset_revaluations (asset_id, date, old_cost, new_cost, old_salvage, new_salvage, reason, kind, entry_id, surplus_delta, pnl_delta, recoverable_amount, carrying_amount, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [id, dto.date, oldCost, newCost, oldSalvage, newSalvage, dto.reason ?? null, dto.kind, entryId,
          surplusDelta / 100, pnlDelta / 100, dto.recoverable_amount ?? null, Math.round(carryingAmount * 100) / 100, ctx.user?.sub ?? null],
      );
    });
    return this.getAsset(ctx, id);
  }

  async impairmentTest(ctx: CatalogContext, id: string, dto: { date: string; recoverable_amount: number; reason?: string | null }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const a = await this.assetRow(conn, scope, id);
    if (!['running', 'closed'].includes(a.state)) throw new BadRequestException('Only a confirmed asset can be tested for impairment');
    const accumulated = Number(a.opening_depreciation ?? 0) + Number(a.posted_depreciation ?? 0);
    const carrying = Number(a.cost) - accumulated;
    if (dto.recoverable_amount >= carrying) {
      return { impaired: false, carrying_amount: Math.round(carrying * 100) / 100, recoverable_amount: dto.recoverable_amount, impairment_loss: 0 };
    }
    const newCost = Number(a.cost) - (carrying - dto.recoverable_amount);
    return this.revalueAsset(ctx, id, {
      date: dto.date, new_cost: Math.round(newCost * 100) / 100, kind: 'impairment',
      reason: dto.reason ?? `IAS 36 impairment test: recoverable amount ${dto.recoverable_amount}`,
      recoverable_amount: dto.recoverable_amount,
    });
  }

  async listRevaluations(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const a = await this.assetRow(conn, scope, id);
    return conn.query(
      `SELECT r.*, r.date::text AS date, u.full_name AS user_name FROM account_asset_revaluations r
         LEFT JOIN users u ON u.id = r.created_by WHERE r.asset_id = $1 ORDER BY r.date DESC`,
      [id],
    );
  }

  // ── Units-of-production depreciation ────────────────────────────────────────

  async recordUnits(ctx: CatalogContext, id: string, dto: { units: number; date: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const a = await this.assetRow(conn, scope, id);
    if (a.state !== 'running') throw new BadRequestException('Only a running asset accepts unit recordings');
    const method = a.method ?? a.category_method;
    if (method !== 'units_of_production') throw new BadRequestException('This asset does not use units-of-production depreciation');
    const totalUnits = Number(a.total_units ?? a.category_total_units ?? 0);
    if (totalUnits <= 0) throw new BadRequestException('Total expected units is not set');
    const depreciable = cents(a.cost) - cents(a.salvage_value ?? 0);
    const accumulated = cents(a.opening_depreciation ?? 0) + cents(a.posted_depreciation ?? 0);
    const remaining = depreciable - accumulated;
    if (remaining <= 0) throw new BadRequestException('This asset is fully depreciated');
    const ratePerUnit = depreciable / totalUnits;
    const raw = Math.round(ratePerUnit * dto.units);
    const amount = Math.min(raw, remaining);
    if (amount <= 0) throw new BadRequestException('No depreciation to record');
    const label = `${a.code} ${a.name} (${dto.units} units)`.slice(0, 250);
    await conn.transaction(async (m) => {
      await this.ledger.record(m, {
        journalCode: a.journal_code ?? 'MISC', date: dto.date, ref: label, partnerId: null,
        companyId: a.company_id ?? null, branchId: a.branch_id ?? null,
        lines: [
          { account_id: a.expense_account_id, debit: amount / 100, credit: 0, label },
          { account_id: a.depreciation_account_id, debit: 0, credit: amount / 100, label },
        ],
        source: { model: 'asset_units_depreciation', id, version: `v1|${dto.date}|${dto.units}` }, userId: ctx.user?.sub ?? null,
      });
      await m.query(`UPDATE account_assets SET units_used = units_used + $2, updated_at = now() WHERE id = $1`, [id, dto.units]);
    });
    return this.getAsset(ctx, id);
  }

  // ── Maintenance logs ────────────────────────────────────────────────────────

  async listMaintenance(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    await this.assetRow(conn, scope, id);
    return conn.query(
      `SELECT m.*, m.date::text AS date, m.next_date::text AS next_date FROM account_asset_maintenance m
        WHERE m.asset_id = $1 ORDER BY m.date DESC`,
      [id],
    );
  }

  async addMaintenance(ctx: CatalogContext, id: string, dto: { date: string; description: string; cost?: number; vendor?: string | null; kind: string; next_date?: string | null; notes?: string | null }) {
    const { conn, scope } = await this.accounting.open(ctx);
    await this.assetRow(conn, scope, id);
    const [m] = await conn.query(
      `INSERT INTO account_asset_maintenance (asset_id, date, description, cost, vendor, kind, next_date, notes, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *, date::text AS date, next_date::text AS next_date`,
      [id, dto.date, dto.description.trim(), dto.cost ?? 0, dto.vendor ?? null, dto.kind, dto.next_date ?? null, dto.notes ?? null, ctx.user?.sub ?? null],
    );
    return m;
  }
}
