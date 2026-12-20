import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ClipboardCheck, PackageCheck, RotateCcw, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { PAYMENT_MODE_LABELS, PAYMENT_MODES } from '@/hooks/useInvoicing';
import {
  RETURN_REASON_LABELS,
  RETURN_STATE_LABELS,
  useSalesReturn,
  useSalesReturnMutations,
  type ReturnResolution,
} from '@/hooks/useSalesReturns';

interface InspectDraft {
  id: string;
  received_qty: number;
  restock_qty: number;
  scrap_qty: number;
  replace_qty: number;
}

export default function SalesReturnPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const canApprove = hasPermission('approve_returns');
  const canInspect = hasPermission('inspect_returns');
  const canRefund = hasPermission('refund_customers');
  const canCreate = hasPermission('create_returns');

  const { data: rma, isLoading } = useSalesReturn(id);
  const { approve, receive, inspect, resolve, cancel } = useSalesReturnMutations();

  const [inspectRows, setInspectRows] = useState<InspectDraft[]>([]);
  const [resolutionType, setResolutionType] = useState<ReturnResolution>('refund');
  const [paymentMode, setPaymentMode] = useState('CASH');
  const [reference, setReference] = useState('');
  const [refundDate, setRefundDate] = useState(new Date().toISOString().slice(0, 10));
  const [refundAmount, setRefundAmount] = useState('');

  useEffect(() => {
    if (rma?.lines) {
      setInspectRows(
        rma.lines.map((l) => ({
          id: l.id,
          received_qty: Number(l.received_qty || l.quantity),
          restock_qty: Number(l.restock_qty || (rma.state === 'received' ? l.received_qty || l.quantity : 0)),
          scrap_qty: Number(l.scrap_qty || 0),
          replace_qty: Number(l.replace_qty || 0),
        })),
      );
      const est = rma.lines.reduce((s, l) => s + Number(l.received_qty || l.quantity) * Number(l.unit_price || 0), 0);
      setRefundAmount(est.toFixed(2));
    }
  }, [rma]);

  if (isLoading) return <div className="p-6 text-sm text-muted-foreground">Loading RMA…</div>;
  if (!rma) return <div className="p-6 text-sm text-muted-foreground">Return authorization not found.</div>;

  const act = (p: Promise<unknown>, okMsg: string) => p.then(() => toast.success(okMsg)).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Button asChild size="icon" variant="ghost" aria-label="Back to returns" title="Back to returns">
            <Link to="/sales/returns"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <RotateCcw className="h-5 w-5 text-primary" /> {rma.name}
              <Badge variant="secondary">{RETURN_STATE_LABELS[rma.state]}</Badge>
            </h1>
            <p className="text-sm text-muted-foreground">
              {rma.customer_name} · {RETURN_REASON_LABELS[rma.reason]}
              {rma.order_name ? ` · Order ${rma.order_name}` : ''}
              {rma.invoice_name ? ` · Invoice ${rma.invoice_name}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {rma.state === 'draft' && canApprove && (
            <Button size="sm" onClick={() => act(approve.mutateAsync(rma.id), 'RMA approved & return transfer created')}>
              <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve
            </Button>
          )}
          {rma.state === 'approved' && canInspect && (
            <Button size="sm" onClick={() => act(receive.mutateAsync({ id: rma.id }), 'Return marked received')}>
              <PackageCheck className="mr-1.5 h-4 w-4" /> Mark Received
            </Button>
          )}
          {rma.state === 'received' && canInspect && (
            <Button size="sm" onClick={() => act(inspect.mutateAsync({ id: rma.id, lines: inspectRows }), 'Inspection recorded')}>
              <ClipboardCheck className="mr-1.5 h-4 w-4" /> Complete Inspection
            </Button>
          )}
          {!['done', 'cancelled'].includes(rma.state) && canCreate && (
            <Button size="sm" variant="outline" onClick={() => act(cancel.mutateAsync(rma.id), 'RMA cancelled')}>Cancel</Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Return Lines &amp; Inspection</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Requested</TableHead>
                <TableHead className="text-right">Received</TableHead>
                <TableHead className="text-right">Restock</TableHead>
                <TableHead className="text-right">Scrap</TableHead>
                <TableHead className="text-right">Replace</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(rma.lines ?? []).map((l, idx) => {
                const draft = inspectRows[idx];
                const editable = rma.state === 'received' && canInspect;
                return (
                  <TableRow key={l.id} className="erp-table-row">
                    <TableCell>{l.product_name} {l.sku ? <span className="text-xs text-muted-foreground">({l.sku})</span> : null}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(l.quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums">{draft?.received_qty ?? Number(l.received_qty)}</TableCell>
                    <TableCell className="text-right w-24">
                      {editable ? (
                        <Input type="number" min={0} step="0.01" value={draft?.restock_qty ?? 0}
                          onChange={(e) => setInspectRows(inspectRows.map((x, i) => (i === idx ? { ...x, restock_qty: Number(e.target.value) } : x)))} />
                      ) : Number(l.restock_qty)}
                    </TableCell>
                    <TableCell className="text-right w-24">
                      {editable ? (
                        <Input type="number" min={0} step="0.01" value={draft?.scrap_qty ?? 0}
                          onChange={(e) => setInspectRows(inspectRows.map((x, i) => (i === idx ? { ...x, scrap_qty: Number(e.target.value) } : x)))} />
                      ) : Number(l.scrap_qty)}
                    </TableCell>
                    <TableCell className="text-right w-24">
                      {editable ? (
                        <Input type="number" min={0} step="0.01" value={draft?.replace_qty ?? 0}
                          onChange={(e) => setInspectRows(inspectRows.map((x, i) => (i === idx ? { ...x, replace_qty: Number(e.target.value) } : x)))} />
                      ) : Number(l.replace_qty)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {rma.state === 'inspected' && canRefund && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Wallet className="h-4 w-4" /> Resolution &amp; Refund</CardTitle>
            <CardDescription>Issue a credit note, instant refund payment, store credit voucher, or replacement.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-4 items-end">
            <div>
              <Label className="text-xs">Resolution</Label>
              <Select value={resolutionType} onValueChange={(v) => setResolutionType(v as ReturnResolution)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="refund">Refund Payment</SelectItem>
                  <SelectItem value="store_credit">Store Credit Voucher</SelectItem>
                  <SelectItem value="credit_note">Credit Note Only</SelectItem>
                  <SelectItem value="replacement">Replacement Delivery</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {resolutionType === 'refund' && (
              <div>
                <Label className="text-xs">Payment Mode</Label>
                <Select value={paymentMode} onValueChange={setPaymentMode}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PAYMENT_MODES.map((m) => <SelectItem key={m} value={m}>{PAYMENT_MODE_LABELS[m] ?? m}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {(resolutionType === 'refund' || resolutionType === 'store_credit') && (
              <>
                <div>
                  <Label className="text-xs">Amount</Label>
                  <Input type="number" step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} />
                </div>
                <div>
                  <Label className="text-xs">Reference</Label>
                  <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="TX / Voucher #" />
                </div>
                <div>
                  <Label className="text-xs">Date</Label>
                  <DateInput value={refundDate} onChange={(e) => setRefundDate(e.target.value)} />
                </div>
              </>
            )}
            <div>
              <Button onClick={() => act(resolve.mutateAsync({
                id: rma.id, resolution_type: resolutionType, payment_mode: paymentMode, reference, refund_date: refundDate, amount: Number(refundAmount) || 0,
              }), 'RMA resolved')}>
                Confirm Resolution
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {rma.state === 'done' && (
        <Card>
          <CardContent className="pt-4 text-sm space-y-1">
            <p><b>Resolution:</b> {rma.resolution_type?.replace('_', ' ')}</p>
            {rma.credit_note_name && <p><b>Credit Note:</b> <Link className="text-primary underline" to={`/invoicing/invoices/${rma.credit_note_id}`}>{rma.credit_note_name}</Link></p>}
            {Number(rma.refund_amount ?? 0) > 0 && <p><b>Refund / Store Credit:</b> {Number(rma.refund_amount).toFixed(2)} ({rma.refund_payment_mode ?? ''})</p>}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
