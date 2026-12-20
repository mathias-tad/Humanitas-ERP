import { Loader2, Plus, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { errorMessage } from '@/lib/errors';
import { useCreateDelivery, useOrderDeliveries, useOrder } from '@/hooks/useSales';

const STATE: Record<string, string> = { draft: 'Draft', waiting: 'Waiting', ready: 'Ready', in_progress: 'In progress', done: 'Done', cancelled: 'Cancelled' };
const qty = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * An order's deliveries (Sales <-> Inventory bridge): each delivery and backorder with its status
 * (open it in Inventory to pick and ship), what is delivered and still to deliver on every line,
 * how much of it is reserved for this order (confirming reserves it) and what is still free in the
 * warehouse. Create delivery when nothing is on its way.
 */
export function SaleDeliveriesPanel({ orderId, state }: { orderId: string; state: string }) {
  const { hasPermission } = useAuth();
  const q = useOrderDeliveries(orderId);
  const order = useOrder(orderId);
  const create = useCreateDelivery();
  const drawer = useRecordDrawer();
  const names = new Map((order.data?.lines ?? []).map((l) => [l.id, l.product_name ?? l.name]));

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Truck className="h-4 w-4" /> Delivery</h2>
        {q.data?.warehouse?.name && <span className="text-xs text-muted-foreground">{q.data.warehouse.name}</span>}
      </div>
      {q.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      {q.isError && <p className="text-xs text-destructive">{errorMessage(q.error)}</p>}
      {q.data && (
        <>
          {q.data.deliveries.length === 0 && <p className="text-xs text-muted-foreground">{state === 'cancel' ? 'No deliveries.' : 'No delivery yet.'}</p>}
          <ul className="space-y-1">
            {q.data.deliveries.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 text-sm">
                {/* Opens the transfer form Inventory registered (featureslist §29), without leaving the order. */}
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => drawer.open({ type: 'transfer', mode: 'edit', id: d.id, title: `Delivery ${d.name}` })}>{d.name}</button>
                <span className="flex items-center gap-1">
                  {d.is_backorder && <Badge variant="outline" className="text-xs">Backorder</Badge>}
                  <Badge variant="outline" className={d.state === 'done' ? 'text-emerald-700' : d.state === 'cancelled' ? 'text-muted-foreground' : 'text-warning-foreground'}>{STATE[d.state] ?? d.state}</Badge>
                </span>
              </li>
            ))}
          </ul>
          {q.data.lines.length > 0 && (
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr>
                  <th className="text-left font-normal">Product</th><th className="text-right font-normal">Delivered</th><th className="text-right font-normal">To deliver</th>
                  <th className="text-right font-normal">Reserved</th><th className="text-right font-normal">Free</th>
                </tr>
              </thead>
              <tbody>
                {q.data.lines.map((l) => (
                  <tr key={l.line_id}>
                    <td className="truncate pr-2">{names.get(l.line_id) ?? ''}</td>
                    <td className="text-right tabular-nums">{qty(l.qty_delivered)}</td>
                    <td className="text-right tabular-nums">{qty(l.to_deliver)}</td>
                    <td className={`text-right tabular-nums ${l.to_deliver > 0 && (l.reserved ?? 0) < l.to_deliver ? 'text-warning-foreground' : 'text-emerald-700'}`}
                      title={l.to_deliver > 0 && (l.reserved ?? 0) < l.to_deliver ? 'Not all of it is reserved yet; Check availability on the delivery when stock arrives' : undefined}>
                      {l.to_deliver > 0 ? qty(Math.min(l.reserved ?? 0, l.to_deliver)) : '—'}
                    </td>
                    <td className="text-right tabular-nums" title={`On hand ${qty(l.on_hand)}`}>{qty(l.free ?? l.on_hand)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {q.data.can_create && hasPermission('create_transfers') && (
            <Button size="sm" variant="outline" disabled={create.isPending}
              onClick={() => create.mutateAsync({ orderId }).then(() => toast.success('Delivery created')).catch((e) => toast.error(errorMessage(e)))}>
              {create.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Plus className="mr-1 h-3 w-3" />} Create delivery
            </Button>
          )}
        </>
      )}
    </div>
  );
}
