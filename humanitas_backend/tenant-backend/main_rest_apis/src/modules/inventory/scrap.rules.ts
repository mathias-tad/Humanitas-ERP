/**
 * Scrap rules (featureslist §2; Odoo stock.scrap, and more). Pure functions, tested on their own.
 */

/** Why stock is scrapped; "other" needs a note. */
export const SCRAP_REASONS = ['damaged', 'expired', 'defective', 'contaminated', 'obsolete', 'lost', 'sample', 'other'] as const;
export type ScrapReason = (typeof SCRAP_REASONS)[number];

export const SCRAP_REASON_LABELS: Record<ScrapReason, string> = {
  damaged: 'Damaged', expired: 'Expired', defective: 'Defective', contaminated: 'Contaminated',
  obsolete: 'Obsolete', lost: 'Lost / missing', sample: 'Sample / giveaway', other: 'Other',
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What a scrap is worth: the quantity at the cost of the stock it came from, else the product's cost. */
export function scrapValue(quantity: number, quantCost: number | null | undefined, productCost: number | null | undefined): { unit_cost: number; value: number } {
  const unit = Number(quantCost) > 0 ? Number(quantCost) : Number(productCost ?? 0);
  return { unit_cost: unit, value: round2(Math.abs(Number(quantity || 0)) * unit) };
}

/** Why a scrap request cannot go ahead, or null. */
export function scrapProblem(r: { quantity: number; reason?: string | null; notes?: string | null; available: number; tracking: string; lot_id?: string | null }): string | null {
  if (!(Number(r.quantity) > 0)) return 'Enter how many to scrap';
  if (!r.reason || !(SCRAP_REASONS as readonly string[]).includes(r.reason)) return 'Choose why it is scrapped';
  if (r.reason === 'other' && !String(r.notes ?? '').trim()) return 'Say why in the note';
  if (r.tracking !== 'none' && !r.lot_id) return `This product is tracked by ${r.tracking}; choose its ${r.tracking} number`;
  if (r.tracking === 'serial' && Number(r.quantity) !== 1) return 'A serial number is one item: scrap 1';
  if (Number(r.quantity) > Number(r.available)) return `Only ${Number(r.available)} is there to scrap`;
  return null;
}

/** Totals by reason (the scrap value report). */
export function scrapTotals(rows: { reason?: string | null; quantity: number | string; value?: number | string | null }[]) {
  const by = new Map<string, { reason: string; count: number; quantity: number; value: number }>();
  let value = 0;
  for (const r of rows) {
    const key = String(r.reason ?? 'other');
    const e = by.get(key) ?? { reason: key, count: 0, quantity: 0, value: 0 };
    e.count += 1;
    e.quantity = Math.round((e.quantity + Number(r.quantity)) * 10_000) / 10_000;
    e.value = round2(e.value + Number(r.value ?? 0));
    value = round2(value + Number(r.value ?? 0));
    by.set(key, e);
  }
  return { count: rows.length, value, by_reason: [...by.values()].sort((a, b) => b.value - a.value) };
}
