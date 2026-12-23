import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import BillsToPayPage, { dueText } from './BillsToPayPage';
import PaymentBatchPage from './PaymentBatchPage';
import { allocateOldestFirst, batchFormProblem, sumAmounts } from '@/hooks/useVendorPayments';

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const bill = (over: Record<string, unknown>) => ({
  id: 'b1', name: 'BILL/2026/00001', vendor_id: 'v1', vendor_name: 'Addis Paper', vendor_reference: 'AP-55', bill_date: '2026-11-20',
  due_date: '2026-12-10', currency: 'ETB', amount_total: 1000, amount_withholding: 0, amount_due: 1000, amount_paid: 0, amount_residual: '1000.00',
  payment_state: 'not_paid', group: 'overdue', group_label: 'Overdue', days_to_due: -13, last_bank_name: null, last_account_number: null, last_payment_mode: null,
  ...over,
});
const data = {
  today: '2026-12-23', due_by: null,
  data: [
    bill({}),
    bill({ id: 'b2', name: 'BILL/2026/00002', due_date: '2026-12-25', amount_residual: '600.00', group: 'this_week', days_to_due: 2 }),
    bill({ id: 'b3', name: 'BILL/2026/00003', vendor_id: 'v2', vendor_name: 'Nile Fuel', due_date: null, amount_residual: '300.00', group: 'no_due_date', days_to_due: null, last_bank_name: 'CBE', last_account_number: '1000123', payment_state: 'partial' }),
  ],
  totals: { overdue: { amount: 1000, bills: 1 }, this_week: { amount: 600, bills: 1 }, next_week: { amount: 0, bills: 0 }, later: { amount: 0, bills: 0 }, no_due_date: { amount: 300, bills: 1 } },
  total: 1900,
  forecast: [
    { week_start: null, label: 'Overdue', amount: 1000, bills: 1 }, { week_start: '2026-12-21', label: 'This week', amount: 600, bills: 1 },
    { week_start: null, label: 'Later or no due date', amount: 300, bills: 1 },
  ],
  vendors: [{ vendor_id: 'v1', vendor_name: 'Addis Paper', amount: 1600, bills: 2, overdue: 1000 }, { vendor_id: 'v2', vendor_name: 'Nile Fuel', amount: 300, bills: 1, overdue: 0 }],
};
const create = vi.fn(async (b: unknown) => ({ id: 'batch1', name: 'BBAT/2026/00001', warnings: [], b }));
const cancel = vi.fn(async () => ({}));
const navigate = vi.fn();
let perms = new Set(['register_bill_payments', 'cancel_bill_payments', 'export_vendor_bills']);

vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.has(p) }), getAuthHeaders: () => ({}) }));
vi.mock('@/hooks/useAccounting', () => ({ formatEtb: (v: string | number | null, cur = true) => `${Number(v ?? 0).toFixed(2)}${cur ? ' ETB' : ''}`, downloadCsv: vi.fn() }));
vi.mock('@/hooks/useVendorPayments', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useVendorPayments')>()),
  useBillsToPay: () => ({ data, isLoading: false, isError: false }),
  useCreateBatch: () => ({ mutateAsync: create, isPending: false }),
  useCancelBatch: () => ({ mutateAsync: cancel, isPending: false }),
  useBatch: () => ({
    isLoading: false, isError: false,
    data: {
      id: 'batch1', name: 'BBAT/2026/00001', payment_date: '2026-12-23', payment_mode: 'Local Bank Transfer', reference: 'TRX-9', memo: null, currency: 'ETB',
      amount_total: '1300.00', bill_count: 2, vendors: 2, state: 'partly_cancelled', state_label: 'Partly cancelled', amount_paid: 300, cancelled_at: null, cancel_reason: null, created_at: '',
      payments: [
        { id: 'p1', name: 'BPAY/2026/00001', state: 'cancel', amount: '1000.00', bill_id: 'b1', bill_name: 'BILL/2026/00001', vendor_id: 'v1', vendor_name: 'Addis Paper', bank_name: 'Awash', account_number: '0133', bill_residual: '1000.00' },
        { id: 'p2', name: 'BPAY/2026/00002', state: 'posted', amount: '300.00', bill_id: 'b3', bill_name: 'BILL/2026/00003', vendor_id: 'v2', vendor_name: 'Nile Fuel', bank_name: 'CBE', account_number: '1000123', bill_residual: '0.00' },
      ],
    },
  }),
}));

describe('bills to pay', () => {
  beforeEach(() => { create.mockClear(); cancel.mockClear(); navigate.mockClear(); perms = new Set(['register_bill_payments', 'cancel_bill_payments', 'export_vendor_bills']); localStorage.clear(); });

  it('shows what falls due when and the cash going out by week', () => {
    render(<MemoryRouter><BillsToPayPage /></MemoryRouter>);
    expect(screen.getAllByText('1900.00').length).toBeGreaterThan(0);
    const weeks = within(screen.getByRole('list', { name: 'Cash going out by week' })).getAllByRole('listitem').map((l) => l.textContent);
    expect(weeks[0]).toContain('Overdue');
    expect(weeks[0]).toContain('1000.00');
    expect(screen.getByText('13 days late')).toBeTruthy();
    expect(screen.getByText('In 2 days')).toBeTruthy();
    expect(screen.getByText('Partly paid')).toBeTruthy();
  });

  it('pays the chosen bills in one batch, one in part, with each vendor\'s bank', async () => {
    render(<MemoryRouter><BillsToPayPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Choose BILL/2026/00001' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Choose BILL/2026/00003' }));
    expect(screen.getByText(/2<\/strong>|chosen/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Pay 2 bills/ }));
    const dialog = screen.getByRole('dialog');
    // Nile Fuel's bank comes from its last payment
    expect((within(dialog).getByLabelText('Nile Fuel bank') as HTMLInputElement).value).toBe('CBE');
    fireEvent.change(within(dialog).getByLabelText('Addis Paper bank'), { target: { value: 'Awash' } });
    fireEvent.change(within(dialog).getByLabelText('Addis Paper account number'), { target: { value: '0133' } });
    fireEvent.change(within(dialog).getByLabelText('Amount for BILL/2026/00001'), { target: { value: '400' } });
    fireEvent.change(within(dialog).getByLabelText('Reference'), { target: { value: 'TRX-9' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Pay 700.00 ETB/ }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0]).toMatchObject({
      payment_mode: 'Local Bank Transfer', reference: 'TRX-9',
      lines: [{ bill_id: 'b1', amount: 400, bank_name: 'Awash', account_number: '0133' }, { bill_id: 'b3', amount: 300, bank_name: 'CBE', account_number: '1000123' }],
    });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('/invoicing/payment-batches/batch1'));
  });

  it('spreads an amount oldest due first and refuses more than is due', () => {
    render(<MemoryRouter><BillsToPayPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Choose every bill' }));
    fireEvent.click(screen.getByRole('button', { name: /Pay 3 bills/ }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Pay an amount, oldest due first'), { target: { value: '1200' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Spread' }));
    const amt = (n: string) => (within(dialog).getByLabelText(`Amount for ${n}`) as HTMLInputElement).value;
    expect([amt('BILL/2026/00001'), amt('BILL/2026/00002'), amt('BILL/2026/00003')]).toEqual(['1000.00', '200.00', '0.00']);
    fireEvent.change(within(dialog).getByLabelText('Amount for BILL/2026/00002'), { target: { value: '601' } });
    expect(within(dialog).getByText('BILL/2026/00002: more than the 600.00 still due')).toBeTruthy();
    expect((within(dialog).getByRole('button', { name: /^Pay \d/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('without the payment permission bills cannot be chosen', () => {
    perms = new Set();
    render(<MemoryRouter><BillsToPayPage /></MemoryRouter>);
    expect(screen.queryByRole('checkbox', { name: 'Choose BILL/2026/00001' })).toBeNull();
  });

  it('a batch lists its payments, crosses out cancelled ones and cancels the rest', async () => {
    render(<MemoryRouter initialEntries={['/invoicing/payment-batches/batch1']}><Routes><Route path="/invoicing/payment-batches/:id" element={<PaymentBatchPage />} /></Routes></MemoryRouter>);
    expect(screen.getByText('BBAT/2026/00001')).toBeTruthy();
    expect(screen.getByText('Partly cancelled')).toBeTruthy();
    expect(screen.getByText('BPAY/2026/00001').closest('tr')?.className).toContain('line-through');
    const total = screen.getByText('Total paid').closest('tr')!;
    expect(total.textContent).toContain('300.00');
    fireEvent.click(screen.getByRole('button', { name: /Cancel batch/ }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'bank rejected' } });
    fireEvent.click(screen.getByRole('button', { name: /Cancel the batch/ }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith({ id: 'batch1', reason: 'bank rejected' }));
  });

  it('rules: oldest first, form problems, exact sums, due text', () => {
    const bills = [{ id: 'a', due_date: '2027-01-01', bill_date: '2026-12-01', amount_residual: 50 }, { id: 'b', due_date: '2026-12-01', bill_date: '2026-11-01', amount_residual: 70 }];
    expect(allocateOldestFirst(bills, 100)).toEqual({ b: 70, a: 30 });
    expect(batchFormProblem([])).toMatch(/at least one/);
    expect(batchFormProblem([{ amount: '0', open: 5, name: 'X' }])).toMatch(/more than zero/);
    expect(batchFormProblem([{ amount: '5.001', open: 9, name: 'X' }])).toMatch(/2 decimals/);
    expect(sumAmounts([0.1, '0.2'])).toBe(0.3);
    expect(dueText(-1)).toBe('1 day late');
    expect(dueText(0)).toBe('Due today');
    expect(dueText(null)).toBe('No due date');
  });
});
