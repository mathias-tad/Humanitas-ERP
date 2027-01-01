import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';

const mutateAsync = vi.fn(async () => ({ billed: 1, left: 0 }));
let perms = ['consume_consignment_stock', 'create_vendor_bills'];
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.includes(p) }) }));
vi.mock('@/components/platform/ActiveScopeBanner', () => ({ ActiveScopeBanner: () => null }));
vi.mock('@/lib/shortcuts', () => ({ useShortcuts: () => undefined }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/useStockRoutes', () => ({
  useConsignmentToBill: () => ({
    rows: [{ id: 'c1', product_id: 'p1', product_name: 'Cement 50kg', sku: 'CEM-50', owner_id: 'v1', owner_name: 'Abay Supplies',
      quantity: 3, unit_cost: 50, reason: 'manual', source_document: null, created_at: '2027-01-01T08:00:00Z', company_id: null, branch_id: null }],
    total: 1, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), isLoading: false,
  }),
  useBillPendingConsignment: () => ({ mutateAsync, isPending: false }),
}));

import ConsignmentToBillPage from './ConsignmentToBillPage';

const wrap = () => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><TooltipProvider><ConsignmentToBillPage /></TooltipProvider></MemoryRouter></QueryClientProvider>,
);

describe('Consignment to bill', () => {
  it('lists unbilled consumed stock with its value and puts it on vendor bills', async () => {
    wrap();
    expect(screen.getByText('Cement 50kg')).toBeTruthy();
    expect(screen.getByText('150.00')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Put on vendor bills/ }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
  });

  it('hides the action without the vendor bill permission', () => {
    perms = ['consume_consignment_stock'];
    wrap();
    expect(screen.queryByRole('button', { name: /Put on vendor bills/ })).toBeNull();
  });
});
