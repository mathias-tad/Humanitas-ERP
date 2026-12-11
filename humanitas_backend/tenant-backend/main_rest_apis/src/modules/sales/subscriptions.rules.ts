/**
 * Subscription rules (featureslist §4): pure, so the service and the tests share them.
 *
 * A subscription tracks recurring billing for a customer:
 *   draft -> active -> paused / to_renew -> closed
 */
export const SUBSCRIPTION_STATES = ['draft', 'active', 'paused', 'to_renew', 'closed'] as const;
export type SubscriptionState = (typeof SUBSCRIPTION_STATES)[number];

export const STATE_LABELS: Record<SubscriptionState, string> = {
  draft: 'Draft', active: 'Active', paused: 'Paused', to_renew: 'To renew', closed: 'Closed',
};

export const RECURRENCE_UNITS = ['week', 'month', 'quarter', 'semi_annual', 'year'] as const;
export type RecurrenceUnit = (typeof RECURRENCE_UNITS)[number];

export const RECURRENCE_LABELS: Record<RecurrenceUnit, string> = {
  week: 'Weekly', month: 'Monthly', quarter: 'Quarterly', semi_annual: 'Semi-annual', year: 'Annual',
};

export const BILLING_MODES = ['advance', 'arrears'] as const;
export type BillingMode = (typeof BILLING_MODES)[number];

export const CLOSE_REASONS = ['end_of_contract', 'customer_request', 'non_payment', 'replaced', 'other'] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

export const CLOSE_REASON_LABELS: Record<CloseReason, string> = {
  end_of_contract: 'End of contract', customer_request: 'Customer request',
  non_payment: 'Non-payment', replaced: 'Replaced by another subscription', other: 'Other',
};

export const INVOICE_MODES = ['draft', 'post'] as const;
export type InvoiceMode = (typeof INVOICE_MODES)[number];

const FLOW: Record<SubscriptionState, SubscriptionState[]> = {
  draft: ['active'],
  active: ['paused', 'to_renew', 'closed'],
  paused: ['active', 'closed'],
  to_renew: ['active', 'closed'],
  closed: [],
};

export function transitionProblem(from: string, to: SubscriptionState): string | null {
  const allowed = FLOW[from as SubscriptionState] ?? [];
  if (allowed.includes(to)) return null;
  const label = STATE_LABELS[from as SubscriptionState] ?? from;
  if (to === 'active' && from === 'active') return 'This subscription is already active';
  if (to === 'closed' && from === 'closed') return 'This subscription is already closed';
  if (to === 'closed' && from === 'draft') return 'A draft subscription cannot be closed; delete it instead';
  return `A ${label.toLowerCase()} subscription cannot be ${STATE_LABELS[to].toLowerCase()}`;
}

/** Months in a recurrence unit. */
export function recurrenceMonths(unit: RecurrenceUnit, every: number): number {
  const base: Record<RecurrenceUnit, number> = { week: 0, month: 1, quarter: 3, semi_annual: 6, year: 12 };
  if (unit === 'week') return 0;
  return base[unit] * Math.max(1, every);
}

/** Weeks in a recurrence unit (only for weekly). */
export function recurrenceWeeks(unit: RecurrenceUnit, every: number): number {
  return unit === 'week' ? Math.max(1, every) : 0;
}

/** Advance a date by the recurrence interval. */
export function advanceDate(date: string, unit: RecurrenceUnit, every: number): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (unit === 'week') {
    d.setUTCDate(d.getUTCDate() + 7 * Math.max(1, every));
  } else {
    const months = recurrenceMonths(unit, every);
    const dayOfMonth = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() + months);
    if (d.getUTCDate() < dayOfMonth) d.setUTCDate(0);
  }
  return d.toISOString().slice(0, 10);
}

/**
 * Prorate a unit price for a partial period. Returns the fraction [0, 1] of the period.
 * For monthly/quarterly/annual: days in partial / days in full period.
 * For weekly: days in partial / 7.
 */
export function prorationFactor(periodStart: string, periodEnd: string, partialStart: string, partialEnd: string): number {
  const fullDays = daysBetween(periodStart, periodEnd);
  if (fullDays <= 0) return 1;
  const actualStart = partialStart > periodStart ? partialStart : periodStart;
  const actualEnd = partialEnd < periodEnd ? partialEnd : periodEnd;
  const partialDays = daysBetween(actualStart, actualEnd);
  if (partialDays <= 0) return 0;
  return Math.round((partialDays / fullDays) * 10000) / 10000;
}

export function daysBetween(a: string, b: string): number {
  const da = new Date(`${a.slice(0, 10)}T00:00:00Z`);
  const db = new Date(`${b.slice(0, 10)}T00:00:00Z`);
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

/** The period key for a subscription's billing period: "SUB-ID/YYYY-MM-DD". */
export function periodKey(subscriptionId: string, periodStart: string): string {
  return `${subscriptionId}/${periodStart.slice(0, 10)}`;
}

/** The next invoice date after generating for a period. */
export function nextInvoiceDate(currentDate: string, unit: RecurrenceUnit, every: number): string {
  return advanceDate(currentDate, unit, every);
}

/** Whether a subscription is due for invoicing on a given day. */
export function isDueForInvoicing(nextInvoiceDateStr: string, today: string, billingMode: BillingMode): boolean {
  if (billingMode === 'advance') return nextInvoiceDateStr <= today;
  return nextInvoiceDateStr <= today;
}

/** Move a date back by the recurrence interval (the inverse of advanceDate). */
export function retreatDate(date: string, unit: RecurrenceUnit, every: number): string {
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  if (unit === 'week') {
    d.setUTCDate(d.getUTCDate() - 7 * Math.max(1, every));
  } else {
    const dayOfMonth = d.getUTCDate();
    d.setUTCMonth(d.getUTCMonth() - recurrenceMonths(unit, every));
    if (d.getUTCDate() < dayOfMonth) d.setUTCDate(0);
  }
  return d.toISOString().slice(0, 10);
}

/**
 * The period an invoice due on `due` covers. In advance the invoice opens the period
 * ([due, due + 1 period)); in arrears it closes it ([due - 1 period, due)).
 */
export function billingPeriod(due: string, mode: BillingMode, unit: RecurrenceUnit, every: number): { periodStart: string; periodEnd: string } {
  const day = due.slice(0, 10);
  return mode === 'arrears'
    ? { periodStart: retreatDate(day, unit, every), periodEnd: day }
    : { periodStart: day, periodEnd: advanceDate(day, unit, every) };
}

/**
 * The new end date when a contract renews: one more term of at least twelve months, made of
 * whole billing periods (a monthly plan gets 12 months, a yearly plan one year, a two-year plan two).
 */
export function renewalEnd(endDate: string, unit: RecurrenceUnit, every: number): string {
  const periodMonths = unit === 'week' ? 0 : recurrenceMonths(unit, every);
  if (unit === 'week') {
    const weeks = Math.max(1, every);
    return advanceDate(endDate, 'week', Math.ceil(52 / weeks) * weeks);
  }
  const months = Math.max(12, periodMonths);
  return advanceDate(endDate, 'month', Math.ceil(months / periodMonths) * periodMonths);
}

/** Whether the subscription should enter to_renew state. */
export function shouldRenew(endDate: string | null, today: string, renewalDays: number): boolean {
  if (!endDate) return false;
  const daysLeft = daysBetween(today, endDate);
  return daysLeft >= 0 && daysLeft <= renewalDays;
}

export interface MrrMovement {
  month: string;
  new_mrr: number;
  expansion_mrr: number;
  contraction_mrr: number;
  churn_mrr: number;
  net_mrr: number;
}

/** Compute MRR for a subscription: total monthly value of its lines. */
export function subscriptionMrr(lines: { quantity: number; unit_price: number }[], unit: RecurrenceUnit, every: number): number {
  const lineTotal = lines.reduce((s, l) => s + l.quantity * l.unit_price, 0);
  if (unit === 'week') return Math.round((lineTotal / (7 * Math.max(1, every))) * 30.44 * 100) / 100;
  const months = recurrenceMonths(unit, every);
  if (months <= 0) return 0;
  return Math.round((lineTotal / months) * 100) / 100;
}

/** Annualized recurring revenue. */
export function subscriptionArr(mrr: number): number {
  return Math.round(mrr * 12 * 100) / 100;
}

/** Format a subscription number: SUB/2026/00001. */
export function formatSubNumber(year: number, n: number): string {
  return `SUB/${year}/${String(n).padStart(5, '0')}`;
}
