/**
 * Pure accounting rules: money in cents, balanced entries, account types and their normal side,
 * fiscal years, entry numbers. Shared by the services, the bridges and the specs.
 */

export const ACCOUNT_TYPES = [
  'asset_cash', 'asset_receivable', 'asset_current', 'asset_prepayments', 'asset_non_current', 'asset_fixed',
  'liability_payable', 'liability_credit_card', 'liability_current', 'liability_non_current',
  'equity', 'equity_unaffected', 'income', 'income_other', 'expense', 'expense_direct_cost',
  'expense_depreciation', 'off_balance',
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  asset_cash: 'Bank and cash',
  asset_receivable: 'Receivable',
  asset_current: 'Current assets',
  asset_prepayments: 'Prepayments',
  asset_non_current: 'Non-current assets',
  asset_fixed: 'Fixed assets',
  liability_payable: 'Payable',
  liability_credit_card: 'Credit card',
  liability_current: 'Current liabilities',
  liability_non_current: 'Non-current liabilities',
  equity: 'Equity',
  equity_unaffected: 'Current year earnings',
  income: 'Income',
  income_other: 'Other income',
  expense: 'Expenses',
  expense_direct_cost: 'Cost of revenue',
  expense_depreciation: 'Depreciation',
  off_balance: 'Off-balance sheet',
};

export const JOURNAL_TYPES = ['sale', 'purchase', 'cash', 'bank', 'general'] as const;
export type JournalType = (typeof JOURNAL_TYPES)[number];

/** Income and expense accounts start again at zero every fiscal year; the others carry their balance. */
export function isProfitAndLoss(type: string): boolean {
  return type.startsWith('income') || type.startsWith('expense');
}

/** Assets and expenses grow with a debit; liabilities, equity and income with a credit. */
export function normalSide(type: string): 'debit' | 'credit' {
  return type.startsWith('asset') || type.startsWith('expense') || type === 'off_balance' ? 'debit' : 'credit';
}

/** Money as integer cents, so sums are exact. Half away from zero on the third decimal. */
export function cents(v: number | string | null | undefined): number {
  const n = typeof v === 'string' ? Number(v) : v ?? 0;
  if (!Number.isFinite(n)) throw new Error(`Not an amount: ${v}`);
  return Math.round((n as number) * 100 + (n >= 0 ? 1e-7 : -1e-7));
}

export const fromCents = (c: number): string => (c / 100).toFixed(2);

export interface EntryLine {
  account_id: string;
  debit: number;
  credit: number;
  label?: string | null;
  partner_id?: string | null;
  tax_code?: string | null;
  /** ISO 4217 code when this line represents a foreign-currency amount (NULL for the functional currency). */
  currency?: string | null;
  /** Original amount in `currency` (positive = same side as the debit/credit; NULL when no foreign currency). */
  amount_currency?: number | null;
  /** Analytic account for cost/revenue tracking (project, department, vehicle). */
  analytic_account_id?: string | null;
}

/**
 * Lines ready to store: zero lines dropped, a negative debit becomes a credit (and back),
 * lines on the same account, side, partner, tax and label merged.
 */
export function normalizeLines(lines: EntryLine[]): EntryLine[] {
  const out = new Map<string, EntryLine & { ac: number }>();
  for (const l of lines) {
    let d = cents(l.debit);
    let c = cents(l.credit);
    if (d < 0) { c -= d; d = 0; }
    if (c < 0) { d -= c; c = 0; }
    const net = d - c;
    if (net === 0) continue;
    const side = net > 0 ? 'D' : 'C';
    const cur = l.currency ?? '';
    const ana = l.analytic_account_id ?? '';
    const key = [l.account_id, side, l.partner_id ?? '', l.tax_code ?? '', l.label ?? '', cur, ana].join('|');
    const prev = out.get(key);
    const amount = Math.abs(net);
    const ac = l.amount_currency != null ? cents(l.amount_currency) : 0;
    if (prev) {
      if (side === 'D') prev.debit += amount; else prev.credit += amount;
      prev.ac += ac;
    } else {
      out.set(key, {
        account_id: l.account_id, partner_id: l.partner_id ?? null, tax_code: l.tax_code ?? null, label: l.label ?? null,
        currency: l.currency ?? null, amount_currency: null, analytic_account_id: l.analytic_account_id ?? null, ac,
        debit: side === 'D' ? amount : 0, credit: side === 'C' ? amount : 0,
      });
    }
  }
  return [...out.values()].map(({ ac, ...l }) => ({
    ...l, debit: l.debit / 100, credit: l.credit / 100,
    amount_currency: l.currency ? ac / 100 : null,
  }));
}

/** Why the lines cannot be posted, or null. */
export function entryProblem(lines: EntryLine[]): string | null {
  if (lines.length < 2) return 'An entry needs at least two lines';
  let d = 0;
  let c = 0;
  for (const l of lines) {
    if (!l.account_id) return 'Every line needs an account';
    const ld = cents(l.debit);
    const lc = cents(l.credit);
    if (ld < 0 || lc < 0) return 'Debits and credits are not negative';
    if (ld > 0 && lc > 0) return 'A line is either a debit or a credit';
    d += ld;
    c += lc;
  }
  if (d === 0) return 'The entry has no amount';
  if (d !== c) return `Debits (${fromCents(d)}) and credits (${fromCents(c)}) differ by ${fromCents(Math.abs(d - c))}`;
  return null;
}

/** The lines of a reversal: every debit becomes a credit and back. */
export function reverseLines<T extends EntryLine>(lines: T[]): T[] {
  return lines.map((l) => ({
    ...l, debit: l.credit, credit: l.debit,
    amount_currency: l.amount_currency != null ? -l.amount_currency : null,
  }));
}

/** SAL/2026/00001 */
export function entryName(journalCode: string, year: number, n: number): string {
  return `${journalCode}/${year}/${String(n).padStart(5, '0')}`;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * First day of the fiscal year a date falls in. The year ends on endMonth/endDay (Ethiopia: 7 July,
 * Sene 30); a day after the end starts the next year. Days past the month's end are clamped.
 */
export function fiscalYearStart(date: string, endMonth: number, endDay: number): string {
  const d = date.slice(0, 10);
  const year = Number(d.slice(0, 4));
  const endThisYear = fiscalEnd(year, endMonth, endDay);
  const startYear = d > endThisYear ? year : year - 1;
  return nextDay(fiscalEnd(startYear, endMonth, endDay));
}

function fiscalEnd(year: number, month: number, day: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(day, last))}`;
}

export function nextDay(date: string): string {
  const t = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

export function previousDay(date: string): string {
  const t = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}

/** A document dated on or before the lock date is recorded on the first open day. */
export function postingDate(documentDate: string, lockDate: string | null | undefined): string {
  const d = documentDate.slice(0, 10);
  if (lockDate && d <= lockDate.slice(0, 10)) return nextDay(lockDate);
  return d;
}

/** Advances a date by the given frequency (daily, weekly, monthly, quarterly, yearly). */
export function advanceDate(date: string, frequency: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  switch (frequency) {
    case 'daily': d.setUTCDate(d.getUTCDate() + 1); break;
    case 'weekly': d.setUTCDate(d.getUTCDate() + 7); break;
    case 'monthly': d.setUTCMonth(d.getUTCMonth() + 1); break;
    case 'quarterly': d.setUTCMonth(d.getUTCMonth() + 3); break;
    case 'yearly': d.setUTCFullYear(d.getUTCFullYear() + 1); break;
    default: d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return d.toISOString().slice(0, 10);
}

/** The first day of the month after `date` (for FX revaluation auto-reversal). */
export function firstOfNextMonth(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1, 1);
  return d.toISOString().slice(0, 10);
}

/** Balance shown on the account's normal side (positive = normal). */
export function signedBalance(type: string, debit: number, credit: number): number {
  const net = cents(debit) - cents(credit);
  return (normalSide(type) === 'debit' ? net : -net) / 100;
}
