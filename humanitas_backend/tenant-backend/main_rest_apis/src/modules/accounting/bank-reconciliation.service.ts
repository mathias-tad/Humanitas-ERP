import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, defaultRecordBranch, isVisible, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { cents, fromCents } from './accounting.rules';
import { AccountingService } from './accounting.service';
import { LedgerService } from './ledger.service';
import {
  autoMatches, camtToLines, matchRemainder, ofxToLines, parseCamt053, parseOfx, parseStatementCsv, rankCandidates,
  statementProblem, writeOffLines, type CsvMapping, type OpenItem,
} from './bank-reconciliation.rules';
import type { CreateReconciliationRuleDto, ImportCamtDto, ImportOfxDto, ReconciliationRulesQueryDto, UpdateReconciliationRuleDto } from './accounting.dto';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const BANK_TYPES = ['bank', 'cash'];

export interface StatementLineInput {
  date: string;
  label: string;
  ref?: string | null;
  partner_name?: string | null;
  partner_id?: string | null;
  amount: number;
}

/**
 * Bank reconciliation (featureslist §6): statements of bank and cash journals (imported from the
 * bank's CSV or typed), each line matched to the journal items already on the journal's account
 * (payments posted from Invoicing, POS, manual entries), the rest posted as a write-off (bank fee,
 * interest) in the journal. The database guards the matches (rule 24); this service decides.
 */
@Injectable()
export class BankReconciliationService {
  constructor(
    private readonly accounting: AccountingService,
    private readonly ledger: LedgerService,
  ) {}

  // ── Reading ──────────────────────────────────────────────────────────────────────

  private async journalRow(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [j] = await conn.query(
      `SELECT j.*, a.code AS account_code, a.name AS account_name FROM account_journals j
         LEFT JOIN account_accounts a ON a.id = j.default_account_id WHERE j.id = $1`,
      [id],
    );
    if (!j || !isVisible(scope, j.company_id)) throw new NotFoundException('That journal was not found');
    if (!BANK_TYPES.includes(j.journal_type)) throw new BadRequestException(`${j.code} is not a bank or cash journal`);
    if (!j.default_account_id) throw new BadRequestException(`${j.code} has no account (Accounting -> Journals)`);
    return j;
  }

  private async statementRow(conn: Queryable, scope: CompanyScope, id: string, lock = false): Promise<Row> {
    const [s] = await conn.query(
      `SELECT s.*, s.date::text AS date, j.code AS journal_code, j.name AS journal_name, j.default_account_id AS account_id,
              j.company_id AS journal_company_id
         FROM bank_statements s JOIN account_journals j ON j.id = s.journal_id WHERE s.id = $1 ${lock ? 'FOR UPDATE OF s' : ''}`,
      [id],
    );
    if (!s || !isVisible(scope, s.company_id, s.branch_id)) throw new NotFoundException('That statement was not found');
    return s;
  }

  private async lineRow(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [l] = await conn.query(
      `SELECT l.*, l.date::text AS date, s.state AS statement_state, s.journal_id, j.code AS journal_code,
              j.default_account_id AS account_id, s.company_id AS statement_company_id, s.branch_id AS statement_branch_id
         FROM bank_statement_lines l JOIN bank_statements s ON s.id = l.statement_id
         JOIN account_journals j ON j.id = s.journal_id WHERE l.id = $1`,
      [id],
    );
    if (!l || !isVisible(scope, l.statement_company_id, l.statement_branch_id)) throw new NotFoundException('That statement line was not found');
    return l;
  }

  /** Lines with what is matched: matched amount, reconciled, matches whose entry was reversed since (needs review). */
  private async linesOf(conn: Queryable, statementId: string): Promise<Row[]> {
    const rows: Row[] = await conn.query(
      `SELECT l.*, l.date::text AS date, c.name AS partner_display,
              COALESCE(m.matched, 0) AS matched, COALESCE(m.n, 0)::int AS match_count, COALESCE(m.broken, 0)::int AS broken
         FROM bank_statement_lines l
         LEFT JOIN contacts c ON c.id = l.partner_id
         LEFT JOIN (SELECT r.line_id, SUM(r.amount) AS matched, COUNT(*) AS n,
                           COUNT(*) FILTER (WHERE e.reversed_by_id IS NOT NULL OR e.state <> 'posted') AS broken
                      FROM bank_reconciliations r JOIN journal_items i ON i.id = r.journal_item_id
                      JOIN journal_entries e ON e.id = i.entry_id GROUP BY r.line_id) m ON m.line_id = l.id
        WHERE l.statement_id = $1 ORDER BY l.date, l.sequence, l.created_at`,
      [statementId],
    );
    return rows.map((r) => ({
      ...r,
      amount: fromCents(cents(r.amount)),
      matched: fromCents(cents(r.matched)),
      reconciled: cents(r.matched) === cents(r.amount) && r.match_count > 0,
      needs_review: r.broken > 0,
    }));
  }

  /** Bank and cash journals with their account, book balance and what waits. */
  async journals(ctx: CatalogContext) {
    const { conn, scope } = await this.accounting.open(ctx);
    const f = companyFilter(scope, 'j', 1);
    const rows: Row[] = await conn.query(
      `SELECT j.id, j.code, j.name, j.journal_type, j.company_id, j.default_account_id AS account_id,
              a.code AS account_code, a.name AS account_name,
              COALESCE((SELECT SUM(i.debit - i.credit) FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
                         WHERE i.account_id = j.default_account_id), 0) AS book_balance,
              (SELECT s.balance_end FROM bank_statements s WHERE s.journal_id = j.id ORDER BY s.date DESC, s.created_at DESC LIMIT 1) AS last_statement_balance,
              (SELECT s.date::text FROM bank_statements s WHERE s.journal_id = j.id ORDER BY s.date DESC, s.created_at DESC LIMIT 1) AS last_statement_date,
              (SELECT COUNT(*)::int FROM bank_statement_lines l WHERE l.journal_id = j.id
                  AND COALESCE((SELECT SUM(r.amount) FROM bank_reconciliations r WHERE r.line_id = l.id), 0) <> l.amount) AS lines_to_reconcile
         FROM account_journals j LEFT JOIN account_accounts a ON a.id = j.default_account_id
        WHERE j.journal_type = ANY($${f ? 2 : 1}::text[]) AND j.is_active ${f ? `AND ${f.sql}` : ''}
        ORDER BY j.code`,
      f ? [f.param, BANK_TYPES] : [BANK_TYPES],
    );
    return rows.map((r) => ({
      ...r,
      book_balance: fromCents(cents(r.book_balance)),
      last_statement_balance: r.last_statement_balance === null ? null : fromCents(cents(r.last_statement_balance)),
    }));
  }

  async listStatements(ctx: CatalogContext, q: { journal_id?: string; state?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    if (q.journal_id) { params.push(q.journal_id); where.push(`s.journal_id = $${params.length}`); }
    if (q.state) { params.push(q.state); where.push(`s.state = $${params.length}`); }
    const f = companyFilter(scope, 's', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const rows: Row[] = await conn.query(
      `SELECT s.id, s.name, s.date::text AS date, s.balance_start, s.balance_end, s.state, s.journal_id,
              j.code AS journal_code, j.name AS journal_name,
              COUNT(l.id)::int AS line_count,
              COUNT(l.id) FILTER (WHERE COALESCE((SELECT SUM(r.amount) FROM bank_reconciliations r WHERE r.line_id = l.id), 0) = l.amount)::int AS reconciled_count,
              COALESCE(SUM(l.amount), 0) AS lines_total
         FROM bank_statements s JOIN account_journals j ON j.id = s.journal_id
         LEFT JOIN bank_statement_lines l ON l.statement_id = s.id
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        GROUP BY s.id, j.code, j.name ORDER BY s.date DESC, s.created_at DESC LIMIT 200`,
      params,
    );
    return rows.map((r) => ({
      ...r,
      balance_start: fromCents(cents(r.balance_start)),
      balance_end: fromCents(cents(r.balance_end)),
      lines_total: fromCents(cents(r.lines_total)),
      difference: fromCents(cents(r.balance_end) - cents(r.balance_start) - cents(r.lines_total)),
    }));
  }

  async getStatement(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, id);
    const lines = await this.linesOf(conn, id);
    const total = lines.reduce((t, l) => t + cents(l.amount), 0);
    return {
      ...s,
      balance_start: fromCents(cents(s.balance_start)),
      balance_end: fromCents(cents(s.balance_end)),
      lines,
      lines_total: fromCents(total),
      computed_end: fromCents(cents(s.balance_start) + total),
      difference: fromCents(cents(s.balance_end) - cents(s.balance_start) - total),
      reconciled_count: lines.filter((l) => l.reconciled).length,
      problem: s.state === 'open' ? statementProblem(s as never, lines as never) : null,
    };
  }

  // ── Statements and lines ─────────────────────────────────────────────────────────

  async createStatement(ctx: CatalogContext, dto: { journal_id: string; date?: string; name?: string; balance_start?: number; balance_end?: number; notes?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const j = await this.journalRow(conn, scope, dto.journal_id);
    const date = (dto.date ?? today()).slice(0, 10);
    // The start balance follows on from the last statement of the journal.
    const [prev] = await conn.query(`SELECT balance_end FROM bank_statements WHERE journal_id = $1 ORDER BY date DESC, created_at DESC LIMIT 1`, [j.id]);
    const start = dto.balance_start ?? Number(prev?.balance_end ?? 0);
    const [s] = await conn.query(
      `INSERT INTO bank_statements (journal_id, name, date, balance_start, balance_end, notes, company_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [j.id, (dto.name ?? `${j.code} ${date.slice(0, 7)}`).trim().slice(0, 80), date, start, dto.balance_end ?? start, dto.notes ?? null, j.company_id ?? null, ctx.user?.sub ?? null],
    );
    return this.getStatement(ctx, s.id);
  }

  async updateStatement(ctx: CatalogContext, id: string, dto: { name?: string; date?: string; balance_start?: number; balance_end?: number; notes?: string | null }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, id);
    if (s.state !== 'open') throw new BadRequestException('The statement is confirmed; reopen it to change it');
    await conn.query(
      `UPDATE bank_statements SET name = COALESCE($2, name), date = COALESCE($3::date, date), balance_start = COALESCE($4, balance_start),
              balance_end = COALESCE($5, balance_end), notes = CASE WHEN $6::boolean THEN $7 ELSE notes END, updated_at = now() WHERE id = $1`,
      [id, dto.name?.trim().slice(0, 80) || null, dto.date ?? null, dto.balance_start ?? null, dto.balance_end ?? null, dto.notes !== undefined, dto.notes ?? null],
    );
    return this.getStatement(ctx, id);
  }

  async deleteStatement(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, id);
    if (s.state !== 'open') throw new BadRequestException('A confirmed statement cannot be deleted; reopen it first');
    const [m] = await conn.query(
      `SELECT COUNT(*)::int AS n FROM bank_reconciliations r JOIN bank_statement_lines l ON l.id = r.line_id WHERE l.statement_id = $1`, [id],
    );
    if (m.n) throw new BadRequestException('Undo the matches of this statement before deleting it');
    await conn.query(`DELETE FROM bank_statements WHERE id = $1`, [id]);
    return { deleted: true };
  }

  async addLine(ctx: CatalogContext, statementId: string, dto: StatementLineInput) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, statementId);
    if (s.state !== 'open') throw new BadRequestException('The statement is confirmed; reopen it to add lines');
    if (!cents(dto.amount)) throw new BadRequestException('The amount cannot be zero');
    await conn.query(
      `INSERT INTO bank_statement_lines (statement_id, journal_id, sequence, date, label, ref, partner_name, partner_id, amount)
       VALUES ($1, $2, (SELECT COALESCE(MAX(sequence), 0) + 1 FROM bank_statement_lines WHERE statement_id = $1), $3, $4, $5, $6, $7, $8)`,
      [statementId, s.journal_id, dto.date.slice(0, 10), dto.label.trim().slice(0, 300), dto.ref?.trim() || null, dto.partner_name?.trim() || null, dto.partner_id ?? null, fromCents(cents(dto.amount))],
    );
    return this.getStatement(ctx, statementId);
  }

  async updateLine(ctx: CatalogContext, lineId: string, dto: Partial<StatementLineInput>) {
    const { conn, scope } = await this.accounting.open(ctx);
    const l = await this.lineRow(conn, scope, lineId);
    const [m] = await conn.query(`SELECT COUNT(*)::int AS n FROM bank_reconciliations WHERE line_id = $1`, [lineId]);
    if (m.n) throw new BadRequestException('Undo the match before changing the line');
    if (dto.amount !== undefined && !cents(dto.amount)) throw new BadRequestException('The amount cannot be zero');
    await conn.query(
      `UPDATE bank_statement_lines SET date = COALESCE($2::date, date), label = COALESCE($3, label), ref = CASE WHEN $4::boolean THEN $5 ELSE ref END,
              partner_name = CASE WHEN $6::boolean THEN $7 ELSE partner_name END, partner_id = CASE WHEN $8::boolean THEN $9::uuid ELSE partner_id END,
              amount = COALESCE($10, amount) WHERE id = $1`,
      [lineId, dto.date ?? null, dto.label?.trim().slice(0, 300) || null, dto.ref !== undefined, dto.ref?.trim() || null,
        dto.partner_name !== undefined, dto.partner_name?.trim() || null, dto.partner_id !== undefined, dto.partner_id ?? null,
        dto.amount !== undefined ? fromCents(cents(dto.amount)) : null],
    );
    return this.getStatement(ctx, l.statement_id);
  }

  async deleteLine(ctx: CatalogContext, lineId: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const l = await this.lineRow(conn, scope, lineId);
    const [m] = await conn.query(`SELECT COUNT(*)::int AS n FROM bank_reconciliations WHERE line_id = $1`, [lineId]);
    if (m.n) throw new BadRequestException('Undo the match before deleting the line');
    await conn.query(`DELETE FROM bank_statement_lines WHERE id = $1`, [lineId]);
    return this.getStatement(ctx, l.statement_id);
  }

  /** Imports the bank's CSV into an open statement; lines already imported (same date, amount, text, reference) are skipped. */
  async importCsv(ctx: CatalogContext, statementId: string, dto: { csv: string; mapping?: CsvMapping; update_end_balance?: boolean }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, statementId);
    if (s.state !== 'open') throw new BadRequestException('The statement is confirmed; reopen it to import lines');
    let parsed;
    try {
      parsed = parseStatementCsv(dto.csv, dto.mapping ?? {});
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    let added = 0;
    let duplicates = 0;
    await conn.transaction(async (m) => {
      const [seq] = await m.query(`SELECT COALESCE(MAX(sequence), 0) AS n FROM bank_statement_lines WHERE statement_id = $1`, [statementId]);
      let n = Number(seq.n);
      for (const l of parsed.lines) {
        const r: Row[] = await m.query(
          `INSERT INTO bank_statement_lines (statement_id, journal_id, sequence, date, label, ref, partner_name, amount, import_key)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (journal_id, import_key) WHERE import_key IS NOT NULL DO NOTHING RETURNING id`,
          [statementId, s.journal_id, ++n, l.date, l.label, l.ref, l.partner_name, l.amount, l.import_key],
        );
        if (r.length) added++; else { duplicates++; n--; }
      }
      if (dto.update_end_balance !== false && added) {
        await m.query(
          `UPDATE bank_statements SET balance_end = balance_start + (SELECT COALESCE(SUM(amount), 0) FROM bank_statement_lines WHERE statement_id = $1),
                  updated_at = now() WHERE id = $1`,
          [statementId],
        );
      }
    });
    return { added, duplicates, errors: parsed.errors, mapping: parsed.mapping, statement: await this.getStatement(ctx, statementId) };
  }

  // ── Matching ─────────────────────────────────────────────────────────────────────

  /** Posted items on the journal's account that no statement line has matched yet (and whose entry stands). */
  private async openItems(conn: Queryable, accountId: string, opts: { from?: string; to?: string; q?: string } = {}): Promise<OpenItem[]> {
    const params: unknown[] = [accountId];
    const where = [`i.account_id = $1`, `e.state = 'posted'`, `e.reversed_by_id IS NULL`, `e.reversed_entry_id IS NULL`,
      `NOT EXISTS (SELECT 1 FROM bank_reconciliations r WHERE r.journal_item_id = i.id)`];
    if (opts.from) { params.push(opts.from); where.push(`e.entry_date >= $${params.length}::date`); }
    if (opts.to) { params.push(opts.to); where.push(`e.entry_date <= $${params.length}::date`); }
    if (opts.q) { params.push(`%${opts.q}%`); where.push(`(e.name ILIKE $${params.length} OR e.ref ILIKE $${params.length} OR i.label ILIKE $${params.length} OR c.name ILIKE $${params.length})`); }
    const rows: Row[] = await conn.query(
      `SELECT i.id, e.entry_date::text AS date, i.debit - i.credit AS amount, e.name AS entry_name, e.ref, i.label,
              COALESCE(i.partner_id, e.partner_id) AS partner_id, c.name AS partner_name, e.id AS entry_id
         FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id
         LEFT JOIN contacts c ON c.id = COALESCE(i.partner_id, e.partner_id)
        WHERE ${where.join(' AND ')} ORDER BY e.entry_date, e.name LIMIT 2000`,
      params,
    );
    return rows.map((r) => ({ ...r, amount: fromCents(cents(r.amount)) })) as OpenItem[];
  }

  /** Items that could be this line: same amount first, then partner, reference and date (rankCandidates). */
  async candidates(ctx: CatalogContext, lineId: string, q?: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const l = await this.lineRow(conn, scope, lineId);
    const items = await this.openItems(conn, l.account_id, q ? { q } : {});
    const ranked = rankCandidates(l as never, items, 30);
    // With a search, show what it finds even when nothing scores (the cashier knows the document).
    const list = q && !ranked.length ? items.slice(0, 30).map((i) => ({ ...i, score: 0, exact: cents(i.amount) === cents(l.amount) })) : ranked;
    return { line: { ...l, amount: fromCents(cents(l.amount)) }, candidates: list };
  }

  /**
   * Matches a line with journal items on the journal's account. What the items leave of the line is
   * posted in the journal against the write-off account (bank fee, interest), dated the line's date.
   */
  async reconcile(ctx: CatalogContext, lineId: string, dto: { item_ids?: string[]; write_off_account_id?: string | null; write_off_label?: string | null }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const l = await this.lineRow(conn, scope, lineId);
    if (l.statement_state !== 'open') throw new BadRequestException('The statement is confirmed; reopen it to change matches');
    const ids = [...new Set(dto.item_ids ?? [])];
    await conn.transaction(async (m) => {
      const [done] = await m.query(`SELECT COUNT(*)::int AS n FROM bank_reconciliations WHERE line_id = $1`, [lineId]);
      if (done.n) throw new ConflictException('This line is already matched; undo the match first');
      const items: Row[] = ids.length
        ? await m.query(
          `SELECT i.id, i.debit - i.credit AS amount, i.account_id, e.state, e.reversed_by_id, e.reversed_entry_id,
                  EXISTS (SELECT 1 FROM bank_reconciliations r WHERE r.journal_item_id = i.id) AS taken
             FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id WHERE i.id = ANY($1::uuid[]) FOR UPDATE OF i`,
          [ids],
        )
        : [];
      if (items.length !== ids.length) throw new BadRequestException('Some of the chosen items were not found');
      for (const it of items) {
        if (it.account_id !== l.account_id) throw new BadRequestException(`An item is not on ${l.journal_code}'s account`);
        if (it.state !== 'posted' || it.reversed_by_id || it.reversed_entry_id) throw new BadRequestException('An item belongs to an entry that is not posted or was reversed');
        if (it.taken) throw new ConflictException('An item is already matched with another bank line');
      }
      const remainder = matchRemainder(l.amount, items.map((i) => i.amount));
      let writeOffItem: string | null = null;
      if (remainder !== 0) {
        if (!dto.write_off_account_id) {
          throw new BadRequestException(
            `The chosen items leave ${fromCents(remainder)} of the line unmatched: add items, or choose an account for the difference (bank fee, interest)`,
          );
        }
        const chart = await this.ledger.chartCompany(m, l.statement_company_id ?? null);
        const [acc] = await m.query(`SELECT id FROM account_accounts WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2 AND is_active`, [dto.write_off_account_id, chart]);
        if (!acc) throw new BadRequestException('That account is not an active account of this chart');
        if (dto.write_off_account_id === l.account_id) throw new BadRequestException('The difference account cannot be the bank account itself');
        const label = (dto.write_off_label?.trim() || l.label).slice(0, 300);
        const entryId = await this.ledger.record(m, {
          journalCode: l.journal_code,
          date: l.date,
          ref: l.ref ?? label,
          partnerId: l.partner_id ?? null,
          companyId: l.statement_company_id ?? null,
          branchId: l.statement_branch_id ?? null,
          lines: writeOffLines(remainder, l.account_id, dto.write_off_account_id, label, l.partner_id ?? null),
          source: { model: 'bank_statement_line', id: l.id, version: `v1|${fromCents(remainder)}` },
          userId: ctx.user?.sub ?? null,
        });
        const [bi] = await m.query(`SELECT id FROM journal_items WHERE entry_id = $1 AND account_id = $2 LIMIT 1`, [entryId, l.account_id]);
        writeOffItem = bi.id;
        await m.query(`UPDATE bank_statement_lines SET write_off_entry_id = $2 WHERE id = $1`, [lineId, entryId]);
      }
      for (const it of items) {
        await m.query(`INSERT INTO bank_reconciliations (line_id, journal_item_id, amount, created_by) VALUES ($1, $2, $3, $4)`, [lineId, it.id, it.amount, ctx.user?.sub ?? null]);
      }
      if (writeOffItem) {
        await m.query(`INSERT INTO bank_reconciliations (line_id, journal_item_id, amount, created_by) VALUES ($1, $2, $3, $4)`, [lineId, writeOffItem, fromCents(remainder), ctx.user?.sub ?? null]);
      }
    });
    return this.getStatement(ctx, l.statement_id);
  }

  /** Undoes a line's match; the write-off entry, if any, is reversed (posted entries are never deleted). */
  async unreconcile(ctx: CatalogContext, lineId: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const l = await this.lineRow(conn, scope, lineId);
    if (l.statement_state !== 'open') throw new BadRequestException('The statement is confirmed; reopen it to change matches');
    await conn.transaction(async (m) => {
      await m.query(`DELETE FROM bank_reconciliations WHERE line_id = $1`, [lineId]);
      if (l.write_off_entry_id) {
        const [e] = await m.query(`SELECT state, reversed_by_id FROM journal_entries WHERE id = $1`, [l.write_off_entry_id]);
        if (e?.state === 'posted' && !e.reversed_by_id) {
          await this.ledger.reverse(m, l.write_off_entry_id, l.date > today() ? l.date : today(), 'bank match undone', ctx.user?.sub ?? null);
        }
        await m.query(`UPDATE bank_statement_lines SET write_off_entry_id = NULL WHERE id = $1`, [lineId]);
      }
    });
    return this.getStatement(ctx, l.statement_id);
  }

  /** Matches every line that has exactly one open item of its amount within 10 days (autoMatches). */
  async autoReconcile(ctx: CatalogContext, statementId: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, statementId);
    if (s.state !== 'open') throw new BadRequestException('The statement is confirmed');
    const lines = (await this.linesOf(conn, statementId)).filter((l) => l.match_count === 0);
    if (!lines.length) return { matched: 0, statement: await this.getStatement(ctx, statementId) };
    const dates = lines.map((l) => l.date).sort();
    const shift = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    const items = await this.openItems(conn, s.account_id, { from: shift(dates[0], -10), to: shift(dates[dates.length - 1], 10) });
    const pairs = autoMatches(lines as never, items, 10);
    let matched = 0;
    for (const p of pairs) {
      try {
        await this.reconcile(ctx, p.line_id, { item_ids: [p.item_id] });
        matched++;
      } catch {
        // Taken meanwhile, or changed: left for the user.
      }
    }
    return { matched, statement: await this.getStatement(ctx, statementId) };
  }

  async confirm(ctx: CatalogContext, statementId: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, statementId);
    if (s.state !== 'open') throw new BadRequestException('The statement is already confirmed');
    const lines = await this.linesOf(conn, statementId);
    const problem = statementProblem(s as never, lines as never);
    if (problem) throw new BadRequestException(problem);
    if (lines.some((l) => l.needs_review)) throw new BadRequestException('Some matches point to entries that were reversed since; undo and redo them');
    await conn.query(`UPDATE bank_statements SET state = 'confirmed', confirmed_at = now(), confirmed_by = $2, updated_at = now() WHERE id = $1`, [statementId, ctx.user?.sub ?? null]);
    return this.getStatement(ctx, statementId);
  }

  async reopen(ctx: CatalogContext, statementId: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, statementId);
    if (s.state !== 'confirmed') throw new BadRequestException('The statement is not confirmed');
    const settings = await this.ledger.settings(conn, s.journal_company_id ?? null);
    if (settings?.lock_date && s.date <= settings.lock_date) {
      throw new BadRequestException(`The statement is in the locked period (up to ${settings.lock_date})`);
    }
    await conn.query(`UPDATE bank_statements SET state = 'open', confirmed_at = NULL, confirmed_by = NULL, updated_at = now() WHERE id = $1`, [statementId]);
    return this.getStatement(ctx, statementId);
  }

  // ── Report ───────────────────────────────────────────────────────────────────────

  /**
   * Bank reconciliation report of a journal on a date: book balance, bank balance (the last statement
   * on or before the date), payments in the books not yet on a statement, statement lines not yet in
   * the books, and what is left unexplained.
   */
  async report(ctx: CatalogContext, journalId: string, asOf?: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const j = await this.journalRow(conn, scope, journalId);
    const date = (asOf ?? today()).slice(0, 10);
    const [book] = await conn.query(
      `SELECT COALESCE(SUM(i.debit - i.credit), 0) AS b FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
        WHERE i.account_id = $1 AND e.entry_date <= $2::date`,
      [j.default_account_id, date],
    );
    const [stmt] = await conn.query(
      `SELECT s.id, s.name, s.date::text AS date, s.balance_end, s.state FROM bank_statements s
        WHERE s.journal_id = $1 AND s.date <= $2::date ORDER BY s.date DESC, s.created_at DESC LIMIT 1`,
      [j.id, date],
    );
    const outstanding = await this.openItems(conn, j.default_account_id, { to: date });
    const unmatched: Row[] = await conn.query(
      `SELECT l.id, l.date::text AS date, l.label, l.ref, l.amount, l.statement_id, s.name AS statement_name
         FROM bank_statement_lines l JOIN bank_statements s ON s.id = l.statement_id
        WHERE l.journal_id = $1 AND l.date <= $2::date
          AND COALESCE((SELECT SUM(r.amount) FROM bank_reconciliations r WHERE r.line_id = l.id), 0) <> l.amount
        ORDER BY l.date`,
      [j.id, date],
    );
    const bookC = cents(book.b);
    const outC = outstanding.reduce((t, i) => t + cents(i.amount), 0);
    const unC = unmatched.reduce((t, l) => t + cents(l.amount), 0);
    const bankC = stmt ? cents(stmt.balance_end) : null;
    return {
      journal: { id: j.id, code: j.code, name: j.name, account_code: j.account_code, account_name: j.account_name },
      as_of: date,
      book_balance: fromCents(bookC),
      statement: stmt ? { id: stmt.id, name: stmt.name, date: stmt.date, state: stmt.state, balance_end: fromCents(cents(stmt.balance_end)) } : null,
      bank_balance: bankC === null ? null : fromCents(bankC),
      outstanding: outstanding.map((i) => ({ ...i })),
      outstanding_total: fromCents(outC),
      unmatched_lines: unmatched.map((l) => ({ ...l, amount: fromCents(cents(l.amount)) })),
      unmatched_total: fromCents(unC),
      // Bank = book - (in the books, not at the bank yet) + (at the bank, not in the books yet).
      adjusted_book_balance: fromCents(bookC - outC + unC),
      unexplained: bankC === null ? null : fromCents(bankC - (bookC - outC + unC)),
    };
  }

  // ── OFX import ──────────────────────────────────────────────────────────────

  async importOfx(ctx: CatalogContext, statementId: string, dto: ImportOfxDto) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, statementId);
    if (s.state !== 'open') throw new BadRequestException('This statement is confirmed; reopen it first');
    const result = parseOfx(dto.ofx);
    const lines = ofxToLines(result);
    if (!lines.length) throw new BadRequestException('No transactions found in the OFX file');
    const existing = await this.existingKeys(conn, statementId);
    let added = 0;
    for (const l of lines) {
      if (existing.has(l.import_key)) continue;
      await conn.query(
        `INSERT INTO bank_statement_lines (statement_id, date, label, ref, partner_name, amount, import_key) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [statementId, l.date, l.label, l.ref, l.partner_name, l.amount, l.import_key],
      );
      added++;
    }
    if (dto.update_end_balance !== false && result.balance != null) {
      await conn.query(`UPDATE bank_statements SET balance_end = $2, updated_at = now() WHERE id = $1`, [statementId, result.balance]);
    }
    return { imported: added, skipped_duplicates: lines.length - added, ofx_account: result.account_id, ofx_balance: result.balance };
  }

  // ── CAMT.053 import ─────────────────────────────────────────────────────────

  async importCamt(ctx: CatalogContext, statementId: string, dto: ImportCamtDto) {
    const { conn, scope } = await this.accounting.open(ctx);
    const s = await this.statementRow(conn, scope, statementId);
    if (s.state !== 'open') throw new BadRequestException('This statement is confirmed; reopen it first');
    const result = parseCamt053(dto.xml);
    const lines = camtToLines(result);
    if (!lines.length) throw new BadRequestException('No entries found in the CAMT.053 file');
    const existing = await this.existingKeys(conn, statementId);
    let added = 0;
    for (const l of lines) {
      if (existing.has(l.import_key)) continue;
      await conn.query(
        `INSERT INTO bank_statement_lines (statement_id, date, label, ref, partner_name, amount, import_key) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [statementId, l.date, l.label, l.ref, l.partner_name, l.amount, l.import_key],
      );
      added++;
    }
    if (dto.update_end_balance !== false && result.balance_closing != null) {
      await conn.query(`UPDATE bank_statements SET balance_end = $2, updated_at = now() WHERE id = $1`, [statementId, result.balance_closing]);
    }
    return { imported: added, skipped_duplicates: lines.length - added, camt_iban: result.iban, camt_balance: result.balance_closing };
  }

  private async existingKeys(conn: Queryable, statementId: string): Promise<Set<string>> {
    const rows: Row[] = await conn.query(
      `SELECT import_key FROM bank_statement_lines WHERE statement_id = $1 AND import_key IS NOT NULL`,
      [statementId],
    );
    return new Set(rows.map((r) => r.import_key));
  }

  // ── Reconciliation rules ────────────────────────────────────────────────────

  async listReconciliationRules(ctx: CatalogContext, q: ReconciliationRulesQueryDto) {
    const { conn, scope } = await this.accounting.open(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'r', 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.journal_id) { params.push(q.journal_id); where.push(`(r.journal_id = $${params.length} OR r.journal_id IS NULL)`); }
    if (q.active === 'true') where.push('r.is_active');
    else if (q.active === 'false') where.push('NOT r.is_active');
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return conn.query(
      `SELECT r.*, a.code AS account_code, a.name AS account_name
         FROM account_reconciliation_rules r JOIN account_accounts a ON a.id = r.account_id ${w}
        ORDER BY r.sequence, r.name`,
      params,
    );
  }

  async createReconciliationRule(ctx: CatalogContext, dto: CreateReconciliationRuleDto) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [r] = await conn.query(
      `INSERT INTO account_reconciliation_rules (name, journal_id, match_label, match_ref, match_partner, match_amount_min, match_amount_max, account_id, label, is_write_off, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
      [dto.name.trim(), dto.journal_id ?? null, dto.match_label ?? null, dto.match_ref ?? null, dto.match_partner ?? null,
        dto.match_amount_min ?? null, dto.match_amount_max ?? null, dto.account_id, dto.label ?? 'Auto-reconciled',
        dto.is_write_off ?? true, scope.ownCompanyId ?? null, defaultRecordBranch(scope) ?? null, ctx.user?.sub ?? null],
    );
    return r;
  }

  async updateReconciliationRule(ctx: CatalogContext, id: string, dto: UpdateReconciliationRuleDto) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [r] = await conn.query(`SELECT * FROM account_reconciliation_rules WHERE id = $1`, [id]);
    if (!r || !isVisible(scope, r.company_id, r.branch_id)) throw new NotFoundException('That reconciliation rule was not found');
    const [u] = await conn.query(
      `UPDATE account_reconciliation_rules SET
         name = COALESCE($2, name), journal_id = CASE WHEN $3::boolean THEN $4::uuid ELSE journal_id END,
         match_label = CASE WHEN $5::boolean THEN $6 ELSE match_label END,
         match_ref = CASE WHEN $7::boolean THEN $8 ELSE match_ref END,
         match_partner = CASE WHEN $9::boolean THEN $10 ELSE match_partner END,
         match_amount_min = CASE WHEN $11::boolean THEN $12::numeric ELSE match_amount_min END,
         match_amount_max = CASE WHEN $13::boolean THEN $14::numeric ELSE match_amount_max END,
         account_id = COALESCE($15, account_id), label = COALESCE($16, label),
         is_write_off = COALESCE($17, is_write_off), is_active = COALESCE($18, is_active), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [id, dto.name?.trim() ?? null,
        dto.journal_id !== undefined, dto.journal_id ?? null,
        dto.match_label !== undefined, dto.match_label ?? null,
        dto.match_ref !== undefined, dto.match_ref ?? null,
        dto.match_partner !== undefined, dto.match_partner ?? null,
        dto.match_amount_min !== undefined, dto.match_amount_min ?? null,
        dto.match_amount_max !== undefined, dto.match_amount_max ?? null,
        dto.account_id ?? null, dto.label ?? null,
        dto.is_write_off ?? null, dto.is_active ?? null],
    );
    return u;
  }

  async deleteReconciliationRule(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const [r] = await conn.query(`SELECT * FROM account_reconciliation_rules WHERE id = $1`, [id]);
    if (!r || !isVisible(scope, r.company_id, r.branch_id)) throw new NotFoundException('That reconciliation rule was not found');
    await conn.query(`DELETE FROM account_reconciliation_rules WHERE id = $1`, [id]);
    return { deleted: true };
  }
}
