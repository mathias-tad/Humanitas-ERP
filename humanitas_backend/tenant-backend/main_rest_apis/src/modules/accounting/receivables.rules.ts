/**
 * Receivables and payables (featureslist §6): what customers owe and what is owed to vendors as
 * of a date, aged by due date; partner statements; payment follow-up levels for overdue customers.
 * Pure rules; the queries are in receivables.service.ts. Amounts are handled in cents.
 */
import { cents } from './accounting.rules';

/** An amount from cents, as a number with two decimals. */
export const amt = (c: number): number => Math.round(c) / 100;

export type PartnerKind = 'receivable' | 'payable';
export const AGE_BUCKETS = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus'] as const;
export type AgeBucket = (typeof AGE_BUCKETS)[number];
export const AGE_BUCKET_LABELS: Record<AgeBucket, string> = {
  current: 'Not due',
  d1_30: '1-30 days',
  d31_60: '31-60 days',
  d61_90: '61-90 days',
  d90_plus: 'Over 90 days',
};

const DAY = 86_400_000;
const dayMs = (d: string | Date) => {
  const iso = d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
  const [y, m, dd] = iso.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, dd || 1);
};
export const isoDay = (d: string | Date | null | undefined): string | null =>
  d ? (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10) : null;

/** Days past due on a date (0 or less: not due yet). A document without a due date is due on its date. */
export function daysPastDue(dueDate: string | Date | null | undefined, docDate: string | Date, asOf: string | Date): number {
  return Math.floor((dayMs(asOf) - dayMs(dueDate || docDate)) / DAY);
}

export function ageBucket(days: number): AgeBucket {
  if (days <= 0) return 'current';
  if (days <= 30) return 'd1_30';
  if (days <= 60) return 'd31_60';
  if (days <= 90) return 'd61_90';
  return 'd90_plus';
}

/**
 * An open document as of a date: its amount less the payments and credit notes dated on or before
 * that date (later ones did not exist yet). Never below zero.
 */
export function openAsOf(amountDue: number | string, paidBefore: number | string, creditedBefore: number | string): number {
  return amt(Math.max(0, cents(amountDue) - cents(paidBefore) - cents(creditedBefore)));
}

export interface OpenDocument {
  id: string;
  partner_id: string | null;
  partner_name: string | null;
  name: string;
  doc_date: string | Date;
  due_date: string | Date | null;
  /** Still open on the date. */
  open: number;
  /** Unapplied credit (a credit note not set against an invoice, an advance): lowers the balance. */
  credit?: boolean;
}

export interface AgedRow {
  partner_id: string | null;
  partner_name: string;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90_plus: number;
  /** Unapplied credits (negative). */
  credits: number;
  total: number;
  overdue: number;
  documents: number;
  oldest_days: number;
}

const emptyRow = (id: string | null, name: string): AgedRow => ({
  partner_id: id, partner_name: name, current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, credits: 0, total: 0, overdue: 0, documents: 0, oldest_days: 0,
});

/** Open documents grouped per partner and age, largest balance first, with the totals. */
export function ageDocuments(docs: OpenDocument[], asOf: string): { rows: AgedRow[]; totals: AgedRow } {
  const map = new Map<string, AgedRow & { _c: Record<string, number> }>();
  for (const d of docs) {
    const amount = cents(d.open);
    if (amount <= 0) continue;
    const key = d.partner_id ?? '';
    let row = map.get(key);
    if (!row) {
      row = { ...emptyRow(d.partner_id, d.partner_name || 'No partner'), _c: { current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, credits: 0 } };
      map.set(key, row);
    }
    row.documents += 1;
    if (d.credit) {
      row._c.credits -= amount;
      continue;
    }
    const days = daysPastDue(d.due_date, d.doc_date, asOf);
    row._c[ageBucket(days)] += amount;
    if (days > row.oldest_days) row.oldest_days = days;
  }
  const rows = [...map.values()].map(({ _c, ...r }) => {
    const overdue = _c.d1_30 + _c.d31_60 + _c.d61_90 + _c.d90_plus;
    return {
      ...r,
      current: amt(_c.current), d1_30: amt(_c.d1_30), d31_60: amt(_c.d31_60), d61_90: amt(_c.d61_90),
      d90_plus: amt(_c.d90_plus), credits: amt(_c.credits),
      overdue: amt(overdue), total: amt(_c.current + overdue + _c.credits),
    };
  }).sort((a, b) => b.total - a.total || a.partner_name.localeCompare(b.partner_name));
  const totals = emptyRow(null, 'Total');
  for (const r of rows) {
    for (const k of [...AGE_BUCKETS, 'credits', 'total', 'overdue'] as const) totals[k] = amt(cents(totals[k]) + cents(r[k]));
    totals.documents += r.documents;
    totals.oldest_days = Math.max(totals.oldest_days, r.oldest_days);
  }
  return { rows, totals };
}

// ── Statements ─────────────────────────────────────────────────────────────────────

export type StatementLineType = 'invoice' | 'credit_note' | 'payment' | 'bill' | 'bill_payment' | 'refund';
export interface StatementMovement {
  date: string | Date;
  type: StatementLineType;
  doc_id: string;
  reference: string;
  due_date?: string | Date | null;
  /** Raises what the partner owes (receivable) or what is owed to them (payable). */
  increase: number;
  /** Lowers it. */
  decrease: number;
  memo?: string | null;
}

export interface StatementLine extends Omit<StatementMovement, 'date' | 'due_date'> {
  date: string;
  due_date: string | null;
  balance: number;
}

/** Opening balance, the movements of the period in date order with the running balance, and the closing balance. */
export function buildStatement(opening: number, movements: StatementMovement[]): { opening: number; lines: StatementLine[]; increases: number; decreases: number; closing: number } {
  const order: Record<StatementLineType, number> = { invoice: 0, bill: 0, credit_note: 1, refund: 1, payment: 2, bill_payment: 2 };
  const sorted = [...movements].sort((a, b) =>
    String(isoDay(a.date)).localeCompare(String(isoDay(b.date))) || order[a.type] - order[b.type] || a.reference.localeCompare(b.reference));
  let bal = cents(opening);
  let inc = 0;
  let dec = 0;
  const lines = sorted.map((m) => {
    inc += cents(m.increase);
    dec += cents(m.decrease);
    bal += cents(m.increase) - cents(m.decrease);
    return { ...m, date: isoDay(m.date)!, due_date: isoDay(m.due_date ?? null), increase: amt(cents(m.increase)), decrease: amt(cents(m.decrease)), balance: amt(bal) };
  });
  return { opening: amt(cents(opening)), lines, increases: amt(inc), decreases: amt(dec), closing: amt(bal) };
}

// ── Follow-up levels ───────────────────────────────────────────────────────────────

export const FOLLOWUP_ACTIONS = ['email', 'letter', 'call', 'note'] as const;
export type FollowupAction = (typeof FOLLOWUP_ACTIONS)[number];

export interface FollowupLevel {
  id?: string;
  name: string;
  /** Days past the due date of the oldest overdue invoice from which the level applies. */
  days_overdue: number;
  /** What to do at this level (the suggestion shown; any action can still be logged). */
  action: FollowupAction;
  /** The text of the reminder (email and letter). */
  message: string;
}

/** The levels Odoo-like set-ups start with: a friendly reminder, a firm one, a last notice. */
export const DEFAULT_FOLLOWUP_LEVELS: FollowupLevel[] = [
  { name: 'Friendly reminder', days_overdue: 1, action: 'email', message: 'Our records show that the invoices below are past their due date. If you have already paid, please disregard this message; otherwise we would be grateful for your payment at your earliest convenience.' },
  { name: 'Second reminder', days_overdue: 15, action: 'email', message: 'Despite our earlier reminder, the invoices below remain unpaid. Please arrange payment within 7 days or contact us if there is a problem with these invoices.' },
  { name: 'Call', days_overdue: 30, action: 'call', message: 'Call the customer about the overdue invoices and agree a payment date.' },
  { name: 'Final notice', days_overdue: 45, action: 'letter', message: 'This is our final notice before further action. The invoices below are seriously overdue. Please pay the full amount within 5 days.' },
];

/** Why a set of levels cannot be saved, or null. */
export function levelsProblem(levels: FollowupLevel[]): string | null {
  if (levels.length > 10) return 'At most 10 follow-up levels';
  const seen = new Set<number>();
  for (const l of levels) {
    if (!String(l.name ?? '').trim()) return 'Each level needs a name';
    if (!Number.isInteger(l.days_overdue) || l.days_overdue < 0 || l.days_overdue > 3650) return `"${l.name}": the days overdue are a whole number from 0 to 3650`;
    if (seen.has(l.days_overdue)) return `Two levels start at ${l.days_overdue} days overdue`;
    seen.add(l.days_overdue);
    if (!FOLLOWUP_ACTIONS.includes(l.action)) return `"${l.name}": the action is email, letter, call or note`;
  }
  return null;
}

/** The highest level whose days overdue the oldest overdue invoice has reached, or null. */
export function levelReached<T extends FollowupLevel>(levels: T[], oldestDays: number): T | null {
  let found: T | null = null;
  for (const l of [...levels].sort((a, b) => a.days_overdue - b.days_overdue)) {
    if (oldestDays >= l.days_overdue && oldestDays > 0) found = l;
  }
  return found;
}

/**
 * Whether a customer needs a follow-up now: an overdue balance at a level not yet done since the
 * oldest overdue invoice became due (a reminder before that was for other invoices).
 */
export function followupDue(p: {
  reached: { id?: string; days_overdue: number } | null;
  lastLevelDays: number | null;
  lastActionDate: string | null;
  oldestDueDate: string | null;
}): boolean {
  if (!p.reached) return false;
  if (p.lastLevelDays === null || !p.lastActionDate) return true;
  if (p.oldestDueDate && p.lastActionDate < p.oldestDueDate) return true;
  return p.reached.days_overdue > p.lastLevelDays;
}
