import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Loader2, Play, Printer, X, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import '@/components/inventory/registerInventoryEntities';
import { STEP_LABELS, type Step } from '@/hooks/useInventoryRoutes';
import { TRANSFER_STATE_LABELS, TRANSFER_TYPE_LABELS } from '@/hooks/useInventory';
import {
  BATCH_STATE_LABELS, outcomeMessage, progressText, useBatch, useBatchAction, useRemoveFromBatch,
} from '@/hooks/useInventoryBatches';

const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * One batch or wave (featureslist §2): its pick list (every product per location for all its
 * transfers, printable), its transfers, and Start / Mark done / Cancel batch.
 */
export default function BatchDetailPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const drawer = useRecordDrawer();
  const q = useBatch(id);
  const act = useBatchAction();
  const remove = useRemoveFromBatch();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [failed, setFailed] = useState<{ name: string; message: string }[]>([]);
  const b = q.data;
  const open = b && (b.state === 'draft' || b.state === 'in_progress');

  const run = async (action: 'start' | 'validate' | 'cancel') => {
    if (!b) return;
    try {
      const r = await act.mutateAsync({ id: b.id, action });
      setFailed(r.failed ?? []);
      if (action === 'validate') (r.failed?.length ? toast.warning : toast.success)(outcomeMessage(r));
      else if (action === 'start') toast.success(r.failed?.length ? outcomeMessage({ done: [], failed: r.failed }) : `${b.name} started`);
      else toast.success(`${b.name} cancelled; its transfers are free again`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-4 p-6">
      <style>{'@media print { .no-print { display: none !important; } }'}</style>
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" asChild aria-label="Back to batches" title="Back to batches">
            <Link to="/inventory/batch-transfers"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">{b?.name ?? 'Batch'}</h1>
            {b && (
              <p className="text-xs text-muted-foreground">
                {b.kind === 'wave' ? 'Wave' : 'Batch'} · {b.warehouse_name ?? '—'} · {b.transfer_type ? TRANSFER_TYPE_LABELS[b.transfer_type] : ''}
                {b.step ? ` · ${STEP_LABELS[b.step as Step] ?? b.step}` : ''} · {progressText(b)}
              </p>
            )}
          </div>
          {b && <Badge variant={b.state === 'done' ? 'default' : b.state === 'cancelled' ? 'destructive' : 'secondary'}>{BATCH_STATE_LABELS[b.state]}</Badge>}
        </div>
        {b && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" /> Print pick list</Button>
            {open && b.state === 'draft' && hasPermission('edit_batch_transfers') && (
              <Button variant="outline" disabled={act.isPending} onClick={() => void run('start')}><Play className="mr-1 h-4 w-4" /> Start</Button>
            )}
            {open && hasPermission('validate_batch_transfers') && (
              <Button disabled={act.isPending} onClick={() => void run('validate')}><CheckCircle2 className="mr-1 h-4 w-4" /> Mark done</Button>
            )}
            {open && hasPermission('cancel_batch_transfers') && (
              <Button variant="ghost" className="text-destructive" disabled={act.isPending} onClick={() => setConfirmCancel(true)}>
                <XCircle className="mr-1 h-4 w-4" /> Cancel batch
              </Button>
            )}
          </div>
        )}
      </div>

      {q.isLoading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
      {q.isError && <p className="text-sm text-destructive">{errorMessage(q.error)}</p>}
      {failed.length > 0 && (
        <div className="no-print rounded-md border border-warning/80 bg-warning-surface p-3 text-sm dark:bg-warning/20">
          <div className="font-medium">Not done</div>
          <ul className="mt-1 list-disc pl-5">{failed.map((f) => <li key={f.name}><b>{f.name}</b>: {f.message}</li>)}</ul>
        </div>
      )}

      {b && (
        <>
          <section aria-label="Pick list" className="rounded-lg border">
            <div className="border-b px-4 py-2">
              <h2 className="text-sm font-semibold">Pick list</h2>
              <p className="text-xs text-muted-foreground">Everything still to pick for the open transfers, added up per location, product and lot, in walking order.</p>
            </div>
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Location</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Lot / serial</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead>For</TableHead>
                  <TableHead className="w-16 text-center">Picked</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {b.pick_list.map((r) => (
                  <TableRow key={`${r.from_location_code}|${r.product_id}|${r.lot_name ?? ''}`} className="erp-table-row">
                    <TableCell className="font-mono text-xs">{r.from_location_code ?? '—'}</TableCell>
                    <TableCell>{r.product_name}{r.sku ? <span className="ml-1 text-xs text-muted-foreground">{r.sku}</span> : null}</TableCell>
                    <TableCell>{r.lot_name ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(r.quantity)}</TableCell>
                    <TableCell className="text-xs">{r.transfers.join(', ')}</TableCell>
                    <TableCell className="text-center">☐</TableCell>
                  </TableRow>
                ))}
                {!b.pick_list.length && (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">Nothing left to pick.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </section>

          <section aria-label="Transfers" className="no-print rounded-lg border">
            <div className="border-b px-4 py-2"><h2 className="text-sm font-semibold">Transfers</h2></div>
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Transfer</TableHead>
                  <TableHead>Partner / source</TableHead>
                  <TableHead>Scheduled</TableHead>
                  <TableHead className="text-right">Lines</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {b.transfers.map((t) => (
                  <TableRow key={t.id} className="erp-table-row">
                    <TableCell>
                      <button type="button" className="font-medium text-primary hover:underline"
                        onClick={() => drawer.open({ type: 'transfer', mode: 'edit', id: t.id, title: `Transfer ${t.name}` })}>
                        {t.name}
                      </button>
                    </TableCell>
                    <TableCell className="text-xs">{t.partner_name ?? t.origin ?? '—'}</TableCell>
                    <TableCell className="text-xs">{t.scheduled_date ? String(t.scheduled_date).slice(0, 10) : '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{t.move_count}</TableCell>
                    <TableCell><Badge variant={t.state === 'done' ? 'default' : 'outline'}>{TRANSFER_STATE_LABELS[t.state]}</Badge></TableCell>
                    <TableCell className="text-right">
                      {open && t.state !== 'done' && hasPermission('edit_batch_transfers') && (
                        <Button size="icon-sm" variant="ghost" aria-label={`Remove ${t.name} from the batch`} title={`Remove ${t.name} from the batch`}
                          disabled={remove.isPending}
                          onClick={() => remove.mutateAsync({ id: b.id, transferId: t.id }).then(() => toast.success(`${t.name} removed`)).catch((e) => toast.error(errorMessage(e)))}>
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        </>
      )}

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {b?.name}?</AlertDialogTitle>
            <AlertDialogDescription>The batch is closed and its open transfers are freed; the transfers themselves are not cancelled.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => void run('cancel')}>Cancel batch</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
