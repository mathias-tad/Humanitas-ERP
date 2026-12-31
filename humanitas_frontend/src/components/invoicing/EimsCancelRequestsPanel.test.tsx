import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EimsCancelRequestsPanel } from './EimsCancelRequestsPanel';

const decide = vi.fn(async (_a: { id: string; action: string; note?: string }) => ({ cancelled: ['INV/2026/00001'], failed: [], state: 'done', number: 'CXR/2026/00001' }));
let me = 'u-approver';
const request = (requested_by: string) => ({
  id: 'r1', number: 'CXR/2026/00001', state: 'pending', reason_code: 2, reason_label: 'Data entry mistake', remark: null,
  requested_by, requested_by_name: 'Almaz', decided_by_name: null, decided_at: null, decision_note: null, created_at: '2026-12-31T10:00:00Z',
  documents: [{ id: 'i1', name: 'INV/2026/00001', customer_name: 'Abebe', amount_total: '1150', currency: 'ETB', irn: 'IRN1', state: 'posted', eims_status: 'registered' }],
  result: null,
});
let rows = [request('u-requester')];

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true, user: { id: me } }) }));
vi.mock('@/hooks/useInvoicing', () => ({
  useCancelRequests: () => ({ data: rows, isLoading: false }),
  useDecideCancelRequest: () => ({ mutateAsync: decide, isPending: false }),
}));

const page = () => render(<MemoryRouter><EimsCancelRequestsPanel /></MemoryRouter>);

describe('E-invoicing cancellation requests', () => {
  it('a second person approves: the documents go to MoR', async () => {
    me = 'u-approver'; rows = [request('u-requester')]; decide.mockClear();
    page();
    expect(screen.getByText('INV/2026/00001')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Approve$/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Approve and cancel at MoR/ }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith({ id: 'r1', action: 'approve', note: undefined }));
  });

  it('the person who asked cannot approve, only withdraw', async () => {
    me = 'u-requester'; rows = [request('u-requester')]; decide.mockClear();
    page();
    expect(screen.queryByRole('button', { name: /^Approve$/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Withdraw/ }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith({ id: 'r1', action: 'withdraw', note: undefined }));
  });
});
