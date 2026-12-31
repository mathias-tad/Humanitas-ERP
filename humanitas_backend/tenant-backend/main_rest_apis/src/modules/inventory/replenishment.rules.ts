/**
 * Replenishment rules (featureslist §2; Odoo reordering rules, and more). Pure functions, so the
 * forecast, how much to order, demand-based min/max and days of cover are unit-tested on their own.
 */

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Forecast = on hand + incoming − outgoing (open transfers not yet done). */
export function forecastQty(onHand: number, incoming: number, outgoing: number): number {
  return round4(Number(onHand || 0) + Number(incoming || 0) - Number(outgoing || 0));
}

/**
 * How much to order (Odoo's min/max rule): nothing while the forecast stays at or above the
 * minimum; below it, enough to bring the forecast up to the maximum (or the minimum when the
 * maximum is lower), rounded up to the order multiple. A rule of 0/0 still covers a negative
 * forecast (what is already promised and not in stock).
 */
export function qtyToOrder(rule: { min_qty: number | string; max_qty: number | string; multiple_qty?: number | string | null }, forecast: number): number {
  const min = Number(rule.min_qty || 0);
  const max = Math.max(Number(rule.max_qty || 0), min);
  const f = Number(forecast || 0);
  if (f >= min && f >= 0) return 0;
  let need = round4(max - f);
  const multiple = Number(rule.multiple_qty || 0);
  if (multiple > 0) need = round4(Math.ceil(need / multiple - 1e-9) * multiple);
  return Math.max(0, need);
}

/** Average daily demand over a window, from the quantity that went out in it. */
export function dailyUsage(outQty: number, days: number): number {
  if (!days || days <= 0) return 0;
  return round4(Number(outQty || 0) / days);
}

/** How many days the stock lasts at the current demand; null when nothing is used. */
export function daysOfCover(onHand: number, usage: number): number | null {
  if (!usage || usage <= 0) return null;
  return Math.max(0, Math.floor(Number(onHand || 0) / usage));
}

/**
 * A min/max from real demand (beyond Odoo, which leaves both to the user): the minimum covers
 * demand over the lead time plus safety stock of half the lead time (at least one day); the
 * maximum adds one review period (a week by default). Whole units, never below zero.
 */
export function suggestMinMax(usage: number, leadDays: number, reviewDays = 7): { min_qty: number; max_qty: number } | null {
  if (!usage || usage <= 0) return null;
  const lead = Math.max(0, Number(leadDays || 0));
  const safety = Math.max(1, Math.ceil(lead / 2));
  const min = Math.ceil(usage * (lead + safety));
  const max = Math.max(min, Math.ceil(min + usage * Math.max(1, reviewDays)));
  return { min_qty: min, max_qty: max };
}

/** The day a snooze ends: tomorrow, in a week or in a month (Odoo's snooze periods). */
export function snoozeUntil(period: 'day' | 'week' | 'month', today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  if (period === 'day') d.setUTCDate(d.getUTCDate() + 1);
  else if (period === 'week') d.setUTCDate(d.getUTCDate() + 7);
  else {
    // Same day next month, or its last day (31 January -> 28/29 February).
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  }
  return d.toISOString().slice(0, 10);
}

/** When an order placed today arrives, given the lead time in days. */
export function arrivalDate(today: string, leadDays: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + Math.max(0, Math.round(Number(leadDays || 0))));
  return d.toISOString().slice(0, 10);
}

/** One transfer per destination warehouse, route and supplier (or source warehouse): the grouping key. */
export function orderGroup(r: { warehouse_id: string | null; route?: string | null; vendor_name?: string | null; vendor_contact_id?: string | null; source_warehouse_id?: string | null }): string {
  const route = r.route === 'resupply' ? 'resupply' : (r.route ?? 'buy');
  const from = route === 'resupply' ? `wh:${r.source_warehouse_id ?? ''}` : `v:${r.vendor_contact_id ?? (r.vendor_name ?? '').trim().toLowerCase()}`;
  return `${r.warehouse_id ?? ''}|${route}|${from}`;
}
