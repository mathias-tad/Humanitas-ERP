import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, Check, Loader2, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { money } from '@/lib/printFormat';
import { useCancelRequests, useDecideCancelRequest, type CancelRequest, type CancelRequestState } from '@/hooks/useInvoicing';

const STATE: Record<CancelRequestState, { label: string; tone: string }> = {
  pending: { label: 'Waiting for approval', tone: 'text-warning-foreground' },
  approved: { label: 'Approved, sending', tone: 'text-muted-foreground' },
  done: { label: 'Cancelled at MoR', tone: 'text-success-foreground' },
  partly_done: { label: 'Partly cancelled', tone: 'text-warning-foreground' },
  failed: { label: 'MoR did not cancel', tone: 'text-destructive' },
  rejected: { label: 'Rejected', tone: 'text-muted-foreground' },
  withdrawn: { label: 'Withdrawn', tone: 'text-muted-foreground' },
};
const ALL = '__all__';

/**
 * Settings -> E-invoicing -> Cancellations: requests to cancel registered documents at MoR when the
 * company asks for a second person. The approver sees the documents and the MoR reason, then
 * approves (they are cancelled at MoR in one call) or rejects; the person who asked can withdraw.
 */
export function EimsCancelRequestsPanel() {
  const { hasPermission, user } = useAuth();
  const canApprove = hasPermission('approve_einvoice_cancellations');
  const [state, setState] = useState<string>('pending');
  const q = useCancelRequests(state === ALL ? undefined : (state as CancelRequestState));
  const decide = useDecideCancelRequest();
  const [open, setOpen] = useState<{ r: CancelRequest; action: 'approve' | 'reject' } | null>(null);
  const [note, setNote] = useState('');

  const run = (r: CancelRequest, action: 'approve' | 'reject' | 'withdraw', n?: string) =>
    decide.mutateAsync({ id: r.id, action, note: n?.trim() || undefined }).then((res) => {
      if (action === 'approve') {
        if (res.cancelled?.length) toast.success(`Cancelled at MoR: ${res.cancelled.join(', ')}`);
        if (res.failed?.length) toast.error(`Not cancelled: ${res.failed.map((f) => `${f.name} (${f.message})`).join('; ')}`, { duration: 12000 });
      } else toast.success(action === 'reject' ? `${r.number} rejected` : `${r.number} withdrawn`);
      setOpen(null); setNote('');
    }).catch((e) => toast.error(errorMessage(e)));

  const rows = q.data ?? [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          When <b>Cancellations at MoR need approval</b> is on (Connection tab), a cancellation waits here until someone else approves it.
        </p>
        <Select value={state} onValueChange={setState}>
          <SelectTrigger className="h-8 w-48" aria-label="Show"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="pending">Waiting for approval</SelectItem>
            <SelectItem value={ALL}>All requests</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Request</TableHead><TableHead>Documents</TableHead><TableHead>MoR reason</TableHead>
              <TableHead>Asked by</TableHead><TableHead>Status</TableHead><TableHead className="text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {q.isLoading && <TableRow><TableCell colSpan={6} className="py-6 text-center"><Loader2 className="mx-auto h-4 w-4 animate-spin" /></TableCell></TableRow>}
            {!q.isLoading && rows.length === 0 && (
              <TableRow><TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">{state === 'pending' ? 'Nothing is waiting for approval.' : 'No cancellation requests yet.'}</TableCell></TableRow>
            )}
            {rows.map((r) => (
              <TableRow key={r.id} className="erp-table-row align-top">
                <TableCell className="text-sm">
                  <div className="font-medium">{r.number}</div>
                  <div className="text-xs text-muted-foreground">{new Date(r.created_at).toLocaleString()}</div>
                </TableCell>
                <TableCell className="text-xs">
                  {(r.documents ?? []).map((d) => (
                    <div key={d.id}>
                      <Link to={`/invoicing/invoices/${d.id}`} className="text-primary hover:underline">{d.name}</Link>
                      {' · '}{d.customer_name ?? '—'} · {money(d.amount_total)} {d.currency}
                    </div>
                  ))}
                </TableCell>
                <TableCell className="text-xs">{r.reason_code}. {r.reason_label}{r.remark ? <div className="text-muted-foreground">{r.remark}</div> : null}</TableCell>
                <TableCell className="text-xs">{r.requested_by_name ?? '—'}</TableCell>
                <TableCell className="text-xs">
                  <Badge variant="outline" className={STATE[r.state]?.tone}>{STATE[r.state]?.label ?? r.state}</Badge>
                  {r.decided_by_name && <div className="mt-1 text-muted-foreground">{r.decided_by_name}{r.decision_note ? `: ${r.decision_note}` : ''}</div>}
                  {r.result?.failed?.length ? <div className="mt-1 text-destructive">{r.result.failed.map((f) => `${f.name}: ${f.message}`).join('; ')}</div> : null}
                </TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  {r.state === 'pending' && canApprove && r.requested_by !== user?.id && (
                    <>
                      <Button size="sm" className="mr-1" onClick={() => setOpen({ r, action: 'approve' })}><Check className="mr-1 h-4 w-4" /> Approve</Button>
                      <Button size="sm" variant="outline" onClick={() => setOpen({ r, action: 'reject' })}><X className="mr-1 h-4 w-4" /> Reject</Button>
                    </>
                  )}
                  {r.state === 'pending' && r.requested_by === user?.id && (
                    <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => void run(r, 'withdraw')}><Undo2 className="mr-1 h-4 w-4" /> Withdraw</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={!!open} onOpenChange={(v) => { if (!v) { setOpen(null); setNote(''); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {open?.action === 'approve' ? <><Ban className="h-4 w-4" /> Cancel {open.r.documents?.length ?? 0} document(s) at MoR?</> : <>Reject {open?.r.number}?</>}
            </DialogTitle>
          </DialogHeader>
          {open?.action === 'approve' && (
            <p className="text-sm text-muted-foreground">MoR cancels them now with reason {open.r.reason_code} ({open.r.reason_label}). This cannot be undone; a cancelled document can only be issued again as a new one.</p>
          )}
          <div className="space-y-1">
            <Label htmlFor="cxr-note">Note (optional)</Label>
            <Textarea id="cxr-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setOpen(null); setNote(''); }}>Back</Button>
            <Button variant={open?.action === 'approve' ? 'destructive' : 'default'} disabled={decide.isPending} onClick={() => open && void run(open.r, open.action, note)}>
              {decide.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {open?.action === 'approve' ? 'Approve and cancel at MoR' : 'Reject'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
