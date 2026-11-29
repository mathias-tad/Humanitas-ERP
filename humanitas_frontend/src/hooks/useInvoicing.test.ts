import { describe, expect, it } from 'vitest';
import { dueText, invoiceActions, invoiceTitle, paymentTone, tabQuery, toInvoiceLineInputs } from './useInvoicing';

const all = () => true;
const posted = { state: 'posted' as const, document_type: 'INV' as const, name: 'INV/2026/00001', irn: null, eims_status: 'not_required' as const,
  amount_paid: '0', amount_credited: '0', amount_residual: '1150' };

describe('invoicing helpers', () => {
  it('turns the list tabs into API filters', () => {
    expect(tabQuery({ tab: 'drafts' })).toEqual({ search: undefined, customer_id: undefined, state: 'draft' });
    expect(tabQuery({ tab: 'to_pay', search: 'abebe' })).toMatchObject({ filter: 'to_pay', document_type: 'INV', search: 'abebe' });
    expect(tabQuery({ tab: 'overdue' })).toMatchObject({ filter: 'overdue' });
    expect(tabQuery({ tab: 'credit_notes' })).toMatchObject({ document_type: 'CRE' });
    expect(tabQuery({ tab: 'all' })).toEqual({ search: undefined, customer_id: undefined });
  });

  it('titles drafts by their type', () => {
    expect(invoiceTitle({ name: null, document_type: 'INV' })).toBe('Draft invoice');
    expect(invoiceTitle({ name: null, document_type: 'CRE' })).toBe('Draft credit note');
    expect(invoiceTitle({ name: 'INV/2026/00001', document_type: 'INV' })).toBe('INV/2026/00001');
  });

  it('offers only what the law and the person allow', () => {
    expect(invoiceActions({ ...posted, state: 'draft', name: null }, all)).toEqual(['post', 'cancel', 'delete']);
    expect(invoiceActions({ ...posted, state: 'draft' }, all)).toEqual(['post', 'cancel']);
    expect(invoiceActions(posted, all)).toEqual(['pay', 'credit', 'draft', 'cancel']);
    // Registered with MoR: no reset, no cancel here; credit notes instead.
    expect(invoiceActions({ ...posted, irn: 'irn-1', eims_status: 'registered' }, all)).toEqual(['pay', 'credit']);
    expect(invoiceActions({ ...posted, amount_paid: '100' }, all)).toEqual(['pay', 'credit']);
    expect(invoiceActions({ ...posted, amount_residual: '0', amount_paid: '1150' }, all)).toEqual(['credit']);
    expect(invoiceActions({ ...posted, document_type: 'CRE' }, all)).toEqual(['pay', 'draft', 'cancel']);
    expect(invoiceActions(posted, (p) => p === 'register_invoice_payments')).toEqual(['pay']);
  });

  it('says when an invoice is due', () => {
    expect(dueText('2026-11-29', '2026-11-29', true)).toBe('Due today');
    expect(dueText('2026-12-04', '2026-11-29', true)).toBe('Due in 5 days');
    expect(dueText('2026-11-28', '2026-11-29', true)).toBe('1 day overdue');
    expect(dueText('2026-11-28', '2026-11-29', false)).toBe('');
    expect(paymentTone('not_paid', 3)).toBe('text-destructive');
    expect(paymentTone('paid')).toBe('text-emerald-700');
  });

  it('sends only real lines; an empty price is left to the product', () => {
    expect(toInvoiceLineInputs([
      { product_id: 'p1', quantity: '2', unit_price: '', discount_percent: '' },
      { id: 'l2', product_id: 'p2', quantity: 1, unit_price: '80', discount_percent: '5', name: ' Teff ' },
      { product_id: null, quantity: 1 },
      { display_type: 'note', name: ' Thanks ' },
      { display_type: 'section', name: ' ' },
    ])).toEqual([
      { product_id: 'p1', quantity: 2, discount_percent: 0 },
      { id: 'l2', product_id: 'p2', name: 'Teff', quantity: 1, unit_price: 80, discount_percent: 5 },
      { display_type: 'note', name: 'Thanks' },
    ]);
  });
});
