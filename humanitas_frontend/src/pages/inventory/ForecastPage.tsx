import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Loader2 } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import '@/components/inventory/registerInventoryEntities';
import { errorMessage } from '@/lib/errors';
import {
  TRANSFER_TYPE_LABELS, formatSignedQty, useInfiniteInventoryWarehouses, useProductForecast, type TransferType,
} from '@/hooks/useInventory';

const ALL = '__all__';
const qty = (v: number | null | undefined) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * Product forecast view (featureslist §2; Odoo Product -> Forecasted report):
 * on hand, incoming, outgoing, forecast KPIs, runs-out date, and running-balance timeline.
 */
export default function ForecastPage() {
  const { productId } = useParams();
  const [warehouseId, setWarehouseId] = useState<string>('');
  const warehousesQ = useInfiniteInventoryWarehouses({});
  const forecastQ = useProductForecast(productId, warehouseId || undefined);
  const f = forecastQ.data;
  const drawer = useRecordDrawer();

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to stock" title="Back to stock">
            <Link to="/inventory"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <PageHeader
            title={f ? `Forecast · ${f.product.name}` : 'Product forecast'}
            description={f?.product.sku ? `SKU: ${f.product.sku}` : 'On hand, incoming, outgoing, and projected stock balance'}
          />
        </div>
        <Select value={warehouseId || ALL} onValueChange={(v) => setWarehouseId(v === ALL ? '' : v)}>
          <SelectTrigger className="w-56" aria-label="Warehouse">
            <SelectValue placeholder="All warehouses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All warehouses</SelectItem>
            {warehousesQ.rows.map((w) => (
              <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <ActiveScopeBanner />

      {forecastQ.isLoading && (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}
      {forecastQ.isError && <div className="text-sm text-destructive">{errorMessage(forecastQ.error)}</div>}

      {f && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['On hand', f.on_hand, false],
              ['Incoming', f.incoming, false],
              ['Outgoing', f.outgoing, false],
              ['Forecast', f.forecast, f.forecast < 0],
            ].map(([label, value, negative]) => (
              <div key={String(label)} className="rounded-lg border bg-card p-3">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className={`mt-1 text-2xl font-semibold tabular-nums ${negative ? 'text-destructive' : ''}`}>
                  {qty(value as number)}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted-foreground">Reserved (assigned outgoing): <strong className="text-foreground tabular-nums">{qty(f.reserved)}</strong></span>
            {f.min_qty !== null && f.max_qty !== null && (
              <Badge variant="outline">Reordering rule: min {qty(f.min_qty)} / max {qty(f.max_qty)}</Badge>
            )}
            {f.runs_out_on ? (
              <div className="flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-1 text-xs font-medium text-destructive">
                <AlertTriangle className="h-3.5 w-3.5" /> Runs out on {f.runs_out_on}
              </div>
            ) : (
              <Badge variant="secondary">Stock stays non-negative</Badge>
            )}
          </div>

          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Document</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Partner</TableHead>
                  <TableHead>Warehouse</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Running balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {f.timeline.map((e) => (
                  <TableRow key={`${e.id}-${e.warehouse_id ?? 'all'}-${e.quantity}`} className="erp-table-row">
                    <TableCell className="text-xs tabular-nums">{e.date || '—'}</TableCell>
                    <TableCell className="font-medium">
                      <button
                        type="button"
                        className="text-primary hover:underline"
                        onClick={() => drawer.open({ type: 'transfer', mode: 'edit', id: e.transfer_id, title: `Transfer ${e.document_name}` })}
                      >
                        {e.document_name}
                      </button>
                    </TableCell>
                    <TableCell className="text-xs">{TRANSFER_TYPE_LABELS[e.transfer_type as TransferType] ?? e.transfer_type}</TableCell>
                    <TableCell>{e.partner_name ?? '—'}</TableCell>
                    <TableCell className="text-xs">{e.warehouse_name ?? '—'}</TableCell>
                    <TableCell className={`text-right tabular-nums ${e.quantity < 0 ? 'text-destructive' : 'text-success-foreground'}`}>
                      {formatSignedQty(e.quantity)}
                    </TableCell>
                    <TableCell className={`text-right font-semibold tabular-nums ${e.balance < 0 ? 'text-destructive' : ''}`}>
                      {qty(e.balance)}
                    </TableCell>
                  </TableRow>
                ))}
                {!f.timeline.length && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                      No open incoming or outgoing moves for this product.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
