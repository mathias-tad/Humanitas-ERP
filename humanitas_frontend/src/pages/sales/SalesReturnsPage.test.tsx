import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import SalesReturnsPage from './SalesReturnsPage';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
  getAuthHeaders: () => ({}),
}));

vi.mock('@/components/invoicing/CustomerField', () => ({ CustomerField: () => <div /> }));
vi.mock('@/components/platform/EntityPicker', () => ({ EntityPicker: () => <div /> }));

vi.mock('@/hooks/useSalesReturns', () => ({
  RETURN_STATES: ['draft', 'approved', 'received', 'inspected', 'done', 'cancelled'],
  RETURN_REASONS: ['damaged', 'wrong_item', 'not_as_described', 'other'],
  RETURN_STATE_LABELS: { draft: 'Draft', approved: 'Approved', received: 'Received', inspected: 'Inspected', done: 'Done', cancelled: 'Cancelled' },
  RETURN_REASON_LABELS: { damaged: 'Damaged', wrong_item: 'Wrong item', not_as_described: 'Not as described', other: 'Other' },
  downloadSalesReturnsCsv: vi.fn(),
  useSalesReturns: () => ({
      isLoading: false,
      data: {
        data: [
          {
            id: 'r1',
            name: 'RMA/2026/00001',
            state: 'approved',
            customer_id: 'c1',
            customer_name: 'Abebe',
            order_name: 'S00012',
            reason: 'damaged',
            total_qty: 2,
            created_at: '2026-12-10',
          },
        ],
        meta: { page: 1, limit: 40, total: 1 },
      },
    }),
    useSalesReturnMutations: () => ({
      create: { mutateAsync: vi.fn(), isPending: false },
    }),
}));

describe('SalesReturnsPage', () => {
  it('renders RMA list with filters, New Return, and Export CSV', () => {
    render(
      <MemoryRouter>
        <SalesReturnsPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Customer Returns (RMA)')).toBeTruthy();
    expect(screen.getByText('RMA/2026/00001')).toBeTruthy();
    expect(screen.getByText('Abebe')).toBeTruthy();
    expect(screen.getByText('New Return')).toBeTruthy();
    expect(screen.getByText('Export CSV')).toBeTruthy();
  });
});
