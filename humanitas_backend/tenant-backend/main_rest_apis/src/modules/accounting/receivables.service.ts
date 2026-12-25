import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { companyFilter, defaultRecordBranch, defaultRecordCompany, isVisible, type CompanyScope, type Queryable } from '../../common/records/record-scope';
import { NotificationEmailService } from '../notifications/notification-email.service';
import { SmsService } from '../notifications/sms/sms.service';
import { normalizePhone } from '../notifications/sms/sms.providers';
import { eventSettings, money, render } from '../invoicing/customer-messages/customer-messages.rules';
import { cents } from './accounting.rules';
import { AccountingService } from './accounting.service';
import {
  AGE_BUCKET_LABELS, AGE_BUCKETS, DEFAULT_FOLLOWUP_LEVELS, FOLLOWUP_ACTIONS, ageDocuments, amt, buildStatement, daysPastDue, followupDue, isoDay,
  levelReached, levelsProblem, openAsOf, type FollowupAction, type FollowupLevel, type OpenDocument, type PartnerKind, type StatementMovement,
} from './receivables.rules';

type Row = Record<string, any>;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const today = () => new Date().toISOString().slice(0, 10);
const kindOf = (k?: string): PartnerKind => (k === 'payable' ? 'payable' : 'receivable');

function cleanDate(v: string | undefined, fallback: string): string {
  const d = (v ?? fallback).slice(0, 10);
  if (!DATE.test(d)) throw new BadRequestException('Dates are YYYY-MM-DD');
  return d;
}

/** What the partner did with an email: sent, or why not. */
export interface ReminderResult { sent: boolean; reason?: string }

/**
 * Receivables and payables: aged balances as of a date from the posted documents (invoices,
 * credit notes and their payments; vendor bills and their payments), next to the partner's
 * balance in the ledger; partner statements; payment follow-up of overdue customers with levels
 * and a log of every reminder, letter and call. Nothing is sent without a person asking.
 */
@Injectable()
export class ReceivablesService {
  private readonly logger = new Logger(ReceivablesService.name);

  constructor(
    private readonly accounting: AccountingService,
    private readonly email: NotificationEmailService,
    @Optional() private readonly sms?: SmsService,
  ) {}

  private filter(scope: CompanyScope, alias: string, first: number): { sql: string; params: unknown[] } {
    const f = companyFilter(scope, alias, first);
    return f ? { sql: `AND ${f.sql}`, params: [f.param] } : { sql: '', params: [] };
  }

  // ── Open documents ───────────────────────────────────────────────────────────────

  /** Customer documents open on a date: invoices (owed) and credit notes not set against an invoice nor refunded (credits). */
  private async openReceivables(conn: Queryable, scope: CompanyScope, asOf: string, partnerId?: string): Promise<OpenDocument[]> {
    const f = this.filter(scope, 'i', partnerId ? 3 : 2);
    const rows: Row[] = await conn.query(
      `SELECT i.id, i.name, i.document_type, i.customer_id AS partner_id, i.customer_name AS partner_name, to_char(i.invoice_date, 'YYYY-MM-DD') AS doc_date, to_char(i.due_date, 'YYYY-MM-DD') AS due_date,
              i.amount_due,
              COALESCE((SELECT SUM(p.amount) FROM invoice_payments p
                         WHERE p.invoice_id = i.id AND p.state IS DISTINCT FROM 'cancelled' AND p.payment_date <= $1::date), 0) AS paid,
              CASE WHEN i.document_type = 'CRE' THEN i.amount_credited
                   ELSE COALESCE((SELECT SUM(c.amount_credited) FROM invoices c
                                   WHERE c.reversed_invoice_id = i.id AND c.document_type = 'CRE' AND c.state = 'posted'
                                     AND c.invoice_date <= $1::date), 0) END AS credited
         FROM invoices i
        WHERE i.state = 'posted' AND i.invoice_date <= $1::date ${partnerId ? 'AND i.customer_id = $2' : ''} ${f.sql}`,
      partnerId ? [asOf, partnerId, ...f.params] : [asOf, ...f.params],
    );
    return rows.map((r) => ({
      id: r.id, name: r.name, partner_id: r.partner_id, partner_name: r.partner_name, doc_date: r.doc_date, due_date: r.due_date,
      open: openAsOf(r.amount_due, r.paid, r.credited), credit: r.document_type === 'CRE',
    }));
  }

  /** Vendor bills open on a date. */
  private async openPayables(conn: Queryable, scope: CompanyScope, asOf: string, partnerId?: string): Promise<OpenDocument[]> {
    const f = this.filter(scope, 'b', partnerId ? 3 : 2);
    const rows: Row[] = await conn.query(
      `SELECT b.id, b.name, b.vendor_id AS partner_id, b.vendor_name AS partner_name, to_char(b.bill_date, 'YYYY-MM-DD') AS doc_date, to_char(b.due_date, 'YYYY-MM-DD') AS due_date, b.amount_due,
              COALESCE((SELECT SUM(p.amount) FROM vendor_bill_payments p
                         WHERE p.bill_id = b.id AND p.state IS DISTINCT FROM 'cancel' AND p.payment_date <= $1::date), 0) AS paid
         FROM vendor_bills b
        WHERE b.state = 'posted' AND b.bill_date <= $1::date ${partnerId ? 'AND b.vendor_id = $2' : ''} ${f.sql}`,
      partnerId ? [asOf, partnerId, ...f.params] : [asOf, ...f.params],
    );
    return rows.map((r) => ({
      id: r.id, name: r.name, partner_id: r.partner_id, partner_name: r.partner_name, doc_date: r.doc_date, due_date: r.due_date,
      open: openAsOf(r.amount_due, r.paid, 0),
    }));
  }

  private open(kind: PartnerKind, conn: Queryable, scope: CompanyScope, asOf: string, partnerId?: string) {
    return kind === 'payable' ? this.openPayables(conn, scope, asOf, partnerId) : this.openReceivables(conn, scope, asOf, partnerId);
  }

  /** Each partner's balance on the receivable (or payable) accounts of the ledger, or null without accounting. */
  private async ledgerBalances(conn: Queryable, scope: CompanyScope, kind: PartnerKind, asOf: string): Promise<Map<string, number> | null> {
    const [chart] = await conn.query(`SELECT 1 FROM account_accounts LIMIT 1`).catch(() => [] as Row[]);
    if (!chart) return null;
    const f = this.filter(scope, 'e', 3);
    const rows: Row[] = await conn.query(
      `SELECT i.partner_id, SUM(i.debit) - SUM(i.credit) AS balance
         FROM journal_items i
         JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
         JOIN account_accounts a ON a.id = i.account_id AND a.account_type = $1
        WHERE e.entry_date <= $2::date ${f.sql}
        GROUP BY i.partner_id`,
      [kind === 'payable' ? 'liability_payable' : 'asset_receivable', asOf, ...f.params],
    );
    const sign = kind === 'payable' ? -1 : 1;
    return new Map(rows.map((r) => [String(r.partner_id ?? ''), amt(sign * cents(r.balance))]));
  }

  // ── Aged balances ────────────────────────────────────────────────────────────────

  /** Aged receivables or payables as of a date, per partner, with the ledger balance and any difference. */
  async aged(ctx: CatalogContext, q: { kind?: string; as_of?: string }) {
    const kind = kindOf(q.kind);
    const asOf = cleanDate(q.as_of, today());
    const { conn, scope } = await this.accounting.open(ctx);
    const { rows, totals } = ageDocuments(await this.open(kind, conn, scope, asOf), asOf);
    const ledger = await this.ledgerBalances(conn, scope, kind, asOf);
    const withLedger = rows.map((r) => {
      const lb = ledger ? ledger.get(String(r.partner_id ?? '')) ?? 0 : null;
      return { ...r, ledger_balance: lb, difference: lb === null ? null : amt(cents(lb) - cents(r.total)) };
    });
    // Partners with a ledger balance and no open document (opening balances, manual entries).
    const ledgerOnly = ledger
      ? [...ledger.entries()].filter(([id, b]) => cents(b) !== 0 && !rows.some((r) => String(r.partner_id ?? '') === id)).map(([id, b]) => ({ partner_id: id || null, balance: b }))
      : [];
    const ledgerTotal = ledger ? amt([...ledger.values()].reduce((s, b) => s + cents(b), 0)) : null;
    return {
      kind, as_of: asOf, buckets: AGE_BUCKETS.map((b) => ({ key: b, label: AGE_BUCKET_LABELS[b] })),
      rows: withLedger, totals, ledger_total: ledgerTotal,
      ledger_difference: ledgerTotal === null ? null : amt(cents(ledgerTotal) - cents(totals.total)),
      ledger_only: await this.withNames(conn, ledgerOnly),
    };
  }

  private async withNames(conn: Queryable, items: Array<{ partner_id: string | null; balance: number }>) {
    if (!items.length) return [];
    const ids = items.map((i) => i.partner_id).filter(Boolean) as string[];
    const names: Row[] = ids.length ? await conn.query(`SELECT id, name FROM contacts WHERE id = ANY($1::uuid[])`, [ids]) : [];
    const byId = new Map(names.map((n) => [String(n.id), n.name]));
    return items.map((i) => ({ ...i, partner_name: i.partner_id ? byId.get(i.partner_id) ?? 'Unknown partner' : 'No partner' }));
  }

  async agedCsv(ctx: CatalogContext, q: { kind?: string; as_of?: string }): Promise<string> {
    const r = await this.aged(ctx, q);
    const head = ['Partner', ...AGE_BUCKETS.map((b) => AGE_BUCKET_LABELS[b]), 'Unapplied credits', 'Total', 'Overdue', 'Oldest days overdue', 'Ledger balance', 'Difference'];
    const line = (x: Row) => [x.partner_name, ...AGE_BUCKETS.map((b) => x[b]), x.credits, x.total, x.overdue, x.oldest_days, x.ledger_balance ?? '', x.difference ?? ''];
    return [head, ...r.rows.map(line), line({ ...r.totals, partner_name: 'Total', ledger_balance: r.ledger_total, difference: r.ledger_difference })]
      .map((l) => l.map(csvCell).join(',')).join('\r\n') + '\r\n';
  }

  // ── Statements ───────────────────────────────────────────────────────────────────

  /** A partner's statement for a period: opening balance, documents and payments, closing balance, ageing at the end. */
  async statement(ctx: CatalogContext, partnerId: string, q: { kind?: string; from?: string; to?: string }) {
    const kind = kindOf(q.kind);
    const to = cleanDate(q.to, today());
    const from = cleanDate(q.from, `${to.slice(0, 4)}-01-01`);
    if (from > to) throw new BadRequestException('The start date is after the end date');
    const { conn, scope } = await this.accounting.open(ctx);
    const [partner] = await conn.query(
      `SELECT id, name, legal_name, tin, vat_number, email, phone, mobile, city, subcity, woreda, street, company_id FROM contacts WHERE id = $1`,
      [partnerId],
    );
    if (!partner || !isVisible(scope, partner.company_id)) throw new NotFoundException('Partner not found');

    const movements = kind === 'payable'
      ? await this.payableMovements(conn, scope, partnerId)
      : await this.receivableMovements(conn, scope, partnerId);
    const before = movements.filter((m) => String(isoDay(m.date)) < from);
    const opening = amt(before.reduce((s, m) => s + cents(m.increase) - cents(m.decrease), 0));
    const inPeriod = movements.filter((m) => { const d = String(isoDay(m.date)); return d >= from && d <= to; });
    const st = buildStatement(opening, inPeriod);
    const openDocs = await this.open(kind, conn, scope, to, partnerId);
    const { totals } = ageDocuments(openDocs, to);
    const overdueDocs = openDocs
      .filter((d) => !d.credit && cents(d.open) > 0 && daysPastDue(d.due_date, d.doc_date, to) > 0)
      .map((d) => ({ id: d.id, name: d.name, date: isoDay(d.doc_date), due_date: isoDay(d.due_date), open: d.open, days_overdue: daysPastDue(d.due_date, d.doc_date, to) }))
      .sort((a, b) => b.days_overdue - a.days_overdue);
    const [company] = await conn.query(
      `SELECT name, tin, phone, email FROM companies WHERE ($1::uuid IS NULL OR id = $1::uuid) ORDER BY is_default DESC NULLS LAST, created_at LIMIT 1`,
      [defaultRecordCompany(scope) ?? scope.ownCompanyId ?? null],
    ).catch(() => [null]);
    return {
      kind, from, to, partner, company: company ?? null, ...st,
      ageing: totals, overdue: overdueDocs,
    };
  }

  private async receivableMovements(conn: Queryable, scope: CompanyScope, partnerId: string): Promise<StatementMovement[]> {
    const f = this.filter(scope, 'i', 2);
    const docs: Row[] = await conn.query(
      `SELECT i.id, i.name, i.document_type, to_char(i.invoice_date, 'YYYY-MM-DD') AS invoice_date, to_char(i.due_date, 'YYYY-MM-DD') AS due_date, i.amount_due, i.amount_vat_withheld, i.amount_income_withholding
         FROM invoices i WHERE i.state = 'posted' AND i.customer_id = $1 ${f.sql}`,
      [partnerId, ...f.params],
    );
    const pays: Row[] = docs.length
      ? await conn.query(
        `SELECT p.id, p.name, p.invoice_id, to_char(p.payment_date, 'YYYY-MM-DD') AS payment_date, p.amount, p.payment_mode, p.memo
           FROM invoice_payments p WHERE p.invoice_id = ANY($1::uuid[]) AND p.state IS DISTINCT FROM 'cancelled'`,
        [docs.map((d) => d.id)],
      )
      : [];
    const byId = new Map(docs.map((d) => [String(d.id), d]));
    const withheld = (d: Row) => cents(d.amount_vat_withheld) + cents(d.amount_income_withholding);
    return [
      ...docs.map((d): StatementMovement => d.document_type === 'CRE'
        ? { date: d.invoice_date, type: 'credit_note', doc_id: d.id, reference: d.name, increase: 0, decrease: Number(d.amount_due) }
        : {
          date: d.invoice_date, type: 'invoice', doc_id: d.id, reference: d.name, due_date: d.due_date, increase: Number(d.amount_due), decrease: 0,
          memo: withheld(d) > 0 ? `Withheld by the customer: ${amt(withheld(d)).toFixed(2)}` : null,
        }),
      ...pays.map((p): StatementMovement => {
        const doc = byId.get(String(p.invoice_id));
        const refund = doc?.document_type === 'CRE';
        return {
          date: p.payment_date, type: refund ? 'refund' : 'payment', doc_id: p.invoice_id, reference: p.name || doc?.name || '',
          increase: refund ? Number(p.amount) : 0, decrease: refund ? 0 : Number(p.amount),
          memo: [p.payment_mode, doc?.name ? `for ${doc.name}` : null, p.memo].filter(Boolean).join(' · ') || null,
        };
      }),
    ];
  }

  private async payableMovements(conn: Queryable, scope: CompanyScope, partnerId: string): Promise<StatementMovement[]> {
    const f = this.filter(scope, 'b', 2);
    const bills: Row[] = await conn.query(
      `SELECT b.id, b.name, b.vendor_reference, to_char(b.bill_date, 'YYYY-MM-DD') AS bill_date, to_char(b.due_date, 'YYYY-MM-DD') AS due_date, b.amount_due, b.amount_withholding
         FROM vendor_bills b WHERE b.state = 'posted' AND b.vendor_id = $1 ${f.sql}`,
      [partnerId, ...f.params],
    );
    const pays: Row[] = bills.length
      ? await conn.query(
        `SELECT p.id, p.name, p.bill_id, to_char(p.payment_date, 'YYYY-MM-DD') AS payment_date, p.amount, p.payment_mode, p.reference
           FROM vendor_bill_payments p WHERE p.bill_id = ANY($1::uuid[]) AND p.state IS DISTINCT FROM 'cancel'`,
        [bills.map((b) => b.id)],
      )
      : [];
    const byId = new Map(bills.map((b) => [String(b.id), b]));
    return [
      ...bills.map((b): StatementMovement => ({
        date: b.bill_date, type: 'bill', doc_id: b.id, reference: b.vendor_reference ? `${b.name} (${b.vendor_reference})` : b.name, due_date: b.due_date,
        increase: Number(b.amount_due), decrease: 0,
        memo: cents(b.amount_withholding) > 0 ? `Withheld by us: ${Number(b.amount_withholding).toFixed(2)}` : null,
      })),
      ...pays.map((p): StatementMovement => ({
        date: p.payment_date, type: 'bill_payment', doc_id: p.bill_id, reference: p.name || byId.get(String(p.bill_id))?.name || '',
        increase: 0, decrease: Number(p.amount),
        memo: [p.payment_mode, byId.get(String(p.bill_id))?.name ? `for ${byId.get(String(p.bill_id))?.name}` : null, p.reference].filter(Boolean).join(' · ') || null,
      })),
    ];
  }

  // ── Follow-up levels ─────────────────────────────────────────────────────────────

  /** The company the levels and follow-ups belong to: the switcher's, else the user's, else the default company. */
  private async companyOf(conn: Queryable, scope: CompanyScope): Promise<string | null> {
    const c = defaultRecordCompany(scope) ?? scope.ownCompanyId;
    if (c) return c;
    const [d] = await conn.query(`SELECT id FROM companies ORDER BY is_default DESC NULLS LAST, created_at LIMIT 1`).catch(() => [] as Row[]);
    return d?.id ?? null;
  }

  /** The follow-up levels of the company (the default ones until saved). */
  async levels(ctx: CatalogContext) {
    const { conn, scope } = await this.accounting.open(ctx);
    return this.levelsOf(conn, scope);
  }

  private async levelsOf(conn: Queryable, scope: CompanyScope): Promise<{ saved: boolean; levels: Array<FollowupLevel & { id?: string }> }> {
    const company = await this.companyOf(conn, scope);
    const rows: Row[] = await conn.query(
      `SELECT id, name, days_overdue, action, message FROM account_followup_levels
        WHERE company_id IS NOT DISTINCT FROM $1 ORDER BY days_overdue`,
      [company],
    );
    if (!rows.length) return { saved: false, levels: DEFAULT_FOLLOWUP_LEVELS };
    return { saved: true, levels: rows.map((r) => ({ id: r.id, name: r.name, days_overdue: Number(r.days_overdue), action: r.action, message: r.message ?? '' })) };
  }

  /** Replaces the follow-up levels of the company; the log keeps the level names it used. */
  async saveLevels(ctx: CatalogContext, levels: Array<Omit<FollowupLevel, 'message'> & { message?: string }>) {
    const clean = (levels ?? []).map((l) => ({
      name: String(l.name ?? '').trim().slice(0, 80), days_overdue: Number(l.days_overdue), action: l.action, message: String(l.message ?? '').slice(0, 4000),
    }));
    const p = levelsProblem(clean);
    if (p) throw new BadRequestException(p);
    const { conn, scope } = await this.accounting.open(ctx);
    const company = await this.companyOf(conn, scope);
    await (conn as any).transaction(async (m: Queryable) => {
      await m.query(`DELETE FROM account_followup_levels WHERE company_id IS NOT DISTINCT FROM $1`, [company]);
      for (const l of clean) {
        await m.query(
          `INSERT INTO account_followup_levels (name, days_overdue, action, message, company_id, created_by) VALUES ($1, $2, $3, $4, $5, $6)`,
          [l.name, l.days_overdue, l.action, l.message, company, ctx.user?.sub ?? null],
        );
      }
    });
    return this.levelsOf(conn, scope);
  }

  // ── Follow-up ────────────────────────────────────────────────────────────────────

  /** Customers with overdue invoices today: the level reached, the last follow-up, and whether one is due now. */
  async followups(ctx: CatalogContext, q: { only_due?: string }) {
    const asOf = today();
    const { conn, scope } = await this.accounting.open(ctx);
    const docs = await this.openReceivables(conn, scope, asOf);
    const { rows } = ageDocuments(docs, asOf);
    const overdue = rows.filter((r) => cents(r.overdue) > 0 && r.partner_id);
    const { levels } = await this.levelsOf(conn, scope);
    const ids = overdue.map((r) => r.partner_id) as string[];
    const last: Row[] = ids.length
      ? await conn.query(
        `SELECT DISTINCT ON (partner_id) partner_id, action, status, level_name, level_days, created_at
           FROM account_followup_actions WHERE partner_id = ANY($1::uuid[]) ORDER BY partner_id, created_at DESC`,
        [ids],
      )
      : [];
    const contacts: Row[] = ids.length ? await conn.query(`SELECT id, email, phone, mobile FROM contacts WHERE id = ANY($1::uuid[])`, [ids]) : [];
    const lastBy = new Map(last.map((l) => [String(l.partner_id), l]));
    const contactBy = new Map(contacts.map((c) => [String(c.id), c]));
    const data = overdue.map((r) => {
      const mine = docs.filter((d) => d.partner_id === r.partner_id && !d.credit && cents(d.open) > 0 && daysPastDue(d.due_date, d.doc_date, asOf) > 0);
      const oldestDue = mine.map((d) => String(isoDay(d.due_date ?? d.doc_date))).sort()[0] ?? null;
      const reached = levelReached(levels, r.oldest_days);
      const l = lastBy.get(String(r.partner_id));
      const lastDate = l ? isoDay(l.created_at) : null;
      const c = contactBy.get(String(r.partner_id));
      return {
        partner_id: r.partner_id, partner_name: r.partner_name, overdue: r.overdue, total: r.total, oldest_days: r.oldest_days,
        oldest_due_date: oldestDue, overdue_documents: mine.length,
        email: c?.email ?? null, phone: c?.mobile || c?.phone || null,
        level: reached ? { id: reached.id ?? null, name: reached.name, action: reached.action, days_overdue: reached.days_overdue, message: reached.message } : null,
        last: l ? { date: lastDate, action: l.action, status: l.status, level_name: l.level_name } : null,
        due: followupDue({ reached, lastLevelDays: l?.level_days ?? null, lastActionDate: lastDate, oldestDueDate: oldestDue }),
        reminder_text: this.reminderText(levels, reached, r.oldest_days),
      };
    }).sort((a, b) => Number(b.due) - Number(a.due) || b.oldest_days - a.oldest_days);
    const list = q.only_due === 'true' ? data.filter((d) => d.due) : data;
    return {
      as_of: asOf, data: list, levels,
      totals: { customers: data.length, due: data.filter((d) => d.due).length, overdue: amt(data.reduce((s, d) => s + cents(d.overdue), 0)) },
    };
  }

  /** The text of a reminder: the level's, else that of the highest email or letter level reached, else the default. */
  private reminderText(levels: FollowupLevel[], level: FollowupLevel | null, oldest: number): string {
    if (level && (level.action === 'email' || level.action === 'letter') && level.message?.trim()) return level.message;
    const written = levels.filter((l) => (l.action === 'email' || l.action === 'letter') && l.message?.trim());
    return levelReached(written, oldest)?.message ?? written[0]?.message ?? DEFAULT_FOLLOWUP_LEVELS[0].message;
  }

  /** The follow-ups done for a customer, newest first. */
  async history(ctx: CatalogContext, partnerId: string) {
    const { conn, scope } = await this.accounting.open(ctx);
    const f = this.filter(scope, 'a', 2);
    return conn.query(
      `SELECT a.id, a.action, a.status, a.level_name, a.level_days, a.sent_to, a.subject, a.note, a.overdue_amount, a.oldest_days, a.error,
              a.created_at, u.full_name AS created_by_name
         FROM account_followup_actions a LEFT JOIN users u ON u.id = a.created_by
        WHERE a.partner_id = $1 ${f.sql} ORDER BY a.created_at DESC LIMIT 100`,
      [partnerId, ...f.params],
    );
  }

  /**
   * Records a follow-up of a customer: an email reminder (sent now, with the overdue invoices, its
   * result kept), or a letter, call or note done by a person.
   */
  async act(ctx: CatalogContext, partnerId: string, dto: { action: string; level_id?: string | null; note?: string | null; send_to?: string | null; message?: string | null }) {
    const action = dto.action as FollowupAction;
    if (!FOLLOWUP_ACTIONS.includes(action)) throw new BadRequestException('The action is email, letter, call or note');
    const asOf = today();
    const { conn, scope } = await this.accounting.open(ctx);
    const [partner] = await conn.query(`SELECT id, name, email, mobile, phone, company_id FROM contacts WHERE id = $1`, [partnerId]);
    if (!partner || !isVisible(scope, partner.company_id)) throw new NotFoundException('Customer not found');
    const docs = (await this.openReceivables(conn, scope, asOf, partnerId))
      .filter((d) => !d.credit && cents(d.open) > 0 && daysPastDue(d.due_date, d.doc_date, asOf) > 0);
    const overdue = amt(docs.reduce((s, d) => s + cents(d.open), 0));
    const oldest = docs.reduce((m, d) => Math.max(m, daysPastDue(d.due_date, d.doc_date, asOf)), 0);
    const { levels } = await this.levelsOf(conn, scope);
    const level = (dto.level_id ? levels.find((l) => l.id === dto.level_id) : null) ?? levelReached(levels, oldest);
    const note = dto.note ? String(dto.note).slice(0, 2000) : null;
    if (action !== 'email' && action !== 'letter' && !note) throw new BadRequestException('Write what was said or done');

    let status = 'done';
    let sentTo: string | null = null;
    let subject: string | null = null;
    let error: string | null = null;
    let smsResult: { status: string; recipient: string | null; error: string | null } | null = null;
    if (action === 'email') {
      if (!docs.length) throw new BadRequestException('This customer has no overdue invoice');
      sentTo = String(dto.send_to ?? partner.email ?? '').trim() || null;
      if (!sentTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sentTo)) throw new BadRequestException('The customer has no email address: add one or type it');
      const [company] = await conn.query(
        `SELECT name FROM companies WHERE ($1::uuid IS NULL OR id = $1::uuid) ORDER BY is_default DESC NULLS LAST, created_at LIMIT 1`,
        [await this.companyOf(conn, scope)],
      ).catch(() => [null]);
      subject = `Payment reminder: ${overdue.toFixed(2)} overdue`;
      const result = await this.email.sendEmailChecked({
        tenantSlug: ctx.user?.tenantSlug ?? '', tenantId: ctx.tenantId, to: sentTo, subject,
        templateName: 'payment-reminder',
        context: {
          customerName: partner.name,
          companyName: company?.name ?? '',
          message: String(dto.message?.trim() || this.reminderText(levels, level, oldest)),
          invoices: docs.map((d) => ({ name: d.name, date: isoDay(d.doc_date), dueDate: isoDay(d.due_date ?? d.doc_date), open: Number(d.open).toFixed(2), daysOverdue: daysPastDue(d.due_date, d.doc_date, asOf) })),
          total: overdue.toFixed(2),
        },
      });
      status = result.sent ? 'sent' : 'failed';
      error = result.sent ? null : result.reason ?? 'The email could not be sent';
      smsResult = await this.reminderSms(ctx, conn, partner, overdue, company?.name ?? '');
    }
    const [saved] = await conn.query(
      `INSERT INTO account_followup_actions
         (partner_id, partner_name, level_id, level_name, level_days, action, status, sent_to, subject, note, overdue_amount, oldest_days,
          documents, error, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15, $16, $17)
       RETURNING *`,
      [partnerId, partner.name, level?.id ?? null, level?.name ?? null, level?.days_overdue ?? null, action, status, sentTo, subject, note, overdue, oldest,
        JSON.stringify(docs.map((d) => ({ id: d.id, name: d.name, open: d.open }))), error, partner.company_id ?? (await this.companyOf(conn, scope)), defaultRecordBranch(scope), ctx.user?.sub ?? null],
    );
    if (status === 'failed') this.logger.warn(`Payment reminder to ${partner.name} not sent: ${error}`);
    return smsResult ? { ...saved, sms: smsResult } : saved;
  }

  /**
   * The SMS half of a payment reminder (Settings -> Customer messages -> Payment reminder): sent with
   * the email when the customer has a mobile number and SMS is on. Never fails the reminder.
   */
  private async reminderSms(ctx: CatalogContext, conn: Queryable, partner: Row, overdue: number, companyName: string) {
    if (!this.sms) return null;
    const [st] = await conn.query(
      `SELECT events FROM customer_message_settings WHERE company_id IS NOT DISTINCT FROM $1 OR company_id IS NULL ORDER BY (company_id IS NULL) LIMIT 1`,
      [partner.company_id ?? null],
    ).catch(() => [null]);
    const ev = eventSettings(st?.events).payment_reminder;
    if (!ev.sms) return null;
    const phone = normalizePhone(partner.mobile) ?? normalizePhone(partner.phone);
    const text = render(ev.sms_text, { company: companyName, customer: partner.name, amount: money(overdue), currency: 'ETB', link: '' });
    const r = phone
      ? await this.sms.send({ tenantId: ctx.tenantId, to: phone, text, purpose: 'customer_message', referenceType: 'contact', referenceId: partner.id,
          userId: ctx.user?.sub ?? null, companyId: partner.company_id ?? null })
      : { status: 'skipped' as const, error: 'The customer has no mobile number' };
    await conn.query(
      `INSERT INTO customer_messages (event, channel, trigger, recipient, customer_id, customer_name, body, status, error, user_id, company_id)
       VALUES ('payment_reminder', 'sms', 'manual', $1, $2, $3, $4, $5, $6, $7, $8)`,
      [phone ?? '(none)', partner.id, partner.name, text, r.status, r.error, ctx.user?.sub ?? null, partner.company_id ?? null],
    ).catch(() => undefined);
    return { status: r.status, recipient: phone, error: r.error };
  }
}
