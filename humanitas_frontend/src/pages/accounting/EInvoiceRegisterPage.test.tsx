import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import EInvoiceRegisterPage from './EInvoiceRegisterPage';

// Recorded from GET /invoicing/e-invoicing/reports/register and /daily (real database, fake MoR).
const register = {
  data: [
    { id: 'c1', name: 'RINV/2026/00001', document_type: 'CRE', transaction_type: 'B2C', customer_name: 'Walk-in Customer', customer_tin: null, currency: 'ETB',
      amount_untaxed: '100.00', amount_tax: '15.00', amount_total: '115.00', irn: 'IRN00000012XXXX', invoice_counter: 5, eims_document_number: '5',
      eims_system_number: 'SYS0000001', eims_document_date: '2026-12-28T21:14:16.451Z', eims_ack_date: '2026-12-28T21:14:16.458Z',
      posted_at: '2026-12-28T21:14:16.451Z', eims_error_code: null, eims_error_message: null, eims_cancelled_at: null, status: 'registered', has_qr: true, mor_day: '2026-12-29' },
    { id: 'i9', name: 'INV/2026/00009', document_type: 'INV', transaction_type: 'B2B', customer_name: 'Abebe PLC', customer_tin: '0000000002', currency: 'ETB',
      amount_untaxed: '1000.00', amount_tax: '150.00', amount_total: '1150.00', irn: null, invoice_counter: null, eims_document_number: null,
      eims_system_number: null, eims_document_date: null, eims_ack_date: null, posted_at: '2026-12-28T21:20:00Z',
      eims_error_code: '7014', eims_error_message: 'Item code is not valid', eims_cancelled_at: null, status: 'refused', has_qr: false, mor_day: '2026-12-29' },
  ],
  meta: { page: 1, limit: 50, total: 2 },
  totals: { untaxed: 700, tax: 105, total: 805 },
};
const daily = {
  date: '2026-12-29', kind: 'X', closed: false, generated_at: '2026-12-28T21:15:47.156Z',
  systems: [{
    system_number: 'SYS0000001',
    documents: [
      { document_type: 'CRE', label: 'Credit note', registered: 1, untaxed: 100, tax: 15, total: 115, cancelled: 0, cancelled_total: 0, ready: 0, queued: 0, refused: 0, first_counter: 5, last_counter: 5 },
      { document_type: 'INV', label: 'Invoice', registered: 4, untaxed: 800, tax: 120, total: 920, cancelled: 0, cancelled_total: 0, ready: 1, queued: 0, refused: 0, first_counter: 1, last_counter: 4 },
    ],
    taxes: [{ tax_code: 'VAT15', base: 700, tax: 105 }],
    receipts: [{ payment_mode: 'Card', registered: 1, collected: 230, waiting: 0, refused: 0 }, { payment_mode: 'Telebirr', registered: 1, collected: 200, waiting: 0, refused: 0 }],
    totals: { registered: 5, net_untaxed: 700, net_tax: 105, net_total: 805, cancelled: 0, ready: 1, queued: 0, refused: 0, collected: 430 },
    first: { name: 'INV/2026/00001', irn: 'IRN1', counter: 1 },
    last: { name: 'RINV/2026/00001', irn: 'IRN5', counter: 5 },
  }],
};

let perms = new Set<string>(['view_einvoice_reports', 'export_einvoice_reports']);
const download = vi.fn(() => Promise.resolve());
const registerSpy = vi.fn();
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.has(p) }) }));
vi.mock('@/hooks/useEimsReports', async (orig) => {
  const actual = await orig<typeof import('@/hooks/useEimsReports')>();
  return {
    ...actual,
    useEimsRegister: (f: unknown) => { registerSpy(f); return { data: register, isLoading: false, isError: false, refetch: vi.fn() }; },
    useEimsDaily: () => ({ data: daily, isLoading: false, isError: false, refetch: vi.fn() }),
    downloadEimsRegister: (...a: unknown[]) => download(...(a as [])),
  };
});

const renderPage = () => render(<MemoryRouter><EInvoiceRegisterPage /></MemoryRouter>);

describe('EInvoiceRegisterPage', () => {
  beforeEach(() => { perms = new Set(['view_einvoice_reports', 'export_einvoice_reports']); download.mockClear(); registerSpy.mockClear(); });

  it('lists documents with status, IRN, counter and the net totals', () => {
    renderPage();
    expect(screen.getByText('RINV/2026/00001')).toBeTruthy();
    expect(screen.getByText('Credit note · B2C')).toBeTruthy();
    expect(screen.getByText('Registered')).toBeTruthy();
    expect(screen.getByText('Refused by MoR')).toBeTruthy();
    expect(screen.getByText('7014: Item code is not valid')).toBeTruthy();
    expect(screen.getByText('IRN00000012XXXX')).toBeTruthy();
    expect(screen.getByText('805.00')).toBeTruthy();
    expect(screen.getByText('Registered, net of credit notes (2 documents)')).toBeTruthy();
  });

  it('searches and exports with the filters; export is hidden without its permission', () => {
    const { unmount } = renderPage();
    fireEvent.change(screen.getByPlaceholderText('Document, IRN, buyer, TIN…'), { target: { value: ' Abebe ' } });
    fireEvent.submit(screen.getByPlaceholderText('Document, IRN, buyer, TIN…').closest('form')!);
    expect(registerSpy).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'Abebe', page: 1 }));
    fireEvent.click(screen.getByText('CSV'));
    expect(download).toHaveBeenCalledWith('csv', expect.objectContaining({ search: 'Abebe' }));
    unmount();
    perms = new Set(['view_einvoice_reports']);
    renderPage();
    expect(screen.queryByText('CSV')).toBeNull();
  });

  it('shows the daily X report per source system', () => {
    renderPage();
    fireEvent.mouseDown(screen.getByText('Daily X/Z report'), { button: 0 });
    expect(screen.getByText('X report (day still running)')).toBeTruthy();
    expect(screen.getByText('Source system SYS0000001')).toBeTruthy();
    expect(screen.getByText(/Counters 1 to 5/)).toBeTruthy();
    expect(screen.getByText('VAT15')).toBeTruthy();
    expect(screen.getByText(/1 waiting to be sent/)).toBeTruthy();
    expect(screen.getByText('430.00')).toBeTruthy();
  });
});
