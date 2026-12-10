import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import SalesCommissionsPage from './SalesCommissionsPage';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    hasPermission: () => true,
  }),
  getAuthHeaders: () => ({}),
}));

vi.mock('@/hooks/useCompanyScope', () => ({
  useCompanyScope: () => ({ data: { companies: [] } }),
}));

vi.mock('@/hooks/useSalesCommissions', () => ({
  useCommissionPeople: () => ({ data: [{ id: 'u1', name: 'Meron', email: 'm@example.com' }] }),
  useCommissionPlans: () => ({
    data: [
      {
        id: 'plan-1',
        name: 'Standard Tiered',
        basis: 'invoiced_revenue',
        period_type: 'monthly',
        tiers: [{ min_amount: 0, max_amount: 100000, rate_percent: 2 }],
        category_accelerators: [],
        is_active: true,
        assignments: [{ id: 'a1', plan_id: 'plan-1', user_id: 'u1', user_name: 'Meron', quota_amount: 100000 }],
      },
    ],
  }),
  useCommissionPeriods: () => ({
    data: [{ id: 'per-1', period_key: '2026-12', period_type: 'monthly', start_date: '2026-12-01', end_date: '2026-12-31', status: 'open' }],
  }),
  useCommissionPeriodDetail: () => ({
    data: {
      period: { id: 'per-1', period_key: '2026-12', period_type: 'monthly', start_date: '2026-12-01', end_date: '2026-12-31', status: 'open' },
      lines: [],
      payouts: [
        {
          id: 'py-1',
          period_id: 'per-1',
          user_id: 'u1',
          user_name: 'Meron',
          total_base: 120000,
          total_margin: 30000,
          quota_amount: 100000,
          quota_attainment_percent: 120,
          commission_amount: 2600,
          status: 'to_pay',
        },
      ],
    },
  }),
  useCommissionLeaderboard: () => ({
    isLoading: false,
    data: {
      period_key: '2026-12',
      period_type: 'monthly',
      sees_all: true,
      entries: [
        {
          user_id: 'u1',
          user_name: 'Meron',
          revenue: 120000,
          margin: 30000,
          quota_amount: 100000,
          quota_attainment_percent: 120,
          commission_earned: 2600,
          payout_status: 'to_pay',
          rank: 1,
        },
      ],
    },
  }),
  useCommissionMutations: () => ({
    createPlan: { mutateAsync: vi.fn(), isPending: false },
    deletePlan: { mutate: vi.fn() },
    assignUser: { mutateAsync: vi.fn(), isPending: false },
    computePeriod: { mutateAsync: vi.fn(), isPending: false },
    closePeriod: { mutate: vi.fn() },
    markPayoutPaid: { mutate: vi.fn() },
  }),
  downloadCommissionCsv: vi.fn(),
}));

describe('SalesCommissionsPage', () => {
  it('renders leaderboard, periods & payouts, and plans tabs', () => {
    render(
      <MemoryRouter>
        <SalesCommissionsPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Sales Commissions & Leaderboard')).toBeTruthy();
    expect(screen.getByText('#1')).toBeTruthy();
    expect(screen.getByText('120.0%')).toBeTruthy();

    const plansTab = screen.getByRole('tab', { name: 'Plans & Quotas' });
    fireEvent.mouseDown(plansTab, { button: 0 });
    fireEvent.click(plansTab);
    expect(screen.getByText('Standard Tiered')).toBeTruthy();
  }, 15000);
});
