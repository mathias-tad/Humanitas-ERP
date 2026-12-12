/**
 * Pure rules for Customer Returns (RMA), Inspection, Refunds & Store Credit (featureslist §4).
 * No database or NestJS imports.
 */

export const RETURN_STATES = ['draft', 'approved', 'received', 'inspected', 'done', 'cancelled'] as const;
export type ReturnState = (typeof RETURN_STATES)[number];

export const RETURN_REASONS = ['damaged', 'wrong_item', 'not_as_described', 'other'] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_RESOLUTIONS = ['credit_note', 'replacement', 'refund', 'store_credit'] as const;
export type ReturnResolution = (typeof RETURN_RESOLUTIONS)[number];

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = {
  damaged: 'Damaged',
  wrong_item: 'Wrong item',
  not_as_described: 'Not as described',
  other: 'Other',
};

export const RETURN_STATE_LABELS: Record<ReturnState, string> = {
  draft: 'Draft',
  approved: 'Approved',
  received: 'Received',
  inspected: 'Inspected',
  done: 'Done',
  cancelled: 'Cancelled',
};

export const round4 = (n: number): number => Math.round((n + (n >= 0 ? 1e-11 : -1e-11)) * 10000) / 10000;
export const round2 = (n: number): number => Math.round((n + (n >= 0 ? 1e-9 : -1e-9)) * 100) / 100;

/** Maximum quantity that can still be returned for a delivered/invoiced line. */
export function maxReturnableQty(deliveredQty: number, earlierReturnedQty: number): number {
  return Math.max(0, round4(Number(deliveredQty || 0) - Number(earlierReturnedQty || 0)));
}

/** True when windowDays <= 0 (no limit) or returnDate is within windowDays of originDate. */
export function withinReturnWindow(originDate: string | Date | null | undefined, returnDate: string | Date, windowDays: number): boolean {
  const win = Math.max(0, Math.floor(Number(windowDays) || 0));
  if (win === 0 || !originDate) return true;
  const start = new Date(typeof originDate === 'string' ? originDate.slice(0, 10) + 'T00:00:00Z' : originDate.toISOString().slice(0, 10) + 'T00:00:00Z');
  const end = new Date(typeof returnDate === 'string' ? returnDate.slice(0, 10) + 'T00:00:00Z' : returnDate.toISOString().slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return true;
  const diffDays = (end.getTime() - start.getTime()) / 86_400_000;
  return diffDays <= win;
}

export interface InspectionLineInput {
  id: string;
  received_qty: number;
  restock_qty: number;
  scrap_qty: number;
  replace_qty: number;
}

/**
 * Validates that every inspected line has non-negative outcomes summing strictly to received_qty.
 */
export function validateInspectionLines(lines: InspectionLineInput[]): { ok: true } | { ok: false; error: string } {
  if (!Array.isArray(lines) || lines.length === 0) {
    return { ok: false, error: 'At least one return line is required for inspection' };
  }
  for (const l of lines) {
    const rec = round4(Number(l.received_qty) || 0);
    const rs = round4(Number(l.restock_qty) || 0);
    const sc = round4(Number(l.scrap_qty) || 0);
    const rp = round4(Number(l.replace_qty) || 0);
    if (rs < 0 || sc < 0 || rp < 0) {
      return { ok: false, error: 'Inspection quantities cannot be negative' };
    }
    const sum = round4(rs + sc + rp);
    if (Math.abs(sum - rec) > 0.0001) {
      return { ok: false, error: `Inspection outcomes (${sum}) must equal received quantity (${rec})` };
    }
  }
  return { ok: true };
}

/** Maximum monetary amount refundable against an invoice after earlier credit notes. */
export function maxRefundableAmount(invoiceTotal: number, earlierCreditNotesTotal: number): number {
  return Math.max(0, round2(Number(invoiceTotal || 0) - Number(earlierCreditNotesTotal || 0)));
}
