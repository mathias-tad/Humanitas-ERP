import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CashTransfersPage from './CashTransfersPage';
import { cashMoveFormProblem, vatIncluded } from '@/hooks/useCashMoves';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;

const accounts = {
  as_of: '2026-12-23', total: 25000,
  money: [
    { id: 'cash', code: '1010', name: 'Cash on hand', account_type: 'asset_cash', balance: 1000, journal_code: 'CSH' },
    { id: 'bank', code: '1020', name: 'Bank', account_type: 'asset_cash', balance: 24000, journal_code: 'BNK' },
  ],
  expense: [{ id: 'fuel', code: '6100', name: 'Purchases and general expenses', account_type: 'expense' }],
};
const moves = [
  { id: 'm1', kind: 'transfer', kind_label: 'Internal transfer', name: 'MISC/2026/00001', state: 'posted', move_date: '2026-12-20', amount: 5000, tax_amount: 0,
    payee: null, partner_name: null, reference: 'CHQ-1', memo: 'Top-up', entry_id: 'e1', reversal_name: null, from_code: '1020', from_name: 'Bank', to_code: '1010', to_name: 'Cash on hand' },
  { id: 'm2', kind: 'expense', kind_label: 'Petty cash expense', name: 'CSH/2026/00001', state: 'cancelled', move_date: '2026-12-21', amount: 1150, tax_amount: 150,
    payee: 'Total', partner_name: null, reference: 'R-1', memo: null, entry_id: 'e2', reversal_name: 'CSH/2026/00002', cancel_reason: 'dup', from_code: '1010', from_name: 'Cash on hand', to_code: '6100', to_name: 'Purchases' },
];
const create = vi.fn(async (m: Record<string, unknown>) => ({ ...m, name: 'CSH/2026/00003', warning: 'Cash shows -150.00' }));
const cancel = vi.fn(async () => ({ reversal_name: 'MISC/2026/00002' }));
let perms = new Set(['manage_cash_transfers', 'cancel_cash_transfers']);

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.has(p) }) }));
vi.mock('@/hooks/useAccounting', () => ({ formatEtb: (v: string | number | null, cur = true) => `${Number(v ?? 0).toFixed(2)}${cur ? ' ETB' : ''}` }));
vi.mock('@/hooks/useCashMoves', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useCashMoves')>()),
  useCashAccounts: () => ({ data: accounts, isError: false }),
  useInfiniteCashMoves: () => ({ rows: moves, total: 2, isLoading: false, isError: false, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn() }),
  useCashMoveMutations: () => ({ create: { mutateAsync: create, isPending: false }, cancel: { mutateAsync: cancel, isPending: false } }),
}));

describe('cash & transfers', () => {
  beforeEach(() => { create.mockClear(); cancel.mockClear(); perms = new Set(['manage_cash_transfers', 'cancel_cash_transfers']); localStorage.clear(); });

  it('shows what each money account holds and the moves, with cancelled ones marked', () => {
    render(<MemoryRouter><CashTransfersPage /></MemoryRouter>);
    expect(screen.getByText('24000.00')).toBeTruthy();
    expect(screen.getByText('25000.00')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'MISC/2026/00001' }).getAttribute('href')).toBe('/accounting/entries/e1');
    expect(screen.getByText('Cancelled by CSH/2026/00002')).toBeTruthy();
    // only the posted one can be cancelled
    expect(screen.getByRole('button', { name: 'Cancel MISC/2026/00001' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel CSH/2026/00001' })).toBeNull();
  });

  it('records a petty cash expense with the VAT worked out from the receipt', async () => {
    render(<MemoryRouter><CashTransfersPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Petty cash expense/ }));
    const d = screen.getByRole('dialog');
    fireEvent.change(within(d).getByLabelText('Amount paid (with VAT)'), { target: { value: '1150' } });
    fireEvent.click(within(d).getByRole('checkbox'));
    expect((within(d).getByLabelText('VAT in it') as HTMLInputElement).value).toBe('150.00');
    expect(within(d).getByText('This leaves -150.00 in it.')).toBeTruthy();
    expect((within(d).getByRole('button', { name: /^Post/ }) as HTMLButtonElement).disabled).toBe(true); // no expense account yet
    fireEvent.click(within(d).getByRole('combobox', { name: 'Expense account' }));
    fireEvent.click(await screen.findByRole('option', { name: '6100 Purchases and general expenses' }));
    fireEvent.change(within(d).getByLabelText('Receipt number'), { target: { value: 'R-77' } });
    fireEvent.click(within(d).getByRole('button', { name: /^Post 1150.00 ETB/ }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({ kind: 'expense', from_account_id: 'cash', to_account_id: 'fuel', amount: 1150, tax_amount: 150, reference: 'R-77' });
  });

  it('a transfer goes from the bank to cash by default and cancelling asks for a reason', async () => {
    render(<MemoryRouter><CashTransfersPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /^Transfer$/ }));
    const d = screen.getByRole('dialog');
    fireEvent.change(within(d).getByLabelText('Amount'), { target: { value: '2500' } });
    fireEvent.click(within(d).getByRole('button', { name: /^Post 2500.00 ETB/ }));
    await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'transfer', from_account_id: 'bank', to_account_id: 'cash', amount: 2500 })));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel MISC/2026/00001' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'wrong amount' } });
    fireEvent.click(screen.getByRole('button', { name: /Cancel it/ }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith({ id: 'm1', reason: 'wrong amount' }));
  });

  it('without the permissions nothing can be recorded or cancelled', () => {
    perms = new Set();
    render(<MemoryRouter><CashTransfersPage /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: /Petty cash expense/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel MISC/2026/00001' })).toBeNull();
  });

  it('form rules', () => {
    const f = { kind: 'transfer' as const, from: 'a', to: 'a', amount: '5', tax: '', date: '2026-12-23' };
    expect(cashMoveFormProblem(f)).toMatch(/another account/);
    expect(cashMoveFormProblem({ ...f, to: 'b' })).toBeNull();
    expect(cashMoveFormProblem({ ...f, to: 'b', amount: '' })).toMatch(/amount/);
    expect(cashMoveFormProblem({ ...f, kind: 'expense', to: 'x', amount: '100', tax: '100' })).toMatch(/less than the amount/);
    expect(vatIncluded(115)).toBe(15);
  });
});
