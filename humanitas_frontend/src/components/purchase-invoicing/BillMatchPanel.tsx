import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { errorMessage } from '@/lib/errors';
import { money } from '@/lib/printFormat';
import { useBillMatch } from './usePurchaseBills';

/**
 * The 3-way match of a bill made from a purchase order (Purchasing <-> Invoicing bridge): each
 * line billed against ordered and received, the bill's price against the order's, and what posting
 * would flag.
 */
export function BillMatchPanel({ billId, state }: { billId: string; state: string; sourceModel: string | null }) {
  const q = useBillMatch(billId);
  const d = q.data;
  return (
    <div className="space-y-3 rounded-lg border p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">3-way match</h3>
        {d?.order && <Link to={`/purchasing/orders/${d.order.id}`} className="text-xs text-primary hover:underline">{d.order.name}</Link>}
      </div>
      {q.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      {q.error && <p className="text-destructive">{errorMessage(q.error)}</p>}
      {d && (
        <>
          {d.differences.length === 0
            ? <p className="flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-4 w-4" /> Matches the order and what was received</p>
            : (
              <div className="space-y-1 text-warning-foreground">
                <p className="flex items-center gap-1 font-medium"><AlertTriangle className="h-4 w-4" /> {state === 'draft' ? 'Posting will ask you to accept:' : 'Differences:'}</p>
                <ul className="ml-5 list-disc text-xs">{d.differences.map((x) => <li key={x}>{x}</li>)}</ul>
              </div>
            )}
          <table className="w-full text-xs">
            <thead><tr className="text-muted-foreground"><th className="text-left font-normal">Line</th><th className="text-right font-normal">Billed</th><th className="text-right font-normal">Received</th><th className="text-right font-normal">Price</th></tr></thead>
            <tbody>
              {d.lines.map((l, i) => (
                <tr key={`${l.name}-${i}`}>
                  <td className="truncate pr-2">{l.name}</td>
                  <td className="text-right tabular-nums">{l.billed}</td>
                  <td className="text-right tabular-nums">{l.ordered === null ? '—' : l.product_type === 'service' || d.control === 'ordered' ? `${l.ordered} ord.` : l.received}</td>
                  <td className={`text-right tabular-nums ${l.order_price !== null && Math.abs(l.order_price - l.bill_price) > 0.005 ? 'text-warning-foreground' : ''}`}
                    title={l.order_price !== null ? `Order price ${money(l.order_price)}` : undefined}>{money(l.bill_price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
