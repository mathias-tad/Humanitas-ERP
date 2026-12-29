import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { DateInput } from '@/components/ui/date-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MetricTrendChart } from '@/components/reports/MetricTrendChart';
import { ComparisonBarChart } from '@/components/reports/ComparisonBarChart';
import { useAuth } from '@/context/AuthContext';
import { useCompanyScope } from '@/hooks/useCompanyScope';
import { errorMessage } from '@/lib/errors';
import {
  SALES_REPORT_LABELS, downloadSalesReportCsv, growthTone, useSalesAgedReceivables,
  useSalesFunnel, useSalesTop, useSalesTrends, useQuoteConversion, useOrderToDelivery, useOrderToCash,
  type SalesReportFilters, type SalesReportTab, type TrendGranularity,
} from '@/hooks/useSalesReports';

const ALL = '__all__';
const TABS: SalesReportTab[] = ['trends', 'funnel', 'aged-receivables', 'top', 'quote-conversion', 'order-to-delivery', 'order-to-cash'];
const money = (n: number) => Number(n ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Sales Intelligence & Executive Reports (featureslist §4). */
export default function SalesReportsPage() {
  const { hasPermission } = useAuth();
  const [params, setParams] = useSearchParams();
  const initialTab = params.get('tab') as SalesReportTab | null;
  const [tab, setTabState] = useState<SalesReportTab>(initialTab && TABS.includes(initialTab) ? initialTab : 'trends');
  const setTab = (next: SalesReportTab) => {
    setTabState(next);
    setParams((p) => { p.set('tab', next); return p; }, { replace: true });
  };

  const [filters, setFilters] = useState<SalesReportFilters>({ granularity: 'month' });
  const patch = (next: Partial<SalesReportFilters>) => setFilters((p) => ({ ...p, ...next }));

  const scopeQuery = useCompanyScope(true);
  const branches = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of scopeQuery.data?.companies ?? []) {
      for (const b of c.branches ?? []) map.set(b.id, b.name);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [scopeQuery.data]);

  const trends = useSalesTrends(filters, tab === 'trends');
  const funnel = useSalesFunnel(filters, tab === 'funnel');
  const aged = useSalesAgedReceivables(filters, tab === 'aged-receivables');
  const top = useSalesTop(filters, tab === 'top');
  const quoteConv = useQuoteConversion(filters, tab === 'quote-conversion');
  const o2d = useOrderToDelivery(filters, tab === 'order-to-delivery');
  const o2c = useOrderToCash(filters, tab === 'order-to-cash');

  const activeError = tab === 'trends' ? trends.error : tab === 'funnel' ? funnel.error : tab === 'aged-receivables' ? aged.error
    : tab === 'top' ? top.error : tab === 'quote-conversion' ? quoteConv.error : tab === 'order-to-delivery' ? o2d.error : o2c.error;

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Sales Reports & Intelligence"
        description="Revenue velocity, quotation-to-order conversion funnel, customer aged receivables, and top performers."
        actions={hasPermission('export_sales_reports') ? (
          <Button variant="outline" onClick={() => downloadSalesReportCsv(tab, filters).catch((e) => toast.error(errorMessage(e)))}>
            <Download className="mr-1.5 h-4 w-4" /> Export CSV
          </Button>
        ) : undefined}
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as SalesReportTab)}>
        <TabsList className="flex-wrap">
          {TABS.map((t) => <TabsTrigger key={t} value={t}>{SALES_REPORT_LABELS[t]}</TabsTrigger>)}
        </TabsList>
      </Tabs>

      <div className="flex flex-wrap items-center gap-2">
        {tab === 'trends' && (
          <Select value={filters.granularity ?? 'month'} onValueChange={(v) => patch({ granularity: v as TrendGranularity })}>
            <SelectTrigger className="w-36" aria-label="Granularity"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="day">Daily</SelectItem>
              <SelectItem value="week">Weekly</SelectItem>
              <SelectItem value="month">Monthly</SelectItem>
            </SelectContent>
          </Select>
        )}
        {tab === 'aged-receivables' ? (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-muted-foreground">As of</span>
            <DateInput aria-label="As of date" value={filters.as_of ?? ''} onChange={(e) => patch({ as_of: e.target.value || undefined })} />
          </div>
        ) : (
          <>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">From</span>
              <DateInput aria-label="From date" value={filters.from ?? ''} onChange={(e) => patch({ from: e.target.value || undefined })} />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">To</span>
              <DateInput aria-label="To date" value={filters.to ?? ''} onChange={(e) => patch({ to: e.target.value || undefined })} />
            </div>
          </>
        )}
        {branches.length > 0 && (
          <Select value={filters.branch_id ?? ALL} onValueChange={(v) => patch({ branch_id: v === ALL ? undefined : v })}>
            <SelectTrigger className="w-48" aria-label="Branch"><SelectValue placeholder="All branches" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All branches</SelectItem>
              {branches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      {activeError && <p className="text-sm text-destructive">{errorMessage(activeError)}</p>}

      {tab === 'trends' && trends.data && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <KpiTile label="Current Revenue" value={money(trends.data.summary.current_revenue)} />
            <KpiTile label="Previous Period" value={money(trends.data.summary.previous_revenue)} />
            <KpiTile
              label="Growth"
              value={`${trends.data.summary.growth_percent > 0 ? '+' : ''}${trends.data.summary.growth_percent}%`}
              tone={growthTone(trends.data.summary.growth_percent)}
            />
            <KpiTile label="Orders / Invoices" value={`${trends.data.summary.order_count} / ${trends.data.summary.invoice_count}`} />
          </div>
          <MetricTrendChart
            title="Revenue vs Previous Period"
            subtitle={`${trends.data.from} to ${trends.data.to}`}
            data={trends.data.rows.map((r) => ({ date: r.period, value: r.revenue, secondaryValue: r.previous_revenue }))}
            dataLabel="Current"
            secondaryKey="secondaryValue"
            secondaryLabel="Previous"
          />
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Previous</TableHead>
                  <TableHead className="text-right">Growth %</TableHead>
                  <TableHead className="text-right">Orders</TableHead>
                  <TableHead className="text-right">Invoices</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {trends.data.rows.map((r) => (
                  <TableRow key={r.period} className="erp-table-row">
                    <TableCell className="font-medium">{r.period}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.previous_revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Badge variant={r.growth_percent >= 0 ? 'secondary' : 'destructive'}>
                        {r.growth_percent > 0 ? '+' : ''}{r.growth_percent}%
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.order_count}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.invoice_count}</TableCell>
                  </TableRow>
                ))}
                {!trends.data.rows.length && (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">No sales data in this period.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {tab === 'funnel' && funnel.data && (
        <div className="space-y-4">
          <ComparisonBarChart
            title="Quotation-to-Cash Funnel"
            subtitle={`Overall conversion: ${funnel.data.overall_conversion_percent}% (${funnel.data.from} to ${funnel.data.to})`}
            data={funnel.data.stages.map((s) => ({ category: s.label, primaryValue: s.count }))}
            primaryLabel="Count"
          />
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Stage</TableHead>
                  <TableHead className="text-right">Count</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead className="text-right">Conversion %</TableHead>
                  <TableHead className="text-right">Drop-off %</TableHead>
                  <TableHead className="text-right">Median Days</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {funnel.data.stages.map((s) => (
                  <TableRow key={s.stage} className="erp-table-row">
                    <TableCell className="font-medium">{s.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.count}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(s.value)}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.conversion_percent}%</TableCell>
                    <TableCell className="text-right tabular-nums">{s.drop_off_percent}%</TableCell>
                    <TableCell className="text-right tabular-nums">{s.median_days !== null ? `${s.median_days} d` : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {tab === 'aged-receivables' && aged.data && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-5">
            <KpiTile label="Current" value={money(aged.data.totals.current)} />
            <KpiTile label="1-30 Days" value={money(aged.data.totals.d1_30)} />
            <KpiTile label="31-60 Days" value={money(aged.data.totals.d31_60)} />
            <KpiTile label="61-90 Days" value={money(aged.data.totals.d61_90)} />
            <KpiTile label="90+ Days" value={money(aged.data.totals.d90_plus)} tone={aged.data.totals.d90_plus > 0 ? 'negative' : 'neutral'} />
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead className="text-right">Current</TableHead>
                  <TableHead className="text-right">1-30</TableHead>
                  <TableHead className="text-right">31-60</TableHead>
                  <TableHead className="text-right">61-90</TableHead>
                  <TableHead className="text-right">90+</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {aged.data.rows.map((r) => (
                  <TableRow key={r.customer_id} className="erp-table-row">
                    <TableCell className="font-medium">{r.customer_name}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.current)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.d1_30)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.d31_60)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.d61_90)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(r.d90_plus)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{money(r.total)}</TableCell>
                  </TableRow>
                ))}
                {!aged.data.rows.length && (
                  <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No unpaid customer invoices.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {tab === 'top' && top.data && (
        <div className="space-y-6">
          <ComparisonBarChart
            title="Top Customers by Revenue"
            data={top.data.customers.slice(0, 8).map((c) => ({ category: c.customer_name, primaryValue: c.revenue }))}
            primaryLabel="Revenue"
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-lg border">
              <div className="border-b px-4 py-2 font-semibold text-sm">Top Customers</div>
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow><TableHead>Customer</TableHead><TableHead className="text-right">Orders</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {top.data.customers.map((c) => (
                    <TableRow key={c.customer_id} className="erp-table-row">
                      <TableCell className="font-medium">{c.customer_name}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.order_count}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(c.revenue)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </section>
            <section className="rounded-lg border">
              <div className="border-b px-4 py-2 font-semibold text-sm">Sales by Region & City</div>
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow><TableHead>Region / City</TableHead><TableHead className="text-right">Orders</TableHead><TableHead className="text-right">Revenue</TableHead></TableRow>
                </TableHeader>
                <TableBody>
                  {top.data.regions.map((g) => (
                    <TableRow key={`${g.region}|${g.city}`} className="erp-table-row">
                      <TableCell className="font-medium">{g.region} — {g.city}</TableCell>
                      <TableCell className="text-right tabular-nums">{g.order_count}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(g.revenue)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </section>
          </div>
          <section className="rounded-lg border">
            <div className="border-b px-4 py-2 font-semibold text-sm">Top Products</div>
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Margin</TableHead>
                  <TableHead className="text-right">Margin %</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {top.data.products.map((p) => (
                  <TableRow key={p.product_id} className="erp-table-row">
                    <TableCell className="font-medium">{p.product_name}{p.sku ? ` (${p.sku})` : ''}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.quantity}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(p.revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.margin !== null ? money(p.margin) : '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.margin_percent !== null ? `${p.margin_percent}%` : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        </div>
      )}

      {tab === 'quote-conversion' && quoteConv.data && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <KpiTile label="Total Quotations" value={String(quoteConv.data.total_quotes)} />
            <KpiTile label="Confirmed" value={String(quoteConv.data.confirmed_quotes)} />
            <KpiTile label="Conversion Rate" value={`${quoteConv.data.conversion_rate}%`} tone={quoteConv.data.conversion_rate >= 30 ? 'positive' : quoteConv.data.conversion_rate < 10 ? 'negative' : 'neutral'} />
            <KpiTile label="Avg Days to Confirm" value={quoteConv.data.avg_days_to_confirm !== null ? `${quoteConv.data.avg_days_to_confirm} d` : '—'} />
          </div>
          {quoteConv.data.by_salesperson.length > 0 && (
            <div className="rounded-lg border">
              <div className="border-b px-4 py-2 font-semibold text-sm">Conversion by Salesperson</div>
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Salesperson</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Confirmed</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Avg Days</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {quoteConv.data.by_salesperson.map((s) => (
                    <TableRow key={s.salesperson_id} className="erp-table-row">
                      <TableCell className="font-medium">{s.salesperson_name}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.total}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.confirmed}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.rate}%</TableCell>
                      <TableCell className="text-right tabular-nums">{s.avg_days !== null ? `${s.avg_days} d` : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {tab === 'order-to-delivery' && o2d.data && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <KpiTile label="Total Orders" value={String(o2d.data.total_orders)} />
            <KpiTile label="Fully Delivered" value={String(o2d.data.fully_delivered)} />
            <KpiTile label="Avg Days" value={o2d.data.avg_days !== null ? `${o2d.data.avg_days} d` : '—'} />
            <KpiTile label="Median Days" value={o2d.data.median_days !== null ? `${o2d.data.median_days} d` : '—'} />
          </div>
          {o2d.data.by_month.length > 0 && (
            <MetricTrendChart
              title="Order to Delivery Time"
              subtitle={`${o2d.data.from} to ${o2d.data.to}`}
              data={o2d.data.by_month.map((r) => ({ date: r.period, value: r.avg_days }))}
              dataLabel="Avg Days"
            />
          )}
        </div>
      )}

      {tab === 'order-to-cash' && o2c.data && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <KpiTile label="Total Orders" value={String(o2c.data.total_orders)} />
            <KpiTile label="Fully Paid" value={String(o2c.data.fully_paid)} />
            <KpiTile label="Avg Days" value={o2c.data.avg_days !== null ? `${o2c.data.avg_days} d` : '—'} />
            <KpiTile label="Median Days" value={o2c.data.median_days !== null ? `${o2c.data.median_days} d` : '—'} />
          </div>
          {o2c.data.by_month.length > 0 && (
            <MetricTrendChart
              title="Order to Cash Time"
              subtitle={`${o2c.data.from} to ${o2c.data.to}`}
              data={o2c.data.by_month.map((r) => ({ date: r.period, value: r.avg_days }))}
              dataLabel="Avg Days"
            />
          )}
        </div>
      )}
    </div>
  );
}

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
