import { attachMor, morLabel } from './pos-mor';

type Row = Record<string, any>;

function fakeConn(invoices: Row[], settings: Row | null) {
  const calls: string[] = [];
  return {
    calls,
    query: async (sql: string) => {
      calls.push(sql);
      if (sql.includes('FROM invoices')) return invoices;
      if (sql.includes('FROM eims_settings')) return settings ? [settings] : [];
      return [];
    },
  };
}

describe('POS sales and MoR registration', () => {
  it('takes the IRN and MoR QR from the invoice, and the receipt is ready', async () => {
    const conn = fakeConn([{ id: 'i1', name: 'INV/1', irn: 'IRN-1', eims_signed_qr: 'QR', eims_status: 'registered' }], null);
    const [o] = await attachMor(conn as never, [{ id: 'o1', state: 'paid', invoice_id: 'i1', irn: null }]);
    expect(o).toMatchObject({ irn: 'IRN-1', qr_code: 'QR', mor_status: 'registered', mor_required: true, receipt_ready: true, invoice_name: 'INV/1' });
    expect(o.mor_label).toBe('Registered with MoR');
  });

  it('holds the receipt while MoR has not answered', async () => {
    const conn = fakeConn([{ id: 'i1', irn: null, eims_status: 'queued' }], null);
    const [o] = await attachMor(conn as never, [{ id: 'o1', state: 'paid', invoice_id: 'i1' }]);
    expect(o.mor_required).toBe(true);
    expect(o.receipt_ready).toBe(false);
    expect(o.mor_label).toMatch(/not answering/);
  });

  it('shows MoR refusals with the reason', async () => {
    const conn = fakeConn([{ id: 'i1', irn: null, eims_status: 'refused', eims_error_message: 'Buyer TIN is wrong' }], null);
    const [o] = await attachMor(conn as never, [{ id: 'o1', state: 'paid', invoice_id: 'i1' }]);
    expect(o.mor_label).toBe('Refused by MoR: Buyer TIN is wrong');
    expect(o.receipt_ready).toBe(false);
  });

  it('prints normally when the invoice does not go to MoR', async () => {
    const conn = fakeConn([{ id: 'i1', irn: null, eims_status: 'not_required' }], null);
    const [o] = await attachMor(conn as never, [{ id: 'o1', state: 'paid', invoice_id: 'i1' }]);
    expect(o).toMatchObject({ mor_required: false, receipt_ready: true, mor_label: null });
  });

  it('before the invoice exists, follows the company e-invoicing settings (asked once per company)', async () => {
    const on = fakeConn([], { enabled: true, onboarding_state: 'locked' });
    const out = await attachMor(on as never, [
      { id: 'o1', state: 'paid', invoice_id: null, company_id: 'c1', invoice_status: 'pending' },
      { id: 'o2', state: 'paid', invoice_id: null, company_id: 'c1', invoice_status: 'failed', invoice_error: 'No walk-in customer' },
    ]);
    expect(out.map((o) => o.receipt_ready)).toEqual([false, false]);
    expect(out[0].mor_label).toBe('The invoice is being made');
    expect(out[1].mor_label).toBe('The invoice could not be made: No walk-in customer');
    expect(on.calls.filter((c) => c.includes('eims_settings'))).toHaveLength(1);

    const notLocked = fakeConn([], { enabled: true, onboarding_state: 'draft' });
    const [o] = await attachMor(notLocked as never, [{ id: 'o1', state: 'paid', invoice_id: null, company_id: 'c1' }]);
    expect(o.receipt_ready).toBe(true);
  });

  it('draft orders never wait for MoR', async () => {
    const conn = fakeConn([], { enabled: true, onboarding_state: 'locked' });
    const [o] = await attachMor(conn as never, [{ id: 'o1', state: 'draft', invoice_id: null }]);
    expect(o.mor_required).toBe(false);
    expect(morLabel(o)).toBeNull();
  });
});
