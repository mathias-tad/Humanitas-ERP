import { Link, useNavigate } from 'react-router-dom';
import { FileText, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { money } from '@/hooks/useSales';
import { PAYMENT_STATE_LABELS, invoiceTitle, paymentTone, useCreateOrderInvoice, useOrderInvoicing } from '@/hooks/useInvoicing';
import { InvoiceStateBadge } from '@/pages/invoicing/InvoicesPage';

const qty = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * A sales order's invoices (Sales builds on Invoicing): its invoice status, what is invoiced, paid
 * and still due, each invoice and credit note, what every line can still be invoiced under the
 * order's policy (ordered or delivered), and Create invoice, which drafts it for review.
 */
export function OrderInvoicesPanel({ orderId, state }: { orderId: string; state: string }) {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const q = useOrderInvoicing(orderId, state === 'sale' || state === 'done' || state === 'cancel');
  const create = useCreateOrderInvoice();
  const d = q.data;

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><FileText className="h-4 w-4" /> Invoices</h2>
        {d && <Badge variant="outline" className={d.invoice_status === 'invoiced' ? 'text-emerald-700' : d.invoice_status === 'to_invoice' ? 'text-warning-foreground' : ''}>{d.invoice_status_label}</Badge>}
      </div>
      {q.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      {q.isError && <p className="text-xs text-destructive">{errorMessage(q.error)}</p>}
      {d && (
        <>
          <p className="text-xs text-muted-foreground">Bills {d.invoice_policy === 'delivery' ? 'delivered quantities' : 'ordered quantities'}</p>
          {d.invoices.length > 0 && (
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div><p className="text-muted-foreground">Invoiced</p><p className="font-medium tabular-nums">{money(d.amount_invoiced)}</p></div>
              <div><p className="text-muted-foreground">Paid</p><p className="font-medium tabular-nums">{money(d.amount_paid)}</p></div>
              <div><p className="text-muted-foreground">Due</p><p className="font-medium tabular-nums">{money(d.amount_due)}</p></div>
            </div>
          )}
          {d.invoices.length === 0 && <p className="text-xs text-muted-foreground">No invoice yet.</p>}
          <ul className="space-y-1">
            {d.invoices.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-2 text-sm">
                <Link className="font-medium text-primary hover:underline" to={`/invoicing/invoices/${i.id}`}>{invoiceTitle(i)}</Link>
                <span className="flex items-center gap-1">
                  <InvoiceStateBadge state={i.state} />
                  {i.state === 'posted' && <Badge variant="outline" className={paymentTone(i.payment_state)}>{PAYMENT_STATE_LABELS[i.payment_state]}</Badge>}
                </span>
              </li>
            ))}
          </ul>
          {d.lines.some((l) => l.to_invoice !== 0 || l.qty_invoiced > 0) && (
            <table className="w-full text-xs">
              <thead className="text-muted-foreground">
                <tr><th className="text-left font-normal">Product</th><th className="text-right font-normal">Invoiced</th><th className="text-right font-normal">To invoice</th></tr>
              </thead>
              <tbody>
                {d.lines.map((l) => (
                  <tr key={l.line_id}>
                    <td className="truncate pr-2">{l.name}</td>
                    <td className="text-right tabular-nums">{qty(l.qty_invoiced)}</td>
                    <td className={`text-right tabular-nums ${l.to_invoice < 0 ? 'text-destructive' : ''}`} title={l.to_invoice < 0 ? 'More invoiced than delivered: issue a credit note' : undefined}>{qty(l.to_invoice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {d.invoice_status === 'to_invoice' && hasPermission('create_invoices') && (
            <Button size="sm" disabled={create.isPending}
              onClick={() => create.mutateAsync({ orderId }).then((inv) => { toast.success('Draft invoice created; check it and post it'); navigate(`/invoicing/invoices/${inv.id}`); })
                .catch((e) => toast.error(errorMessage(e)))}>
              {create.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Plus className="mr-1 h-3 w-3" />} Create invoice
            </Button>
          )}
        </>
      )}
    </div>
  );
}
