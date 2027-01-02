import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DateInput } from '@/components/ui/date-input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MetricTrendChart } from '@/components/reports/MetricTrendChart';
import { ComparisonBarChart } from '@/components/reports/ComparisonBarChart';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { downloadPurchaseReportCsv, money, usePurchasingDashboard } from '@/hooks/usePurchasing';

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

export default function PurchasingReportsPage() {
  const { hasPermission } = useAuth();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const range = { from: from || undefined, to: to || undefined };

  const dashboard = usePurchasingDashboard(range);
  const exportCsv = () => downloadPurchaseReportCsv(range).catch((e) => toast.error(errorMessage(e)));

  const d = dashboard.data;
  const s = d?.orders;

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Purchasing Reports"
        description="Spend analytics, vendor breakdown, agreement and return summaries."
        actions={hasPermission('export_purchase_reports') ? (
          <Button variant="outline" onClick={exportCsv}><Download className="mr-1.5 h-4 w-4" /> Export CSV</Button>
        ) : undefined}
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">From</span>
          <DateInput aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground">To</span>
          <DateInput aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {dashboard.isLoading ? (
        <div className="grid gap-3 sm:grid-cols-4"><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
      ) : s && (
        <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <KpiTile label="Total Orders" value={String(s.total_orders)} />
          <KpiTile label="Total Value" value={money(s.total_value)} />
          <KpiTile label="Avg Order" value={money(s.avg_order_value)} />
          <KpiTile label="Returns" value={String(s.total_returns)} tone={s.total_returns > 0 ? 'negative' : 'neutral'} />
          <KpiTile label="Return Rate" value={`${s.return_rate}%`} tone={s.return_rate > 5 ? 'negative' : 'neutral'} />
          <KpiTile label="Pending" value={String(s.pending_orders)} />
          <KpiTile label="Overdue" value={String(s.overdue_orders)} tone={s.overdue_orders > 0 ? 'negative' : 'neutral'} />
        </div>
      )}

      {d?.monthly_spend && d.monthly_spend.length > 0 && (
        <MetricTrendChart
          title="Monthly Spend"
          subtitle={from || to ? `${from || 'start'} to ${to || 'now'}` : 'All time'}
          data={d.monthly_spend.map((r) => ({ date: r.period, value: Number(r.total) }))}
          dataLabel="Spend"
        />
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {d?.top_vendors && d.top_vendors.length > 0 && (
          <ComparisonBarChart
            title="Top Vendors by Spend"
            data={d.top_vendors.map((v) => ({ category: v.vendor_name, primaryValue: Number(v.total) }))}
            primaryLabel="Spend"
          />
        )}

        {d?.top_products && d.top_products.length > 0 && (
          <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
            <h3 className="text-base font-semibold">Top Products Purchased</h3>
            <div className="mt-3 rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.top_products.map((p) => (
                    <TableRow key={p.id} className="erp-table-row">
                      <TableCell className="font-medium">{p.name}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{p.sku ?? '—'}</TableCell>
                      <TableCell className="text-right tabular-nums">{Number(p.total_qty).toLocaleString()}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(p.total_value)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </div>

      {d && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-lg border p-4 space-y-2">
            <h3 className="text-sm font-semibold">Requisitions</h3>
            {Object.entries(d.requisitions).map(([k, v]) => (
              <div key={k} className="flex justify-between text-sm">
                <span className="text-muted-foreground capitalize">{k.replace(/_/g, ' ')}</span>
                <span className="tabular-nums font-medium">{v}</span>
              </div>
            ))}
          </div>
          <div className="rounded-lg border p-4 space-y-2">
            <h3 className="text-sm font-semibold">Agreements</h3>
            {Object.entries(d.agreements).map(([k, v]) => (
              <div key={k} className="flex justify-between text-sm">
                <span className="text-muted-foreground capitalize">{k.replace(/_/g, ' ')}</span>
                <span className="tabular-nums font-medium">{v}</span>
              </div>
            ))}
          </div>
          <div className="rounded-lg border p-4 space-y-2">
            <h3 className="text-sm font-semibold">Returns</h3>
            {Object.entries(d.returns).map(([k, v]) => (
              <div key={k} className="flex justify-between text-sm">
                <span className="text-muted-foreground capitalize">{k.replace(/_/g, ' ')}</span>
                <span className="tabular-nums font-medium">{v}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
