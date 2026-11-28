/**
 * Lot and serial rules (featureslist §2; Odoo stock.lot + product_expiry). Pure functions, so the
 * date arithmetic, FEFO picking and the checks a transfer must pass are unit-tested on their own.
 */

export const QUALITY_STATES = ['available', 'quarantined', 'expired', 'recalled', 'rejected'] as const;
export type QualityState = (typeof QUALITY_STATES)[number];

/** A product's tracking settings, as inventory_product_config keeps them. */
export interface TrackingConfig {
  tracking?: string | null;
  shelf_life_days?: number | string | null;
  best_before_days?: number | string | null;
  removal_days?: number | string | null;
  expiry_warn_days?: number | string | null;
}

const DAY = 86_400_000;

/** YYYY-MM-DD of a date (UTC), or null. */
export function isoDay(d: Date | string | null | undefined): string | null {
  if (!d) return null;
  const date = typeof d === 'string' ? new Date(d.length === 10 ? `${d}T00:00:00Z` : d) : d;
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

const addDays = (day: string, n: number) => isoDay(new Date(new Date(`${day}T00:00:00Z`).getTime() + n * DAY)) as string;
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));

/**
 * The dates of a new lot (Odoo's expiration, use, removal and alert times, counted in days):
 * expiry = start (manufacture or receipt) + shelf life; best before, removal and alert are that many
 * days before expiry. Dates the person typed always win; nothing is worked out without a shelf life
 * or an expiry date.
 */
export function lotDates(
  config: TrackingConfig,
  given: { manufacture_date?: string | null; expiry_date?: string | null; best_before_date?: string | null; removal_date?: string | null; alert_date?: string | null },
  today: string,
) {
  const shelf = num(config.shelf_life_days);
  const start = isoDay(given.manufacture_date) ?? today;
  const expiry = isoDay(given.expiry_date) ?? (shelf && shelf > 0 ? addDays(start, shelf) : null);
  const before = (days: unknown) => {
    const n = num(days);
    return expiry && n !== null && n >= 0 ? addDays(expiry, -n) : null;
  };
  return {
    expiry_date: expiry,
    best_before_date: isoDay(given.best_before_date) ?? before(config.best_before_days),
    removal_date: isoDay(given.removal_date) ?? before(config.removal_days),
    alert_date: isoDay(given.alert_date) ?? before(config.expiry_warn_days),
  };
}

/**
 * Where a lot stands today: its quality state wins; otherwise expired once the expiry date has
 * passed, "remove" once the removal date has, "alert" once the alert date has, else fine.
 */
export function lotStatus(
  lot: { quality_state?: string | null; expiry_date?: string | Date | null; removal_date?: string | Date | null; alert_date?: string | Date | null },
  today: string,
): 'available' | 'quarantined' | 'recalled' | 'rejected' | 'expired' | 'remove' | 'alert' {
  const q = String(lot.quality_state ?? 'available');
  if (q === 'quarantined' || q === 'recalled' || q === 'rejected' || q === 'expired') return q;
  const exp = isoDay(lot.expiry_date as string);
  if (exp && exp < today) return 'expired';
  const rem = isoDay(lot.removal_date as string);
  if (rem && rem <= today) return 'remove';
  const alert = isoDay(lot.alert_date as string);
  if (alert && alert <= today) return 'alert';
  return 'available';
}

/** Days until a lot expires (negative once it has), or null without an expiry date. */
export function daysToExpiry(expiry: string | Date | null | undefined, today: string): number | null {
  const e = isoDay(expiry as string);
  if (!e) return null;
  return Math.round((new Date(`${e}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / DAY);
}

/** One quant a pick can take from. */
export interface PickSource {
  lot_id: string | null;
  lot_name?: string | null;
  location_id: string;
  location_code?: string | null;
  free: number;
  quality_state?: string | null;
  expiry_date?: string | Date | null;
  removal_date?: string | Date | null;
  lot_created_at?: string | Date | null;
  quant_created_at?: string | Date | null;
}

/**
 * The lots and locations to pick a quantity from (Odoo's removal strategies):
 *  - fefo: first expiry first out, by removal date, then expiry date (lots without dates last);
 *  - fifo: oldest stock first; lifo: newest first;
 * never from a quarantined, recalled, rejected or expired lot. Returns what it could take and how
 * much is still missing.
 */
export function pickLots(sources: PickSource[], quantity: number, strategy: string, today: string) {
  const time = (v: unknown) => (v ? new Date(v as string).getTime() : Number.POSITIVE_INFINITY);
  const usable = sources.filter((s) => s.free > 0 && !['quarantined', 'recalled', 'rejected', 'expired'].includes(String(s.quality_state ?? 'available'))
    && !(isoDay(s.expiry_date as string) && (isoDay(s.expiry_date as string) as string) < today));
  const created = (s: PickSource) => time(s.lot_created_at ?? s.quant_created_at);
  const order: Record<string, (a: PickSource, b: PickSource) => number> = {
    fefo: (a, b) => time(a.removal_date ?? a.expiry_date) - time(b.removal_date ?? b.expiry_date)
      || time(a.expiry_date) - time(b.expiry_date) || created(a) - created(b),
    fifo: (a, b) => created(a) - created(b),
    lifo: (a, b) => created(b) - created(a),
  };
  const sorted = [...usable].sort((order[strategy] ?? order.fefo));
  const picks: { lot_id: string | null; lot_name: string | null; location_id: string; location_code: string | null; quantity: number }[] = [];
  let left = round4(quantity);
  for (const s of sorted) {
    if (left <= 0) break;
    const take = round4(Math.min(left, s.free));
    picks.push({ lot_id: s.lot_id, lot_name: s.lot_name ?? null, location_id: s.location_id, location_code: s.location_code ?? null, quantity: take });
    left = round4(left - take);
  }
  return { picks, missing: Math.max(0, left) };
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** Inbound moves bring stock in; outbound ones take it to a customer or out of the company. */
export const INBOUND_TYPES = ['receipt', 'return_in'];
export const OUTBOUND_TYPES = ['delivery', 'return_out'];

/**
 * Why a transfer line cannot be posted for lot reasons, or null (Odoo refuses a tracked product
 * without its lot or serial; here also expired, quarantined, recalled and rejected lots going out).
 */
export function moveLotProblem(
  m: { product_name?: string | null; quantity: number | string; lot_id?: string | null },
  tracking: string,
  transferType: string,
  lot: { name?: string | null; quality_state?: string | null; expiry_date?: string | Date | null } | null,
  today: string,
): string | null {
  const name = m.product_name ?? 'This product';
  if (tracking === 'lot' && !m.lot_id) return `${name} is tracked by lot: give the line its lot number`;
  if (tracking === 'serial' && !m.lot_id) return `${name} is tracked by serial number: give each item its serial number`;
  if (tracking === 'serial' && Math.abs(Number(m.quantity)) !== 1) {
    return `${name} is tracked by serial number: one item per line (split the line into its serial numbers)`;
  }
  if (!lot) return null;
  const q = String(lot.quality_state ?? 'available');
  if (OUTBOUND_TYPES.includes(transferType)) {
    if (q !== 'available') return `${lot.name ?? 'That lot'} is ${q} and cannot be delivered`;
    const exp = isoDay(lot.expiry_date as string);
    if (exp && exp < today) return `${lot.name ?? 'That lot'} expired on ${exp} and cannot be delivered`;
  }
  return null;
}

/**
 * Serial numbers to generate (Odoo "Generate Serials"): from a first number, keeping its digits'
 * width — "SN-0007" and 3 give SN-0007, SN-0008, SN-0009. A first number without digits gets -1, -2…
 */
export function serialRange(first: string, count: number): string[] {
  const text = first.trim();
  if (!text || count < 1) return [];
  const m = /^(.*?)(\d+)(\D*)$/.exec(text);
  if (!m) return Array.from({ length: count }, (_, i) => `${text}-${i + 1}`);
  const [, head, digits, tail] = m;
  const start = Number(digits);
  return Array.from({ length: count }, (_, i) => `${head}${String(start + i).padStart(digits.length, '0')}${tail}`);
}

/** Lot names typed or pasted as one block: split on new lines, commas or semicolons; blanks dropped, duplicates kept once. */
export function parseLotNames(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\n\r,;\t]+/)) {
    const v = raw.trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out;
}
