import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Download, Loader2, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { formatEtb } from '@/hooks/useAccounting';
import { downloadBankFile, sumAmounts, useBatch, useCancelBatch } from '@/hooks/useVendorPayments';
import { errorMessage } from '@/lib/errors';
import { BATCH_TONE } from './PaymentBatchesPage';

const money = (v: number | string | null | undefined) => formatEtb(v ?? 0, false);

/**
 * A payment batch (/invoicing/payment-batches/:id): the bills it paid with each vendor's bank and
 * account, printable as a payment list and downloadable as a bank file. Cancelling it cancels
 * every payment in it, so the bills are open again.
 */
export default function PaymentBatchPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const q = useBatch(id);
  const cancel = useCancelBatch();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const b = q.data;

  if (q.isLoading) return <div className="flex justify-center p-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (q.isError || !b) return <p className="p-6 text-sm text-destructive">{errorMessage(q.error) || 'That payment batch was not found'}</p>;
  const live = b.payments.filter((p) => p.state !== 'cancel');
  const canCancel = hasPermission('cancel_bill_payments') && live.length > 0;

  const doCancel = async () => {
    try {
      await cancel.mutateAsync({ id: b.id, reason: reason.trim() || undefined });
      toast.success(`${b.name} cancelled: the bills are open again`);
      setCancelling(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-4 p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/invoicing/payment-batches"><ArrowLeft className="mr-1 h-4 w-4" /> Payment batches</Link>
        </Button>
        <div className="flex flex-wrap gap-2">
          {hasPermission('export_vendor_bills') && (
            <Button variant="outline" size="sm" onClick={() => downloadBankFile(b).catch((e) => toast.error(errorMessage(e)))}>
              <Download className="mr-1 h-4 w-4" /> Bank file (CSV)
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" /> Print</Button>
          {canCancel && (
            <Button variant="outline" size="sm" className="text-destructive" onClick={() => setCancelling(true)}>
              <Ban className="mr-1 h-4 w-4" /> Cancel batch
            </Button>
          )}
        </div>
      </div>

      <div className="print-document space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">{b.name}</h1>
            <p className="text-sm text-muted-foreground">Payment batch · {b.payment_date} · {b.payment_mode}{b.reference ? ` · ${b.reference}` : ''}</p>
            {b.memo && <p className="text-sm">{b.memo}</p>}
          </div>
          <Badge variant="outline" className={BATCH_TONE[b.state]}>{b.state_label}</Badge>
        </div>
        {b.cancel_reason && <p className="text-sm text-muted-foreground">Cancelled: {b.cancel_reason}</p>}

        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          <Info label="Total of the batch" value={formatEtb(b.amount_total)} />
          <Info label="Paid (not cancelled)" value={formatEtb(b.amount_paid)} />
          <Info label="Bills" value={String(b.bill_count)} />
          <Info label="Vendors" value={String(b.vendors)} />
        </div>

        <Card className="gap-0 py-0">
          <CardContent className="p-0">
            <Table persistKey="payment-batch-lines">
              <TableHeader>
                <TableRow>
                  <TableHead>Payment</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Bank</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Bill</TableHead>
                  <TableHead defaultHidden>Vendor invoice</TableHead>
                  <TableHead defaultHidden>Vendor TIN</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right" defaultHidden>Bill still due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {b.payments.map((p) => (
                  <TableRow key={p.id} className={p.state === 'cancel' ? 'text-muted-foreground line-through' : ''}>
                    <TableCell className="tabular-nums">{p.name}</TableCell>
                    <TableCell className="font-medium">{p.vendor_name}</TableCell>
                    <TableCell>{p.bank_name ?? ''}</TableCell>
                    <TableCell className="tabular-nums">{p.account_number ?? ''}</TableCell>
                    <TableCell><Link to={`/invoicing/bills/${p.bill_id}`} className="hover:underline">{p.bill_name}</Link></TableCell>
                    <TableCell>{p.vendor_reference ?? ''}</TableCell>
                    <TableCell className="tabular-nums">{p.vendor_tin ?? ''}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{money(p.amount)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(p.bill_residual)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="font-semibold">Total paid</TableCell>
                  <TableCell /><TableCell /><TableCell /><TableCell /><TableCell /><TableCell />
                  <TableCell className="text-right font-semibold tabular-nums">{money(sumAmounts(live.map((p) => p.amount)))}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </CardContent>
        </Card>
      </div>

      <Dialog open={cancelling} onOpenChange={setCancelling}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel {b.name}?</DialogTitle>
            <DialogDescription>
              Its {live.length} payment{live.length === 1 ? '' : 's'} ({formatEtb(sumAmounts(live.map((p) => p.amount)))}) are cancelled and the bills are open again;
              the ledger reverses their entries. The batch stays listed as cancelled.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <Label htmlFor="batch-cancel-reason">Reason</Label>
            <Textarea id="batch-cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="e.g. the bank rejected the transfer" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelling(false)}>Keep it</Button>
            <Button variant="destructive" onClick={doCancel} disabled={cancel.isPending}>
              {cancel.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Cancel the batch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="p-3">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-base font-semibold tabular-nums">{value}</div>
      </CardContent>
    </Card>
  );
}
