import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TransitPage from './TransitPage';

const openDrawer = vi.fn();
const lookupTransferByCode = vi.fn();

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: () => true }),
}));

vi.mock('@/components/platform/RecordDrawer', () => ({
  useRecordDrawer: () => ({ open: openDrawer }),
}));

vi.mock('@/components/inventory/ActiveScopeBanner', () => ({
  ActiveScopeBanner: () => null,
}));

vi.mock('@/components/inventory/ScrapDialog', () => ({
  ScrapDialog: () => null,
}));

vi.mock('@/components/inventory/registerInventoryEntities', () => ({}));

vi.mock('@/hooks/useInventory', () => ({
  useInfiniteInventoryWarehouses: () => ({ rows: [] }),
}));

vi.mock('@/hooks/useInventoryTransit', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useInventoryTransit')>('@/hooks/useInventoryTransit');
  return {
    ...actual,
    useInventoryTransit: () => ({
      data: { alert_days: 7, data: [], stock: [], totals: { shipments: 0, overdue: 0, quantity: 0, unclaimed: 0 } },
      isLoading: false,
      isError: false,
    }),
    lookupTransferByCode: (...args: unknown[]) => lookupTransferByCode(...args),
  };
});

describe('TransitPage QR / reference lookup', () => {
  it('looks up a scanned HTR code or reference and opens the arrival transfer', async () => {
    lookupTransferByCode.mockResolvedValueOnce({
      id: 'arr-1', name: 'WH/INT/00012', state: 'ready', step: 'arrival', transfer_type: 'internal',
      from_warehouse_id: 'w1', to_warehouse_id: 'w2',
    });
    render(<TransitPage />);
    const input = screen.getByPlaceholderText('Scan or type reference');
    fireEvent.change(input, { target: { value: 'HTR:11111111-1111-1111-1111-111111111111' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => {
      expect(lookupTransferByCode).toHaveBeenCalledWith('HTR:11111111-1111-1111-1111-111111111111');
      expect(openDrawer).toHaveBeenCalledWith({
        type: 'transfer', mode: 'edit', id: 'arr-1', title: 'Transfer WH/INT/00012',
      });
    });
  });

  it('shows a clear error message when lookup fails', async () => {
    lookupTransferByCode.mockRejectedValueOnce(new Error('Transfer WH/INT/00012 has already been received'));
    render(<TransitPage />);
    const input = screen.getByPlaceholderText('Scan or type reference');
    fireEvent.change(input, { target: { value: 'WH/INT/00012' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('already been received');
    });
  });
});
