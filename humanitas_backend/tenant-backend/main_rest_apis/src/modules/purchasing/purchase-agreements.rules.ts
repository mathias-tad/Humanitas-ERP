/** Pure rules for purchase agreements (blanket orders and calls for tender). */

export type AgreementType = 'blanket' | 'tender';
export type AgreementState = 'draft' | 'confirmed' | 'closed' | 'cancel';

export const AGREEMENT_TYPES = ['blanket', 'tender'] as const;
export const AGREEMENT_STATES = ['draft', 'confirmed', 'closed', 'cancel'] as const;

export const AGREEMENT_TYPE_LABELS: Record<AgreementType, string> = {
  blanket: 'Blanket Order',
  tender: 'Call for Tender',
};

export const AGREEMENT_STATE_LABELS: Record<AgreementState, string> = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  closed: 'Closed',
  cancel: 'Cancelled',
};

export function agreementActions(state: AgreementState, can: (p: string) => boolean): string[] {
  const out: string[] = [];
  if (state === 'draft') {
    if (can('confirm_purchase_agreements')) out.push('confirm');
    if (can('cancel_purchase_agreements')) out.push('cancel');
    if (can('delete_purchase_agreements')) out.push('delete');
  }
  if (state === 'confirmed') {
    if (can('create_purchase_orders')) out.push('new_order');
    if (can('edit_purchase_agreements')) out.push('close');
    if (can('cancel_purchase_agreements')) out.push('cancel');
  }
  if (state === 'cancel' && can('edit_purchase_agreements')) out.push('set_draft');
  return out;
}
