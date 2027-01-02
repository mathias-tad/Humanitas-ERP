import { BadRequestException, Injectable } from '@nestjs/common';
import type { Queryable } from '../../common/records/record-scope';
import { entryName, entryProblem, normalizeLines, postingDate, type EntryLine } from './accounting.rules';
import { DEFAULT_ACCOUNT_KEY_LIST, type DefaultAccountKey } from './chart-template';

type Row = Record<string, any>;

export interface RecordEntryInput {
  /** Journal code (SAL, PUR, CSH, BNK, MOB, MISC) in the entry's company chart. */
  journalCode: string;
  date: string;
  ref?: string | null;
  partnerId?: string | null;
  companyId: string | null;
  branchId: string | null;
  lines: EntryLine[];
  source?: { model: string; id: string; version: string } | null;
  reversedEntryId?: string | null;
  userId?: string | null;
}

export interface AccountingSettingsRow {
  id: string;
  start_date: string;
  lock_date: string | null;
  fiscal_year_end_month: number;
  fiscal_year_end_day: number;
  auto_post: boolean;
  /** manual: stock is not posted; perpetual: valued stock moves post from inventory_valuation_start. */
  inventory_valuation?: 'manual' | 'perpetual';
  inventory_valuation_start?: string | null;
  pos_daily_summary?: boolean;
  company_id: string | null;
}

/**
 * SQL condition: the rows of `alias` that belong to the books of the settings of `companyId`. A
 * company with its own settings row has its own books; the shared settings (company NULL) cover
 * every row without a company and every company without its own settings. `param` is the
 * placeholder number of companyId (only used for a company's own books).
 */
export function booksCondition(alias: string, companyId: string | null, param: number): { sql: string; params: unknown[] } {
  if (companyId) return { sql: `${alias}.company_id = $${param}`, params: [companyId] };
  return {
    sql: `(${alias}.company_id IS NULL OR ${alias}.company_id NOT IN (SELECT company_id FROM account_settings WHERE company_id IS NOT NULL))`,
    params: [],
  };
}

const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

/**
 * The posting engine every part of Accounting and every bridge uses. An entry is created as a draft
 * with its items, numbered and posted in one transaction; the database refuses it unless it is
 * balanced and outside the locked period (20261219000100_accounting.sql). A company uses its own
 * chart when it has one, else the shared chart (company NULL).
 */
@Injectable()
export class LedgerService {
  /** The settings of a company, else the shared ones, else null (Accounting not set up). */
  async settings(conn: Queryable, companyId: string | null): Promise<AccountingSettingsRow | null> {
    const rows: Row[] = await conn.query(
      `SELECT *, start_date::text AS start_date, lock_date::text AS lock_date, inventory_valuation_start::text AS inventory_valuation_start FROM account_settings WHERE company_id IS NOT DISTINCT FROM $1 OR company_id IS NULL
        ORDER BY (company_id IS NULL) LIMIT 1`,
      [companyId],
    );
    const s = rows[0];
    if (!s) return null;
    return {
      ...s, start_date: day(s.start_date) as string, lock_date: day(s.lock_date),
      inventory_valuation: s.inventory_valuation ?? 'manual', inventory_valuation_start: day(s.inventory_valuation_start),
    } as AccountingSettingsRow;
  }

  /** Which chart a company uses: its own when it has accounts, else the shared one. */
  async chartCompany(conn: Queryable, companyId: string | null): Promise<string | null> {
    if (!companyId) return null;
    const [own] = await conn.query(`SELECT 1 FROM account_accounts WHERE company_id = $1 LIMIT 1`, [companyId]);
    return own ? companyId : null;
  }

  /** Default accounts (receivable, vat_output ...) of the company's chart. */
  async defaults(conn: Queryable, companyId: string | null): Promise<Record<DefaultAccountKey, string>> {
    const chart = await this.chartCompany(conn, companyId);
    const rows: Row[] = await conn.query(
      `SELECT key, account_id FROM account_defaults WHERE company_id IS NOT DISTINCT FROM $1`,
      [chart],
    );
    const map = Object.fromEntries(rows.map((r) => [r.key, r.account_id])) as Record<DefaultAccountKey, string>;
    const missing = DEFAULT_ACCOUNT_KEY_LIST.filter((k) => !map[k]);
    if (missing.length) {
      throw new BadRequestException(`Accounting is missing default accounts: ${missing.join(', ')} (Accounting -> Settings)`);
    }
    return map;
  }

  async journal(conn: Queryable, companyId: string | null, code: string): Promise<Row> {
    const chart = await this.chartCompany(conn, companyId);
    const [j] = await conn.query(
      `SELECT * FROM account_journals WHERE company_id IS NOT DISTINCT FROM $1 AND code = $2 AND is_active`,
      [chart, code],
    );
    if (!j) throw new BadRequestException(`The ${code} journal is missing (Accounting -> Journals)`);
    return j;
  }

  /** Next entry number of a journal for a year (one row per journal and year, updated atomically). */
  async nextName(m: Queryable, journal: Row, date: string): Promise<string> {
    const year = Number(date.slice(0, 4));
    const [r] = await m.query(
      `INSERT INTO account_sequences (journal_id, year, next_number, company_id) VALUES ($1, $2, 2, $3)
       ON CONFLICT (journal_id, year) DO UPDATE SET next_number = account_sequences.next_number + 1
       RETURNING next_number - 1 AS n`,
      [journal.id, year, journal.company_id ?? null],
    );
    return entryName(journal.code, year, Number(r.n));
  }

  /**
   * Records a posted entry inside the caller's transaction `m`. The date moves to the first open
   * day when it falls in a locked period. Returns the entry id.
   */
  async record(m: Queryable, input: RecordEntryInput): Promise<string> {
    const lines = normalizeLines(input.lines);
    const problem = entryProblem(lines);
    if (problem) throw new BadRequestException(problem);
    const settings = await this.settings(m, input.companyId);
    if (!settings) throw new BadRequestException('Accounting is not set up (Accounting -> Settings -> Set up)');
    const date = postingDate(input.date, settings.lock_date);
    const journal = await this.journal(m, input.companyId, input.journalCode);
    const ref = date !== input.date.slice(0, 10) ? `${input.ref ?? ''} (dated ${input.date.slice(0, 10)}, period locked)`.trim() : input.ref ?? null;
    const [e] = await m.query(
      `INSERT INTO journal_entries (journal_id, entry_date, ref, partner_id, source_model, source_id, source_version,
                                    reversed_entry_id, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        journal.id, date, ref, input.partnerId ?? null, input.source?.model ?? null, input.source?.id ?? null,
        input.source?.version ?? null, input.reversedEntryId ?? null, input.companyId, input.branchId, input.userId ?? null,
      ],
    );
    await this.insertItems(m, e.id, lines, input.partnerId ?? null, input.companyId, input.branchId);
    await this.postDraft(m, e.id, journal, date, input.userId ?? null);
    return e.id as string;
  }

  async insertItems(m: Queryable, entryId: string, lines: EntryLine[], partnerId: string | null, companyId: string | null, branchId: string | null) {
    let seq = 0;
    for (const l of lines) {
      seq += 1;
      await m.query(
        `INSERT INTO journal_items (entry_id, account_id, partner_id, label, debit, credit, tax_code, sequence, company_id, branch_id, currency, amount_currency, analytic_account_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [entryId, l.account_id, l.partner_id ?? partnerId, l.label ?? null, l.debit, l.credit, l.tax_code ?? null, seq, companyId, branchId, l.currency ?? null, l.amount_currency ?? null, l.analytic_account_id ?? null],
      );
    }
  }

  /** Numbers and posts a draft (the database checks balance and lock date). */
  async postDraft(m: Queryable, entryId: string, journal: Row, date: string, userId: string | null): Promise<string> {
    const name = await this.nextName(m, journal, date);
    await m.query(
      `UPDATE journal_entries SET state = 'posted', name = $2, posted_at = now(), posted_by = $3, updated_at = now() WHERE id = $1`,
      [entryId, name, userId],
    );
    return name;
  }

  /**
   * Reverses a posted entry with a mirror entry on `date` (or the first open day), in `m`.
   * Returns the reversal's id; an entry already reversed is refused.
   */
  async reverse(m: Queryable, entryId: string, date: string, reason: string | null, userId: string | null): Promise<string> {
    const [e] = await m.query(`SELECT *, entry_date::text AS entry_date FROM journal_entries WHERE id = $1 FOR UPDATE`, [entryId]);
    if (!e) throw new BadRequestException('That entry was not found');
    if (e.state !== 'posted') throw new BadRequestException('Only a posted entry can be reversed');
    if (e.reversed_by_id) throw new BadRequestException('This entry is already reversed');
    if (e.reversed_entry_id) throw new BadRequestException('A reversal cannot be reversed; post a new entry instead');
    const items: Row[] = await m.query(`SELECT * FROM journal_items WHERE entry_id = $1 ORDER BY sequence`, [entryId]);
    const [journal] = await m.query(`SELECT * FROM account_journals WHERE id = $1`, [e.journal_id]);
    const settings = await this.settings(m, e.company_id);
    const on = postingDate(date, settings?.lock_date ?? null);
    const [r] = await m.query(
      `INSERT INTO journal_entries (journal_id, entry_date, ref, partner_id, source_model, source_id, source_version,
                                    reversed_entry_id, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [
        e.journal_id, on, `Reversal of ${e.name}${reason ? `: ${reason}` : ''}`.slice(0, 300), e.partner_id,
        e.source_model, e.source_id, e.source_version, e.id, e.company_id, e.branch_id, userId,
      ],
    );
    let seq = 0;
    for (const it of items) {
      seq += 1;
      const ac = it.amount_currency != null ? -Number(it.amount_currency) : null;
      await m.query(
        `INSERT INTO journal_items (entry_id, account_id, partner_id, label, debit, credit, tax_code, sequence, company_id, branch_id, currency, amount_currency)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [r.id, it.account_id, it.partner_id, it.label, it.credit, it.debit, it.tax_code, seq, e.company_id, e.branch_id, it.currency ?? null, ac],
      );
    }
    await this.postDraft(m, r.id, journal, on, userId);
    await m.query(`UPDATE journal_entries SET reversed_by_id = $2, updated_at = now() WHERE id = $1`, [e.id, r.id]);
    return r.id as string;
  }
}
