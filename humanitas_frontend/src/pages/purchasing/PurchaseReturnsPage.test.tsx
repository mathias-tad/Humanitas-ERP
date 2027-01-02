import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';

let perms = ['view_purchase_returns', 'create_purchase_returns', 'export_purchase_returns'];
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => perms.includes(p) }) }));
vi.mock('@/components/platform/ActiveScopeBanner', () => ({ ActiveScopeBanner: () => null }));
vi.mock('@/lib/shortcuts', () => ({ useShortcuts: () => undefined, shortcutHint: (_d: string, k: string) => k }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/hooks/usePurchasing', async (importOriginal) => {
  const orig: Record<string, unknown> = await importOriginal();
  return {
    ...orig,
    usePurchaseReturnList: () => ({
      rows: [
        { id: 'rt1', name: 'RET/2027/00001', state: 'draft', vendor_id: 'v1', vendor_name: 'Awash Mills',
          order_name: 'P00012', reason_name: 'Defective goods', reason_notes: null,
          line_count: 2, amount_total: 34000, credit_note_id: null, credit_note_name: null, created_at: '2027-01-10' },
        { id: 'rt2', name: 'RET/2027/00002', state: 'done', vendor_id: 'v2', vendor_name: 'Zemen PLC',
          order_name: null, reason_name: 'Wrong item', reason_notes: null,
          line_count: 1, amount_total: 5000, credit_note_id: 'cn1', credit_note_name: 'VCN/2027/00001', created_at: '2027-01-11' },
      ],
      total: 2, hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn(), isLoading: false,
    }),
    downloadPurchaseReturnsCsv: vi.fn(),
  };
});

import PurchaseReturnsPage from './PurchaseReturnsPage';

const wrap = () => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><TooltipProvider><PurchaseReturnsPage /></TooltipProvider></MemoryRouter></QueryClientProvider>,
);

describe('PurchaseReturnsPage', () => {
  it('renders the returns list with names and vendors', () => {
    wrap();
    expect(screen.getByText('RET/2027/00001')).toBeTruthy();
    expect(screen.getByText('Awash Mills')).toBeTruthy();
    expect(screen.getByText('RET/2027/00002')).toBeTruthy();
  });

  it('shows credit note badge when return is completed', () => {
    wrap();
    expect(screen.getByText('VCN/2027/00001')).toBeTruthy();
  });

  it('shows create button with permission', () => {
    wrap();
    expect(screen.getByRole('button', { name: /New return/ })).toBeTruthy();
  });

  it('hides create button without permission', () => {
    perms = ['view_purchase_returns'];
    wrap();
    expect(screen.queryByRole('button', { name: /New return/ })).toBeNull();
  });
});
