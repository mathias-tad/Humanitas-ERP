import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Factory } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  useManufacturingOverview,
  MO_STATE_LABELS,
  type MOState,
} from '@/hooks/useManufacturing';

const STATE_BADGE_VARIANT: Record<MOState, 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface'> = {
  draft: 'secondary',
  confirmed: 'info-surface',
  progress: 'warning-surface',
  done: 'success-surface',
  cancelled: 'destructive-surface',
};

const qty = (v: string | number | undefined) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });
const pct = (v: number | null | undefined) => v != null ? `${v.toFixed(1)}%` : '—';

export default function ManufacturingOverviewPage() {
  const overview = useManufacturingOverview();
  const data = overview.data;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Manufacturing"
        description="Production at a glance."
        breadcrumbs={[{ label: 'Manufacturing' }]}
      />
      <ActiveScopeBanner />

      {overview.isLoading && <p className="text-sm text-muted-foreground">Loading...</p>}
      {overview.isError && <p className="text-sm text-destructive">Could not load the overview.</p>}

      {data && (
        <>
          <section aria-label="KPIs" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <KpiCard label="In Progress" value={data.kpis.orders_in_progress} />
            <KpiCard label="Planned" value={data.kpis.orders_planned} />
            <KpiCard label="Completed (30d)" value={data.kpis.orders_done_30d} />
            <KpiCard
              label="Late Orders"
              value={data.kpis.late_orders}
              warn={data.kpis.late_orders > 0}
            />
            <KpiCard label="Avg OEE" value={pct(data.kpis.oee_avg)} />
            <KpiCard label="Scrap Rate" value={pct(data.kpis.scrap_rate)} />
          </section>

          <section aria-label="Recent orders" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent Manufacturing Orders</h2>
              <Button variant="ghost" size="sm" asChild>
                <Link to="/manufacturing/orders">View all orders <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link>
              </Button>
            </div>
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Quantity</TableHead>
                    <TableHead>State</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(data.recent_orders ?? []).map((mo) => (
                    <TableRow key={mo.id} className="erp-table-row cursor-pointer" tabIndex={0}>
                      <TableCell>
                        <Link to={`/manufacturing/orders/${mo.id}`} className="font-medium hover:underline">{mo.name}</Link>
                      </TableCell>
                      <TableCell>
                        <div>{mo.product_name}</div>
                        {mo.product_sku && <div className="text-xs text-muted-foreground">{mo.product_sku}</div>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{qty(mo.quantity)} {mo.uom_name}</TableCell>
                      <TableCell><Badge variant={STATE_BADGE_VARIANT[mo.state]}>{MO_STATE_LABELS[mo.state]}</Badge></TableCell>
                    </TableRow>
                  ))}
                  {!(data.recent_orders ?? []).length && (
                    <TableRow>
                      <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                        <Factory className="mx-auto mb-2 h-8 w-8 opacity-40" />
                        No manufacturing orders yet.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </section>

          <section aria-label="Quick links" className="flex flex-wrap gap-3">
            <Button variant="outline" asChild>
              <Link to="/manufacturing/orders">All Orders</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/manufacturing/work-orders">Open Shop Floor</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/manufacturing/boms">Bills of Materials</Link>
            </Button>
          </section>
        </>
      )}
    </div>
  );
}

function KpiCard({ label, value, warn }: { label: string; value: string | number; warn?: boolean }) {
  return (
    <div className={`rounded-lg border p-4 ${warn ? 'border-destructive/40 bg-destructive/5' : ''}`}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {warn && <AlertTriangle className="h-3 w-3 text-destructive" />}
        {label}
      </div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${warn ? 'text-destructive' : ''}`}>{value}</div>
    </div>
  );
}
