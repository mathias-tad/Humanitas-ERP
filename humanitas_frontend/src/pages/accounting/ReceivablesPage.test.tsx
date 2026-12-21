import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ReceivablesPage from './ReceivablesPage';
import PartnerStatementPage from './PartnerStatementPage';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const row = (over: Record<string, unknown>) => ({ partner_id: 'p1', partner_name: 'Abebe Trading', current: 0, d1_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, credits: 0, total: 0, overdue: 0, documents: 1, oldest_days: 0, ledger_balance: 0, difference: 0, ...over });
const aged = {
  kind: 'receivable', as_of: '2026-12-21',
  buckets: [['current', 'Not due'], ['d1_30', '1-30 days'], ['d31_60', '31-60 days'], ['d61_90', '61-90 days'], ['d90_plus', 'Over 90 days']].map(([key, label]) => ({ key, label })),
  rows: [row({ partner_id: 'p2', partner_name: 'Bole Shop', d90_plus: 3000, total: 3000, overdue: 3000, oldest_days: 142, ledger_balance: 3000 }), row({ current: 500, d31_60: 500, credits: -50, total: 950, overdue: 500, documents: 3, oldest_days: 51, difference: -950 })],
  totals: row({ partner_id: null, partner_name: 'Total', current: 500, d31_60: 500, d90_plus: 3000, credits: -50, total: 3950, overdue: 3500, documents: 4, oldest_days: 142 }),
  ledger_total: 3000, ledger_difference: -950, ledger_only: [],
};
const followups = {
  as_of: '2026-12-21', levels: [], totals: { customers: 1, due: 1, overdue: 3000 },
  data: [{ partner_id: 'p2', partner_name: 'Bole Shop', overdue: 3000, total: 3000, oldest_days: 142, oldest_due_date: '2026-08-01', overdue_documents: 1, email: 'bole@example.com', phone: null, level: { id: null, name: 'Final notice', action: 'email', days_overdue: 45, message: '' }, last: null, due: true, reminder_text: 'This is our final notice.' }],
};
const statement = {
  kind: 'receivable', from: '2026-11-01', to: '2026-12-21', partner: { id: 'p1', name: 'Abebe Trading', tin: '0012345678' }, company: { name: 'Zion Tech' },
  opening: 1000, increases: 500, decreases: 550, closing: 950,
  lines: [
    { date: '2026-11-15', type: 'payment', doc_id: 'i1', reference: 'PAY/1', due_date: null, increase: 0, decrease: 400, balance: 600, memo: 'Cash · for INV/1' },
    { date: '2026-11-20', type: 'credit_note', doc_id: 'c1', reference: 'CRE/1', due_date: null, increase: 0, decrease: 150, balance: 450 },
    { date: '2026-12-10', type: 'invoice', doc_id: 'i2', reference: 'INV/2', due_date: '2026-12-31', increase: 500, decrease: 0, balance: 950 },
  ],
  ageing: row({ current: 500, d31_60: 500, credits: -50, total: 950 }),
  overdue: [{ id: 'i1', name: 'INV/1', date: '2026-10-01', due_date: '2026-10-31', open: 500, days_overdue: 51 }],
};
const act = vi.fn(async () => ({ status: 'sent', sent_to: 'bole@example.com' }));

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }), getAuthHeaders: () => ({}) }));
vi.mock('@/hooks/useAccounting', () => ({ formatEtb: (v: string | number | null) => Number(v ?? 0).toFixed(2), downloadCsv: vi.fn() }));
vi.mock('@/hooks/useReceivables', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useReceivables')>()),
  useAgedBalances: () => ({ data: aged, isLoading: false }),
  useFollowups: () => ({ data: followups, isLoading: false }),
  useFollowupLevels: () => ({ data: { saved: false, levels: [] } }),
  useFollowupHistory: () => ({ data: [] }),
  usePartnerStatement: () => ({ data: statement, isLoading: false }),
  useFollowupMutations: () => ({ act: { mutateAsync: act, isPending: false }, saveLevels: { mutateAsync: vi.fn(), isPending: false } }),
}));

describe('Receivables & Payables', () => {
  beforeEach(() => { window.localStorage.clear(); act.mockClear(); });

  it('ages what customers owe, flags the difference with the ledger and opens statements', () => {
    render(<MemoryRouter><ReceivablesPage /></MemoryRouter>);
    expect(screen.getByText('3950.00', { selector: 'div' })).toBeTruthy();
    expect(screen.getByText(/differ by/).textContent).toContain('-950.00');
    const abebe = screen.getByRole('link', { name: 'Abebe Trading' });
    expect(abebe.getAttribute('href')).toMatch(/^\/accounting\/statements\/p1\?kind=receivable&to=\d{4}-\d{2}-\d{2}$/);
    expect(screen.getAllByRole('row').some((r) => within(r).queryByText('Bole Shop') && r.textContent?.includes('3000.00'))).toBe(true);
  });

  it('follows up an overdue customer by email with the level text, never on its own', async () => {
    render(<MemoryRouter initialEntries={['/x?tab=followup']}><ReceivablesPage /></MemoryRouter>);
    expect(screen.getByText('Final notice')).toBeTruthy();
    expect(act).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Follow up/ }));
    expect((screen.getByLabelText(/Message/) as HTMLTextAreaElement).value).toBe('This is our final notice.');
    expect((screen.getByLabelText('Send to') as HTMLInputElement).value).toBe('bole@example.com');
    fireEvent.click(screen.getByRole('button', { name: /Send reminder/ }));
    await waitFor(() => expect(act).toHaveBeenCalledWith(expect.objectContaining({ partnerId: 'p2', action: 'email', send_to: 'bole@example.com', message: 'This is our final notice.' })));
  });

  it('a statement shows the opening, each movement with its running balance, the closing and what is overdue', () => {
    render(
      <MemoryRouter initialEntries={['/accounting/statements/p1?kind=receivable&from=2026-11-01&to=2026-12-21']}>
        <Routes><Route path="/accounting/statements/:partnerId" element={<PartnerStatementPage />} /></Routes>
      </MemoryRouter>,
    );
    const table = screen.getByRole('table', { name: 'Statement lines' });
    const rows = within(table).getAllByRole('row').map((r) => r.textContent);
    expect(rows[1]).toContain('Opening balance');
    expect(rows[2]).toContain('PAY/1');
    expect(rows[2]).toContain('600.00');
    expect(rows.at(-1)).toContain('Closing balance on 2026-12-21');
    expect(screen.getByRole('link', { name: 'INV/2' }).getAttribute('href')).toBe('/invoicing/invoices/i2');
    expect(screen.getByText('51 days overdue')).toBeTruthy();
    expect(screen.getByText('Statement of account')).toBeTruthy();
  });
});
