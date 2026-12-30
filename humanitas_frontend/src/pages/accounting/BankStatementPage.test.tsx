import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BankStatementPage from './BankStatementPage';

const statement = {
  id: 's1', name: 'BNK 2026-12', date: '2026-12-10', state: 'open', journal_id: 'j1', journal_code: 'BNK', journal_name: 'Bank',
  balance_start: '50000.00', balance_end: '62487.00', lines_total: '12487.00', computed_end: '62487.00', difference: '0.00',
  reconciled_count: 1, notes: null, account_id: 'a1', problem: '1 line(s) are not reconciled yet',
  lines: [
    { id: 'l1', date: '2026-12-02', label: 'Transfer from Abebe PLC', ref: 'TRX1', partner_name: null, partner_id: null, partner_display: null,
      amount: '11500.00', matched: '11500.00', match_count: 1, reconciled: true, needs_review: false, write_off_entry_id: null },
    { id: 'l2', date: '2026-12-06', label: 'Monthly service charge', ref: null, partner_name: null, partner_id: null, partner_display: null,
      amount: '-25.00', matched: '0.00', match_count: 0, reconciled: false, needs_review: false, write_off_entry_id: null },
  ],
};
const mutation = () => ({ mutateAsync: vi.fn(), isPending: false });

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock('@/hooks/useAccounting', () => ({
  formatEtb: (v: string | number | null, withCurrency = true) => `${Number(v ?? 0).toFixed(2)}${withCurrency ? ' ETB' : ''}`,
  useAccountingAccounts: () => ({ data: { data: [] } }),
  useImportOfx: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useImportCamt: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/hooks/useBankReconciliation', () => ({
  useBankStatement: () => ({ data: statement, isLoading: false, isError: false }),
  useBankCandidates: () => ({ data: { candidates: [] }, isLoading: false }),
  useBankStatementActions: () => ({
    update: mutation(), remove: mutation(), addLine: mutation(), importCsv: mutation(), auto: mutation(), confirm: mutation(),
    reopen: mutation(), reconcile: mutation(), unreconcile: mutation(), deleteLine: mutation(),
  }),
  remainderCents: () => 0,
}));

describe('BankStatementPage', () => {
  it('shows the balances, which lines are matched, and why it cannot be confirmed yet', () => {
    render(
      <MemoryRouter initialEntries={['/accounting/bank/statements/s1']}>
        <Routes><Route path="/accounting/bank/statements/:id" element={<BankStatementPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('BNK 2026-12')).toBeInTheDocument();
    expect(screen.getByText('Transfer from Abebe PLC')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 lines')).toBeInTheDocument();
    expect(screen.getAllByText(/Matched/).length).toBeGreaterThan(0);
    expect(screen.getByText('To match')).toBeInTheDocument();
    expect(screen.getByText('1 line(s) are not reconciled yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Confirm/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Match automatically/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Match$/ })).toBeInTheDocument();
  });
});
