/**
 * Paying vendors (featureslist §5 Accounts Payable; Odoo Accounting -> Vendors -> Payments, batch
 * payments): which bills fall due when, a forecast of the cash going out, and checking a batch that
 * pays several bills at once (whole or in part) before anything is saved.
 */

const r2 = (v: number) => Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
const num = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const cents = (v: unknown) => Math.round(num(v) * 100);

/** Whole days from a to b (YYYY-MM-DD), b - a. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

function addDays(d: string, n: number): string {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Monday of the week holding d (weeks run Monday to Sunday). */
export function weekStart(d: string): string {
  const dow = new Date(`${d}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(d, -((dow + 6) % 7));
}

export const DUE_GROUPS = ['overdue', 'this_week', 'next_week', 'later', 'no_due_date'] as const;
export type DueGroup = (typeof DUE_GROUPS)[number];
export const DUE_GROUP_LABELS: Record<DueGroup, string> = {
  overdue: 'Overdue',
  this_week: 'Due this week',
  next_week: 'Due next week',
  later: 'Due later',
  no_due_date: 'No due date',
};

/** Which group a bill falls in, seen from `today`. */
export function dueGroup(dueDate: string | null | undefined, today: string): DueGroup {
  if (!dueDate) return 'no_due_date';
  if (dueDate < today) return 'overdue';
  const thisWeek = weekStart(today);
  if (dueDate < addDays(thisWeek, 7)) return 'this_week';
  if (dueDate < addDays(thisWeek, 14)) return 'next_week';
  return 'later';
}

export interface OpenBill {
  id: string;
  vendor_id: string;
  due_date: string | null;
  amount_residual: number | string;
}

export interface ForecastWeek {
  /** Monday of the week, or null for "overdue" (before this week) and "later" (after the forecast). */
  week_start: string | null;
  label: string;
  amount: number;
  bills: number;
}

/**
 * The cash going out to pay what is open: what is already overdue, then each of the next `weeks`
 * weeks (by due date, Monday to Sunday), then what falls due later or has no due date.
 */
export function outflowForecast(bills: OpenBill[], today: string, weeks = 8): ForecastWeek[] {
  const start = weekStart(today);
  const out: ForecastWeek[] = [{ week_start: null, label: 'Overdue', amount: 0, bills: 0 }];
  for (let i = 0; i < weeks; i++) {
    const ws = addDays(start, i * 7);
    out.push({ week_start: ws, label: i === 0 ? 'This week' : i === 1 ? 'Next week' : `Week of ${ws}`, amount: 0, bills: 0 });
  }
  const later: ForecastWeek = { week_start: null, label: 'Later or no due date', amount: 0, bills: 0 };
  const end = addDays(start, weeks * 7);
  const add = (row: ForecastWeek, amount: number) => {
    row.amount += cents(amount);
    row.bills += 1;
  };
  for (const b of bills) {
    const open = num(b.amount_residual);
    if (open <= 0) continue;
    if (!b.due_date || b.due_date >= end) add(later, open);
    else if (b.due_date < today) add(out[0], open);
    else add(out[1 + Math.floor(daysBetween(start, b.due_date) / 7)], open);
  }
  out.push(later);
  return out.map((r) => ({ ...r, amount: r.amount / 100 }));
}

/** Totals by due group. */
export function dueTotals(bills: OpenBill[], today: string): Record<DueGroup, { amount: number; bills: number }> {
  const t = Object.fromEntries(DUE_GROUPS.map((g) => [g, { amount: 0, bills: 0 }])) as Record<DueGroup, { amount: number; bills: number }>;
  for (const b of bills) {
    const open = num(b.amount_residual);
    if (open <= 0) continue;
    const g = t[dueGroup(b.due_date, today)];
    g.amount = r2(g.amount + open);
    g.bills += 1;
  }
  return t;
}

export interface AllocationBill {
  id: string;
  due_date: string | null;
  bill_date?: string | null;
  amount_residual: number | string;
}

/**
 * Spreads an amount over bills, oldest due first (no due date last, then by bill date): each bill
 * gets what it still owes until the amount runs out; the last one may be paid in part.
 */
export function allocateOldestFirst(bills: AllocationBill[], amount: number | string): { id: string; amount: number }[] {
  let left = cents(amount);
  const sorted = [...bills].sort((a, b) =>
    (a.due_date ?? '9999-12-31').localeCompare(b.due_date ?? '9999-12-31') || String(a.bill_date ?? '').localeCompare(String(b.bill_date ?? '')));
  const out: { id: string; amount: number }[] = [];
  for (const b of sorted) {
    if (left <= 0) break;
    const take = Math.min(left, cents(b.amount_residual));
    if (take <= 0) continue;
    out.push({ id: b.id, amount: take / 100 });
    left -= take;
  }
  return out;
}

export interface BatchLineInput {
  bill_id: string;
  amount: number | string;
}

export interface BatchBill {
  id: string;
  name: string | null;
  state: string;
  vendor_name: string;
  company_id: string | null;
  amount_residual: number | string;
  currency?: string | null;
}

/** Why a batch cannot be paid, or null: every bill posted, each paid at most what it still owes, once, in one company and currency. */
export function batchProblem(lines: BatchLineInput[], bills: BatchBill[]): string | null {
  if (!lines.length) return 'Choose at least one bill to pay';
  const seen = new Set<string>();
  const byId = new Map(bills.map((b) => [b.id, b]));
  for (const l of lines) {
    if (seen.has(l.bill_id)) return 'A bill is in the batch twice';
    seen.add(l.bill_id);
    const b = byId.get(l.bill_id);
    if (!b) return 'A bill in the batch was not found';
    const label = b.name ?? 'A draft bill';
    if (b.state !== 'posted') return `${label} is not posted`;
    const a = num(l.amount);
    if (!(a > 0)) return `${label}: the amount to pay is more than zero`;
    if (Math.abs(a * 100 - Math.round(a * 100)) > 1e-6) return `${label}: an amount has at most 2 decimals`;
    if (num(b.amount_residual) <= 0) return `${label} is already paid`;
    if (cents(a) > cents(b.amount_residual)) return `${label}: ${r2(a).toFixed(2)} is more than the ${r2(num(b.amount_residual)).toFixed(2)} still due`;
  }
  const companies = new Set(bills.map((b) => b.company_id ?? ''));
  if (companies.size > 1) return 'The bills belong to different companies: pay each company\'s bills in its own batch';
  const currencies = new Set(bills.map((b) => b.currency ?? 'ETB'));
  if (currencies.size > 1) return 'The bills are in different currencies: pay each currency in its own batch';
  return null;
}

/** The batch total, in cents-exact arithmetic. */
export function batchTotal(lines: BatchLineInput[]): number {
  return lines.reduce((s, l) => s + cents(l.amount), 0) / 100;
}

/** A batch is open, partly cancelled or cancelled, from its payments. */
export function batchState(payments: { state: string }[]): 'paid' | 'partly_cancelled' | 'cancelled' {
  const live = payments.filter((p) => p.state !== 'cancel').length;
  if (!payments.length || live === payments.length) return 'paid';
  return live === 0 ? 'cancelled' : 'partly_cancelled';
}

export const BATCH_STATE_LABELS = { paid: 'Paid', partly_cancelled: 'Partly cancelled', cancelled: 'Cancelled' } as const;
