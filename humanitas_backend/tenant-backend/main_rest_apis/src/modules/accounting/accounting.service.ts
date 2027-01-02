import * as fs from 'fs';
import * as path from 'path';
import { sniffFile } from '../products/product-structure';
import { getUploadsDir, randomUploadName } from '../messaging/upload-utils';
import { BadRequestException, ConflictException, Injectable, InternalServerErrorException, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { HookConnection } from '../../common/modules/module-hooks.service';
import {
  assertCompanyAssignable, companyFilter, defaultRecordBranch, isVisible, resolveCompanyScope, type CompanyScope, type Queryable,
} from '../../common/records/record-scope';
import { ACCOUNT_TYPE_LABELS, advanceDate, entryProblem, firstOfNextMonth, normalizeLines, type EntryLine } from './accounting.rules';
import { DEFAULT_ACCOUNT_KEYS, DEFAULT_ACCOUNT_KEY_LIST, ET_CHART, ET_JOURNALS, type DefaultAccountKey } from './chart-template';
import { LedgerService, booksCondition } from './ledger.service';
import type {
  AuditLogQueryDto, CloseFiscalPeriodDto, CreateAccountDto, CreateEntryDto, CreateFleetMappingDto,
  CreateJournalDto, CreateFiscalPeriodDto,
  CreatePaymentTermDto, CreatePayrollMappingDto, CreateRecurringEntryDto, FleetMappingsQueryDto, FxRevaluationDto, FxRevaluationsQueryDto,
  ListAccountsQueryDto, ListEntriesQueryDto, ListFiscalPeriodsQueryDto, ListRecurringQueryDto,
  PaymentTermsQueryDto, PayrollMappingsQueryDto,
  ReverseEntryDto, SetupAccountingDto, UpdateAccountDto, UpdateDefaultsDto, UpdateEntryDto, UpdateFleetMappingDto, UpdateJournalDto,
  UpdatePaymentTermDto, UpdatePayrollMappingDto, UpdateRecurringEntryDto, UpdateSettingsDto,
} from './accounting.dto';

type Row = Record<string, any>;
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const today = () => new Date().toISOString().slice(0, 10);

/** An entry's total (its debits), worked out from its lines so a draft shows it too; the web and the app read amount_total. */
export const ENTRY_TOTAL_SQL = '(SELECT COALESCE(SUM(i.debit), 0) FROM journal_items i WHERE i.entry_id = e.id)';

/**
 * Accounting (featureslist §6): setup from the Ethiopian chart template, chart of accounts,
 * journals, manual journal entries (draft -> posted -> reversed), settings and default accounts.
 * Every posting goes through LedgerService; the database guards the ledger.
 */
const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

@Injectable()
export class AccountingService {
  private readonly logger = new Logger(AccountingService.name);
  private recurringRunning = false;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly ledger: LedgerService,
  ) {}

  async open(ctx: CatalogContext): Promise<{ conn: HookConnection; scope: CompanyScope }> {
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as unknown as HookConnection;
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /** The company the request works in (the switcher's), or null for the shared chart. */
  private companyOf(scope: CompanyScope, requested?: string | null): string | null {
    if (requested !== undefined && requested !== null) {
      assertCompanyAssignable(scope, requested);
      return requested;
    }
    return null;
  }

  // ── Setup and settings ──────────────────────────────────────────────────────

  /** Installs the template chart, journals, default accounts and settings for a company (or shared). Safe to run again. */
  async setup(ctx: CatalogContext, dto: SetupAccountingDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = this.companyOf(scope, dto.company_id ?? null);
    const start = (dto.start_date ?? today()).slice(0, 10);
    await conn.transaction(async (m) => {
      await this.ensureTemplate(m, companyId, ctx.user?.sub ?? null);
      await m.query(
        `INSERT INTO account_settings (start_date, company_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [start, companyId],
      );
    });
    return this.getSettings(ctx, companyId);
  }

  /**
   * Adds what the template has and the chart lacks: accounts (by code), journals and default
   * accounts. Never changes or removes what is there. Safe to run again.
   */
  private async ensureTemplate(m: Queryable, companyId: string | null, userId: string | null) {
    for (const a of ET_CHART) {
      await m.query(
        `INSERT INTO account_accounts (code, name, account_type, reconcile, company_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
        [a.code, a.name, a.type, a.reconcile ?? false, companyId, userId],
      );
    }
    const accounts: Row[] = await m.query(`SELECT id, code FROM account_accounts WHERE company_id IS NOT DISTINCT FROM $1`, [companyId]);
    const byCode = new Map(accounts.map((a) => [a.code, a.id]));
    for (const j of ET_JOURNALS) {
      await m.query(
        `INSERT INTO account_journals (code, name, journal_type, default_account_id, company_id)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [j.code, j.name, j.type, j.account ? byCode.get(j.account) ?? null : null, companyId],
      );
    }
    for (const key of DEFAULT_ACCOUNT_KEY_LIST) {
      const id = byCode.get(DEFAULT_ACCOUNT_KEYS[key]);
      if (!id) continue;
      await m.query(
        `INSERT INTO account_defaults (key, account_id, company_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [key, id, companyId],
      );
    }
  }

  async getSettings(ctx: CatalogContext, companyId?: string | null) {
    const { conn } = await this.open(ctx);
    const s = await this.ledger.settings(conn, companyId ?? null);
    if (!s) return { configured: false, company_id: companyId ?? null };
    const chart = await this.ledger.chartCompany(conn, companyId ?? null);
    const defaults: Row[] = await conn.query(
      `SELECT d.key, d.account_id, a.code, a.name FROM account_defaults d JOIN account_accounts a ON a.id = d.account_id
        WHERE d.company_id IS NOT DISTINCT FROM $1 ORDER BY d.key`,
      [chart],
    );
    return { configured: true, ...s, chart_company_id: chart, defaults };
  }

  async updateSettings(ctx: CatalogContext, dto: UpdateSettingsDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = this.companyOf(scope, dto.company_id ?? null);
    const s = await this.ledger.settings(conn, companyId);
    if (!s || (s.company_id ?? null) !== companyId) throw new NotFoundException('Set up Accounting for this company first');
    if (dto.lock_date && dto.lock_date > today()) throw new BadRequestException('The lock date cannot be in the future');
    const perpetual = dto.inventory_valuation === 'perpetual' && s.inventory_valuation !== 'perpetual';
    const valuationStart = (dto.inventory_valuation_start ?? (perpetual ? s.inventory_valuation_start ?? today() : null))?.slice(0, 10) ?? null;
    if (valuationStart && valuationStart < s.start_date) {
      throw new BadRequestException(`Inventory valuation cannot start before the accounting start date (${s.start_date})`);
    }
    if (valuationStart && s.lock_date && valuationStart <= s.lock_date) {
      throw new BadRequestException(`Inventory valuation cannot start in the locked period (up to ${s.lock_date})`);
    }
    if (valuationStart && s.inventory_valuation_start && valuationStart !== s.inventory_valuation_start) {
      // Stock posted from the old date would be counted twice (or never) from a new one.
      const books = booksCondition('e', companyId, 1);
      const [live] = await conn.query(
        `SELECT count(*)::int AS n FROM journal_entries e
          WHERE e.source_model IN ('stock_move', 'stock_price_difference', 'stock_opening') AND e.state = 'posted'
            AND e.reversed_entry_id IS NULL AND e.reversed_by_id IS NULL AND ${books.sql}`,
        books.params,
      );
      if (live?.n) {
        throw new BadRequestException(`Stock has already been posted from ${s.inventory_valuation_start}; the inventory valuation start date can no longer change`);
      }
    }
    await conn.transaction(async (m) => {
      // Turning perpetual valuation on: make sure the chart has the inventory accounts, the STJ
      // journal and their default accounts (a chart set up earlier, or edited, may lack them).
      if (perpetual) await this.ensureTemplate(m, await this.ledger.chartCompany(m, companyId), ctx.user?.sub ?? null);
      await m.query(
        `UPDATE account_settings SET
           start_date = COALESCE($2, start_date),
           lock_date = CASE WHEN $3::boolean THEN $4::date ELSE lock_date END,
           fiscal_year_end_month = COALESCE($5, fiscal_year_end_month),
           fiscal_year_end_day = COALESCE($6, fiscal_year_end_day),
           auto_post = COALESCE($7, auto_post),
           inventory_valuation = COALESCE($8, inventory_valuation),
           inventory_valuation_start = COALESCE($9::date, inventory_valuation_start),
           pos_daily_summary = COALESCE($10, pos_daily_summary),
           updated_at = now()
         WHERE id = $1`,
        [
          s.id, dto.start_date ?? null, dto.lock_date !== undefined, dto.lock_date ?? null,
          dto.fiscal_year_end_month ?? null, dto.fiscal_year_end_day ?? null, dto.auto_post ?? null,
          dto.inventory_valuation ?? null, valuationStart, dto.pos_daily_summary ?? null,
        ],
      );
    });
    if (dto.lock_date !== undefined) {
      await this.writeAuditLog(conn, 'lock_date_changed', { old: s.lock_date, new: dto.lock_date ?? null }, ctx);
    }
    return this.getSettings(ctx, companyId);
  }

  async updateDefaults(ctx: CatalogContext, dto: UpdateDefaultsDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = this.companyOf(scope, dto.company_id ?? null);
    const chart = await this.ledger.chartCompany(conn, companyId);
    for (const [key, accountId] of Object.entries(dto.defaults ?? {})) {
      if (!DEFAULT_ACCOUNT_KEY_LIST.includes(key as DefaultAccountKey)) throw new BadRequestException(`Unknown default account ${key}`);
      const [a] = await conn.query(
        `SELECT id FROM account_accounts WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2 AND is_active`,
        [accountId, chart],
      );
      if (!a) throw new BadRequestException(`The account for ${key} is not an active account of this chart`);
      await conn.query(
        `INSERT INTO account_defaults (key, account_id, company_id) VALUES ($1, $2, $3)
         ON CONFLICT (COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid), key)
         DO UPDATE SET account_id = EXCLUDED.account_id, updated_at = now()`,
        [key, accountId, chart],
      );
    }
    return this.getSettings(ctx, companyId);
  }

  // ── Chart of accounts ───────────────────────────────────────────────────────

  async listAccounts(ctx: CatalogContext, q: ListAccountsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'a', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.q) { params.push(`%${q.q}%`); where.push(`(a.code ILIKE $${params.length} OR a.name ILIKE $${params.length})`); }
    if (q.account_type) { params.push(q.account_type); where.push(`a.account_type = $${params.length}`); }
    if (q.active !== 'all') where.push(q.active === 'archived' ? 'NOT a.is_active' : 'a.is_active');
    const rows: Row[] = await conn.query(
      `SELECT a.*, COALESCE(b.debit, 0) AS debit, COALESCE(b.credit, 0) AS credit
         FROM account_accounts a
         LEFT JOIN (SELECT i.account_id, SUM(i.debit) AS debit, SUM(i.credit) AS credit
                      FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
                     GROUP BY i.account_id) b ON b.account_id = a.id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY a.code`,
      params,
    );
    return {
      data: rows.map((a) => ({ ...a, account_type_label: ACCOUNT_TYPE_LABELS[a.account_type as keyof typeof ACCOUNT_TYPE_LABELS] ?? a.account_type })),
      types: ACCOUNT_TYPE_LABELS,
    };
  }

  async createAccount(ctx: CatalogContext, dto: CreateAccountDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = this.companyOf(scope, dto.company_id ?? null);
    let parentLevel = 0;
    if (dto.parent_id) {
      const parent = await this.findAccount(conn, scope, dto.parent_id);
      parentLevel = Number(parent.level ?? 0) + 1;
    }
    try {
      const [a] = await conn.query(
        `INSERT INTO account_accounts (code, name, account_type, reconcile, note, company_id, parent_id, level, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
        [dto.code.trim(), dto.name.trim(), dto.account_type, dto.reconcile ?? false, dto.note ?? null, companyId,
          dto.parent_id ?? null, parentLevel, ctx.user?.sub ?? null],
      );
      return a;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`Account code ${dto.code} is already used`);
      throw e;
    }
  }

  private async findAccount(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [a] = await conn.query(`SELECT * FROM account_accounts WHERE id = $1`, [id]);
    if (!a || !isVisible(scope, a.company_id, null)) throw new NotFoundException('That account was not found');
    return a;
  }

  async updateAccount(ctx: CatalogContext, id: string, dto: UpdateAccountDto) {
    const { conn, scope } = await this.open(ctx);
    const a = await this.findAccount(conn, scope, id);
    if (dto.account_type && dto.account_type !== a.account_type) {
      const [used] = await conn.query(`SELECT 1 FROM journal_items WHERE account_id = $1 LIMIT 1`, [id]);
      if (used) throw new BadRequestException('The type of an account with entries cannot change; create a new account');
    }
    if (dto.is_active === false) {
      const [def] = await conn.query(`SELECT key FROM account_defaults WHERE account_id = $1 LIMIT 1`, [id]);
      if (def) throw new BadRequestException(`This account is the default ${def.key} account; choose another one first`);
    }
    let parentLevel: number | null = null;
    if (dto.parent_id !== undefined) {
      if (dto.parent_id === null) {
        parentLevel = 0;
      } else {
        const parent = await this.findAccount(conn, scope, dto.parent_id);
        if (parent.id === id) throw new BadRequestException('An account cannot be its own parent');
        parentLevel = Number(parent.level ?? 0) + 1;
      }
    }
    try {
      const [u] = await conn.query(
        `UPDATE account_accounts SET code = COALESCE($2, code), name = COALESCE($3, name), account_type = COALESCE($4, account_type),
                reconcile = COALESCE($5, reconcile), note = COALESCE($6, note), is_active = COALESCE($7, is_active),
                parent_id = CASE WHEN $9::boolean THEN $10::uuid ELSE parent_id END,
                level = CASE WHEN $9::boolean THEN COALESCE($11, level) ELSE level END,
                updated_by = $8, updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id, dto.code?.trim() ?? null, dto.name?.trim() ?? null, dto.account_type ?? null, dto.reconcile ?? null, dto.note ?? null,
          dto.is_active ?? null, ctx.user?.sub ?? null, dto.parent_id !== undefined, dto.parent_id ?? null, parentLevel],
      );
      return u;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`Account code ${dto.code} is already used`);
      throw e;
    }
  }

  // ── Journals ────────────────────────────────────────────────────────────────

  async listJournals(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const f = companyFilter(scope, 'j', 1);
    return conn.query(
      `SELECT j.*, a.code AS default_account_code, a.name AS default_account_name
         FROM account_journals j LEFT JOIN account_accounts a ON a.id = j.default_account_id
        ${f ? `WHERE ${f.sql}` : ''} ORDER BY j.code`,
      f ? [f.param] : [],
    );
  }

  async createJournal(ctx: CatalogContext, dto: CreateJournalDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = this.companyOf(scope, dto.company_id ?? null);
    try {
      const [j] = await conn.query(
        `INSERT INTO account_journals (code, name, journal_type, default_account_id, company_id)
         VALUES (upper($1), $2, $3, $4, $5) RETURNING *`,
        [dto.code.trim(), dto.name.trim(), dto.journal_type, dto.default_account_id ?? null, companyId],
      );
      return j;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`Journal code ${dto.code} is already used`);
      throw e;
    }
  }

  async updateJournal(ctx: CatalogContext, id: string, dto: UpdateJournalDto) {
    const { conn, scope } = await this.open(ctx);
    const [j] = await conn.query(`SELECT * FROM account_journals WHERE id = $1`, [id]);
    if (!j || !isVisible(scope, j.company_id, null)) throw new NotFoundException('That journal was not found');
    const [u] = await conn.query(
      `UPDATE account_journals SET name = COALESCE($2, name), default_account_id = COALESCE($3, default_account_id),
              is_active = COALESCE($4, is_active), updated_at = now()
        WHERE id = $1 RETURNING *`,
      [id, dto.name?.trim() ?? null, dto.default_account_id ?? null, dto.is_active ?? null],
    );
    return u;
  }

  // ── Journal entries ─────────────────────────────────────────────────────────

  async listEntries(ctx: CatalogContext, q: ListEntriesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'e', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)); };
    if (q.state) add('e.state = ?', q.state);
    if (q.journal_id) add('e.journal_id = ?', q.journal_id);
    if (q.partner_id) add('e.partner_id = ?', q.partner_id);
    if (q.from) add('e.entry_date >= ?::date', q.from);
    if (q.to) add('e.entry_date <= ?::date', q.to);
    if (q.source_model) add('e.source_model = ?', q.source_model);
    if (q.source_id) add('e.source_id = ?', q.source_id);
    if (q.account_id) add('EXISTS (SELECT 1 FROM journal_items i WHERE i.entry_id = e.id AND i.account_id = ?)', q.account_id);
    if (q.q) { params.push(`%${q.q}%`); where.push(`(e.name ILIKE $${params.length} OR e.ref ILIKE $${params.length})`); }
    const limit = Math.min(Math.max(Number(q.limit ?? 50), 1), 200);
    const page = Math.max(Number(q.page ?? 1), 1);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT COUNT(*)::int AS total FROM journal_entries e ${w}`, params);
    const rows = await conn.query(
      `SELECT e.*, e.entry_date::text AS entry_date, j.code AS journal_code, j.name AS journal_name, c.name AS partner_name,
              ${ENTRY_TOTAL_SQL} AS amount_total
         FROM journal_entries e
         JOIN account_journals j ON j.id = e.journal_id
         LEFT JOIN contacts c ON c.id = e.partner_id
        ${w}
        ORDER BY e.entry_date DESC, e.created_at DESC
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    return { data: rows.map((r: Row) => ({ ...r, entry_date: day(r.entry_date) })), meta: { total, page, limit } };
  }

  private async findEntry(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [e] = await conn.query(
      `SELECT e.*, e.entry_date::text AS entry_date, j.code AS journal_code, j.name AS journal_name, c.name AS partner_name,
              ${ENTRY_TOTAL_SQL} AS amount_total
         FROM journal_entries e JOIN account_journals j ON j.id = e.journal_id LEFT JOIN contacts c ON c.id = e.partner_id
        WHERE e.id = $1`,
      [id],
    );
    if (!e || !isVisible(scope, e.company_id, e.branch_id)) throw new NotFoundException('That journal entry was not found');
    return e;
  }

  async getEntry(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const e = await this.findEntry(conn, scope, id);
    const items = await conn.query(
      `SELECT i.*, a.code AS account_code, a.name AS account_name, c.name AS partner_name
         FROM journal_items i JOIN account_accounts a ON a.id = i.account_id LEFT JOIN contacts c ON c.id = i.partner_id
        WHERE i.entry_id = $1 ORDER BY i.sequence`,
      [id],
    );
    return { ...e, entry_date: day(e.entry_date), items };
  }

  private async checkAccounts(conn: Queryable, lines: EntryLine[], chart: string | null) {
    const ids = [...new Set(lines.map((l) => l.account_id))];
    const rows: Row[] = await conn.query(
      `SELECT id FROM account_accounts WHERE id = ANY($1::uuid[]) AND company_id IS NOT DISTINCT FROM $2 AND is_active`,
      [ids, chart],
    );
    if (rows.length !== ids.length) throw new BadRequestException('Every line needs an active account of this company\'s chart');
  }

  /** A manual entry, saved as a draft (posting is a separate step with its own permission). */
  async createEntry(ctx: CatalogContext, dto: CreateEntryDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = this.companyOf(scope, dto.company_id ?? null) ?? scope.ownCompanyId ?? null;
    const lines = normalizeLines(dto.lines.map((l) => ({ ...l, debit: Number(l.debit ?? 0), credit: Number(l.credit ?? 0) })));
    if (!lines.length) throw new BadRequestException('Add at least one line with an amount');
    const chart = await this.ledger.chartCompany(conn, companyId);
    await this.checkAccounts(conn, lines, chart);
    const [j] = await conn.query(`SELECT * FROM account_journals WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2`, [dto.journal_id, chart]);
    if (!j) throw new BadRequestException('That journal is not in this company\'s chart');
    const id = await conn.transaction(async (m) => {
      const [e] = await m.query(
        `INSERT INTO journal_entries (journal_id, entry_date, ref, partner_id, company_id, branch_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [j.id, dto.entry_date, dto.ref ?? null, dto.partner_id ?? null, companyId, dto.branch_id ?? null, ctx.user?.sub ?? null],
      );
      await this.ledger.insertItems(m, e.id, lines, dto.partner_id ?? null, companyId, dto.branch_id ?? null);
      return e.id as string;
    });
    return this.getEntry(ctx, id);
  }

  async updateEntry(ctx: CatalogContext, id: string, dto: UpdateEntryDto) {
    const { conn, scope } = await this.open(ctx);
    const e = await this.findEntry(conn, scope, id);
    if (e.state !== 'draft') throw new BadRequestException('A posted entry cannot be changed; reverse it instead');
    const chart = await this.ledger.chartCompany(conn, e.company_id);
    const lines = dto.lines ? normalizeLines(dto.lines.map((l) => ({ ...l, debit: Number(l.debit ?? 0), credit: Number(l.credit ?? 0) }))) : null;
    if (lines) await this.checkAccounts(conn, lines, chart);
    await conn.transaction(async (m) => {
      await m.query(
        `UPDATE journal_entries SET entry_date = COALESCE($2, entry_date), ref = COALESCE($3, ref), partner_id = COALESCE($4, partner_id),
                updated_at = now() WHERE id = $1`,
        [id, dto.entry_date ?? null, dto.ref ?? null, dto.partner_id ?? null],
      );
      if (lines) {
        await m.query(`DELETE FROM journal_items WHERE entry_id = $1`, [id]);
        await this.ledger.insertItems(m, id, lines, dto.partner_id ?? e.partner_id ?? null, e.company_id, e.branch_id);
      }
    });
    return this.getEntry(ctx, id);
  }

  async deleteEntry(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const e = await this.findEntry(conn, scope, id);
    if (e.state !== 'draft') throw new BadRequestException('A posted entry cannot be deleted; reverse it instead');
    if (e.source_model) throw new BadRequestException('This entry belongs to a document; change the document instead');
    await conn.query(`DELETE FROM journal_entries WHERE id = $1`, [id]);
    return { deleted: true };
  }

  async postEntry(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const e = await this.findEntry(conn, scope, id);
    if (e.state !== 'draft') throw new BadRequestException('This entry is already posted');
    const items: Row[] = await conn.query(`SELECT account_id, debit, credit FROM journal_items WHERE entry_id = $1`, [id]);
    const problem = entryProblem(items.map((i) => ({ account_id: i.account_id, debit: Number(i.debit), credit: Number(i.credit) })));
    if (problem) throw new BadRequestException(problem);
    const settings = await this.ledger.settings(conn, e.company_id);
    if (!settings) throw new BadRequestException('Set up Accounting first');
    if (settings.lock_date && day(e.entry_date)! <= settings.lock_date) {
      throw new BadRequestException(`The period up to ${settings.lock_date} is locked; change the entry date`);
    }
    await conn.transaction(async (m) => {
      const [j] = await m.query(`SELECT * FROM account_journals WHERE id = $1`, [e.journal_id]);
      await this.ledger.postDraft(m, id, j, day(e.entry_date)!, ctx.user?.sub ?? null);
    });
    return this.getEntry(ctx, id);
  }

  async reverseEntry(ctx: CatalogContext, id: string, dto: ReverseEntryDto) {
    const { conn, scope } = await this.open(ctx);
    const e = await this.findEntry(conn, scope, id);
    if (String(e?.source_model ?? '').startsWith('asset_')) throw new BadRequestException('This entry belongs to a fixed asset; undo it from the asset');
    if (e?.source_model === 'tax_vat_settlement') throw new BadRequestException('This entry settles a filed VAT return; set the return back to draft instead');
    const reversalId = await conn.transaction((m) =>
      this.ledger.reverse(m, id, (dto.date ?? today()).slice(0, 10), dto.reason ?? null, ctx.user?.sub ?? null));
    return this.getEntry(ctx, reversalId);
  }

  // ── Fiscal periods ──────────────────────────────────────────────────────────

  async listFiscalPeriods(ctx: CatalogContext, q: ListFiscalPeriodsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'fp', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.state && q.state !== 'all') { params.push(q.state); where.push(`fp.state = $${params.length}`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return conn.query(`SELECT fp.*, fp.date_from::text AS date_from, fp.date_to::text AS date_to FROM account_fiscal_periods fp ${w} ORDER BY fp.date_from`, params);
  }

  async createFiscalPeriod(ctx: CatalogContext, dto: CreateFiscalPeriodDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = scope.ownCompanyId ?? null;
    if (dto.date_from > dto.date_to) throw new BadRequestException('The start date must be on or before the end date');
    try {
      const [fp] = await conn.query(
        `INSERT INTO account_fiscal_periods (name, date_from, date_to, company_id, branch_id) VALUES ($1, $2, $3, $4, $5) RETURNING *, date_from::text AS date_from, date_to::text AS date_to`,
        [dto.name.trim(), dto.date_from, dto.date_to, companyId, defaultRecordBranch(scope) ?? null],
      );
      return fp;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('A fiscal period with that date range already exists');
      throw e;
    }
  }

  async closeFiscalPeriod(ctx: CatalogContext, id: string) {
    const { conn } = await this.open(ctx);
    const [fp] = await conn.query(`SELECT * FROM account_fiscal_periods WHERE id = $1`, [id]);
    if (!fp) throw new NotFoundException('That fiscal period was not found');
    if (fp.state === 'closed') throw new BadRequestException('This period is already closed');
    await conn.query(`UPDATE account_fiscal_periods SET state = 'closed', closed_at = now(), closed_by = $2 WHERE id = $1`, [id, ctx.user?.sub ?? null]);
    await this.writeAuditLog(conn, 'fiscal_period_closed', { period_id: id, name: fp.name, date_from: day(fp.date_from), date_to: day(fp.date_to) }, ctx);
    return { ...fp, state: 'closed', date_from: day(fp.date_from), date_to: day(fp.date_to) };
  }

  async reopenFiscalPeriod(ctx: CatalogContext, id: string) {
    const { conn } = await this.open(ctx);
    const [fp] = await conn.query(`SELECT * FROM account_fiscal_periods WHERE id = $1`, [id]);
    if (!fp) throw new NotFoundException('That fiscal period was not found');
    if (fp.state === 'open') throw new BadRequestException('This period is already open');
    await conn.query(`UPDATE account_fiscal_periods SET state = 'open', closed_at = NULL, closed_by = NULL WHERE id = $1`, [id]);
    await this.writeAuditLog(conn, 'fiscal_period_reopened', { period_id: id, name: fp.name, date_from: day(fp.date_from), date_to: day(fp.date_to) }, ctx);
    return { ...fp, state: 'open', closed_at: null, closed_by: null, date_from: day(fp.date_from), date_to: day(fp.date_to) };
  }

  // ── Recurring entries ───────────────────────────────────────────────────────

  async listRecurringEntries(ctx: CatalogContext, q: ListRecurringQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'r', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.active === 'true') where.push('r.is_active');
    else if (q.active === 'false') where.push('NOT r.is_active');
    if (q.q) { params.push(`%${q.q}%`); where.push(`(r.name ILIKE $${params.length} OR r.ref ILIKE $${params.length})`); }
    const limit = Math.min(Math.max(Number(q.limit ?? 50), 1), 200);
    const page = Math.max(Number(q.page ?? 1), 1);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT COUNT(*)::int AS total FROM account_recurring_entries r ${w}`, params);
    const rows = await conn.query(
      `SELECT r.*, r.next_date::text AS next_date, r.end_date::text AS end_date, j.code AS journal_code, j.name AS journal_name
         FROM account_recurring_entries r JOIN account_journals j ON j.id = r.journal_id ${w}
        ORDER BY r.next_date LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async getRecurringEntry(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [r] = await conn.query(
      `SELECT r.*, r.next_date::text AS next_date, r.end_date::text AS end_date, j.code AS journal_code, j.name AS journal_name
         FROM account_recurring_entries r JOIN account_journals j ON j.id = r.journal_id WHERE r.id = $1`,
      [id],
    );
    if (!r || !isVisible(scope, r.company_id, r.branch_id)) throw new NotFoundException('That recurring entry was not found');
    const lines = await conn.query(
      `SELECT l.*, a.code AS account_code, a.name AS account_name FROM account_recurring_lines l
         JOIN account_accounts a ON a.id = l.account_id WHERE l.recurring_id = $1 ORDER BY l.sequence`,
      [id],
    );
    return { ...r, lines };
  }

  async createRecurringEntry(ctx: CatalogContext, dto: CreateRecurringEntryDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = scope.ownCompanyId ?? null;
    const chart = await this.ledger.chartCompany(conn, companyId);
    const lines = normalizeLines(dto.lines.map((l) => ({ ...l, account_id: l.account_id, debit: Number(l.debit ?? 0), credit: Number(l.credit ?? 0) })));
    const problem = entryProblem(lines);
    if (problem) throw new BadRequestException(problem);
    await this.checkAccounts(conn, lines, chart);
    const [j] = await conn.query(`SELECT * FROM account_journals WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2`, [dto.journal_id, chart]);
    if (!j) throw new BadRequestException("That journal is not in this company's chart");
    const id = await conn.transaction(async (m) => {
      const [r] = await m.query(
        `INSERT INTO account_recurring_entries (name, journal_id, ref, partner_id, frequency, next_date, end_date, remaining, company_id, branch_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [dto.name.trim(), j.id, dto.ref ?? null, dto.partner_id ?? null, dto.frequency, dto.next_date, dto.end_date ?? null,
          dto.remaining ?? null, companyId, defaultRecordBranch(scope) ?? null, ctx.user?.sub ?? null],
      );
      await this.insertRecurringLines(m, r.id, lines);
      return r.id as string;
    });
    return this.getRecurringEntry(ctx, id);
  }

  async updateRecurringEntry(ctx: CatalogContext, id: string, dto: UpdateRecurringEntryDto) {
    const { conn, scope } = await this.open(ctx);
    const existing = await this.getRecurringEntry(ctx, id);
    if (!existing) throw new NotFoundException('That recurring entry was not found');
    const chart = await this.ledger.chartCompany(conn, existing.company_id);
    if (dto.lines) {
      const lines = normalizeLines(dto.lines.map((l) => ({ ...l, debit: Number(l.debit ?? 0), credit: Number(l.credit ?? 0) })));
      const problem = entryProblem(lines);
      if (problem) throw new BadRequestException(problem);
      await this.checkAccounts(conn, lines, chart);
      await conn.transaction(async (m) => {
        await m.query(`DELETE FROM account_recurring_lines WHERE recurring_id = $1`, [id]);
        await this.insertRecurringLines(m, id, lines);
      });
    }
    await conn.query(
      `UPDATE account_recurring_entries SET
         name = COALESCE($2, name), journal_id = COALESCE($3, journal_id), ref = COALESCE($4, ref),
         partner_id = CASE WHEN $5::boolean THEN $6::uuid ELSE partner_id END,
         frequency = COALESCE($7, frequency), next_date = COALESCE($8::date, next_date),
         end_date = CASE WHEN $9::boolean THEN $10::date ELSE end_date END,
         remaining = CASE WHEN $11::boolean THEN $12::int ELSE remaining END,
         is_active = COALESCE($13, is_active), updated_at = now()
       WHERE id = $1`,
      [id, dto.name?.trim() ?? null, dto.journal_id ?? null, dto.ref ?? null,
        dto.partner_id !== undefined, dto.partner_id ?? null,
        dto.frequency ?? null, dto.next_date ?? null,
        dto.end_date !== undefined, dto.end_date ?? null,
        dto.remaining !== undefined, dto.remaining ?? null,
        dto.is_active ?? null],
    );
    return this.getRecurringEntry(ctx, id);
  }

  async deleteRecurringEntry(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [r] = await conn.query(`SELECT * FROM account_recurring_entries WHERE id = $1`, [id]);
    if (!r || !isVisible(scope, r.company_id, r.branch_id)) throw new NotFoundException('That recurring entry was not found');
    await conn.query(`DELETE FROM account_recurring_entries WHERE id = $1`, [id]);
    return { deleted: true };
  }

  private async insertRecurringLines(m: Queryable, recurringId: string, lines: EntryLine[]) {
    let seq = 0;
    for (const l of lines) {
      seq += 1;
      await m.query(
        `INSERT INTO account_recurring_lines (recurring_id, account_id, partner_id, label, debit, credit, sequence)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [recurringId, l.account_id, l.partner_id ?? null, l.label ?? null, l.debit, l.credit, seq],
      );
    }
  }

  /**
   * Posts overdue recurring entries. Called by the cron job in the module. Picks up entries whose
   * next_date <= today, creates a journal entry for each, advances next_date and decrements remaining.
   * Uses locked_at as a scheduler lock so two workers never post the same entry.
   */
  async runRecurringEntries(tenantId: string): Promise<number> {
    const conn = (await this.databaseService.getTenantConnectionById(tenantId)) as unknown as HookConnection;
    const now = today();
    const due: Row[] = await conn.query(
      `SELECT r.*, j.code AS journal_code FROM account_recurring_entries r
         JOIN account_journals j ON j.id = r.journal_id
        WHERE r.is_active AND r.next_date <= $1::date AND (r.end_date IS NULL OR r.next_date <= r.end_date)
          AND (r.remaining IS NULL OR r.remaining > 0)
          AND (r.locked_at IS NULL OR r.locked_at < now() - interval '5 minutes')
        FOR UPDATE SKIP LOCKED`,
      [now],
    );
    let posted = 0;
    for (const r of due) {
      await conn.query(`UPDATE account_recurring_entries SET locked_at = now() WHERE id = $1`, [r.id]);
      try {
        const lines: Row[] = await conn.query(`SELECT * FROM account_recurring_lines WHERE recurring_id = $1 ORDER BY sequence`, [r.id]);
        const entryLines: EntryLine[] = lines.map((l) => ({
          account_id: l.account_id, debit: Number(l.debit), credit: Number(l.credit), label: l.label, partner_id: l.partner_id,
        }));
        const entryId = await conn.transaction((m) =>
          this.ledger.record(m, {
            journalCode: r.journal_code, date: day(r.next_date)!, ref: r.ref, partnerId: r.partner_id,
            companyId: r.company_id, branchId: r.branch_id, lines: entryLines,
            source: { model: 'recurring_entry', id: r.id, version: day(r.next_date)! },
            userId: r.created_by,
          }),
        );
        const nextDate = advanceDate(day(r.next_date)!, r.frequency);
        const newRemaining = r.remaining != null ? Math.max(r.remaining - 1, 0) : null;
        const deactivate = newRemaining === 0 || (r.end_date != null && nextDate > day(r.end_date)!);
        await conn.query(
          `UPDATE account_recurring_entries SET next_date = $2, remaining = $3, is_active = $4, last_posted_at = now(), last_entry_id = $5, locked_at = NULL WHERE id = $1`,
          [r.id, nextDate, newRemaining, !deactivate, entryId],
        );
        posted++;
      } catch {
        await conn.query(`UPDATE account_recurring_entries SET locked_at = NULL WHERE id = $1`, [r.id]);
      }
    }
    return posted;
  }

  // ── Audit log ───────────────────────────────────────────────────────────────

  async auditLog(ctx: CatalogContext, q: AuditLogQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'l', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.from) { params.push(q.from); where.push(`l.created_at >= $${params.length}::date`); }
    if (q.to) { params.push(q.to); where.push(`l.created_at < ($${params.length}::date + 1)`); }
    if (q.action) { params.push(q.action); where.push(`l.action = $${params.length}`); }
    const limit = Math.min(Math.max(Number(q.limit ?? 50), 1), 200);
    const page = Math.max(Number(q.page ?? 1), 1);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT COUNT(*)::int AS total FROM account_audit_log l ${w}`, params);
    const rows = await conn.query(
      `SELECT l.*, u.full_name AS user_name FROM account_audit_log l
         LEFT JOIN users u ON u.id = l.user_id ${w}
        ORDER BY l.created_at DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  private async writeAuditLog(conn: Queryable, action: string, details: Record<string, unknown>, ctx: CatalogContext) {
    const { scope } = await this.open(ctx);
    await conn.query(
      `INSERT INTO account_audit_log (action, details, user_id, company_id, branch_id) VALUES ($1, $2, $3, $4, $5)`,
      [action, JSON.stringify(details), ctx.user?.sub ?? null, scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null],
    );
  }

  // ── Payment terms ──────────────────────────────────────────────────────────

  async listPaymentTerms(ctx: CatalogContext, q: PaymentTermsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 't', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.active === 'true') where.push('t.is_active');
    else if (q.active === 'false') where.push('NOT t.is_active');
    if (q.q) { params.push(`%${q.q}%`); where.push(`t.name ILIKE $${params.length}`); }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return conn.query(`SELECT t.* FROM account_payment_terms t ${w} ORDER BY t.name`, params);
  }

  async createPaymentTerm(ctx: CatalogContext, dto: CreatePaymentTermDto) {
    const { conn, scope } = await this.open(ctx);
    try {
      const [t] = await conn.query(
        `INSERT INTO account_payment_terms (name, due_days, discount_days, discount_percent, is_active, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [dto.name.trim(), dto.due_days, dto.discount_days ?? null, dto.discount_percent ?? null,
          dto.is_active ?? true, scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null],
      );
      return t;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`A payment term named "${dto.name}" already exists`);
      throw e;
    }
  }

  async updatePaymentTerm(ctx: CatalogContext, id: string, dto: UpdatePaymentTermDto) {
    const { conn, scope } = await this.open(ctx);
    const [t] = await conn.query(`SELECT * FROM account_payment_terms WHERE id = $1`, [id]);
    if (!t || !isVisible(scope, t.company_id, t.branch_id)) throw new NotFoundException('That payment term was not found');
    try {
      const [u] = await conn.query(
        `UPDATE account_payment_terms SET
           name = COALESCE($2, name), due_days = COALESCE($3, due_days),
           discount_days = CASE WHEN $4::boolean THEN $5::int ELSE discount_days END,
           discount_percent = CASE WHEN $6::boolean THEN $7::numeric ELSE discount_percent END,
           is_active = COALESCE($8, is_active), updated_at = now()
         WHERE id = $1 RETURNING *`,
        [id, dto.name?.trim() ?? null, dto.due_days ?? null,
          dto.discount_days !== undefined, dto.discount_days ?? null,
          dto.discount_percent !== undefined, dto.discount_percent ?? null,
          dto.is_active ?? null],
      );
      return u;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`A payment term with that name already exists`);
      throw e;
    }
  }

  // ── FX revaluation ────────────────────────────────────────────────────────

  async listFxRevaluations(ctx: CatalogContext, q: FxRevaluationsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'r', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    const limit = Math.min(Math.max(Number(q.limit ?? 50), 1), 200);
    const page = Math.max(Number(q.page ?? 1), 1);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT COUNT(*)::int AS total FROM account_fx_revaluations r ${w}`, params);
    const rows = await conn.query(
      `SELECT r.*, r.date::text AS date, r.rate_date::text AS rate_date FROM account_fx_revaluations r ${w}
        ORDER BY r.date DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  /**
   * Unrealised FX revaluation as of a date: for each reconcilable account and foreign currency, the
   * foreign balance at the latest rate on or before rate_date (currency_exchange_rates) minus its
   * ETB book value; the difference is posted on that account against FX gain or FX loss.
   */
  async runFxRevaluation(ctx: CatalogContext, dto: FxRevaluationDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = scope.ownCompanyId ?? null;
    const [done] = await conn.query(
      `SELECT id FROM account_fx_revaluations WHERE date = $1::date AND state = 'posted' AND company_id IS NOT DISTINCT FROM $2 LIMIT 1`,
      [dto.date, companyId],
    );
    if (done) throw new BadRequestException(`A revaluation is already posted for ${dto.date}; reverse its entry first to run it again`);
    const defaults = await this.ledger.defaults(conn, companyId);
    const fxGainAccount = defaults.fx_gain ?? defaults.income;
    const fxLossAccount = defaults.fx_loss ?? defaults.expense;
    const groups: Row[] = await conn.query(
      `SELECT i.account_id, upper(i.currency) AS currency, a.code AS account_code, a.name AS account_name,
              SUM(i.amount_currency) AS foreign_balance, SUM(i.debit - i.credit) AS book_balance
         FROM journal_items i
         JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
         JOIN account_accounts a ON a.id = i.account_id
        WHERE i.currency IS NOT NULL AND upper(i.currency) <> 'ETB' AND i.amount_currency IS NOT NULL
          AND a.reconcile = true
          AND e.entry_date <= $1::date
          AND (e.company_id IS NOT DISTINCT FROM $2 OR e.company_id IS NULL)
        GROUP BY i.account_id, upper(i.currency), a.code, a.name
       HAVING SUM(i.amount_currency) <> 0 OR SUM(i.debit - i.credit) <> 0`,
      [dto.date, companyId],
    );
    if (!groups.length) {
      return { message: 'No foreign-currency items to revalue', gain_amount: 0, loss_amount: 0 };
    }
    const rates = new Map<string, number>();
    for (const cur of [...new Set(groups.map((g) => String(g.currency)))]) {
      const [r] = await conn.query(
        `SELECT rate FROM currency_exchange_rates
          WHERE upper(from_currency) = $1 AND upper(to_currency) = 'ETB' AND rate_date <= $2::date
            AND (company_id IS NOT DISTINCT FROM $3 OR company_id IS NULL)
          ORDER BY rate_date DESC, (company_id IS NULL) LIMIT 1`,
        [cur, dto.rate_date, companyId],
      );
      if (r && Number(r.rate) > 0) rates.set(cur, Number(r.rate));
    }
    const missing = [...new Set(groups.map((g) => String(g.currency)))].filter((c) => !rates.has(c));
    if (missing.length) {
      throw new BadRequestException(`No exchange rate to ETB on or before ${dto.rate_date} for ${missing.join(', ')}: add it in Sales -> Settings -> Exchange rates`);
    }
    let totalGain = 0;
    let totalLoss = 0;
    const details: Record<string, unknown>[] = [];
    const lines: EntryLine[] = [];
    for (const g of groups) {
      const rate = rates.get(String(g.currency))!;
      const book = Number(g.book_balance);
      const revalued = Math.round(Number(g.foreign_balance) * rate * 100) / 100;
      const diff = Math.round((revalued - book) * 100) / 100;
      details.push({ account_id: g.account_id, account_code: g.account_code, currency: g.currency, foreign_balance: Number(g.foreign_balance),
        rate, book_value: book, revalued_value: revalued, diff });
      if (diff > 0) {
        totalGain += diff;
        lines.push({ account_id: g.account_id, debit: diff, credit: 0, label: `FX revaluation ${g.currency} @ ${rate}` });
      } else if (diff < 0) {
        totalLoss += -diff;
        lines.push({ account_id: g.account_id, debit: 0, credit: -diff, label: `FX revaluation ${g.currency} @ ${rate}` });
      }
    }
    totalGain = Math.round(totalGain * 100) / 100;
    totalLoss = Math.round(totalLoss * 100) / 100;
    if (totalGain > 0) lines.push({ account_id: fxGainAccount, debit: 0, credit: totalGain, label: 'FX unrealised gain' });
    if (totalLoss > 0) lines.push({ account_id: fxLossAccount, debit: totalLoss, credit: 0, label: 'FX unrealised loss' });
    if (!lines.length) {
      return { message: 'No gain or loss to record', gain_amount: 0, loss_amount: 0 };
    }
    const branchId = defaultRecordBranch(scope) ?? null;
    const reversalDate = firstOfNextMonth(dto.date);
    const result = await conn.transaction(async (m: Queryable) => {
      const entryId = await this.ledger.record(m, {
        journalCode: 'MISC', date: dto.date, ref: `FX revaluation as of ${dto.rate_date}`,
        companyId, branchId, lines,
        source: { model: 'fx_revaluation', id: dto.date, version: dto.rate_date },
        userId: ctx.user?.sub ?? null,
      });
      const reversalId = await this.ledger.reverse(m, entryId, reversalDate, 'Auto-reversal of unrealised FX revaluation', ctx.user?.sub ?? null);
      const [reval] = await m.query(
        `INSERT INTO account_fx_revaluations (date, rate_date, state, entry_id, reversal_entry_id, gain_amount, loss_amount, details, company_id, branch_id, created_by)
         VALUES ($1, $2, 'posted', $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *, date::text AS date, rate_date::text AS rate_date`,
        [dto.date, dto.rate_date, entryId, reversalId, totalGain, totalLoss, JSON.stringify(details),
          companyId, branchId, ctx.user?.sub ?? null],
      );
      return reval;
    });
    return result;
  }

  // ── Payroll bridge mappings ───────────────────────────────────────────────

  async listPayrollMappings(ctx: CatalogContext, q: PayrollMappingsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'm', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.active === 'true') where.push('m.is_active');
    else if (q.active === 'false') where.push('NOT m.is_active');
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return conn.query(
      `SELECT m.*, da.code AS debit_account_code, da.name AS debit_account_name,
              ca.code AS credit_account_code, ca.name AS credit_account_name
         FROM account_payroll_bridge_mappings m
         JOIN account_accounts da ON da.id = m.debit_account_id
         JOIN account_accounts ca ON ca.id = m.credit_account_id ${w}
        ORDER BY m.component_key`,
      params,
    );
  }

  async createPayrollMapping(ctx: CatalogContext, dto: CreatePayrollMappingDto) {
    const { conn, scope } = await this.open(ctx);
    try {
      const [m] = await conn.query(
        `INSERT INTO account_payroll_bridge_mappings (component_key, component_label, debit_account_id, credit_account_id, journal_code, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [dto.component_key.trim(), dto.component_label.trim(), dto.debit_account_id, dto.credit_account_id,
          dto.journal_code ?? 'MISC', scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null],
      );
      return m;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`A mapping for component "${dto.component_key}" already exists`);
      throw e;
    }
  }

  async updatePayrollMapping(ctx: CatalogContext, id: string, dto: UpdatePayrollMappingDto) {
    const { conn, scope } = await this.open(ctx);
    const [m] = await conn.query(`SELECT * FROM account_payroll_bridge_mappings WHERE id = $1`, [id]);
    if (!m || !isVisible(scope, m.company_id, m.branch_id)) throw new NotFoundException('That payroll mapping was not found');
    const [u] = await conn.query(
      `UPDATE account_payroll_bridge_mappings SET
         component_label = COALESCE($2, component_label),
         debit_account_id = COALESCE($3, debit_account_id),
         credit_account_id = COALESCE($4, credit_account_id),
         journal_code = COALESCE($5, journal_code),
         is_active = COALESCE($6, is_active), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, dto.component_label?.trim() ?? null, dto.debit_account_id ?? null, dto.credit_account_id ?? null,
        dto.journal_code ?? null, dto.is_active ?? null],
    );
    return u;
  }

  async deletePayrollMapping(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [m] = await conn.query(`SELECT * FROM account_payroll_bridge_mappings WHERE id = $1`, [id]);
    if (!m || !isVisible(scope, m.company_id, m.branch_id)) throw new NotFoundException('That payroll mapping was not found');
    await conn.query(`DELETE FROM account_payroll_bridge_mappings WHERE id = $1`, [id]);
    return { deleted: true };
  }

  // ── Recurring entries cron ──────────────────────────────────────────────────

  @Cron('30 1 * * *')
  async recurringTick(): Promise<void> {
    if (process.env.ENABLE_CRON !== 'true' || this.recurringRunning) return;
    this.recurringRunning = true;
    try {
      for (const t of (await this.databaseService.getAllTenants()) ?? []) {
        try {
          const conn = (await this.databaseService.getTenantConnectionById(t.id)) as unknown as HookConnection;
          const [ready] = await conn.query(`SELECT to_regclass('public.account_recurring_entries') IS NOT NULL AS ok`);
          if (!ready?.ok) continue;
          const [auto] = await conn.query(`SELECT bool_or(auto_post) AS on FROM account_settings`);
          if (!auto?.on) continue;
          const n = await this.runRecurringEntries(t.id);
          if (n) this.logger.log(`${t.slug ?? t.id}: posted ${n} recurring entries`);
        } catch (e) {
          this.logger.warn(`Recurring entries skipped for ${t.slug ?? t.id}: ${errorMessage(e)}`);
        }
      }
    } finally {
      this.recurringRunning = false;
    }
  }

  // ── Fleet bridge mappings (same pattern as payroll bridge) ──────────────────

  async listFleetMappings(ctx: CatalogContext, q: FleetMappingsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const where: string[] = [];
    const params: unknown[] = [];
    const f = companyFilter(scope, 'm', params.length + 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.active === 'true') where.push('m.is_active');
    else if (q.active === 'false') where.push('NOT m.is_active');
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return conn.query(
      `SELECT m.*, da.code AS debit_account_code, da.name AS debit_account_name,
              ca.code AS credit_account_code, ca.name AS credit_account_name
         FROM account_fleet_bridge_mappings m
         JOIN account_accounts da ON da.id = m.debit_account_id
         JOIN account_accounts ca ON ca.id = m.credit_account_id ${w}
        ORDER BY m.cost_type`,
      params,
    );
  }

  async createFleetMapping(ctx: CatalogContext, dto: CreateFleetMappingDto) {
    const { conn, scope } = await this.open(ctx);
    try {
      const [m] = await conn.query(
        `INSERT INTO account_fleet_bridge_mappings (cost_type, cost_label, debit_account_id, credit_account_id, journal_code, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [dto.cost_type.trim(), dto.cost_label.trim(), dto.debit_account_id, dto.credit_account_id,
          dto.journal_code ?? 'FLT', scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null],
      );
      return m;
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException(`A mapping for cost type "${dto.cost_type}" already exists`);
      throw e;
    }
  }

  async updateFleetMapping(ctx: CatalogContext, id: string, dto: UpdateFleetMappingDto) {
    const { conn, scope } = await this.open(ctx);
    const [m] = await conn.query(`SELECT * FROM account_fleet_bridge_mappings WHERE id = $1`, [id]);
    if (!m || !isVisible(scope, m.company_id, m.branch_id)) throw new NotFoundException('That fleet mapping was not found');
    const [u] = await conn.query(
      `UPDATE account_fleet_bridge_mappings SET
         cost_label = COALESCE($2, cost_label),
         debit_account_id = COALESCE($3, debit_account_id),
         credit_account_id = COALESCE($4, credit_account_id),
         journal_code = COALESCE($5, journal_code),
         is_active = COALESCE($6, is_active), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, dto.cost_label?.trim() ?? null, dto.debit_account_id ?? null, dto.credit_account_id ?? null,
        dto.journal_code ?? null, dto.is_active ?? null],
    );
    return u;
  }

  async deleteFleetMapping(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [m] = await conn.query(`SELECT * FROM account_fleet_bridge_mappings WHERE id = $1`, [id]);
    if (!m || !isVisible(scope, m.company_id, m.branch_id)) throw new NotFoundException('That fleet mapping was not found');
    await conn.query(`DELETE FROM account_fleet_bridge_mappings WHERE id = $1`, [id]);
    return { deleted: true };
  }

  // ── Journal entry attachments ──────────────────────────────────────────────

  /** The entry, if it exists and this user's company scope can see it. */
  private async visibleEntry(conn: Queryable, scope: CompanyScope, entryId: string) {
    const [entry] = await conn.query(`SELECT id, name, state, company_id, branch_id FROM journal_entries WHERE id = $1`, [entryId]);
    if (!entry || !isVisible(scope, entry.company_id, entry.branch_id)) throw new NotFoundException('Journal entry not found');
    return entry as { id: string; name: string | null; state: string; company_id: string | null; branch_id: string | null };
  }

  async listEntryAttachments(ctx: CatalogContext, entryId: string) {
    const { conn, scope } = await this.open(ctx);
    await this.visibleEntry(conn, scope, entryId);
    return conn.query(
      `SELECT a.id, a.entry_id, a.file_name, a.file_size, a.mime_type, a.uploaded_by, u.full_name AS uploaded_by_name, a.created_at
         FROM account_entry_attachments a LEFT JOIN users u ON u.id = a.uploaded_by
        WHERE a.entry_id = $1 ORDER BY a.created_at`,
      [entryId],
    );
  }

  /**
   * Keeps a supporting document (receipt, contract, bank advice) on a draft entry. The file is checked
   * by its first bytes and stored under a random name in a folder the web server never serves;
   * it is read back only through the download route, with the same permission and company scope.
   */
  async addEntryAttachment(ctx: CatalogContext, entryId: string, file: { data: Buffer; filename?: string } | null) {
    const { conn, scope } = await this.open(ctx);
    const entry = await this.visibleEntry(conn, scope, entryId);
    // A posted entry is part of the books: its documents are fixed with it (a trigger enforces this too).
    if (entry.state !== 'draft') throw new BadRequestException('Attach documents before posting; a posted entry keeps the ones it has');
    if (!file?.data?.length) throw new BadRequestException('Choose a file to attach');
    const original = path.basename(String(file.filename ?? 'attachment')).slice(0, 200) || 'attachment';
    const ext = path.extname(original).toLowerCase();
    const kind = sniffFile(file.data, ext);
    if (!kind) throw new BadRequestException('Attach a PDF, a picture (JPEG, PNG, GIF, WebP), an Office file, or a CSV or text file');
    const [{ n }] = await conn.query(`SELECT count(*)::int AS n FROM account_entry_attachments WHERE entry_id = $1`, [entryId]);
    if (n >= 20) throw new BadRequestException('An entry can have at most 20 attachments');
    const tenantDir = ctx.tenantId.replace(/[^a-zA-Z0-9-]/g, '');
    const stored = randomUploadName('je', ext || '.bin');
    const rel = path.join('.private', 'accounting', tenantDir, stored);
    try {
      const dir = path.join(getUploadsDir(), '.private', 'accounting', tenantDir);
      await fs.promises.mkdir(dir, { recursive: true });
      await fs.promises.writeFile(path.join(dir, stored), file.data);
    } catch (err) {
      throw new InternalServerErrorException(`The file could not be saved: ${(err as Error)?.message ?? 'storage error'}`);
    }
    const [a] = await conn.query(
      `INSERT INTO account_entry_attachments (entry_id, file_name, file_path, file_size, mime_type, uploaded_by, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, entry_id, file_name, file_size, mime_type, uploaded_by, created_at`,
      [entryId, original, rel, file.data.length, kind.mime, ctx.user?.sub ?? null, entry.company_id, entry.branch_id],
    );
    return a;
  }

  async entryAttachmentFile(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [a] = await conn.query(`SELECT * FROM account_entry_attachments WHERE id = $1`, [id]);
    if (!a) throw new NotFoundException('Attachment not found');
    await this.visibleEntry(conn, scope, a.entry_id);
    const root = path.resolve(getUploadsDir(), '.private', 'accounting');
    const full = path.resolve(getUploadsDir(), String(a.file_path));
    if (!full.startsWith(root + path.sep)) throw new NotFoundException('Attachment not found');
    const data = await fs.promises.readFile(full).catch(() => null);
    if (!data) throw new NotFoundException('The attached file is missing from storage');
    return { data, name: String(a.file_name), mime: String(a.mime_type || 'application/octet-stream') };
  }

  /** Removes an attachment from a draft entry; a posted entry keeps its supporting documents. */
  async removeEntryAttachment(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const [a] = await conn.query(`SELECT id, entry_id, file_name FROM account_entry_attachments WHERE id = $1`, [id]);
    if (!a) throw new NotFoundException('Attachment not found');
    const entry = await this.visibleEntry(conn, scope, a.entry_id);
    if (entry.state !== 'draft') throw new BadRequestException('A posted entry keeps its supporting documents');
    await conn.query(`DELETE FROM account_entry_attachments WHERE id = $1`, [id]);
    return { deleted: true };
  }

  /** Completed payroll runs with their salary payment status, newest first. */
  async listSalaryPayments(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    const rows: Row[] = await conn.query(
      `SELECT r.id, r.month, r.year, r.total_employees, r.total_net, r.company_id, r.branch_id,
              COALESCE(r.salary_payment_status, 'unpaid') AS salary_payment_status,
              r.salary_payment_date::text AS salary_payment_date, r.salary_payment_bank_account_id,
              a.code AS bank_account_code, a.name AS bank_account_name
         FROM payroll_runs r
         LEFT JOIN account_accounts a ON a.id = r.salary_payment_bank_account_id
        WHERE r.status = 'completed'
        ORDER BY r.year DESC, r.month DESC
        LIMIT 60`,
    );
    return rows.filter((r) => isVisible(scope, r.company_id, r.branch_id));
  }

  async confirmSalaryPayment(ctx: CatalogContext, runId: string, dto: { date: string; bank_account_id?: string }) {
    const { conn, scope } = await this.open(ctx);
    const [run] = await conn.query(
      `SELECT id, status, salary_payment_status, company_id, branch_id FROM payroll_runs WHERE id = $1`, [runId],
    );
    if (!run) throw new NotFoundException('Payroll run not found');
    if (!isVisible(scope, run.company_id, run.branch_id)) throw new NotFoundException('Payroll run not found');
    if (run.status !== 'completed') throw new BadRequestException('Only a completed payroll run can have its salary payment confirmed');
    if (run.salary_payment_status === 'paid') throw new BadRequestException('This salary payment has already been confirmed');
    const settings = await this.ledger.settings(conn, run.company_id ?? null);
    if (settings?.lock_date && dto.date <= settings.lock_date) {
      throw new BadRequestException(`The period up to ${settings.lock_date} is locked; choose a later date`);
    }
    if (dto.bank_account_id) {
      const [acct] = await conn.query(
        `SELECT id, account_type, is_active, company_id FROM account_accounts WHERE id = $1`, [dto.bank_account_id],
      );
      if (!acct) throw new BadRequestException('Bank account not found');
      if (!acct.is_active) throw new BadRequestException('Bank account is not active');
      if (acct.account_type !== 'asset_cash') throw new BadRequestException('Account must be a bank/cash account (asset_cash)');
      if (acct.company_id && run.company_id && acct.company_id !== run.company_id) {
        throw new BadRequestException('Bank account belongs to a different company');
      }
    }
    await conn.query(
      `UPDATE payroll_runs SET salary_payment_status = 'paid', salary_payment_date = $2,
              salary_payment_bank_account_id = $3, salary_payment_confirmed_by = $4
       WHERE id = $1`,
      [runId, dto.date, dto.bank_account_id ?? null, ctx.user?.sub ?? null],
    );
    await conn.query(
      `INSERT INTO account_audit_log (action, details, user_id, company_id, branch_id) VALUES ($1, $2, $3, $4, $5)`,
      ['salary_payment_confirmed', JSON.stringify({ run_id: runId, date: dto.date, bank_account_id: dto.bank_account_id ?? null }),
       ctx.user?.sub ?? null, run.company_id ?? scope.ownCompanyId ?? null, run.branch_id ?? defaultRecordBranch(scope) ?? null],
    );
    return { confirmed: true, run_id: runId, payment_date: dto.date };
  }

  async revertSalaryPayment(ctx: CatalogContext, runId: string) {
    const { conn, scope } = await this.open(ctx);
    const [run] = await conn.query(
      `SELECT id, salary_payment_status, salary_payment_date, company_id, branch_id FROM payroll_runs WHERE id = $1`, [runId],
    );
    if (!run) throw new NotFoundException('Payroll run not found');
    if (!isVisible(scope, run.company_id, run.branch_id)) throw new NotFoundException('Payroll run not found');
    if (run.salary_payment_status !== 'paid') throw new BadRequestException('This salary payment has not been confirmed');
    const today = new Date().toISOString().slice(0, 10);
    const [entry] = await conn.query(
      `SELECT id FROM journal_entries WHERE source_model = 'payroll_salary_payment' AND source_id = $1
         AND state = 'posted' AND reversed_entry_id IS NULL AND reversed_by_id IS NULL LIMIT 1`, [runId],
    );
    if (entry) {
      await conn.transaction((m: Queryable) => this.ledger.reverse(m, entry.id, today, 'salary payment reverted', ctx.user?.sub ?? null));
    }
    await conn.query(
      `UPDATE payroll_runs SET salary_payment_status = 'unpaid', salary_payment_date = NULL,
              salary_payment_bank_account_id = NULL, salary_payment_confirmed_by = NULL
       WHERE id = $1`,
      [runId],
    );
    await conn.query(
      `INSERT INTO account_audit_log (action, details, user_id, company_id, branch_id) VALUES ($1, $2, $3, $4, $5)`,
      ['salary_payment_reverted', JSON.stringify({ run_id: runId, original_date: run.salary_payment_date }),
       ctx.user?.sub ?? null, run.company_id ?? scope.ownCompanyId ?? null, run.branch_id ?? defaultRecordBranch(scope) ?? null],
    );
    return { reverted: true, run_id: runId };
  }
}
