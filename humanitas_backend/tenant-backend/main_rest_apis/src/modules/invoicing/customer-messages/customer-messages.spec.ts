import {
  CUSTOMER_EVENTS, EVENT_INFO, day, eventForDocument, eventSettings, linkKey, linkProblem, linkToken, looksLikeToken, money, publicUrl, publicView,
  readyToSend, render, tokenHash, unknownPlaceholders,
} from './customer-messages.rules';

describe('customer messages: settings and wording', () => {
  it('fills the defaults for every event and keeps what was changed', () => {
    const s = eventSettings({ invoice_posted: { sms: false, sms_text: 'Hi {customer}' }, bogus: { email: false } });
    expect(Object.keys(s)).toEqual([...CUSTOMER_EVENTS]);
    expect(s.invoice_posted).toEqual({ email: true, sms: false, sms_text: 'Hi {customer}' });
    expect(s.payment_received.sms_text).toBe(EVENT_INFO.payment_received.sms_text);
    expect(eventSettings({ pos_sale: { sms_text: '   ' } }).pos_sale.sms_text).toBe(EVENT_INFO.pos_sale.sms_text);
  });
  it('every default text uses only known placeholders', () => {
    for (const e of CUSTOMER_EVENTS) expect(unknownPlaceholders(EVENT_INFO[e].sms_text)).toEqual([]);
    expect(unknownPlaceholders('{total} and {link} and {x_y}')).toEqual(['total', 'x_y']);
  });
  it('renders without leaving gaps for empty values', () => {
    expect(render('{company}: invoice {number} , due {due}. {link}', { company: 'Acme', number: 'INV/1', due: '', link: 'https://l' }))
      .toBe('Acme: invoice INV/1, due. https://l');
    expect(render('Hi {unknown}', {})).toBe('Hi {unknown}');
  });
  it('knows which event a document is and when it may go', () => {
    expect(eventForDocument('INV')).toBe('invoice_posted');
    expect(eventForDocument('CRE')).toBe('credit_note_posted');
    expect(eventForDocument('DEB')).toBe('debit_note_posted');
    expect(['not_required', 'registered', null].map(readyToSend)).toEqual([true, true, true]);
    expect(['queued', 'pending', 'refused', 'failed', 'ready'].map(readyToSend)).toEqual([false, false, false, false, false]);
  });
  it('writes money with 2 decimals and dates without shifting a day', () => {
    expect(money(1150)).toBe('1,150.00');
    expect(money('0.5')).toBe('0.50');
    expect(day(new Date(2027, 0, 24))).toBe('2027-01-24');
    expect(day('2027-01-24T00:00:00Z')).toBe('2027-01-24');
    expect(day(null)).toBe('');
  });
});

describe('public document links', () => {
  const key = linkKey({ DOCUMENT_LINK_SECRET: 's1' } as any);
  it('gives the same 43-character token for a link every time, and another for another link or key', () => {
    const t = linkToken(key, 'a1b2');
    expect(looksLikeToken(t)).toBe(true);
    expect(linkToken(key, 'a1b2')).toBe(t);
    expect(linkToken(key, 'a1b3')).not.toBe(t);
    expect(linkToken(linkKey({ DOCUMENT_LINK_SECRET: 's2' } as any), 'a1b2')).not.toBe(t);
    expect(tokenHash(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(looksLikeToken('../etc/passwd')).toBe(false);
    expect(() => linkKey({} as any)).toThrow(/cannot be made/);
  });
  it('builds the URL and says when a link no longer opens', () => {
    expect(publicUrl('https://erp.acme.et/', 'acme', 'TOKEN')).toBe('https://erp.acme.et/d/acme/TOKEN');
    expect(linkProblem({})).toBeNull();
    expect(linkProblem({ revoked_at: new Date() })).toMatch(/withdrawn/);
    expect(linkProblem({ expires_at: '2020-01-01' })).toMatch(/expired/);
    expect(linkProblem({ expires_at: '2999-01-01' })).toBeNull();
  });
  it('removes internal fields at every level', () => {
    const v = publicView({ name: 'INV/1', notes: 'secret', created_by: 'u', lines: [{ name: 'Cement', product_id: 'p', total: 1 }],
      payments: [{ name: 'R1', memo: 'cash in drawer 2', account_number: '1000' }], seller: { tin: '1', company_id: 'c' } });
    expect(v).toEqual({ name: 'INV/1', lines: [{ name: 'Cement', total: 1 }], payments: [{ name: 'R1' }], seller: { tin: '1' } });
  });
});
