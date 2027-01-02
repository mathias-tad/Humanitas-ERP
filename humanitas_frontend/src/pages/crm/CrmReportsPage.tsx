import { useState, useMemo } from 'react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { ReportExportMenu, type ReportExportColumn } from '@/components/common/ReportExportMenu';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DateInput } from '@/components/ui/date-input';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  useLeadReport, useDealReport, useRepPerformance, useFunnelReport, useCustomerAnalysis,
  useRevenueForecast, useRottingDeals, useCohortReport,
  usePipelines, formatMoney,
  type LeadReportData, type DealReportData, type RepPerformance, type FunnelData, type CustomerAnalysisData,
  type RevenueForecastData, type RottingDeal, type CohortData,
} from '@/hooks/useCrm';
import { Input } from '@/components/ui/input';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, XAxis, YAxis, CartesianGrid,
  Tooltip as RechartsTooltip, ResponsiveContainer, Cell, Legend,
} from 'recharts';

const CHART_COLORS = [
  'var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)',
  'var(--chart-4)', 'var(--chart-5)',
];

const ALL = '__all__';

type ReportTab = 'leads' | 'deals' | 'performance' | 'funnel' | 'customers' | 'forecast_matrix' | 'rotting' | 'cohort';
type SortKey = keyof RepPerformance;

interface ReportFilters {
  from?: string;
  to?: string;
  pipeline_id?: string;
}

/** CRM Reports -- detailed analytics with filters, charts and export (featureslist 4.1 item 1.9). */
export default function CrmReportsPage() {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<ReportTab>('leads');
  const [filters, setFilters] = useState<ReportFilters>({});
  const patch = (next: Partial<ReportFilters>) => setFilters((p) => ({ ...p, ...next }));

  // Sort state for performance table
  const [sortKey, setSortKey] = useState<SortKey>('won_revenue');
  const [sortAsc, setSortAsc] = useState(false);

  const { data: pipelines } = usePipelines();

  const leadFilters = { from: filters.from, to: filters.to };
  const dealFilters = { from: filters.from, to: filters.to, pipeline_id: filters.pipeline_id };

  const [rottingDays, setRottingDays] = useState(14);
  const [cohortGran, setCohortGran] = useState<'month' | 'quarter'>('month');

  const { data: leadReport, isLoading: leadLoading, error: leadError } = useLeadReport(leadFilters);
  const { data: dealReport, isLoading: dealLoading, error: dealError } = useDealReport(dealFilters);
  const { data: repPerformance, isLoading: repLoading, error: repError } = useRepPerformance(leadFilters);
  const { data: funnelData, isLoading: funnelLoading, error: funnelError } = useFunnelReport(leadFilters);
  const { data: customerData, isLoading: customerLoading, error: customerError } = useCustomerAnalysis(leadFilters);
  const { data: forecastMatrix, isLoading: fmLoading, error: fmError } = useRevenueForecast(leadFilters);
  const { data: rottingDeals, isLoading: rottingLoading, error: rottingError } = useRottingDeals(rottingDays);
  const { data: cohortData, isLoading: cohortLoading, error: cohortError } = useCohortReport({ ...leadFilters, granularity: cohortGran });

  if (!hasPermission('view_crm_reports')) {
    return <p className="p-6 text-sm text-muted-foreground">You do not have permission to view CRM reports.</p>;
  }

  const activeError = tab === 'leads' ? leadError : tab === 'deals' ? dealError : tab === 'performance' ? repError : tab === 'customers' ? customerError
    : tab === 'forecast_matrix' ? fmError : tab === 'rotting' ? rottingError : tab === 'cohort' ? cohortError : funnelError;

  // Export data/columns per tab (for ReportExportMenu multi-format export per rule 22)
  const exportProps = useMemo(() => {
    if (tab === 'leads' && leadReport) {
      const cols: ReportExportColumn[] = [
        { key: 'source', header: 'Source' },
        { key: 'total', header: 'Total Leads' },
        { key: 'converted', header: 'Converted' },
        { key: 'lost', header: 'Lost' },
        { key: 'conversion_rate', header: 'Conversion %', accessor: (r) => r.total > 0 ? `${Math.round((r.converted / r.total) * 100)}%` : '0%' },
      ];
      return { data: leadReport.by_source, columns: cols, title: 'CRM Lead Report — by Source', filenamePrefix: 'crm_leads_report' };
    }
    if (tab === 'deals' && dealReport) {
      const cols: ReportExportColumn[] = [
        { key: 'month', header: 'Month' },
        { key: 'won', header: 'Deals Won' },
        { key: 'revenue', header: 'Revenue', accessor: (r) => formatMoney(r.revenue) },
      ];
      return { data: dealReport.by_month, columns: cols, title: 'CRM Deal Report — Won by Month', filenamePrefix: 'crm_deals_report' };
    }
    if (tab === 'performance' && repPerformance) {
      const cols: ReportExportColumn[] = [
        { key: 'rep', header: 'Rep' },
        { key: 'total_deals', header: 'Total Deals' },
        { key: 'won', header: 'Won' },
        { key: 'lost', header: 'Lost' },
        { key: 'won_revenue', header: 'Revenue', accessor: (r) => formatMoney(r.won_revenue) },
        { key: 'avg_cycle_days', header: 'Avg Cycle (days)' },
        { key: 'activities_done', header: 'Activities' },
      ];
      return { data: repPerformance, columns: cols, title: 'CRM Rep Performance', filenamePrefix: 'crm_rep_performance' };
    }
    if (tab === 'funnel' && funnelData) {
      const cols: ReportExportColumn[] = [
        { key: 'metric', header: 'Metric' },
        { key: 'value', header: 'Value' },
      ];
      const rows = [
        { metric: 'Leads Created', value: funnelData.leads_created },
        { metric: 'Opportunities Created', value: funnelData.opportunities_created },
        { metric: 'Deals Won', value: funnelData.deals_won },
        { metric: 'Won Revenue', value: formatMoney(funnelData.won_revenue) },
        { metric: 'Lead → Opportunity %', value: `${funnelData.lead_to_opp_rate}%` },
        { metric: 'Opportunity → Won %', value: `${funnelData.opp_to_won_rate}%` },
      ];
      return { data: rows, columns: cols, title: 'CRM Sales Funnel', filenamePrefix: 'crm_funnel' };
    }
    if (tab === 'customers' && customerData) {
      const cols: ReportExportColumn[] = [
        { key: 'name', header: 'Customer' },
        { key: 'segment', header: 'Segment' },
        { key: 'order_count', header: 'Orders' },
        { key: 'revenue', header: 'Revenue', accessor: (r) => formatMoney(r.revenue) },
        { key: 'last_order', header: 'Last Order' },
        { key: 'activities', header: 'Activities' },
      ];
      return { data: customerData.top_customers, columns: cols, title: 'CRM Customer Analysis', filenamePrefix: 'crm_customer_analysis' };
    }
    if (tab === 'forecast_matrix' && forecastMatrix) {
      const rows = (['pipeline', 'best_case', 'committed', 'closed'] as const).map((k) => ({
        bucket: k === 'best_case' ? 'Best Case' : k.charAt(0).toUpperCase() + k.slice(1),
        total_deals: forecastMatrix[k].total_deals,
        total_revenue: forecastMatrix[k].total_revenue,
      }));
      const cols: ReportExportColumn[] = [
        { key: 'bucket', header: 'Bucket' },
        { key: 'total_deals', header: 'Deals' },
        { key: 'total_revenue', header: 'Revenue', accessor: (r) => formatMoney(r.total_revenue) },
      ];
      return { data: rows, columns: cols, title: 'CRM Revenue Forecast Matrix', filenamePrefix: 'crm_forecast_matrix' };
    }
    if (tab === 'rotting' && rottingDeals) {
      const cols: ReportExportColumn[] = [
        { key: 'code', header: 'Code' },
        { key: 'name', header: 'Deal' },
        { key: 'stage_name', header: 'Stage' },
        { key: 'owner_name', header: 'Owner' },
        { key: 'expected_revenue', header: 'Revenue', accessor: (r) => formatMoney(r.expected_revenue) },
        { key: 'days_in_stage', header: 'Days in Stage' },
      ];
      return { data: rottingDeals, columns: cols, title: 'CRM Rotting Deals', filenamePrefix: 'crm_rotting_deals' };
    }
    if (tab === 'cohort' && cohortData) {
      const cols: ReportExportColumn[] = [
        { key: 'cohort', header: 'Cohort' },
        { key: 'cohort_size', header: 'Cohort Size' },
        { key: 'order_period', header: 'Order Period' },
        { key: 'active_customers', header: 'Active Customers' },
        { key: 'period_revenue', header: 'Revenue', accessor: (r) => formatMoney(r.period_revenue) },
      ];
      return { data: cohortData.cohorts, columns: cols, title: 'CRM Customer Cohort Analysis', filenamePrefix: 'crm_cohort' };
    }
    return null;
  }, [tab, leadReport, dealReport, repPerformance, funnelData, customerData, forecastMatrix, rottingDeals, cohortData]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="CRM Reports"
        description="Lead analytics, deal insights, rep performance and full-funnel conversion analysis."
        actions={hasPermission('view_crm_reports') && exportProps ? (
          <ReportExportMenu {...exportProps} />
        ) : undefined}
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as ReportTab)}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="leads">Leads</TabsTrigger>
          <TabsTrigger value="deals">Deals</TabsTrigger>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="funnel">Funnel</TabsTrigger>
          <TabsTrigger value="customers">Customers</TabsTrigger>
          <TabsTrigger value="forecast_matrix">Forecast Matrix</TabsTrigger>
          <TabsTrigger value="rotting">Rotting Deals</TabsTrigger>
          <TabsTrigger value="cohort">Cohort</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">From</span>
          <DateInput aria-label="From date" value={filters.from ?? ''} onChange={(e) => patch({ from: e.target.value || undefined })} />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">To</span>
          <DateInput aria-label="To date" value={filters.to ?? ''} onChange={(e) => patch({ to: e.target.value || undefined })} />
        </div>
        {tab === 'deals' && pipelines && pipelines.length > 0 && (
          <Select value={filters.pipeline_id ?? ALL} onValueChange={(v) => patch({ pipeline_id: v === ALL ? undefined : v })}>
            <SelectTrigger className="w-48" aria-label="Pipeline filter">
              <SelectValue placeholder="All pipelines" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All pipelines</SelectItem>
              {pipelines.filter((p) => p.is_active).map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {tab === 'rotting' && (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Threshold (days)</span>
            <Input type="number" min={1} className="w-20" value={rottingDays} aria-label="Days threshold"
              onChange={(e) => setRottingDays(Math.max(1, parseInt(e.target.value) || 14))} />
          </div>
        )}
        {tab === 'cohort' && (
          <Select value={cohortGran} onValueChange={(v) => setCohortGran(v as 'month' | 'quarter')}>
            <SelectTrigger className="w-36" aria-label="Granularity"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="month">Monthly</SelectItem>
              <SelectItem value="quarter">Quarterly</SelectItem>
            </SelectContent>
          </Select>
        )}
      </div>

      {activeError && <p className="text-sm text-destructive">{errorMessage(activeError)}</p>}

      {/* Tab: Leads */}
      {tab === 'leads' && (
        <LeadsTab data={leadReport ?? null} loading={leadLoading} />
      )}

      {/* Tab: Deals */}
      {tab === 'deals' && (
        <DealsTab data={dealReport ?? null} loading={dealLoading} />
      )}

      {/* Tab: Performance */}
      {tab === 'performance' && (
        <PerformanceTab
          data={repPerformance ?? null}
          loading={repLoading}
          sortKey={sortKey}
          sortAsc={sortAsc}
          onSort={(key) => {
            if (key === sortKey) {
              setSortAsc(!sortAsc);
            } else {
              setSortKey(key);
              setSortAsc(false);
            }
          }}
        />
      )}

      {/* Tab: Funnel */}
      {tab === 'funnel' && (
        <FunnelTab data={funnelData ?? null} loading={funnelLoading} />
      )}

      {/* Tab: Customers */}
      {tab === 'customers' && (
        <CustomersTab data={customerData ?? null} loading={customerLoading} />
      )}

      {/* Tab: Forecast Matrix */}
      {tab === 'forecast_matrix' && (
        <ForecastMatrixTab data={forecastMatrix ?? null} loading={fmLoading} />
      )}

      {/* Tab: Rotting Deals */}
      {tab === 'rotting' && (
        <RottingDealsTab data={rottingDeals ?? null} loading={rottingLoading} />
      )}

      {/* Tab: Cohort */}
      {tab === 'cohort' && (
        <CohortTab data={cohortData ?? null} loading={cohortLoading} />
      )}
    </div>
  );
}

// -- Tab: Leads ---------------------------------------------------------------

function LeadsTab({ data, loading }: { data: LeadReportData | null; loading: boolean }) {
  if (loading) return <TabSkeleton />;
  if (!data) return <EmptyState message="No lead data available." />;

  return (
    <div className="space-y-6">
      {/* Leads by Source -- grouped bar */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Leads by Source</CardTitle>
        </CardHeader>
        <CardContent>
          {data.by_source.length === 0 ? (
            <EmptyState message="No source data." />
          ) : (
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.by_source} barGap={2}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="source" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                  <RechartsTooltip />
                  <Legend />
                  <Bar dataKey="total" name="Total" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="converted" name="Converted" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="lost" name="Lost" fill="var(--chart-3)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Leads by Month -- line chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Leads by Month</CardTitle>
        </CardHeader>
        <CardContent>
          {data.by_month.length === 0 ? (
            <EmptyState message="No monthly data." />
          ) : (
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.by_month}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                  <RechartsTooltip />
                  <Legend />
                  <Line type="monotone" dataKey="total" name="Total" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="converted" name="Converted" stroke="var(--chart-2)" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Leads by Owner -- table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Leads by Owner</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Owner</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Converted</TableHead>
                  <TableHead className="text-right">Lost</TableHead>
                  <TableHead className="text-right">Conversion %</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.by_owner.map((row) => (
                  <TableRow key={row.owner} className="erp-table-row">
                    <TableCell className="font-medium">{row.owner || 'Unassigned'}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.total}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.converted}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.lost}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.total > 0 ? `${Math.round((row.converted / row.total) * 100)}%` : '0%'}
                    </TableCell>
                  </TableRow>
                ))}
                {data.by_owner.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No data.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// -- Tab: Deals ---------------------------------------------------------------

function DealsTab({ data, loading }: { data: DealReportData | null; loading: boolean }) {
  if (loading) return <TabSkeleton />;
  if (!data) return <EmptyState message="No deal data available." />;

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <KpiTile label="Won" value={String(data.summary.won)} />
        <KpiTile label="Lost" value={String(data.summary.lost)} />
        <KpiTile label="Open" value={String(data.summary.open)} />
        <KpiTile label="Avg Won Size" value={formatMoney(data.summary.avg_won_size)} />
        <KpiTile label="Avg Cycle Days" value={`${data.summary.avg_cycle_days}d`} />
        <KpiTile label="Total Won Revenue" value={formatMoney(data.summary.total_won_revenue)} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Lost Reasons -- pie chart */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Lost Reasons</CardTitle>
          </CardHeader>
          <CardContent>
            {data.lost_reasons.length === 0 ? (
              <EmptyState message="No lost deals recorded." />
            ) : (
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={data.lost_reasons}
                      dataKey="count"
                      nameKey="reason"
                      cx="50%"
                      cy="50%"
                      outerRadius={90}
                      label={({ name, percent }: { name?: string; percent?: number }) => `${name ?? ''} ${((percent ?? 0) * 100).toFixed(0)}%`}
                    >
                      {data.lost_reasons.map((_, idx) => (
                        <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <RechartsTooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Won Deals + Revenue by Month */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Won Deals by Month</CardTitle>
          </CardHeader>
          <CardContent>
            {data.by_month.length === 0 ? (
              <EmptyState message="No monthly data." />
            ) : (
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.by_month}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                    <YAxis yAxisId="left" orientation="left" allowDecimals={false} tick={{ fontSize: 12 }} stroke="var(--chart-1)" />
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12 }} stroke="var(--chart-2)" />
                    <RechartsTooltip />
                    <Legend />
                    <Bar yAxisId="left" dataKey="won" name="Won Deals" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
                    <Bar yAxisId="right" dataKey="revenue" name="Revenue" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Competitor Analysis */}
      {data.by_competitor.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Competitor Analysis</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Competitor</TableHead>
                    <TableHead className="text-right">Won Against</TableHead>
                    <TableHead className="text-right">Lost To</TableHead>
                    <TableHead className="text-right">Win %</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.by_competitor.map((row) => {
                    const total = row.won + row.lost;
                    const winPct = total > 0 ? Math.round((row.won / total) * 100) : 0;
                    return (
                      <TableRow key={row.competitor} className="erp-table-row">
                        <TableCell className="font-medium">{row.competitor}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.won}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.lost}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          <Badge variant={winPct >= 50 ? 'secondary' : 'destructive'}>{winPct}%</Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

// -- Tab: Performance ---------------------------------------------------------

function PerformanceTab({
  data, loading, sortKey, sortAsc, onSort,
}: {
  data: RepPerformance[] | null;
  loading: boolean;
  sortKey: SortKey;
  sortAsc: boolean;
  onSort: (key: SortKey) => void;
}) {
  const sorted = useMemo(() => {
    if (!data) return [];
    return [...data].sort((a, b) => {
      const av = a[sortKey] ?? 0;
      const bv = b[sortKey] ?? 0;
      if (typeof av === 'string' && typeof bv === 'string') return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      return sortAsc ? Number(av) - Number(bv) : Number(bv) - Number(av);
    });
  }, [data, sortKey, sortAsc]);

  if (loading) return <TabSkeleton />;
  if (!data || data.length === 0) return <EmptyState message="No performance data available." />;

  return (
    <div className="space-y-6">
      {/* Revenue per rep bar chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Won Revenue per Rep</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sorted} barSize={36}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="rep" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                <RechartsTooltip formatter={(v) => formatMoney(Number(v))} />
                <Bar dataKey="won_revenue" name="Won Revenue" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Performance table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Rep Performance Table</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <SortableHead label="Rep" sortKey="rep" current={sortKey} asc={sortAsc} onSort={onSort} />
                  <SortableHead label="Total Deals" sortKey="total_deals" current={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                  <SortableHead label="Won" sortKey="won" current={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                  <SortableHead label="Lost" sortKey="lost" current={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                  <SortableHead label="Won Revenue" sortKey="won_revenue" current={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                  <SortableHead label="Avg Cycle (d)" sortKey="avg_cycle_days" current={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                  <SortableHead label="Activities" sortKey="activities_done" current={sortKey} asc={sortAsc} onSort={onSort} align="right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((row) => (
                  <TableRow key={row.rep} className="erp-table-row">
                    <TableCell className="font-medium">{row.rep}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.total_deals}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.won}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.lost}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(row.won_revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.avg_cycle_days}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.activities_done}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// -- Tab: Funnel --------------------------------------------------------------

function FunnelTab({ data, loading }: { data: FunnelData | null; loading: boolean }) {
  if (loading) return <TabSkeleton />;
  if (!data) return <EmptyState message="No funnel data available." />;

  const stages = [
    { name: 'Leads Created', value: data.leads_created, color: CHART_COLORS[0] },
    { name: 'Opportunities', value: data.opportunities_created, color: CHART_COLORS[1] },
    { name: 'Deals Won', value: data.deals_won, color: CHART_COLORS[2] },
  ];

  const maxValue = Math.max(...stages.map((s) => s.value), 1);

  return (
    <div className="space-y-6">
      {/* Funnel visualization */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Sales Funnel</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {stages.map((stage, idx) => (
              <div key={stage.name}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium">{stage.name}</span>
                  <span className="text-sm font-bold tabular-nums">{stage.value.toLocaleString()}</span>
                </div>
                <div className="h-8 rounded bg-muted overflow-hidden">
                  <div
                    className="h-full rounded transition-all duration-500"
                    style={{
                      width: `${Math.max((stage.value / maxValue) * 100, 2)}%`,
                      backgroundColor: stage.color,
                    }}
                  />
                </div>
                {idx < stages.length - 1 && (
                  <div className="mt-1 text-xs text-muted-foreground text-right">
                    {idx === 0
                      ? `Lead-to-Opportunity: ${data.lead_to_opp_rate}%`
                      : `Opportunity-to-Won: ${data.opp_to_won_rate}%`
                    }
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="mt-6 pt-4 border-t">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">Total Won Revenue</span>
              <span className="text-xl font-bold tabular-nums">{formatMoney(data.won_revenue)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Conversion rates summary */}
      <div className="grid gap-3 sm:grid-cols-4">
        <KpiTile label="Leads Created" value={data.leads_created.toLocaleString()} />
        <KpiTile label="Opportunities" value={data.opportunities_created.toLocaleString()} />
        <KpiTile label="Deals Won" value={data.deals_won.toLocaleString()} />
        <KpiTile label="Overall Conversion" value={
          data.leads_created > 0
            ? `${Math.round((data.deals_won / data.leads_created) * 100)}%`
            : '0%'
        } />
      </div>
    </div>
  );
}

// -- Tab: Customers -----------------------------------------------------------

function CustomersTab({ data, loading }: { data: CustomerAnalysisData | null; loading: boolean }) {
  if (loading) return <TabSkeleton />;
  if (!data) return <EmptyState message="No customer data available." />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* By Segment */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Revenue by Segment</CardTitle>
          </CardHeader>
          <CardContent>
            {data.by_segment.length === 0 ? (
              <EmptyState message="No segment data." />
            ) : (
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.by_segment} barSize={36}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="segment" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                    <YAxis tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                    <RechartsTooltip formatter={(v) => formatMoney(Number(v))} />
                    <Legend />
                    <Bar dataKey="revenue" name="Revenue" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="customers" name="Customers" fill="var(--chart-2)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* By Region */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Customers by Region</CardTitle>
          </CardHeader>
          <CardContent>
            {data.by_region.length === 0 ? (
              <EmptyState message="No region data." />
            ) : (
              <div className="h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={data.by_region} dataKey="customers" nameKey="region" cx="50%" cy="50%" outerRadius={90}
                      label={({ name, percent }: { name?: string; percent?: number }) => `${name ?? ''} ${((percent ?? 0) * 100).toFixed(0)}%`}>
                      {data.by_region.map((_, idx) => <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />)}
                    </Pie>
                    <RechartsTooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Top Customers */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Top Customers by Revenue</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Segment</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Last Order</TableHead>
                  <TableHead className="text-right">Activities</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.top_customers.map((c) => (
                  <TableRow key={c.id} className="erp-table-row">
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell>{c.segment ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.order_count}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(c.revenue)}</TableCell>
                    <TableCell className="text-right">{c.last_order ? String(c.last_order).slice(0, 10) : '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.activities}</TableCell>
                  </TableRow>
                ))}
                {data.top_customers.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">No customers found.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// -- Tab: Forecast Matrix -----------------------------------------------------

const BUCKET_LABELS: Record<string, string> = {
  pipeline: 'Pipeline (0-30%)',
  best_case: 'Best Case (31-60%)',
  committed: 'Committed (61-90%)',
  closed: 'Closed (91-100%)',
};

function ForecastMatrixTab({ data, loading }: { data: RevenueForecastData | null; loading: boolean }) {
  if (loading) return <TabSkeleton />;
  if (!data) return <EmptyState message="No forecast data available." />;

  const buckets = (['pipeline', 'best_case', 'committed', 'closed'] as const).map((k) => ({
    name: BUCKET_LABELS[k],
    ...data[k],
  }));
  const totalRevenue = buckets.reduce((s, b) => s + b.total_revenue, 0);

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {buckets.map((b) => (
          <KpiTile key={b.name} label={b.name} value={`${formatMoney(b.total_revenue)} (${b.total_deals})`} />
        ))}
        <KpiTile label="Won share (12 months)" value={`${data.historical_accuracy}%`} />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Revenue by Probability Bucket</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={buckets} barSize={48}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                <YAxis tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
                <RechartsTooltip formatter={(v) => formatMoney(Number(v))} />
                <Bar dataKey="total_revenue" name="Revenue" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Total Pipeline Value</CardTitle></CardHeader>
        <CardContent>
          <div className="text-2xl font-bold tabular-nums">{formatMoney(totalRevenue)}</div>
          <div className="mt-1 text-xs text-muted-foreground">Won share of the last 12 months' deals (won ÷ won + still open): {data.historical_accuracy}%</div>
        </CardContent>
      </Card>
    </div>
  );
}

// -- Tab: Rotting Deals -------------------------------------------------------

function RottingDealsTab({ data, loading }: { data: RottingDeal[] | null; loading: boolean }) {
  if (loading) return <TabSkeleton />;
  if (!data || data.length === 0) return <EmptyState message="No rotting deals found. All deals are progressing on time." />;

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiTile label="Rotting Deals" value={String(data.length)} tone="negative" />
        <KpiTile label="Total At-Risk Revenue" value={formatMoney(data.reduce((s, d) => s + d.expected_revenue, 0))} tone="negative" />
        <KpiTile label="Avg Days Stuck" value={`${Math.round(data.reduce((s, d) => s + d.days_in_stage, 0) / data.length)}d`} />
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Stuck Deals</CardTitle></CardHeader>
        <CardContent className="p-0">
          <div className="rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Deal</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Owner</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Days Stuck</TableHead>
                  <TableHead className="text-right">Last Activity</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((d) => (
                  <TableRow key={d.id} className="erp-table-row">
                    <TableCell className="font-mono text-xs">{d.code}</TableCell>
                    <TableCell className="font-medium">{d.name}</TableCell>
                    <TableCell>{d.stage_name}</TableCell>
                    <TableCell>{d.owner_name ?? 'Unassigned'}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(d.expected_revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Badge variant="destructive">{d.days_in_stage}d</Badge>
                    </TableCell>
                    <TableCell className="text-right text-xs">{d.last_activity_at ? String(d.last_activity_at).slice(0, 10) : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// -- Tab: Cohort --------------------------------------------------------------

function CohortTab({ data, loading }: { data: CohortData | null; loading: boolean }) {
  const cohortMap = useMemo(() => {
    if (!data) return new Map<string, { size: number; periods: Map<string, { active: number; revenue: number }> }>();
    const m = new Map<string, { size: number; periods: Map<string, { active: number; revenue: number }> }>();
    for (const r of data.cohorts) {
      if (!m.has(r.cohort)) m.set(r.cohort, { size: r.cohort_size, periods: new Map() });
      if (r.order_period) m.get(r.cohort)!.periods.set(r.order_period, { active: r.active_customers, revenue: r.period_revenue });
    }
    return m;
  }, [data]);

  const allPeriods = useMemo(() => {
    const s = new Set<string>();
    for (const v of cohortMap.values()) for (const p of v.periods.keys()) s.add(p);
    return [...s].sort();
  }, [cohortMap]);

  if (loading) return <TabSkeleton />;
  if (!data || data.cohorts.length === 0) return <EmptyState message="No cohort data available." />;

  const cohortKeys = [...cohortMap.keys()].sort();

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Customer Cohort Retention ({data.granularity === 'quarter' ? 'Quarterly' : 'Monthly'})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="sticky left-0 bg-card z-10">Cohort</TableHead>
                  <TableHead className="text-right">Size</TableHead>
                  {allPeriods.map((p) => <TableHead key={p} className="text-right text-xs">{p}</TableHead>)}
                </TableRow>
              </TableHeader>
              <TableBody>
                {cohortKeys.map((ck) => {
                  const c = cohortMap.get(ck)!;
                  return (
                    <TableRow key={ck} className="erp-table-row">
                      <TableCell className="sticky left-0 bg-card z-10 font-medium">{ck}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.size}</TableCell>
                      {allPeriods.map((p) => {
                        const cell = c.periods.get(p);
                        if (!cell) return <TableCell key={p} className="text-right text-muted-foreground">—</TableCell>;
                        const pct = c.size > 0 ? Math.round((cell.active / c.size) * 100) : 0;
                        return (
                          <TableCell key={p} className="text-right tabular-nums text-xs" title={formatMoney(cell.revenue)}>
                            {cell.active} <span className="text-muted-foreground">({pct}%)</span>
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

// -- Shared internal components -----------------------------------------------

function KpiTile({ label, value, tone = 'neutral' }: { label: string; value: string; tone?: 'positive' | 'negative' | 'neutral' }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${tone === 'negative' ? 'text-destructive' : tone === 'positive' ? 'text-success-foreground' : ''}`}>
        {value}
      </div>
    </div>
  );
}

function SortableHead({
  label, sortKey: key, current, asc, onSort, align,
}: {
  label: string;
  sortKey: SortKey;
  current: SortKey;
  asc: boolean;
  onSort: (k: SortKey) => void;
  align?: 'right';
}) {
  const arrow = key === current ? (asc ? ' \u25B2' : ' \u25BC') : '';
  return (
    <TableHead
      className={`cursor-pointer select-none ${align === 'right' ? 'text-right' : ''}`}
      onClick={() => onSort(key)}
    >
      {label}{arrow}
    </TableHead>
  );
}

function TabSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-[300px] w-full rounded-lg" />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-lg" />)}
      </div>
      <Skeleton className="h-[200px] w-full rounded-lg" />
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
      {message}
    </div>
  );
}
