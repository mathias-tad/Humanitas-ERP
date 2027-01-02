import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';

let perms = ['view_purchase_agreements', 'create_purchase_agreements', 'export_purchase_agreements'];
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.includes(p) }) }));
vi.mock('@/components/platform/ActiveScopeBanner', () => ({ ActiveScopeBanner: () => null }));
vi.mock('@/lib/shortcuts', () => ({ useShortcuts: () => undefined, shortcutHint: (_d: string, k: string) => k }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/usePurchasing', async (importOriginal) => {
  const orig: Record<string, unknown> = await importOriginal();
  return {
    ...orig,
    useAgreementList: () => ({
      rows: [
        { id: 'ag1', name: 'PA/2027/00001', agreement_type: 'blanket', state: 'draft',
          vendor_name: 'Abay Trading', start_date: '2027-01-01', end_date: '2027-12-31',
          amount_limit: 100000, amount_ordered: 0, currency: 'ETB', line_count: 2, created_at: '2027-01-01' },
        { id: 'ag2', name: 'PA/2027/00002', agreement_type: 'tender', state: 'confirmed',
          vendor_name: null, start_date: null, end_date: null,
          amount_limit: null, amount_ordered: 50000, currency: 'ETB', line_count: 5, created_at: '2027-01-02' },
      ],
      total: 2, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), isLoading: false,
    }),
    downloadAgreementsCsv: vi.fn(),
  };
});

import PurchaseAgreementsPage from './PurchaseAgreementsPage';

const wrap = () => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><TooltipProvider><PurchaseAgreementsPage /></TooltipProvider></MemoryRouter></QueryClientProvider>,
);

describe('PurchaseAgreementsPage', () => {
  it('renders the list with agreement names and vendor', () => {
    wrap();
    expect(screen.getByText('PA/2027/00001')).toBeTruthy();
    expect(screen.getByText('Abay Trading')).toBeTruthy();
    expect(screen.getByText('PA/2027/00002')).toBeTruthy();
  });

  it('shows type badges', () => {
    wrap();
    expect(screen.getByText('Blanket Order')).toBeTruthy();
    expect(screen.getByText('Call for Tender')).toBeTruthy();
  });

  it('shows create button when user has permission', () => {
    wrap();
    expect(screen.getByRole('button', { name: /New agreement/ })).toBeTruthy();
  });

  it('hides create button without permission', () => {
    perms = ['view_purchase_agreements'];
    wrap();
    expect(screen.queryByRole('button', { name: /New agreement/ })).toBeNull();
  });
});
