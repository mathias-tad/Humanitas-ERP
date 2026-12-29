import { useQuery } from '@tanstack/react-query';
import { getAuthHeaders } from '@/context/AuthContext';
import API_BASE_URL, { api } from '@/lib/api';

export type SalesReportTab = 'trends' | 'funnel' | 'aged-receivables' | 'top' | 'quote-conversion' | 'order-to-delivery' | 'order-to-cash';
export type TrendGranularity = 'day' | 'week' | 'month';

export interface SalesReportFilters {
  granularity?: TrendGranularity;
  from?: string;
  to?: string;
  as_of?: string;
  branch_id?: string;
}

export interface SalesTrendRow {
  period: string;
  order_revenue: number;
  invoice_revenue: number;
  revenue: number;
  previous_revenue: number;
  growth_percent: number;
  order_count: number;
  invoice_count: number;
}

export interface SalesTrendsReport {
  granularity: TrendGranularity;
  from: string;
  to: string;
  previous_from: string;
  previous_to: string;
  rows: SalesTrendRow[];
  summary: {
    current_revenue: number;
    previous_revenue: number;
    growth_percent: number;
    order_count: number;
    invoice_count: number;
  };
}

export interface SalesFunnelStage {
  stage: 'created' | 'sent' | 'confirmed' | 'invoiced' | 'paid';
  label: string;
  count: number;
  value: number;
  conversion_percent: number;
  drop_off_percent: number;
  median_days: number | null;
}

export interface SalesFunnelReport {
  from: string;
  to: string;
  stages: SalesFunnelStage[];
  overall_conversion_percent: number;
}

export interface AgedCustomerRow {
  customer_id: string;
  customer_name: string;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90_plus: number;
  total: number;
  invoice_count: number;
}

export interface AgedReceivablesReport {
  as_of: string;
  rows: AgedCustomerRow[];
  totals: Omit<AgedCustomerRow, 'customer_id' | 'customer_name'>;
}

export interface SalesTopReport {
  from: string;
  to: string;
  customers: { customer_id: string; customer_name: string; order_count: number; revenue: number; total_with_tax: number }[];
  products: { product_id: string; product_name: string; sku: string | null; quantity: number; revenue: number; cost: number | null; margin: number | null; margin_percent: number | null }[];
  regions: { region: string; city: string; order_count: number; revenue: number }[];
}

export interface QuoteConversionReport {
  from: string;
  to: string;
  total_quotes: number;
  confirmed_quotes: number;
  conversion_rate: number;
  avg_days_to_confirm: number | null;
  by_salesperson: { salesperson_id: string; salesperson_name: string; total: number; confirmed: number; rate: number; avg_days: number | null }[];
}

export interface OrderToDeliveryReport {
  from: string;
  to: string;
  total_orders: number;
  fully_delivered: number;
  avg_days: number | null;
  median_days: number | null;
  by_month: { period: string; avg_days: number; order_count: number }[];
}

export interface OrderToCashReport {
  from: string;
  to: string;
  total_orders: number;
  fully_paid: number;
  avg_days: number | null;
  median_days: number | null;
  by_month: { period: string; avg_days: number; order_count: number }[];
}

export const SALES_REPORT_LABELS: Record<SalesReportTab, string> = {
  trends: 'Revenue Trends',
  funnel: 'Sales Funnel',
  'aged-receivables': 'Aged Receivables',
  top: 'Top Performers',
  'quote-conversion': 'Quote Conversion',
  'order-to-delivery': 'Order to Delivery',
  'order-to-cash': 'Order to Cash',
};

const scopeKey = () => [localStorage.getItem('active_company_id') ?? '', localStorage.getItem('active_branch_id') ?? ''];

export function buildSalesReportQuery(filters: SalesReportFilters): string {
  const sp = new URLSearchParams();
  if (filters.granularity) sp.set('granularity', filters.granularity);
  if (filters.from) sp.set('from', filters.from);
  if (filters.to) sp.set('to', filters.to);
  if (filters.as_of) sp.set('as_of', filters.as_of);
  if (filters.branch_id) sp.set('branch_id', filters.branch_id);
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function growthTone(pct: number): 'positive' | 'negative' | 'neutral' {
  if (pct > 0) return 'positive';
  if (pct < 0) return 'negative';
  return 'neutral';
}

export function useSalesTrends(filters: SalesReportFilters, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'reports', 'trends', ...scopeKey(), filters],
    queryFn: () => api.get<SalesTrendsReport>(`/sales/reports/trends${buildSalesReportQuery(filters)}`),
    enabled,
  });
}

export function useSalesFunnel(filters: SalesReportFilters, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'reports', 'funnel', ...scopeKey(), filters],
    queryFn: () => api.get<SalesFunnelReport>(`/sales/reports/funnel${buildSalesReportQuery(filters)}`),
    enabled,
  });
}

export function useSalesAgedReceivables(filters: SalesReportFilters, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'reports', 'aged-receivables', ...scopeKey(), filters],
    queryFn: () => api.get<AgedReceivablesReport>(`/sales/reports/aged-receivables${buildSalesReportQuery(filters)}`),
    enabled,
  });
}

export function useSalesTop(filters: SalesReportFilters, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'reports', 'top', ...scopeKey(), filters],
    queryFn: () => api.get<SalesTopReport>(`/sales/reports/top${buildSalesReportQuery(filters)}`),
    enabled,
  });
}

export function useQuoteConversion(filters: SalesReportFilters, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'reports', 'quote-conversion', ...scopeKey(), filters],
    queryFn: () => api.get<QuoteConversionReport>(`/sales/reports/quote-conversion${buildSalesReportQuery(filters)}`),
    enabled,
  });
}

export function useOrderToDelivery(filters: SalesReportFilters, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'reports', 'order-to-delivery', ...scopeKey(), filters],
    queryFn: () => api.get<OrderToDeliveryReport>(`/sales/reports/order-to-delivery${buildSalesReportQuery(filters)}`),
    enabled,
  });
}

export function useOrderToCash(filters: SalesReportFilters, enabled = true) {
  return useQuery({
    queryKey: ['sales', 'reports', 'order-to-cash', ...scopeKey(), filters],
    queryFn: () => api.get<OrderToCashReport>(`/sales/reports/order-to-cash${buildSalesReportQuery(filters)}`),
    enabled,
  });
}

export async function downloadSalesReportCsv(tab: SalesReportTab, filters: SalesReportFilters): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/sales/reports/${tab}/export.csv${buildSalesReportQuery(filters)}`, {
    headers: getAuthHeaders(),
    credentials: 'include',
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || `Export failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `sales-${tab}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
