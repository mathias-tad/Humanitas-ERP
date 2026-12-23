import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { AccountingService } from './accounting.service';
import { LedgerService } from './ledger.service';
import {
  CASH_MOVE_KIND_LABELS, EXPENSE_ACCOUNT_TYPES, MONEY_ACCOUNT_TYPES, cashMoveLines, cashMoveProblem, overdrawnWarning, type MoveAccount,
} from './cash-moves.rules';
import type { CancelCashMoveDto, CashAccountsQueryDto, CreateCashMoveDto, ListCashMovesQueryDto } from './cash-moves.dto';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);

/**
 * Internal transfers and petty cash expenses (featureslist §5 Treasury). A transfer posts to the
 * MISC journal, an expense to the cash journal; both are cancelled by reversing their entry.
 * Money accounts are the chart's bank, cash and mobile money accounts (type asset_cash).
 */
@Injectable()
export class CashMovesService {
  constructor(
    private readonly accounting: AccountingService,
    private readonly ledger: LedgerService,
  ) {}

  private async companyOf(conn: Queryable, scope: CompanyScope): Promise<string | null> {
    const c = defaultRecordCompany(scope) ?? scope.ownCompanyId;
    if (c) return c;
    const [d] = await conn.query(`SELECT id FROM companies ORDER BY is_default DESC NULLS LAST, created_at LIMIT 1`).catch(() => [] as Row[]);
    return d?.id ?? null;
  }

  private async account(conn: Queryable, chart: string | null, id: string): Promise<MoveAccount | null> {
    const [a] = await conn.query(
      `SELECT id, code, name, account_type, is_active FROM account_accounts WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2`,
      [id, chart],
    );
    return a ?? null;
  }

  private async balance(conn: Queryable, accountId: string, asOf: string): Promise<number> {
    const [r] = await conn.query(
      `SELECT COALESCE(SUM(i.debit - i.credit), 0) AS balance FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id
        WHERE i.account_id = $1 AND e.state = 'posted' AND e.entry_date <= $2`,
      [accountId, asOf],
    );
    return Number(r?.balance ?? 0);
  }

  /** The bank, cash and mobile money accounts with their balance, and the expense accounts petty cash can use. */
  async accounts(ctx: CatalogContext, q: CashAccountsQueryDto) {
    const { conn, scope } = await this.accounting.open(ctx);
    const company = await this.companyOf(conn, scope);
    const chart = await this.ledger.chartCompany(conn, company);
    const asOf = q.as_of ?? today();
    const money: Row[] = await conn.query(
      `SELECT a.id, a.code, a.name, a.account_type, a.is_active,
              COALESCE((SELECT SUM(i.debit - i.credit) FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id
                         WHERE i.account_id = a.id AND e.state = 'posted' AND e.entry_date <= $3), 0) AS balance,
              (SELECT j.code FROM account_journals j WHERE j.default_account_id = a.id AND j.is_active LIMIT 1) AS journal_code
         FROM account_accounts a
        WHERE a.company_id IS NOT DISTINCT FROM $1 AND a.account_type = ANY($2::text[]) AND a.is_active
        ORDER BY a.code`,
      [chart, MONEY_ACCOUNT_TYPES, asOf],
    );
    const expense: Row[] = await conn.query(
      `SELECT id, code, name, account_type FROM account_accounts
        WHERE company_id IS NOT DISTINCT FROM $1 AND account_type = ANY($2::text[]) AND is_active ORDER BY code`,
      [chart, EXPENSE_ACCOUNT_TYPES],
    );
    return {
      as_of: asOf,
      money: money.map((a) => ({ ...a, balance: Number(a.balance) })),
      expense,
      total: Math.round(money.reduce((s, a) => s + Number(a.balance), 0) * 100) / 100,
    };
  }

  async create(ctx: CatalogContext, dto: CreateCashMoveDto) {
    const { conn, scope } = await this.accounting.open(ctx);
    const company = await this.companyOf(conn, scope);
    const chart = await this.ledger.chartCompany(conn, company);
    const date = dto.date ?? today();
    const from = await this.account(conn, chart, dto.from_account_id);
    const to = await this.account(conn, chart, dto.to_account_id);
    const problem = cashMoveProblem({ kind: dto.kind, amount: dto.amount, tax_amount: dto.tax_amount, date, from, to });
    if (problem) throw new BadRequestException(problem);
    const warning = overdrawnWarning(from!, await this.balance(conn, from!.id, date), dto.amount);
    if (dto.partner_id) {
      const [p] = await conn.query(`SELECT id, company_id FROM contacts WHERE id = $1`, [dto.partner_id]);
      if (!p || !isVisible(scope, p.company_id)) throw new NotFoundException('That contact was not found');
    }
    const defaults = (Number(dto.tax_amount ?? 0) > 0) ? await this.ledger.defaults(conn, company) : null;
    const label = (blank(dto.memo) as string | null) ?? (dto.kind === 'transfer'
      ? `Transfer ${from!.code} -> ${to!.code}`
      : `${to!.name}${dto.payee ? ` (${dto.payee.trim()})` : ''}`);
    const branch = defaultRecordBranch(scope) ?? null;
    let id = '';
    await conn.transaction(async (m) => {
      const [row] = await m.query(
        `INSERT INTO account_cash_moves (kind, move_date, from_account_id, to_account_id, amount, tax_amount, payee, partner_id, reference, memo,
                company_id, branch_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
        [dto.kind, date, from!.id, to!.id, dto.amount, dto.kind === 'expense' ? dto.tax_amount ?? 0 : 0, blank(dto.payee), dto.partner_id ?? null,
          blank(dto.reference), blank(dto.memo), company, branch, ctx.user?.sub ?? null],
      );
      id = row.id;
      const entryId = await this.ledger.record(m, {
        journalCode: dto.kind === 'transfer' ? 'MISC' : 'CSH',
        date,
        ref: [blank(dto.reference), label].filter(Boolean).join(' · ').slice(0, 300),
        partnerId: dto.partner_id ?? null,
        companyId: company,
        branchId: branch,
        lines: cashMoveLines({
          kind: dto.kind, amount: dto.amount, tax_amount: dto.tax_amount, fromAccountId: from!.id, toAccountId: to!.id,
          vatInputAccountId: defaults?.vat_input ?? null, label: label.slice(0, 300), partnerId: dto.partner_id ?? null,
        }),
        source: { model: 'account_cash_move', id, version: 'v1' },
        userId: ctx.user?.sub ?? null,
      });
      const [e] = await m.query(`SELECT name FROM journal_entries WHERE id = $1`, [entryId]);
      await m.query(`UPDATE account_cash_moves SET entry_id = $2, name = $3, updated_at = now() WHERE id = $1`, [id, entryId, e?.name ?? null]);
    });
    const saved = await this.get(ctx, id);
    return warning ? { ...saved, warning } : saved;
  }

  private async find(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [r] = await conn.query(`SELECT * FROM account_cash_moves WHERE id = $1`, [id]);
    if (!r || !isVisible(scope, r.company_id, r.branch_id)) throw new NotFoundException('That transfer or expense was not found');
    return r;
  }

  private select(where: string) {
    return `SELECT m.id, m.kind, m.name, m.state, to_char(m.move_date, 'YYYY-MM-DD') AS move_date, m.amount, m.tax_amount, m.payee, m.partner_id,
                   c.name AS partner_name, m.reference, m.memo, m.entry_id, m.reversal_entry_id, m.cancelled_at, m.cancel_reason, m.created_at,
                   m.from_account_id, fa.code AS from_code, fa.name AS from_name, m.to_account_id, ta.code AS to_code, ta.name AS to_name,
                   re.name AS reversal_name
              FROM account_cash_moves m
              JOIN account_accounts fa ON fa.id = m.from_account_id
              JOIN account_accounts ta ON ta.id = m.to_account_id
              LEFT JOIN contacts c ON c.id = m.partner_id
              LEFT JOIN journal_entries re ON re.id = m.reversal_entry_id
             ${where}`;
  }

  private shape(r: Row): Row {
    return { ...r, amount: Number(r.amount), tax_amount: Number(r.tax_amount), kind_label: CASH_MOVE_KIND_LABELS[r.kind as 'transfer'] ?? r.kind };
  }

  async get(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.accounting.open(ctx);
    await this.find(conn, scope, id);
    const [r] = await conn.query(this.select('WHERE m.id = $1'), [id]);
    return this.shape(r);
  }

  async list(ctx: CatalogContext, q: ListCashMovesQueryDto) {
    const { conn, scope } = await this.accounting.open(ctx);
    const params: unknown[] = [q.kind ?? null, q.account_id ?? null, q.from ?? null, q.to ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      '($1::text IS NULL OR m.kind = $1)',
      '($2::uuid IS NULL OR m.from_account_id = $2 OR m.to_account_id = $2)',
      '($3::date IS NULL OR m.move_date >= $3)',
      '($4::date IS NULL OR m.move_date <= $4)',
      '($5::text IS NULL OR m.name ILIKE $5 OR m.payee ILIKE $5 OR m.reference ILIKE $5 OR m.memo ILIKE $5)',
    ];
    const f = companyFilter(scope, 'm', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM account_cash_moves m ${w}`, params);
    const data: Row[] = await conn.query(
      `${this.select(w)} ORDER BY m.move_date DESC, m.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    const [sums] = await conn.query(
      `SELECT COALESCE(SUM(m.amount) FILTER (WHERE m.kind = 'expense' AND m.state = 'posted'), 0) AS expenses,
              COALESCE(SUM(m.amount) FILTER (WHERE m.kind = 'transfer' AND m.state = 'posted'), 0) AS transfers
         FROM account_cash_moves m ${w}`,
      params,
    );
    return { data: data.map((r) => this.shape(r)), meta: { page, limit, total }, totals: { expenses: Number(sums.expenses), transfers: Number(sums.transfers) } };
  }

  /** Cancels by reversing the entry (dated today, or the first open day after a lock). */
  async cancel(ctx: CatalogContext, id: string, dto: CancelCashMoveDto) {
    const { conn, scope } = await this.accounting.open(ctx);
    const r = await this.find(conn, scope, id);
    if (r.state === 'cancelled') throw new BadRequestException(`${r.name ?? 'This'} is already cancelled`);
    await conn.transaction(async (m) => {
      const [locked] = await m.query(`SELECT state, entry_id FROM account_cash_moves WHERE id = $1 FOR UPDATE`, [id]);
      if (locked.state === 'cancelled') throw new BadRequestException(`${r.name ?? 'This'} is already cancelled`);
      const reversal = locked.entry_id ? await this.ledger.reverse(m, locked.entry_id, today(), blank(dto.reason) as string | null, ctx.user?.sub ?? null) : null;
      await m.query(
        `UPDATE account_cash_moves SET state = 'cancelled', reversal_entry_id = $2, cancelled_at = now(), cancel_reason = $3, updated_at = now() WHERE id = $1`,
        [id, reversal, blank(dto.reason)],
      );
    });
    return this.get(ctx, id);
  }
}
