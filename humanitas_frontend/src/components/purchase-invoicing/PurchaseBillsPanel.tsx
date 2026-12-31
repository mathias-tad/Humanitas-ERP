import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FilePlus2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { money } from '@/lib/printFormat';
import { BILL_PAYMENT_LABELS, BILL_STATE_LABELS, billTitle } from '@/hooks/useVendorBills';
import { useCreateOrderBill, useOrderBills } from './usePurchaseBills';

const STATUS_TONE: Record<string, string> = { nothing: 'text-muted-foreground', to_bill: 'text-warning-foreground', billed: 'text-emerald-700' };

/**
 * Bills panel on a confirmed purchase order (Purchasing <-> Invoicing bridge): billing status, what
 * is billed and still to pay, each line ordered / received / billed, the bills, and Create bill.
 */
export function PurchaseBillsPanel({ orderId }: { orderId: string; state: string }) {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const q = useOrderBills(orderId);
  const create = useCreateOrderBill();
  const [showLines, setShowLines] = useState(false);
  const d = q.data;

  const createBill = async () => {
    try {
      const bill = await create.mutateAsync({ orderId });
      toast.success('Draft bill created');
      navigate(`/invoicing/bills/${bill.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-3 rounded-lg border p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">Bills</h3>
        {d && <Badge variant="outline" className={STATUS_TONE[d.billing_status]}>{d.billing_label}</Badge>}
      </div>
      {q.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      {q.error && <p className="text-destructive">{errorMessage(q.error)}</p>}
      {d && (
        <>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div><p className="text-muted-foreground">Billed</p><p className="font-medium tabular-nums">{money(d.amount_billed)}</p></div>
            <div><p className="text-muted-foreground">Still to pay</p><p className="font-medium tabular-nums">{money(d.amount_to_pay)}</p></div>
          </div>
          {d.bills.length > 0 && (
            <ul className="space-y-1.5">
              {d.bills.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2">
                  <Link to={`/invoicing/bills/${b.id}`} className="font-medium text-primary hover:underline">{billTitle(b)}</Link>
                  <span className="text-xs text-muted-foreground">
                    {b.state === 'posted' ? BILL_PAYMENT_LABELS[b.payment_state] : BILL_STATE_LABELS[b.state]} · {money(b.amount_total)}
                    {b.match_state === 'exception' ? ' · differences' : ''}
                  </span>
                  {b.state !== 'draft' && b.state !== 'cancel' && (b.withholding_id ? (
                    <Link to={`/invoicing/withholding-certificates/${b.withholding_id}`} className="text-xs text-primary hover:underline"
                      title="The withholding certificate of this bill">
                      {b.withholding_number ?? 'Withholding'} · {b.withholding_eims_status === 'registered' ? 'at MoR' : b.withholding_state === 'draft' ? 'draft' : 'not sent'}
                    </Link>
                  ) : hasPermission('create_withholding_certificates') && (
                    <Link to={`/invoicing/withholding-certificates/new?bill_id=${b.id}`} className="text-xs text-primary hover:underline"
                      title="Withhold income tax on this bill and register the withholding receipt with MoR">
                      Withhold
                    </Link>
                  ))}
                </li>
              ))}
            </ul>
          )}
          <button type="button" className="text-xs text-primary hover:underline" onClick={() => setShowLines((v) => !v)}>
            {showLines ? 'Hide' : 'Show'} ordered, received and billed per line
          </button>
          {showLines && (
            <table className="w-full text-xs">
              <thead><tr className="text-muted-foreground"><th className="text-left font-normal">Product</th><th className="text-right font-normal">Ord.</th><th className="text-right font-normal">Rec.</th><th className="text-right font-normal">Billed</th></tr></thead>
              <tbody>
                {d.lines.map((l) => (
                  <tr key={l.line_id}>
                    <td className="truncate pr-2">{l.name}</td>
                    <td className="text-right tabular-nums">{l.quantity}</td>
                    <td className="text-right tabular-nums">{l.product_type === 'service' ? '—' : l.qty_received}</td>
                    <td className={`text-right tabular-nums ${l.qty_billed > (l.product_type === 'service' || d.control === 'ordered' ? l.quantity : l.qty_received) ? 'text-destructive' : ''}`}>{l.qty_billed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {hasPermission('create_vendor_bills') && d.billing_status === 'to_bill' && !d.has_draft && (
            <Button size="sm" variant="outline" onClick={() => void createBill()} disabled={create.isPending}>
              {create.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FilePlus2 className="mr-1 h-4 w-4" />} Create bill
            </Button>
          )}
          {d.control === 'received' && d.billing_status === 'nothing' && d.lines.some((l) => l.qty_billed < l.quantity) && (
            <p className="text-xs text-muted-foreground">Goods are billed once they are received.</p>
          )}
        </>
      )}
    </div>
  );
}
