import { Loader2, PackageCheck, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { errorMessage } from '@/lib/errors';
import { useCreateReceipt, useOrderReceipts, usePurchaseOrder } from '@/hooks/usePurchasing';

const STATE: Record<string, string> = { draft: 'Draft', waiting: 'Waiting', ready: 'Ready', in_progress: 'In progress', done: 'Done', cancelled: 'Cancelled' };
const qty = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * An order's receipts (Purchasing <-> Inventory bridge): each receipt and backorder with its status
 * (open it to check the goods in, with lots and serials), and what is received and still expected
 * on every line. Create receipt when nothing is on its way.
 */
export function PurchaseReceiptsPanel({ orderId, state }: { orderId: string; state: string }) {
  const { hasPermission } = useAuth();
  const q = useOrderReceipts(orderId);
  const order = usePurchaseOrder(orderId);
  const create = useCreateReceipt();
  const drawer = useRecordDrawer();
  const names = new Map((order.data?.lines ?? []).map((l) => [l.id, l.product_name ?? l.name]));

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><PackageCheck className="h-4 w-4" /> Receipts</h2>
      {q.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      {q.isError && <p className="text-xs text-destructive">{errorMessage(q.error)}</p>}
      {q.data && (
        <>
          {q.data.receipts.length === 0 && <p className="text-xs text-muted-foreground">{state === 'cancel' ? 'No receipts.' : 'No receipt yet.'}</p>}
          <ul className="space-y-1">
            {q.data.receipts.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                <button type="button" className="font-medium text-primary hover:underline" onClick={() => drawer.open({ type: 'transfer', mode: 'edit', id: r.id, title: `Receipt ${r.name}` })}>{r.name}</button>
                <span className="flex items-center gap-1">
                  {r.is_backorder && <Badge variant="outline" className="text-xs">Backorder</Badge>}
                  <Badge variant="outline" className={r.state === 'done' ? 'text-emerald-700' : r.state === 'cancelled' ? 'text-muted-foreground' : 'text-warning-foreground'}>{STATE[r.state] ?? r.state}</Badge>
                </span>
              </li>
            ))}
          </ul>
          {q.data.lines.length > 0 && (
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr><th className="text-left font-normal">Product</th><th className="text-right font-normal">Received</th><th className="text-right font-normal">Expected</th></tr>
              </thead>
              <tbody>
                {q.data.lines.map((l) => (
                  <tr key={l.line_id}>
                    <td className="truncate pr-2">{names.get(l.line_id) ?? ''}</td>
                    <td className="text-right tabular-nums">{qty(l.qty_received)}</td>
                    <td className={`text-right tabular-nums ${l.to_receive > 0 ? 'text-warning-foreground' : 'text-emerald-700'}`}>{l.to_receive > 0 ? qty(l.to_receive) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {q.data.can_create && hasPermission('create_transfers') && (
            <Button size="sm" variant="outline" disabled={create.isPending}
              onClick={() => create.mutateAsync({ orderId }).then(() => toast.success('Receipt created')).catch((e) => toast.error(errorMessage(e)))}>
              {create.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Plus className="mr-1 h-3 w-3" />} Create receipt
            </Button>
          )}
        </>
      )}
    </div>
  );
}
