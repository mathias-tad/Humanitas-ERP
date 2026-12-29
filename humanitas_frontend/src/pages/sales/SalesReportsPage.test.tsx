import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SalesReportsPage from './SalesReportsPage';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ hasPermission: (p: string) => p === 'view_sales_reports' || p === 'export_sales_reports' }),
  getAuthHeaders: () => ({}),
}));

vi.mock('@/hooks/useCompanyScope', () => ({
  useCompanyScope: () => ({ data: { companies: [{ id: 'c1', name: 'Main', is_default: true, all_branches: true, branches: [{ id: 'b1', name: 'Addis', is_default: true }] }] } }),
}));

vi.mock('@/components/reports/MetricTrendChart', () => ({
  MetricTrendChart: ({ title }: { title: string }) => <div data-testid="trend-chart">{title}</div>,
}));

vi.mock('@/components/reports/ComparisonBarChart', () => ({
  ComparisonBarChart: ({ title }: { title: string }) => <div data-testid="bar-chart">{title}</div>,
}));

vi.mock('@/hooks/useSalesReports', async () => {
  const actual = await vi.importActual<typeof import('@/hooks/useSalesReports')>('@/hooks/useSalesReports');
  return {
    ...actual,
    useQuoteConversion: () => ({ data: undefined, isLoading: false, error: null }),
    useOrderToDelivery: () => ({ data: undefined, isLoading: false, error: null }),
    useOrderToCash: () => ({ data: undefined, isLoading: false, error: null }),
    useSalesTrends: () => ({
      data: {
        granularity: 'month', from: '2026-06-01', to: '2026-12-01', previous_from: '2025-12-01', previous_to: '2026-05-31',
        rows: [{ period: '2026-11', order_revenue: 1000, invoice_revenue: 1200, revenue: 1200, previous_revenue: 1000, growth_percent: 20, order_count: 2, invoice_count: 2 }],
        summary: { current_revenue: 1200, previous_revenue: 1000, growth_percent: 20, order_count: 2, invoice_count: 2 },
      },
      error: null,
    }),
    useSalesFunnel: () => ({
      data: {
        from: '2026-06-01', to: '2026-12-01', overall_conversion_percent: 50,
        stages: [{ stage: 'created', label: 'Quotations Created', count: 4, value: 400, conversion_percent: 100, drop_off_percent: 0, median_days: null }],
      },
      error: null,
    }),
    useSalesAgedReceivables: () => ({
      data: {
        as_of: '2026-12-10',
        rows: [{ customer_id: 'cu1', customer_name: 'Abebe', current: 100, d1_30: 200, d31_60: 0, d61_90: 0, d90_plus: 50, total: 350, invoice_count: 2 }],
        totals: { current: 100, d1_30: 200, d31_60: 0, d61_90: 0, d90_plus: 50, total: 350, invoice_count: 2 },
      },
      error: null,
    }),
    useSalesTop: () => ({
      data: {
        from: '2026-06-01', to: '2026-12-01',
        customers: [{ customer_id: 'cu1', customer_name: 'Abebe', order_count: 3, revenue: 1500, total_with_tax: 1725 }],
        products: [{ product_id: 'p1', product_name: 'Teff 50kg', sku: 'TF50', quantity: 10, revenue: 1500, cost: 1000, margin: 500, margin_percent: 33.33 }],
        regions: [{ region: 'Addis Ababa', city: 'Bole', order_count: 3, revenue: 1500 }],
      },
      error: null,
    }),
  };
});

describe('SalesReportsPage', () => {
  it('renders all 4 report tabs and switches cleanly', () => {
    render(
      <MemoryRouter>
        <SalesReportsPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Sales Reports & Intelligence')).toBeTruthy();
    expect(screen.getByText('Export CSV')).toBeTruthy();
    expect(screen.getByTestId('trend-chart').textContent).toBe('Revenue vs Previous Period');

    const agingTab = screen.getByRole('tab', { name: 'Aged Receivables' });
    fireEvent.mouseDown(agingTab, { button: 0 });
    fireEvent.click(agingTab);
    expect(screen.getByText('Abebe')).toBeTruthy();
    expect(screen.getByText('350.00')).toBeTruthy();

    const topTab = screen.getByRole('tab', { name: 'Top Performers' });
    fireEvent.mouseDown(topTab, { button: 0 });
    fireEvent.click(topTab);
    expect(screen.getByText('Teff 50kg (TF50)')).toBeTruthy();
    expect(screen.getByText('Addis Ababa — Bole')).toBeTruthy();
  });
});
