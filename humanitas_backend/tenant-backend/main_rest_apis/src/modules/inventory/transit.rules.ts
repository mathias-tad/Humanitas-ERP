/**
 * Inter-warehouse transit (featureslist §2; Odoo resupply between warehouses through a transit
 * location). Pure rules, tested; the services read and write the rows.
 *
 * An internal transfer from one warehouse to another, when the company sends such transfers
 * through transit (Inventory settings, on by default), is done in two steps:
 *  1. Ship to warehouse (dispatch): the goods leave the source warehouse's stock into its Transit
 *     location. They are no longer on hand anywhere, but still the company's and still valued.
 *  2. Receive from transit (arrival): created ready to do when the shipment is done, with exactly
 *     what was shipped (lots and packages kept); receiving puts the goods in the destination
 *     warehouse's stock (putaway rules apply). Whatever is not received stays in transit and shows
 *     on the In transit list until it is received or scrapped.
 */

export interface TransitCandidate {
  transfer_type?: unknown;
  from_warehouse_id?: unknown;
  to_warehouse_id?: unknown;
  step?: unknown;
}

/** An internal transfer between two different warehouses that has not been split into steps yet. */
export function goesThroughTransit(t: TransitCandidate, settingOn: unknown): boolean {
  if (settingOn === false) return false;
  return t.transfer_type === 'internal' && !t.step
    && !!t.from_warehouse_id && !!t.to_warehouse_id && t.from_warehouse_id !== t.to_warehouse_id;
}

/** Whole days since the goods were shipped (0 on the day itself, never negative). */
export function daysInTransit(shippedAt: string | Date | null | undefined, now: Date = new Date()): number | null {
  if (!shippedAt) return null;
  const at = shippedAt instanceof Date ? shippedAt : new Date(shippedAt);
  if (Number.isNaN(at.getTime())) return null;
  return Math.max(0, Math.floor((now.getTime() - at.getTime()) / 86_400_000));
}

/** Overdue when it has been on the road longer than the days allowed (0 or less = never overdue). */
export function isOverdue(days: number | null, allowedDays: number): boolean {
  return days !== null && allowedDays > 0 && days > allowedDays;
}

/** Why an arrival cannot be cancelled: the goods have left the source warehouse already. */
export const ARRIVAL_CANCEL_MESSAGE =
  'These goods are already on the road. Receive what arrived (change the quantities to what really came); ' +
  'what is not received stays in transit and shows on the In transit list, where it can be scrapped.';
