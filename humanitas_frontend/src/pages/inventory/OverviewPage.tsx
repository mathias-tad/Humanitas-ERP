import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, ClipboardCheck, Hourglass, PackageX, RotateCcw, ShieldAlert, ShoppingCart, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { TRANSFER_TYPE_LABELS, useInfiniteInventoryWarehouses, type TransferType } from '@/hooks/useInventory';
import { activityMax, dayLabel, useInventoryOverview } from '@/hooks/useInventoryOverview';
import '@/components/inventory/registerInventoryEntities';

const ALL = '__all__';
const money = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const ICONS: Record<TransferType, typeof ArrowDownToLine> = {
  receipt: ArrowDownToLine, delivery: ArrowUpFromLine, internal: ArrowLeftRight, return_in: RotateCcw, return_out: RotateCcw,
};
const COLORS = { in: 'bg-emerald-500', out: 'bg-sky-500', internal: 'bg-amber-500' } as const;

/**
 * Inventory overview (featureslist §2; Odoo Inventory -> Overview, and more): what each operation
 * has to process and what is late, and the warehouse at a glance. Every figure opens its page.
 */
export default function OverviewPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const drawer = useRecordDrawer();
  const [warehouseId, setWarehouseId] = useState<string | undefined>(undefined);
  const warehouses = useInfiniteInventoryWarehouses({});
  const overview = useInventoryOverview(warehouseId);
  const o = overview.data;
  const canMoney = hasPermission('view_stock_valuation');

  return (
    <div className="space-y-5 p-6">
      <PageHeader
        title="Inventory Overview"
        description="What needs doing today, and the warehouse at a glance."
        actions={(
          <Select value={warehouseId ?? ALL} onValueChange={(v) => setWarehouseId(v === ALL ? undefined : v)}>
            <SelectTrigger className="w-48" aria-label="Warehouse"><SelectValue placeholder="All warehouses" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All warehouses</SelectItem>
              {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      />
      <ActiveScopeBanner />
      {overview.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {overview.isError && <p className="text-sm text-destructive">The overview could not be loaded.</p>}
      {o && (
        <>
          <section aria-label="Operations" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {o.operations.map((op) => {
              const Icon = ICONS[op.transfer_type];
              return (
                <button key={op.transfer_type} type="button" onClick={() => navigate(`/inventory/transfers?type=${op.transfer_type}`)}
                  className="rounded-lg border p-3 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <div className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4 text-muted-foreground" /> {TRANSFER_TYPE_LABELS[op.transfer_type]}</div>
                  <div className="mt-2 text-2xl font-semibold tabular-nums">{op.to_process}</div>
                  <div className="text-xs text-muted-foreground">to process</div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {op.late > 0 && <Badge variant="destructive">{op.late} late</Badge>}
                    {op.waiting > 0 && <Badge variant="outline">{op.waiting} waiting</Badge>}
                    {op.in_progress > 0 && <Badge variant="secondary">{op.in_progress} in progress</Badge>}
                    {op.done_today > 0 && <Badge variant="outline">{op.done_today} done today</Badge>}
                  </div>
                </button>
              );
            })}
          </section>

          <section aria-label="At a glance" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile to="/inventory" label="In stock" value={`${o.stock.products} products`} sub={canMoney && o.stock.value !== undefined ? `Value ${money.format(o.stock.value)}` : `${qty(o.stock.quantity)} units`}
              warn={o.stock.negative ? `${o.stock.negative} below zero` : undefined} icon={PackageX} />
            {o.alerts && hasPermission('view_reorder_rules') && (
              <Tile to="/inventory/replenishment" label="To order" value={String(o.reorder.below_min)} sub="rules below their minimum" icon={ShoppingCart} warn={o.reorder.below_min ? 'Order now' : undefined} />
            )}
            {o.alerts && hasPermission('view_inventory_lots') && (
              <Tile to="/inventory/batches" label="Expiring lots" value={String(o.lots.expiring)} sub={`${o.lots.expired} expired still in stock`} icon={Hourglass}
                warn={o.lots.expired ? `${o.lots.expired} expired` : undefined} />
            )}
            {hasPermission('view_inventory_lots') && (o.lots.quarantined > 0 || o.lots.recalled > 0) && (
              <Tile to="/inventory/batches" label="On hold" value={String(o.lots.quarantined + o.lots.recalled)} sub={`${o.lots.quarantined} quarantined · ${o.lots.recalled} recalled`} icon={ShieldAlert} />
            )}
            {hasPermission('view_stocktakes') && (
              <Tile to="/inventory/stocktakes" label="Stocktakes" value={String(o.stocktakes.counting + o.stocktakes.review)} sub={`${o.stocktakes.counting} counting · ${o.stocktakes.review} to approve`} icon={ClipboardCheck} />
            )}
            {hasPermission('view_scrap') && (
              <Tile to="/inventory/scrap" label="Scrap, 30 days" value={String(o.scrap.count)} sub={canMoney && o.scrap.value !== undefined ? `Value ${money.format(o.scrap.value)}` : 'scraps'} icon={Trash2} />
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-3">
            <section aria-label="Moves of the last 14 days" className="rounded-lg border p-3 lg:col-span-2">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-medium">Moves, last 14 days</h2>
                <div className="flex gap-3 text-xs text-muted-foreground">
                  {(['in', 'out', 'internal'] as const).map((k) => (
                    <span key={k} className="flex items-center gap-1"><span className={`inline-block h-2 w-2 rounded-sm ${COLORS[k]}`} />{k === 'in' ? 'In' : k === 'out' ? 'Out' : 'Between locations'}</span>
                  ))}
                </div>
              </div>
              <Activity days={o.activity} />
            </section>
            <section aria-label="Late transfers" className="rounded-lg border p-3">
              <h2 className="mb-2 flex items-center gap-1 text-sm font-medium"><AlertTriangle className="h-4 w-4 text-destructive" /> Late</h2>
              {o.late.length ? (
                <ul className="space-y-1.5 text-sm">
                  {o.late.map((t) => (
                    <li key={t.id}>
                      <button type="button" className="w-full text-left hover:underline" onClick={() => drawer.open({ type: 'transfer', mode: 'edit', id: t.id, title: `Transfer ${t.name}` })}>
                        <span className="font-medium">{t.name}</span>
                        <span className="text-xs text-muted-foreground"> · {TRANSFER_TYPE_LABELS[t.transfer_type]}{t.partner_name ? ` · ${t.partner_name}` : ''} · due {t.scheduled_date.slice(0, 10)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-xs text-muted-foreground">Nothing is late.</p>}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Tile({ to, label, value, sub, warn, icon: Icon }: { to: string; label: string; value: string; sub: string; warn?: string; icon: typeof Trash2 }) {
  return (
    <Link to={to} className="rounded-lg border p-3 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-4 w-4" /> {label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground">{sub}</div>
      {warn && <div className="mt-1 text-xs font-medium text-destructive">{warn}</div>}
    </Link>
  );
}

/** Stacked bars per day: in, out and between locations. */
function Activity({ days }: { days: { day: string; in: number; out: number; internal: number }[] }) {
  const max = activityMax(days);
  return (
    <div className="flex h-40 items-end gap-1" role="img" aria-label={`Moves per day: ${days.map((d) => `${d.day} ${d.in + d.out + d.internal}`).join(', ')}`}>
      {days.map((d) => {
        const total = d.in + d.out + d.internal;
        return (
          <div key={d.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${dayLabel(d.day)}: ${d.in} in, ${d.out} out, ${d.internal} between locations`}>
            <div className="flex w-full flex-col-reverse overflow-hidden rounded-sm" style={{ height: `${(total / max) * 100}%` }}>
              {(['in', 'out', 'internal'] as const).map((k) => d[k] > 0 && (
                <div key={k} className={COLORS[k]} style={{ height: `${(d[k] / Math.max(total, 1)) * 100}%` }} />
              ))}
            </div>
            <span className="text-[10px] text-muted-foreground">{dayLabel(d.day).split(' ')[1]}</span>
          </div>
        );
      })}
    </div>
  );
}
