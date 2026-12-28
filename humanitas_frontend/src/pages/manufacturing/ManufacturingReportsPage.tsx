import { useState } from 'react';
import { BarChart3, TrendingDown, TrendingUp } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DateInput } from '@/components/ui/date-input';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useManufacturingReports } from '@/hooks/useManufacturing';

const pct = (v: number | undefined | null) => v != null ? `${(v * 100).toFixed(1)}%` : '—';
const num = (v: number | undefined | null) => v != null ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—';

export default function ManufacturingReportsPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const reports = useManufacturingReports({ from: from || undefined, to: to || undefined });
  const r = reports.data;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Manufacturing Reports"
        description="Production analytics, yield rates, cost variance and OEE metrics."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Reports' }]}
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-end gap-4">
        <div>
          <Label htmlFor="report-from" className="text-xs">From</Label>
          <DateInput id="report-from" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="report-to" className="text-xs">To</Label>
          <DateInput id="report-to" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {reports.isLoading && <p className="text-sm text-muted-foreground">Loading reports...</p>}
      {reports.isError && <p className="text-sm text-destructive">Reports could not be loaded.</p>}

      {r && (
        <>
          <section aria-label="KPI summary" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <KpiCard label="Total Orders" value={num(r.production_summary.total_orders)} />
            <KpiCard label="Completed" value={num(r.production_summary.completed)} />
            <KpiCard label="Completion Rate" value={pct(r.production_summary.completion_rate)} accent={r.production_summary.completion_rate >= 0.8 ? 'success' : 'warning'} />
            <KpiCard label="Yield Rate" value={pct(r.yield_scrap.yield_rate)} accent={r.yield_scrap.yield_rate >= 0.95 ? 'success' : r.yield_scrap.yield_rate >= 0.85 ? 'warning' : 'destructive'} />
            <KpiCard label="Cost Variance" value={num(r.cost_variance.variance)}
              sub={r.cost_variance.variance_pct != null ? `${(r.cost_variance.variance_pct * 100).toFixed(1)}%` : undefined}
              accent={r.cost_variance.variance <= 0 ? 'success' : 'destructive'}
              icon={r.cost_variance.variance <= 0 ? TrendingDown : TrendingUp} />
          </section>

          <section aria-label="Production by product" className="space-y-2">
            <h2 className="text-sm font-semibold text-foreground">Production by Product</h2>
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Planned</TableHead>
                    <TableHead className="text-right">Produced</TableHead>
                    <TableHead className="text-right">Fulfillment</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.production_by_product.map((p) => {
                    const fulfillment = p.quantity_planned > 0 ? p.quantity_produced / p.quantity_planned : 0;
                    return (
                      <TableRow key={p.product_id} className="erp-table-row">
                        <TableCell className="font-medium">{p.product_name}</TableCell>
                        <TableCell className="text-right tabular-nums">{num(p.quantity_planned)}</TableCell>
                        <TableCell className="text-right tabular-nums">{num(p.quantity_produced)}</TableCell>
                        <TableCell className="text-right">
                          <Badge variant={fulfillment >= 1 ? 'success-surface' : fulfillment >= 0.8 ? 'warning-surface' : 'destructive-surface'}>
                            {pct(fulfillment)}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {!r.production_by_product.length && (
                    <TableRow>
                      <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                        No production data for this period.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </section>

          <section aria-label="OEE by work center" className="space-y-2">
            <h2 className="text-sm font-semibold text-foreground">OEE by Work Center</h2>
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Work Center</TableHead>
                    <TableHead className="text-right">Availability</TableHead>
                    <TableHead className="text-right">Performance</TableHead>
                    <TableHead className="text-right">Quality</TableHead>
                    <TableHead className="text-right">OEE</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.oee_by_work_center.map((w) => (
                    <TableRow key={w.work_center_id} className="erp-table-row">
                      <TableCell className="font-medium">{w.work_center_name}</TableCell>
                      <TableCell className="text-right tabular-nums">{pct(w.availability)}</TableCell>
                      <TableCell className="text-right tabular-nums">{pct(w.performance)}</TableCell>
                      <TableCell className="text-right tabular-nums">{pct(w.quality)}</TableCell>
                      <TableCell className="text-right">
                        <Badge variant={w.oee >= 0.85 ? 'success-surface' : w.oee >= 0.65 ? 'warning-surface' : 'destructive-surface'}>
                          {pct(w.oee)}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                  {!r.oee_by_work_center.length && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                        No OEE data for this period.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function KpiCard({ label, value, sub, accent, icon: Icon }: {
  label: string;
  value: string;
  sub?: string;
  accent?: 'success' | 'warning' | 'destructive';
  icon?: typeof BarChart3;
}) {
  const color = accent === 'success' ? 'text-success-foreground' : accent === 'warning' ? 'text-warning-foreground' : accent === 'destructive' ? 'text-destructive' : 'text-foreground';
  return (
    <div className="rounded-lg border p-4 space-y-1">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        {Icon && <Icon className="h-3.5 w-3.5" />}
        {label}
      </div>
      <div className={`text-2xl font-semibold tabular-nums ${color}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
