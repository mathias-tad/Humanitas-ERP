import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { companyFilter, isVisible } from '../../common/records/record-scope';
import { ACCOUNT_TYPE_LABELS, cents, fiscalYearStart, fromCents, isProfitAndLoss } from './accounting.rules';
import { AccountingService } from './accounting.service';
import { buildBalanceSheet, buildProfitAndLoss, type AccountBalance } from './financial-statements.rules';
import { LedgerService } from './ledger.service';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function range(q: { from?: string; to?: string }): { from: string; to: string } {
  const to = (q.to ?? today()).slice(0, 10);
  const from = (q.from ?? `${to.slice(0, 4)}-01-01`).slice(0, 10);
  if (!DATE.test(from) || !DATE.test(to)) throw new BadRequestException('Dates are YYYY-MM-DD');
  if (from > to) throw new BadRequestException('The start date is after the end date');
  return { from, to };
}

/**
 * Trial balance, general ledger and partner balances from posted entries only. Income and
 * expense accounts start each fiscal year at zero; their earlier result shows as the opening of
 * the current year earnings account, so the trial balance always balances.
 */
@Injectable()
export class AccountingReportsService {
  constructor(
    private readonly accounting: AccountingService,
    private readonly ledger: LedgerService,
  ) {}

  async trialBalance(ctx: CatalogContext, q: { from?: string; to?: string; company_id?: string; hide_zero?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = range(q);
    const settings = await this.ledger.settings(conn, q.company_id ?? null);
    const fyStart = fiscalYearStart(from, settings?.fiscal_year_end_month ?? 7, settings?.fiscal_year_end_day ?? 7);
    const params: unknown[] = [from, to, fyStart];
    const f = companyFilter(scope, 'e', 4);
    if (f) params.push(f.param);
    const scopeSql = f ? `AND ${f.sql}` : '';
    // The chart's accounts in scope (the same parameter: company and branch ids).
    const fa = companyFilter(scope, 'a', 4);
    const rows: Row[] = await conn.query(
      `SELECT a.id, a.code, a.name, a.account_type,
              COALESCE(SUM(CASE WHEN e.entry_date < $1::date AND (a.account_type NOT LIKE 'income%' AND a.account_type NOT LIKE 'expense%' OR e.entry_date >= $3::date)
                                THEN i.debit - i.credit END), 0) AS opening,
              COALESCE(SUM(CASE WHEN e.entry_date BETWEEN $1::date AND $2::date THEN i.debit END), 0) AS debit,
              COALESCE(SUM(CASE WHEN e.entry_date BETWEEN $1::date AND $2::date THEN i.credit END), 0) AS credit,
              COALESCE(SUM(CASE WHEN e.entry_date < $3::date AND (a.account_type LIKE 'income%' OR a.account_type LIKE 'expense%')
                                THEN i.debit - i.credit END), 0) AS prior_result
         FROM account_accounts a
         LEFT JOIN journal_items i ON i.account_id = a.id
         LEFT JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted' ${scopeSql}
        ${fa ? `WHERE ${fa.sql}` : ''}
        GROUP BY a.id, a.code, a.name, a.account_type
        ORDER BY a.code`,
      params,
    );
    // Results of earlier fiscal years belong to equity: shown on the current year earnings account.
    const priorResult = rows.reduce((s, r) => s + cents(r.prior_result), 0);
    let unaffected = rows.find((r) => r.account_type === 'equity_unaffected');
    if (priorResult !== 0 && !unaffected) {
      unaffected = { id: null, code: '', name: 'Undistributed result of earlier years', account_type: 'equity_unaffected', opening: 0, debit: 0, credit: 0 };
      rows.push(unaffected);
    }
    const lines = rows.map((r) => {
      let opening = cents(r.opening);
      if (r === unaffected) opening += priorResult;
      const debit = cents(r.debit);
      const credit = cents(r.credit);
      return {
        account_id: r.id, code: r.code, name: r.name, account_type: r.account_type,
        account_type_label: ACCOUNT_TYPE_LABELS[r.account_type as keyof typeof ACCOUNT_TYPE_LABELS] ?? r.account_type,
        opening: fromCents(opening), debit: fromCents(debit), credit: fromCents(credit), closing: fromCents(opening + debit - credit),
        _zero: opening === 0 && debit === 0 && credit === 0,
      };
    }).filter((l) => !(q.hide_zero !== 'false' && l._zero)).map(({ _zero, ...l }) => l);
    const sum = (k: 'opening' | 'debit' | 'credit' | 'closing') => fromCents(lines.reduce((s, l) => s + cents(l[k]), 0));
    const totals = { opening: sum('opening'), debit: sum('debit'), credit: sum('credit'), closing: sum('closing') };
    return { from, to, fiscal_year_start: fyStart, lines, totals, balanced: totals.debit === totals.credit && totals.closing === '0.00' };
  }

  async trialBalanceCsv(ctx: CatalogContext, q: { from?: string; to?: string; company_id?: string }) {
    const tb = await this.trialBalance(ctx, { ...q, hide_zero: 'true' });
    const head = ['Code', 'Account', 'Type', 'Opening', 'Debit', 'Credit', 'Closing'];
    const body = tb.lines.map((l) => [l.code, l.name, l.account_type_label, l.opening, l.debit, l.credit, l.closing]);
    body.push(['', 'Total', '', tb.totals.opening, tb.totals.debit, tb.totals.credit, tb.totals.closing]);
    return '\uFEFF' + [head, ...body].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  async generalLedger(ctx: CatalogContext, accountId: string, q: { from?: string; to?: string; page?: number; limit?: number; partner_id?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = range(q);
    const [a] = await conn.query(`SELECT * FROM account_accounts WHERE id = $1`, [accountId]);
    if (!a || !isVisible(scope, a.company_id, null)) throw new NotFoundException('That account was not found');
    const settings = await this.ledger.settings(conn, a.company_id ?? null);
    const fyStart = fiscalYearStart(from, settings?.fiscal_year_end_month ?? 7, settings?.fiscal_year_end_day ?? 7);
    const openFrom = isProfitAndLoss(a.account_type) ? fyStart : '0001-01-01';
    const params: unknown[] = [accountId, from, to, openFrom];
    const extra: string[] = [];
    const f = companyFilter(scope, 'e', params.length + 1);
    if (f) { params.push(f.param); extra.push(f.sql); }
    if (q.partner_id) { params.push(q.partner_id); extra.push(`i.partner_id = $${params.length}`); }
    const w = extra.length ? `AND ${extra.join(' AND ')}` : '';
    const [o] = await conn.query(
      `SELECT COALESCE(SUM(i.debit - i.credit), 0) AS opening
         FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
        WHERE i.account_id = $1 AND e.entry_date < $2::date AND e.entry_date >= $4::date AND $3::date IS NOT NULL ${w}`,
      params,
    );
    const limit = Math.min(Math.max(Number(q.limit ?? 100), 1), 500);
    const page = Math.max(Number(q.page ?? 1), 1);
    const [cnt] = await conn.query(
      `SELECT COUNT(*)::int AS total, COALESCE(SUM(i.debit), 0) AS debit, COALESCE(SUM(i.credit), 0) AS credit,
              (SELECT COALESCE(SUM(i2.debit - i2.credit), 0) FROM (
                 SELECT i.debit, i.credit FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
                  WHERE i.account_id = $1 AND e.entry_date BETWEEN $2::date AND $3::date AND $4::date IS NOT NULL ${w}
                  ORDER BY e.entry_date, e.name, i.sequence LIMIT ${(page - 1) * limit}) i2) AS before_page
         FROM journal_items i JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
        WHERE i.account_id = $1 AND e.entry_date BETWEEN $2::date AND $3::date AND $4::date IS NOT NULL ${w}`,
      params,
    );
    const items: Row[] = await conn.query(
      `SELECT i.id, e.id AS entry_id, e.name AS entry_name, e.entry_date::text AS entry_date, e.ref, j.code AS journal_code, i.label, i.debit, i.credit,
              i.partner_id, c.name AS partner_name, e.source_model, e.source_id
         FROM journal_items i
         JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
         JOIN account_journals j ON j.id = e.journal_id
         LEFT JOIN contacts c ON c.id = i.partner_id
        WHERE i.account_id = $1 AND e.entry_date BETWEEN $2::date AND $3::date AND $4::date IS NOT NULL ${w}
        ORDER BY e.entry_date, e.name, i.sequence
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params,
    );
    let running = cents(o.opening) + cents(cnt.before_page);
    const lines = items.map((r) => {
      running += cents(r.debit) - cents(r.credit);
      return { ...r, entry_date: day(r.entry_date), balance: fromCents(running) } as Row;
    });
    const opening = cents(o.opening);
    return {
      account: { id: a.id, code: a.code, name: a.name, account_type: a.account_type },
      from, to, opening: fromCents(opening), debit: fromCents(cents(cnt.debit)), credit: fromCents(cents(cnt.credit)),
      closing: fromCents(opening + cents(cnt.debit) - cents(cnt.credit)),
      data: lines, meta: { total: cnt.total, page, limit },
    };
  }

  async generalLedgerCsv(ctx: CatalogContext, accountId: string, q: { from?: string; to?: string; partner_id?: string }) {
    const head = ['Date', 'Entry', 'Journal', 'Partner', 'Label', 'Reference', 'Debit', 'Credit', 'Balance'];
    const out: unknown[][] = [];
    let page = 1;
    let first: Awaited<ReturnType<AccountingReportsService['generalLedger']>> | null = null;
    for (;;) {
      const r = await this.generalLedger(ctx, accountId, { ...q, page, limit: 500 });
      first ??= r;
      for (const l of r.data) out.push([l.entry_date, l.entry_name, l.journal_code, l.partner_name, l.label, l.ref, l.debit, l.credit, l.balance]);
      if (page * 500 >= r.meta.total) break;
      page += 1;
    }
    const top = [['', '', '', '', `Opening ${first!.account.code} ${first!.account.name}`, '', '', '', first!.opening]];
    return '\uFEFF' + [head, ...top, ...out].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  /** What each customer owes (receivable) or each vendor is owed (payable) on a date. */
  async partnerBalances(ctx: CatalogContext, q: { kind?: string; as_of?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const kind = q.kind === 'payable' ? 'liability_payable' : 'asset_receivable';
    const asOf = (q.as_of ?? today()).slice(0, 10);
    if (!DATE.test(asOf)) throw new BadRequestException('Dates are YYYY-MM-DD');
    const params: unknown[] = [kind, asOf];
    const f = companyFilter(scope, 'e', 3);
    if (f) params.push(f.param);
    const rows: Row[] = await conn.query(
      `SELECT i.partner_id, c.name AS partner_name, SUM(i.debit) AS debit, SUM(i.credit) AS credit
         FROM journal_items i
         JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
         JOIN account_accounts a ON a.id = i.account_id AND a.account_type = $1
         LEFT JOIN contacts c ON c.id = i.partner_id
        WHERE e.entry_date <= $2::date ${f ? `AND ${f.sql}` : ''}
        GROUP BY i.partner_id, c.name
       HAVING SUM(i.debit) <> SUM(i.credit)
        ORDER BY c.name NULLS LAST`,
      params,
    );
    const sign = kind === 'asset_receivable' ? 1 : -1;
    const data = rows.map((r) => ({
      partner_id: r.partner_id, partner_name: r.partner_name ?? 'No partner',
      balance: fromCents(sign * (cents(r.debit) - cents(r.credit))),
    }));
    return { kind: q.kind === 'payable' ? 'payable' : 'receivable', as_of: asOf, data, total: fromCents(data.reduce((s, d) => s + cents(d.balance), 0)) };
  }

  // ── Financial statements ───────────────────────────────────────────────────────────

  /** Net debit minus credit per account (cents) of posted entries from `from` (or the beginning) to `to`. */
  private async balances(conn: any, scope: any, from: string | null, to: string): Promise<AccountBalance[]> {
    const params: unknown[] = [from ?? '0001-01-01', to];
    const f = companyFilter(scope, 'e', 3);
    if (f) params.push(f.param);
    const fa = companyFilter(scope, 'a', 3);
    const rows: Row[] = await conn.query(
      `SELECT a.id, a.code, a.name, a.account_type,
              COALESCE(SUM(CASE WHEN e.id IS NOT NULL THEN i.debit - i.credit END), 0) AS balance
         FROM account_accounts a
         LEFT JOIN journal_items i ON i.account_id = a.id
         LEFT JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
              AND e.entry_date BETWEEN $1::date AND $2::date ${f ? `AND ${f.sql}` : ''}
        ${fa ? `WHERE ${fa.sql}` : ''}
        GROUP BY a.id, a.code, a.name, a.account_type`,
      params,
    );
    return rows.map((r) => ({ account_id: r.id, code: r.code, name: r.name, account_type: r.account_type, balance: cents(r.balance) }));
  }

  private async fiscal(conn: any, companyId: string | null | undefined, date: string) {
    const s = await this.ledger.settings(conn, companyId ?? null);
    return fiscalYearStart(date, s?.fiscal_year_end_month ?? 7, s?.fiscal_year_end_day ?? 7);
  }

  /** Statement of profit or loss for a period, with an optional comparison period. */
  async profitAndLoss(ctx: CatalogContext, q: { from?: string; to?: string; compare_from?: string; compare_to?: string; company_id?: string; hide_zero?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const { from, to } = range(q);
    const cmp = q.compare_from || q.compare_to ? range({ from: q.compare_from, to: q.compare_to }) : null;
    const current = await this.balances(conn, scope, from, to);
    const compare = cmp ? await this.balances(conn, scope, cmp.from, cmp.to) : null;
    const st = buildProfitAndLoss(current, compare, q.hide_zero !== 'false');
    return { from, to, compare: cmp, ...st };
  }

  /** Statement of financial position on a date, with an optional comparison date. */
  async balanceSheet(ctx: CatalogContext, q: { as_of?: string; compare_as_of?: string; company_id?: string; hide_zero?: string }) {
    const { conn, scope } = await this.accounting.open(ctx);
    const asOf = (q.as_of ?? today()).slice(0, 10);
    const cmpAsOf = q.compare_as_of ? q.compare_as_of.slice(0, 10) : null;
    if (!DATE.test(asOf) || (cmpAsOf && !DATE.test(cmpAsOf))) throw new BadRequestException('Dates are YYYY-MM-DD');
    const load = async (d: string) => ({
      all: await this.balances(conn, scope, null, d),
      currentYear: await this.balances(conn, scope, await this.fiscal(conn, q.company_id, d), d),
    });
    const current = await load(asOf);
    const compare = cmpAsOf ? await load(cmpAsOf) : null;
    const st = buildBalanceSheet(current, compare, q.hide_zero !== 'false');
    return { as_of: asOf, compare_as_of: cmpAsOf, fiscal_year_start: await this.fiscal(conn, q.company_id, asOf), ...st };
  }

  async profitAndLossCsv(ctx: CatalogContext, q: { from?: string; to?: string; compare_from?: string; compare_to?: string; company_id?: string }) {
    const r = await this.profitAndLoss(ctx, { ...q, hide_zero: 'true' });
    const c = !!r.compare;
    const head = ['Section', 'Code', 'Account', `${r.from} to ${r.to}`, ...(c ? [`${r.compare!.from} to ${r.compare!.to}`] : [])];
    const body: unknown[][] = [];
    for (const s of r.sections) {
      for (const l of s.lines) body.push([s.label, l.code, l.name, l.amount, ...(c ? [l.compare] : [])]);
      body.push([s.label, '', `Total ${s.label.toLowerCase()}`, s.total, ...(c ? [s.compare_total] : [])]);
      if (s.key === 'cost_of_sales') { const g = r.totals[0]; body.push(['', '', g.label, g.amount, ...(c ? [g.compare] : [])]); }
    }
    const p = r.totals[1];
    body.push(['', '', p.label, p.amount, ...(c ? [p.compare] : [])]);
    return '\uFEFF' + [head, ...body].map((x) => x.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  async balanceSheetCsv(ctx: CatalogContext, q: { as_of?: string; compare_as_of?: string; company_id?: string }) {
    const r = await this.balanceSheet(ctx, { ...q, hide_zero: 'true' });
    const c = !!r.compare_as_of;
    const head = ['Section', 'Code', 'Account', r.as_of, ...(c ? [r.compare_as_of] : [])];
    const body: unknown[][] = [];
    for (const s of r.sections) {
      for (const l of s.lines) body.push([s.label, l.code, l.name, l.amount, ...(c ? [l.compare] : [])]);
      body.push([s.label, '', `Total ${s.label.toLowerCase()}`, s.total, ...(c ? [s.compare_total] : [])]);
    }
    for (const t of r.totals) body.push(['', '', t.label, t.amount, ...(c ? [t.compare] : [])]);
    return '\uFEFF' + [head, ...body].map((x) => x.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }
}
