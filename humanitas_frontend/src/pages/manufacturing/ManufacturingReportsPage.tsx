import { useState } from 'react';
import { AlertTriangle, BarChart3, TrendingDown, TrendingUp } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DateInput } from '@/components/ui/date-input';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { ReportExportMenu } from '@/components/common/ReportExportMenu';
import {
  useManufacturingReports,
  useQualityReport,
  useMaintenanceReport,
  useOeeTrend,
} from '@/hooks/useManufacturing';

const pct = (v: number | string | undefined | null) => {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return n != null && !isNaN(n) ? `${(n * 100).toFixed(1)}%` : '—';
};
const num = (v: number | string | undefined | null) => {
  const n = typeof v === 'string' ? parseFloat(v) : v;
  return n != null && !isNaN(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : '—';
};

type Tab = 'production' | 'quality' | 'maintenance' | 'oee';

const TABS: { key: Tab; label: string }[] = [
  { key: 'production', label: 'Production' },
  { key: 'quality', label: 'Quality Analytics' },
  { key: 'maintenance', label: 'Maintenance' },
  { key: 'oee', label: 'OEE Trend' },
];

function oeeBadgeVariant(val: number | string): 'success-surface' | 'warning-surface' | 'destructive-surface' {
  const n = typeof val === 'string' ? parseFloat(val) : val;
  if (n >= 0.85) return 'success-surface';
  if (n >= 0.60) return 'warning-surface';
  return 'destructive-surface';
}

export default function ManufacturingReportsPage() {
  const [tab, setTab] = useState<Tab>('production');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const dateFilters = { from: from || undefined, to: to || undefined };

  const reports = useManufacturingReports(dateFilters);
  const qualityReport = useQualityReport(dateFilters);
  const maintenanceReport = useMaintenanceReport(dateFilters);
  const oeeTrend = useOeeTrend(dateFilters);

  const r = reports.data;
  const q = qualityReport.data;
  const m = maintenanceReport.data;
  const o = oeeTrend.data;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Manufacturing Reports"
        description="Production analytics, quality metrics, maintenance KPIs and OEE trends."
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

      <div className="flex gap-1 border-b">
        {TABS.map((t) => (
          <Button key={t.key} variant="ghost" size="sm"
            className={`rounded-b-none border-b-2 ${tab === t.key ? 'border-primary text-primary font-semibold' : 'border-transparent text-muted-foreground'}`}
            onClick={() => setTab(t.key)}>
            {t.label}
          </Button>
        ))}
      </div>

      {/* Production Tab */}
      {tab === 'production' && (
        <>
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
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">Production by Product</h2>
                  <ReportExportMenu title="Production by Product" filenamePrefix="production_by_product"
                    data={r.production_by_product} columns={[
                      { key: 'product_name', header: 'Product' },
                      { key: 'quantity_planned', header: 'Planned' },
                      { key: 'quantity_produced', header: 'Produced' },
                      { key: 'fulfillment', header: 'Fulfillment', accessor: (row) => row.quantity_planned > 0 ? `${((row.quantity_produced / row.quantity_planned) * 100).toFixed(1)}%` : '—' },
                    ]} />
                </div>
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
                          <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">No production data for this period.</TableCell>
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
                          <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No OEE data for this period.</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </section>
            </>
          )}
        </>
      )}

      {/* Quality Analytics Tab */}
      {tab === 'quality' && (
        <>
          {qualityReport.isLoading && <p className="text-sm text-muted-foreground">Loading quality report...</p>}
          {qualityReport.isError && <p className="text-sm text-destructive">Quality report could not be loaded.</p>}
          {q && (
            <>
              <section aria-label="NC by type and severity" className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">Non-Conformances by Type & Severity</h2>
                  <ReportExportMenu title="NC by Type & Severity" filenamePrefix="nc_by_type_severity"
                    data={q.non_conformances.by_type_severity} columns={[
                      { key: 'nc_type', header: 'Type' },
                      { key: 'severity', header: 'Severity' },
                      { key: 'count', header: 'Count' },
                    ]} />
                </div>
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader className="erp-table-header">
                      <TableRow>
                        <TableHead>Type</TableHead>
                        <TableHead>Severity</TableHead>
                        <TableHead className="text-right">Count</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {q.non_conformances.by_type_severity.map((row, i) => (
                        <TableRow key={i} className="erp-table-row">
                          <TableCell className="font-medium capitalize">{row.nc_type}</TableCell>
                          <TableCell>
                            <Badge variant={row.severity === 'critical' ? 'destructive-surface' : row.severity === 'major' ? 'warning-surface' : 'secondary'}>
                              {row.severity}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                        </TableRow>
                      ))}
                      {!q.non_conformances.by_type_severity.length && (
                        <TableRow>
                          <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">No non-conformance data.</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </section>

              <section aria-label="NC by state" className="space-y-2">
                <h2 className="text-sm font-semibold text-foreground">Non-Conformances by State</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {q.non_conformances.by_state.map((s) => (
                    <KpiCard key={s.state} label={s.state.replace(/_/g, ' ')} value={String(s.count)}
                      accent={s.state === 'closed' || s.state === 'resolved' ? 'success' : s.state === 'open' ? 'destructive' : 'warning'} />
                  ))}
                </div>
              </section>

              <section aria-label="CAPA stats" className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">CAPA Summary</h2>
                  <ReportExportMenu title="CAPA Summary" filenamePrefix="capa_summary"
                    data={q.capa} columns={[
                      { key: 'capa_type', header: 'Type' },
                      { key: 'state', header: 'State' },
                      { key: 'count', header: 'Count' },
                    ]} />
                </div>
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader className="erp-table-header">
                      <TableRow>
                        <TableHead>Type</TableHead>
                        <TableHead>State</TableHead>
                        <TableHead className="text-right">Count</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {q.capa.map((row, i) => (
                        <TableRow key={i} className="erp-table-row">
                          <TableCell className="font-medium capitalize">{row.capa_type}</TableCell>
                          <TableCell>
                            <Badge variant={row.state === 'closed' || row.state === 'verified' ? 'success-surface' : row.state === 'open' ? 'info-surface' : 'warning-surface'}>
                              {row.state.replace(/_/g, ' ')}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                        </TableRow>
                      ))}
                      {!q.capa.length && (
                        <TableRow>
                          <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">No CAPA data.</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </section>
            </>
          )}
        </>
      )}

      {/* Maintenance Tab */}
      {tab === 'maintenance' && (
        <>
          {maintenanceReport.isLoading && <p className="text-sm text-muted-foreground">Loading maintenance report...</p>}
          {maintenanceReport.isError && <p className="text-sm text-destructive">Maintenance report could not be loaded.</p>}
          {m && (
            <>
              <section aria-label="Overdue alert" className="flex items-center gap-2">
                {m.overdue_preventive > 0 && (
                  <Badge variant="destructive-surface" className="gap-1">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {m.overdue_preventive} overdue preventive schedule{m.overdue_preventive > 1 ? 's' : ''}
                  </Badge>
                )}
              </section>

              <section aria-label="Requests by type and state" className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">Maintenance Requests by Type & State</h2>
                  <ReportExportMenu title="Maintenance by Type & State" filenamePrefix="maintenance_by_type_state"
                    data={m.by_type_state} columns={[
                      { key: 'request_type', header: 'Type' },
                      { key: 'state', header: 'State' },
                      { key: 'count', header: 'Count' },
                    ]} />
                </div>
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader className="erp-table-header">
                      <TableRow>
                        <TableHead>Type</TableHead>
                        <TableHead>State</TableHead>
                        <TableHead className="text-right">Count</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {m.by_type_state.map((row, i) => (
                        <TableRow key={i} className="erp-table-row">
                          <TableCell className="font-medium capitalize">{row.request_type}</TableCell>
                          <TableCell>
                            <Badge variant={row.state === 'done' ? 'success-surface' : row.state === 'in_progress' ? 'warning-surface' : 'secondary'}>
                              {row.state.replace(/_/g, ' ')}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                        </TableRow>
                      ))}
                      {!m.by_type_state.length && (
                        <TableRow>
                          <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">No maintenance requests.</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </section>

              <section aria-label="MTTR by equipment" className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">Mean Time to Repair (MTTR) by Equipment</h2>
                  <ReportExportMenu title="MTTR by Equipment" filenamePrefix="mttr_by_equipment"
                    data={m.mttr} columns={[
                      { key: 'equipment_name', header: 'Equipment' },
                      { key: 'mttr_hours', header: 'Avg Hours' },
                      { key: 'completed_count', header: 'Completed' },
                    ]} />
                </div>
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader className="erp-table-header">
                      <TableRow>
                        <TableHead>Equipment</TableHead>
                        <TableHead className="text-right">Avg Hours</TableHead>
                        <TableHead className="text-right">Completed Requests</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {m.mttr.map((row, i) => (
                        <TableRow key={i} className="erp-table-row">
                          <TableCell className="font-medium">{row.equipment_name}</TableCell>
                          <TableCell className="text-right tabular-nums">{num(row.mttr_hours)}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.completed_count}</TableCell>
                        </TableRow>
                      ))}
                      {!m.mttr.length && (
                        <TableRow>
                          <TableCell colSpan={3} className="py-8 text-center text-sm text-muted-foreground">No MTTR data.</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </section>
            </>
          )}
        </>
      )}

      {/* OEE Trend Tab */}
      {tab === 'oee' && (
        <>
          {oeeTrend.isLoading && <p className="text-sm text-muted-foreground">Loading OEE trend...</p>}
          {oeeTrend.isError && <p className="text-sm text-destructive">OEE trend could not be loaded.</p>}
          {o && (
            <>
              <section aria-label="OEE trend" className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">Daily OEE Trend</h2>
                  <ReportExportMenu title="Daily OEE Trend" filenamePrefix="oee_trend"
                    data={o.trend} columns={[
                      { key: 'snapshot_date', header: 'Date', accessor: (row) => row.snapshot_date?.slice(0, 10) },
                      { key: 'equipment_name', header: 'Equipment' },
                      { key: 'availability', header: 'Availability', accessor: (row) => pct(row.availability) },
                      { key: 'performance', header: 'Performance', accessor: (row) => pct(row.performance) },
                      { key: 'quality_rate', header: 'Quality', accessor: (row) => pct(row.quality_rate) },
                      { key: 'oee', header: 'OEE', accessor: (row) => pct(row.oee) },
                    ]} />
                </div>
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader className="erp-table-header">
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Equipment</TableHead>
                        <TableHead className="text-right">Availability</TableHead>
                        <TableHead className="text-right">Performance</TableHead>
                        <TableHead className="text-right">Quality</TableHead>
                        <TableHead className="text-right">OEE</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {o.trend.map((row, i) => (
                        <TableRow key={i} className="erp-table-row">
                          <TableCell className="whitespace-nowrap text-xs">{row.snapshot_date?.slice(0, 10)}</TableCell>
                          <TableCell className="font-medium">{row.equipment_name}</TableCell>
                          <TableCell className="text-right tabular-nums">{pct(row.availability)}</TableCell>
                          <TableCell className="text-right tabular-nums">{pct(row.performance)}</TableCell>
                          <TableCell className="text-right tabular-nums">{pct(row.quality_rate)}</TableCell>
                          <TableCell className="text-right">
                            <Badge variant={oeeBadgeVariant(row.oee)}>{pct(row.oee)}</Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                      {!o.trend.length && (
                        <TableRow>
                          <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No OEE snapshots for this period.</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </section>

              <section aria-label="Average OEE by equipment" className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-foreground">Average OEE by Equipment</h2>
                  <ReportExportMenu title="Avg OEE by Equipment" filenamePrefix="avg_oee_by_equipment"
                    data={o.by_equipment} columns={[
                      { key: 'equipment_name', header: 'Equipment' },
                      { key: 'avg_availability', header: 'Avg Availability', accessor: (row) => pct(row.avg_availability) },
                      { key: 'avg_performance', header: 'Avg Performance', accessor: (row) => pct(row.avg_performance) },
                      { key: 'avg_quality', header: 'Avg Quality', accessor: (row) => pct(row.avg_quality) },
                      { key: 'avg_oee', header: 'Avg OEE', accessor: (row) => pct(row.avg_oee) },
                      { key: 'data_points', header: 'Data Points' },
                    ]} />
                </div>
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader className="erp-table-header">
                      <TableRow>
                        <TableHead>Equipment</TableHead>
                        <TableHead className="text-right">Avg Availability</TableHead>
                        <TableHead className="text-right">Avg Performance</TableHead>
                        <TableHead className="text-right">Avg Quality</TableHead>
                        <TableHead className="text-right">Avg OEE</TableHead>
                        <TableHead className="text-right">Data Points</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {o.by_equipment.map((row, i) => (
                        <TableRow key={i} className="erp-table-row">
                          <TableCell className="font-medium">{row.equipment_name}</TableCell>
                          <TableCell className="text-right tabular-nums">{pct(row.avg_availability)}</TableCell>
                          <TableCell className="text-right tabular-nums">{pct(row.avg_performance)}</TableCell>
                          <TableCell className="text-right tabular-nums">{pct(row.avg_quality)}</TableCell>
                          <TableCell className="text-right">
                            <Badge variant={oeeBadgeVariant(row.avg_oee)}>{pct(row.avg_oee)}</Badge>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{row.data_points}</TableCell>
                        </TableRow>
                      ))}
                      {!o.by_equipment.length && (
                        <TableRow>
                          <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">No equipment OEE data.</TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </section>
            </>
          )}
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
        <span className="capitalize">{label}</span>
      </div>
      <div className={`text-2xl font-semibold tabular-nums ${color}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
