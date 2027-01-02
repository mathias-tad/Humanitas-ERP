/**
 * Pure rules for purchase returns: draft -> approved -> sent to the vendor (a return transfer takes
 * the goods out of stock) -> optionally checked by the vendor (what it accepts and credits, what it
 * refuses) -> done (a draft credit note from the order's bill).
 */

export const PURCHASE_RETURN_STATES = ['draft', 'approved', 'received', 'inspected', 'done', 'cancel'] as const;
export type PurchaseReturnState = (typeof PURCHASE_RETURN_STATES)[number];

export const PURCHASE_RETURN_STATE_LABELS: Record<PurchaseReturnState, string> = {
  draft: 'Draft',
  approved: 'Approved',
  received: 'Sent to vendor',
  inspected: 'Checked by vendor',
  done: 'Done',
  cancel: 'Cancelled',
};

export function purchaseReturnActions(state: PurchaseReturnState, needsInspection: boolean, can: (p: string) => boolean): string[] {
  const out: string[] = [];
  if (state === 'draft') {
    if (can('approve_purchase_returns')) out.push('approve');
    if (can('edit_purchase_returns')) out.push('cancel');
    if (can('delete_purchase_returns')) out.push('delete');
  }
  if (state === 'approved') {
    if (can('edit_purchase_returns')) out.push('receive');
    if (can('edit_purchase_returns')) out.push('cancel');
  }
  if (state === 'received') {
    if (needsInspection && can('inspect_purchase_returns')) out.push('inspect');
    if (!needsInspection && can('edit_purchase_returns')) out.push('complete');
    if (can('edit_purchase_returns')) out.push('cancel');
  }
  if (state === 'inspected') {
    if (can('edit_purchase_returns')) out.push('complete');
  }
  if (state === 'cancel' && can('edit_purchase_returns')) out.push('set_draft');
  return out;
}

const r4 = (v: number) => Math.round(v * 10_000) / 10_000;

/** received_qty: sent back; restock_qty: accepted (credited) by the vendor; scrap_qty: refused by the vendor. */
export interface InspectionLineInput {
  id: string;
  received_qty: number;
  restock_qty: number;
  scrap_qty: number;
}

export function validateReturnInspection(lines: InspectionLineInput[]): { ok: true } | { ok: false; error: string } {
  if (!Array.isArray(lines) || lines.length === 0) {
    return { ok: false, error: 'At least one return line is required for inspection' };
  }
  for (const l of lines) {
    const rec = r4(Number(l.received_qty) || 0);
    const rs = r4(Number(l.restock_qty) || 0);
    const sc = r4(Number(l.scrap_qty) || 0);
    if (rs < 0 || sc < 0) return { ok: false, error: 'Inspection quantities cannot be negative' };
    const sum = r4(rs + sc);
    if (Math.abs(sum - rec) > 0.0001) {
      return { ok: false, error: `Accepted (${rs}) + refused (${sc}) must equal the quantity sent back (${rec})` };
    }
  }
  return { ok: true };
}
