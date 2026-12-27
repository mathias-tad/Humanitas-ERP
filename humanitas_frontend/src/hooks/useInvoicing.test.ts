import { describe, expect, it } from 'vitest';
import { BUYER_REQUIREMENTS, bulkSendMessage, buyerMissingFor, morCancellable, creditAmountWithVat, discountPercentOf, newPriceCredit, spreadAmount, buyerNeedsText, morRegionCode, dueText, invoiceActions, invoiceTitle, na, paymentQuery, paymentSendable, paymentTone, printTitle, printTotals, receiptDescription, tabQuery, toInvoiceLineInputs } from './useInvoicing';

const all = () => true;
const posted = { state: 'posted' as const, document_type: 'INV' as const, name: 'INV/2026/00001', irn: null, eims_status: 'not_required' as const,
  amount_paid: '0', amount_credited: '0', amount_residual: '1150' };

describe('invoicing helpers', () => {
  it('turns the list tabs into API filters', () => {
    expect(tabQuery({ tab: 'drafts' })).toEqual({ search: undefined, customer_id: undefined, state: 'draft' });
    expect(tabQuery({ tab: 'to_pay', search: 'abebe' })).toMatchObject({ filter: 'to_pay', document_type: 'INV', search: 'abebe' });
    expect(tabQuery({ tab: 'paid' })).toMatchObject({ state: 'posted', payment_state: 'paid', document_type: 'INV' });
    expect(tabQuery({ tab: 'overdue' })).toMatchObject({ filter: 'overdue' });
    expect(tabQuery({ tab: 'credit_notes' })).toMatchObject({ document_type: 'CRE' });
    expect(tabQuery({ tab: 'waiting_mor' })).toMatchObject({ filter: 'waiting_mor' });
    expect(tabQuery({ tab: 'all' })).toEqual({ search: undefined, customer_id: undefined });
  });

  it('titles drafts by their type', () => {
    expect(invoiceTitle({ name: null, document_type: 'INV' })).toBe('Draft invoice');
    expect(invoiceTitle({ name: null, document_type: 'CRE' })).toBe('Draft credit note');
    expect(invoiceTitle({ name: 'INV/2026/00001', document_type: 'INV' })).toBe('INV/2026/00001');
  });

  it('shows a credit by amount with the line\'s own VAT', () => {
    expect(creditAmountWithVat({ pre_tax_value: '1000', tax_amount: '150' }, 150)).toBe(172.5);
    expect(creditAmountWithVat({ pre_tax_value: '500', tax_amount: '0' }, 100)).toBe(100); // exempt line
    expect(creditAmountWithVat({ pre_tax_value: '0', tax_amount: '0' }, 10)).toBe(10);
  });

  it('sends a fixed line discount as an amount, and shows the percent it comes to', () => {
    const [fixed, pct] = toInvoiceLineInputs([
      { product_id: 'p1', quantity: '10', unit_price: '100', discount_fixed: '50', discount_percent: 0 },
      { product_id: 'p2', quantity: '2', unit_price: '50', discount_fixed: null, discount_percent: '10' },
    ] as never);
    expect(fixed).toMatchObject({ product_id: 'p1', discount_amount: 50 });
    expect(fixed).not.toHaveProperty('discount_percent');
    expect(pct).toMatchObject({ product_id: 'p2', discount_percent: 10 });
    expect(pct).not.toHaveProperty('discount_amount');
    expect(discountPercentOf({ quantity: '10', unit_price: '100', discount_fixed: '50' })).toBe(5);
    expect(discountPercentOf({ quantity: '3', unit_price: '33.33', discount_fixed: '10.01' })).toBe(10.01);
    expect(discountPercentOf({ quantity: '0', unit_price: '100', discount_fixed: '5' })).toBe(0);
  });

  it('credits by new price: the difference times the quantity', () => {
    expect(newPriceCredit({ quantity: '10', unit_price: '100', discount_percent: '0' }, 90)).toBe(100);
    expect(newPriceCredit({ quantity: '5', unit_price: '200', discount_percent: '0' }, 180)).toBe(100);
    expect(newPriceCredit({ quantity: '10', unit_price: '100', discount_percent: '10' }, 90)).toBe(90); // after the line's 10% discount
    expect(newPriceCredit({ quantity: '10', unit_price: '100', discount_percent: '0' }, 100)).toBeNull(); // not lower
    expect(newPriceCredit({ quantity: '10', unit_price: '100', discount_percent: '0' }, 120)).toBeNull();
    expect(newPriceCredit({ quantity: '10', unit_price: '100', discount_percent: '0' }, -1)).toBeNull();
  });

  it('spreads one amount over the lines by their value, adding up exactly', () => {
    const parts = spreadAmount([{ id: 'a', value: 1000 }, { id: 'b', value: 1000 }, { id: 'c', value: 0 }], 500);
    expect(Object.fromEntries(parts)).toEqual({ a: 250, b: 250 });
    const thirds = spreadAmount([{ id: 'a', value: 100 }, { id: 'b', value: 100 }, { id: 'c', value: 100 }], 100);
    expect([...thirds.values()]).toEqual([33.33, 33.33, 33.34]);
    expect([...thirds.values()].reduce((s, v) => s + v, 0)).toBeCloseTo(100, 10);
    expect(spreadAmount([{ id: 'a', value: 300 }, { id: 'b', value: 100 }], 100).get('a')).toBe(75);
    expect(spreadAmount([{ id: 'a', value: 100 }], 0).size).toBe(0);
  });

  it('offers only what the law and the person allow', () => {
    expect(invoiceActions({ ...posted, state: 'draft', name: null }, all)).toEqual(['post', 'cancel', 'delete']);
    expect(invoiceActions({ ...posted, state: 'draft' }, all)).toEqual(['post', 'cancel']);
    expect(invoiceActions(posted, all)).toEqual(['pay', 'credit', 'debit', 'draft', 'cancel', 'print']);
    // Registered with MoR: no reset, no cancel here; credit or debit notes instead.
    expect(invoiceActions({ ...posted, irn: 'irn-1', eims_status: 'registered' }, all)).toEqual(['pay', 'credit', 'debit', 'cancel_mor', 'print']);
    expect(invoiceActions({ ...posted, eims_status: 'ready' }, all)).toContain('send');
    expect(invoiceActions({ ...posted, eims_status: 'ready' }, (p) => p !== 'send_einvoices')).not.toContain('send');
    expect(invoiceActions({ ...posted, eims_status: 'refused' }, all)).toContain('send');
    expect(invoiceActions({ ...posted, eims_status: 'failed' }, all)).toContain('retry');
    expect(invoiceActions({ ...posted, amount_paid: '100' }, all)).toEqual(['pay', 'credit', 'debit', 'print']);
    // Fully paid: still a credit note (refund or store credit) or a debit note (a new amount to collect).
    expect(invoiceActions({ ...posted, amount_residual: '0', amount_paid: '1150' }, all)).toEqual(['credit', 'debit', 'print']);
    expect(invoiceActions({ ...posted, document_type: 'CRE' }, all)).toEqual(['pay', 'draft', 'cancel', 'print']);
    // A debit note is paid like an invoice; it gets no credit or debit note of its own.
    expect(invoiceActions({ ...posted, document_type: 'DEB' }, all)).toEqual(['pay', 'draft', 'cancel', 'print']);
    expect(invoiceActions(posted, (p) => p !== 'create_credit_notes')).not.toContain('debit');
    expect(invoiceActions(posted, (p) => p === 'register_invoice_payments')).toEqual(['pay', 'print']);

    // Posted before e-invoicing was switched on: it can be sent once e-invoicing is on, not before.
    expect(invoiceActions({ ...posted, eims_status: 'not_required' }, all)).not.toContain('send');
    expect(invoiceActions({ ...posted, eims_status: 'not_required', einvoicing_active: false }, all)).not.toContain('send');
    expect(invoiceActions({ ...posted, eims_status: 'not_required', einvoicing_active: true }, all)).toContain('send');
    expect(invoiceActions({ ...posted, eims_status: 'not_required', einvoicing_active: true }, (p) => p !== 'send_einvoices')).not.toContain('send');
    expect(invoiceActions({ ...posted, state: 'draft', eims_status: 'not_required', einvoicing_active: true }, all)).not.toContain('send');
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

  it('shows what each sales type needs from the customer, so the seller fills it in on the page', () => {
    const regions = [{ list_name: 'region', code: '13', name: 'Addis Ababa' }, { list_name: 'region', code: '2', name: 'Oromia' }];
    const walkIn = { tin: null, region: null, city: null };
    expect((['B2C', 'G2C', 'G2G'] as const).map((tt) => buyerMissingFor(tt, walkIn, regions))).toEqual([[], [], []]);
    expect(buyerMissingFor('B2B', walkIn, regions)).toEqual(['tin', 'region', 'city']);
    expect(buyerMissingFor('B2G', { tin: '0012-345-678', region: 'oromia', city: 'Adama' }, regions)).toEqual([]);
    expect(buyerMissingFor('G2B', { tin: '0012345678', region: 'Somali', city: 'Jijiga' }, regions)).toEqual(['region']);
    expect(buyerMissingFor('EXP', { tin: '123', region: null, city: '' }, regions)).toEqual(['tin', 'city']);
    // Until the MoR list loads any region is accepted; the server checks it again at posting.
    expect(buyerMissingFor('B2B', { tin: '0012345678', region: 'Somali', city: 'Jijiga' })).toEqual([]);
    expect(buyerMissingFor('B2B', null)).toEqual([]);
    expect(morRegionCode('13', regions)).toBe('13');
    expect(buyerNeedsText('B2B', ['tin', 'region', 'city'])).toBe("B2B needs the customer's 10-digit TIN, region and city.");
    expect(Object.keys(BUYER_REQUIREMENTS).sort()).toEqual(['B2B', 'B2C', 'B2G', 'EXP', 'G2B', 'G2C', 'G2G']);
  });

  it('prints like the MoR sample documents', () => {
    expect(printTitle({ document_type: 'INV', payment_term: 'CREDIT' }).en).toBe('Credit Sales Invoice');
    expect(printTitle({ document_type: 'INV', payment_term: 'IMMIDIATE' })).toEqual({ am: 'የእጅ በእጅ ሽያጭ ደረሰኝ / ተ.እ.ታ / ኤክሳይዝ ታክስ', en: 'Cash sales invoice / VAT / Excise Tax' });
    expect(printTitle({ document_type: 'CRE', payment_term: 'IMMIDIATE' }).en).toBe('Credit Note');
    expect(na(null)).toBe('N/A');
    expect(na(' ')).toBe('N/A');
    expect(na('Bole')).toBe('Bole');
    // Sample invoice 136: 96,000 total, 10,320 excise, 2,400 discount, taxable 44,840, VAT 6,726, VAT0/VATEX 59,080, 3% 2,808, total 110,646.
    const lines = [
      { display_type: null, tax_code: 'VAT15', pre_tax_value: '34840.00' }, { display_type: null, tax_code: 'VAT0', pre_tax_value: '27500.00' },
      { display_type: null, tax_code: 'VATEX', pre_tax_value: '31580.00' }, { display_type: null, tax_code: 'VAT15', pre_tax_value: '10000.00' },
      { display_type: 'note', tax_code: null, pre_tax_value: '0' },
    ] as never;
    expect(printTotals({ amount_total_lines: '96000', amount_excise: '10320', amount_discount: '2400', amount_tax: '6726', amount_income_withholding: '2808',
      amount_vat_withheld: '0', amount_total: '110646', lines, transaction_type: 'B2B' })).toEqual({
      total_amount: 96000, excise: 10320, discount: 2400, taxable_total: 44840, vat: 6726, non_taxable_total: 59080, withheld_3: 2808, vat_withheld: 0,
      total_including_tax: 110646 });
    expect(receiptDescription({ coverage: 'PARTIAL', payment_mode: 'CASH' })).toBe('PARTIAL PAYMENT - CASH');
    expect(receiptDescription({ coverage: 'FULL', payment_mode: 'Local Bank Transfer' })).toBe('FULL PAYMENT - BANK');
  });
});

describe('customer payments list', () => {
  it('asks for posted, cancelled or not-yet-sent receipts by tab', () => {
    expect(paymentQuery({ tab: 'posted', search: 'TB' })).toEqual({ search: 'TB', state: 'posted', mor: undefined });
    expect(paymentQuery({ tab: 'cancelled' })).toMatchObject({ state: 'cancelled', mor: undefined });
    expect(paymentQuery({ tab: 'mor', customer_id: 'k1' })).toEqual({ customer_id: 'k1', state: 'posted', mor: 'not_sent' });
  });

  it('offers sending a receipt to MoR only when it can go', () => {
    const p = { state: 'posted' as const, eims_status: 'ready', payment_mode: 'CASH', invoice_irn: 'IRN1' };
    expect(paymentSendable(p)).toBe(true);
    expect(paymentSendable({ ...p, eims_status: 'failed' })).toBe(true);
    expect(paymentSendable({ ...p, eims_status: 'registered' })).toBe(false);
    expect(paymentSendable({ ...p, invoice_irn: null })).toBe(false); // the invoice is not registered yet
    expect(paymentSendable({ ...p, payment_mode: 'Store Credit' })).toBe(false); // store credit never sends a receipt
    expect(paymentSendable({ ...p, state: 'cancelled' })).toBe(false);
  });
});

describe('MoR bulk actions', () => {
  it('reports bulk sending as the server answers it, including where it stopped', () => {
    expect(bulkSendMessage({ sent_count: 3, total: 3, sent_ids: ['a', 'b', 'c'], stopped_at: null })).toEqual({ ok: true, text: 'Sent 3 of 3 documents to MoR' });
    const stopped = bulkSendMessage({ sent_count: 1, total: 3, sent_ids: ['a'], stopped_at: { id: 'b', name: 'INV/2026/00002', code: '7021', message: 'MoR refused' } });
    expect(stopped.ok).toBe(false);
    expect(stopped.text).toBe('Sent 1 of 3 documents to MoR; stopped at INV/2026/00002: MoR refused (7021)');
  });

  it('offers cancelling at MoR only for registered documents without payments or credit notes', () => {
    const r = { state: 'posted' as const, eims_status: 'registered' as const, irn: 'x'.repeat(64), amount_paid: '0.00', amount_credited: '0.00' };
    expect(morCancellable(r)).toBe(true);
    expect(morCancellable({ ...r, amount_paid: '10.00' })).toBe(false);
    expect(morCancellable({ ...r, amount_credited: '5.00' })).toBe(false);
    expect(morCancellable({ ...r, eims_status: 'ready' as const })).toBe(false);
    expect(morCancellable({ ...r, irn: null })).toBe(false);
  });
});
