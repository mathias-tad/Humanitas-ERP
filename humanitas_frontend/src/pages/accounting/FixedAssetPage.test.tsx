import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import FixedAssetPage from './FixedAssetPage';
import { lastMonthEnd, methodLabel } from '@/hooks/useFixedAssets';

const asset = {
  id: 'a1', code: 'AST/2026/0001', name: 'Toyota Hilux', category_id: 'c1', category_name: 'Vehicles', state: 'running',
  acquisition_date: '2026-01-10', depreciation_start: '2026-01-01', cost: 2400000, salvage_value: 240000, opening_depreciation: 0,
  posted_depreciation: 54000, accumulated: 54000, book_value: 2346000, method: 'linear', rate: 15, life_months: null, quantity: 1,
  serial_number: 'CH-123', location: 'Addis HQ', custodian_name: 'Abebe', warranty_until: null, partner_name: null, vendor_bill_id: null,
  bill_name: null, counterpart_account_id: null, acquisition_entry_id: null, disposal_date: null, disposal_type: null, sale_amount: null,
  disposal_entry_id: null, next_depreciation: '2026-03-31', notes: null, needs_review: false, entries: [],
  lines: [
    { id: 'l1', sequence: 1, date: '2026-01-31', amount: 27000, cumulative: 27000, book_value: 2373000, state: 'posted', entry_id: 'e1', entry_name: 'MISC/2026/00001', entry_reversed: false },
    { id: 'l2', sequence: 2, date: '2026-02-28', amount: 27000, cumulative: 54000, book_value: 2346000, state: 'posted', entry_id: 'e2', entry_name: 'MISC/2026/00002', entry_reversed: false },
    { id: 'l3', sequence: 3, date: '2026-03-31', amount: 27000, cumulative: 81000, book_value: 2319000, state: 'planned', entry_id: null, entry_name: null, entry_reversed: false },
  ],
};
const mutation = () => ({ mutateAsync: vi.fn(), isPending: false });

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock('@/hooks/useAccounting', () => ({
  formatEtb: (v: string | number | null, withCurrency = true) => `${Number(v ?? 0).toFixed(2)}${withCurrency ? ' ETB' : ''}`,
  useAccountingAccounts: () => ({ data: { data: [] } }),
  useRevalueAsset: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useRecordAssetUnits: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useCreateAssetMaintenance: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false }),
  useAssetMaintenance: () => ({ data: [], isLoading: false }),
  useAssetRevaluations: () => ({ data: [], isLoading: false }),
}));
vi.mock('@/hooks/useFixedAssets', async (orig) => ({
  ...(await orig<typeof import('@/hooks/useFixedAssets')>()),
  useAsset: () => ({ data: asset, isLoading: false }),
  useAssetCategories: () => ({ data: [{ id: 'c1', name: 'Vehicles', method: 'linear', rate: '15.000', life_months: null, is_active: true, asset_account_code: '1500', depreciation_account_code: '1590', expense_account_code: '6600' }] }),
  useAssetMutations: () => ({
    create: mutation(), fromBillLine: mutation(), update: mutation(), remove: mutation(), confirm: mutation(), toDraft: mutation(),
    dispose: mutation(), undoDisposal: mutation(), postDepreciation: mutation(), saveCategory: mutation(),
  }),
}));

describe('FixedAssetPage', () => {
  it('shows the value, the schedule with what is posted, and the actions of a depreciating asset', () => {
    render(
      <MemoryRouter initialEntries={['/accounting/assets/a1']}>
        <Routes><Route path="/accounting/assets/:id" element={<FixedAssetPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('AST/2026/0001 · Toyota Hilux')).toBeInTheDocument();
    expect(screen.getByText('2346000.00 ETB')).toBeInTheDocument();
    expect(screen.getByText('MISC/2026/00002')).toBeInTheDocument();
    expect(screen.getByText('15% a year, straight line')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sell or scrap/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Back to draft/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Cost')).toBeDisabled();
    expect(screen.getByLabelText('Location')).toBeEnabled();
  });
});

describe('fixed asset helpers', () => {
  it('describes the method', () => {
    expect(methodLabel({ method: 'linear', rate: '20.000', life_months: null })).toBe('20% a year, straight line');
    expect(methodLabel({ method: 'linear', rate: null, life_months: 36 })).toBe('36 months, straight line');
    expect(methodLabel({ method: 'degressive', rate: 25, life_months: 48 })).toBe('25% declining balance over 48 months');
  });
  it('posts up to the end of last month by default', () => {
    expect(lastMonthEnd(new Date(Date.UTC(2026, 11, 20)))).toBe('2026-11-30');
    expect(lastMonthEnd(new Date(Date.UTC(2027, 0, 5)))).toBe('2026-12-31');
  });
});
