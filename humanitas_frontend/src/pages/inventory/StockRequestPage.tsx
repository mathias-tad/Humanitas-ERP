import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Loader2, Plus, Send, Trash2, X, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import '@/components/inventory/registerInventoryEntities';
import { useInfiniteInventoryWarehouses } from '@/hooks/useInventory';
import {
  FULFILMENT_LABELS, REQUEST_STATE_LABELS, readyLines, shortAtSupplier, useCreateStockRequest, useStockRequest, useStockRequestAction,
  useUpdateStockRequest, type StockRequestDetail,
} from '@/hooks/useStockRequests';

const NONE = '__none__';
const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });
interface FormLine { product_id: string; product_label: string | null; quantity: string; notes: string }

/**
 * One stock request (featureslist §2): the form while it is a draft, then Submit; an approver sets
 * the supplying warehouse and what to send of each line and approves (the transfer is made) or
 * rejects with a reason. /inventory/stock-requests/new starts a new one.
 */
export default function StockRequestPage() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const { hasPermission, user } = useAuth();
  const drawer = useRecordDrawer();
  const q = useStockRequest(isNew ? undefined : id);
  const r = q.data;
  const warehouses = useInfiniteInventoryWarehouses({});
  const create = useCreateStockRequest();
  const update = useUpdateStockRequest();
  const act = useStockRequestAction();
  const [requesting, setRequesting] = useState('');
  const [supplying, setSupplying] = useState('');
  const [neededBy, setNeededBy] = useState('');
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<FormLine[]>([{ product_id: '', product_label: null, quantity: '', notes: '' }]);
  const [approving, setApproving] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  useEffect(() => {
    if (!r) return;
    setRequesting(r.requesting_warehouse_id);
    setSupplying(r.supplying_warehouse_id ?? '');
    setNeededBy(r.needed_by ? String(r.needed_by).slice(0, 10) : '');
    setReason(r.reason ?? '');
    setLines(r.lines.map((l) => ({ product_id: l.product_id, product_label: l.product_name, quantity: String(l.quantity), notes: l.notes ?? '' })));
  }, [r]);

  const editable = isNew ? hasPermission('create_stock_requests') : r?.state === 'draft' && hasPermission('edit_stock_requests');
  const busy = create.isPending || update.isPending || act.isPending;
  const ownRequest = !!r && !!user?.id && r.requested_by === user.id && !['owner', 'admin'].includes(String(user.role ?? ''));

  const save = async (): Promise<string | null> => {
    const ready = readyLines(lines);
    if (!requesting) { toast.error('Choose the warehouse that needs the stock'); return null; }
    if (!ready.length) { toast.error('Add at least one product with a quantity'); return null; }
    const input = { requesting_warehouse_id: requesting, supplying_warehouse_id: supplying || null, needed_by: neededBy || null, reason: reason || null, lines: ready };
    try {
      if (isNew) {
        const created = await create.mutateAsync(input);
        toast.success(`${created.name} saved`);
        navigate(`/inventory/stock-requests/${created.id}`, { replace: true });
        return created.id;
      }
      await update.mutateAsync({
        id: r!.id,
        input: { supplying_warehouse_id: input.supplying_warehouse_id, needed_by: input.needed_by, reason: input.reason, lines: input.lines },
      });
      toast.success('Saved');
      return r!.id;
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  };

  const run = async (action: 'submit' | 'cancel', target?: string) => {
    const reqId = target ?? r?.id;
    if (!reqId) return;
    try {
      const res = await act.mutateAsync({ id: reqId, action });
      toast.success(action === 'submit' ? `${res.name} sent for approval` : `${res.name} cancelled`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const patchLine = (i: number, p: Partial<FormLine>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)));

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" asChild aria-label="Back to stock requests" title="Back to stock requests">
            <Link to="/inventory/stock-requests"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <h1 className="text-xl font-semibold">{isNew ? 'New stock request' : r?.name ?? 'Stock request'}</h1>
          {r && <Badge variant={r.state === 'approved' ? 'default' : r.state === 'rejected' ? 'destructive' : 'secondary'}>{REQUEST_STATE_LABELS[r.state]}</Badge>}
          {r?.fulfilment && <span className="text-sm text-muted-foreground">{FULFILMENT_LABELS[r.fulfilment]}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && <Button variant="outline" disabled={busy} onClick={() => void save()}>Save</Button>}
          {(isNew || r?.state === 'draft') && hasPermission('edit_stock_requests') && (
            <Button disabled={busy} onClick={async () => { const saved = await save(); if (saved) await run('submit', saved); }}>
              <Send className="mr-1 h-4 w-4" /> Submit
            </Button>
          )}
          {r?.state === 'submitted' && hasPermission('approve_stock_requests') && !ownRequest && (
            <>
              <Button disabled={busy} onClick={() => setApproving(true)}><Check className="mr-1 h-4 w-4" /> Approve</Button>
              <Button variant="outline" disabled={busy} onClick={() => setRejecting(true)}><X className="mr-1 h-4 w-4" /> Reject</Button>
            </>
          )}
          {r && (r.state === 'draft' || r.state === 'submitted') && hasPermission('cancel_stock_requests') && (
            <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => void run('cancel')}><XCircle className="mr-1 h-4 w-4" /> Cancel request</Button>
          )}
        </div>
      </div>

      {!isNew && q.isLoading && <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}
      {q.isError && <p className="text-sm text-destructive">{errorMessage(q.error)}</p>}
      {r?.state === 'submitted' && ownRequest && hasPermission('approve_stock_requests') && (
        <p className="rounded-md border bg-muted/40 p-2 text-sm">You asked for this stock, so someone else approves it.</p>
      )}
      {r?.decision_note && (
        <p className="rounded-md border p-2 text-sm">
          <b>{r.state === 'rejected' ? 'Rejected' : 'Approved'}{r.decided_by_name ? ` by ${r.decided_by_name}` : ''}:</b> {r.decision_note}
        </p>
      )}
      {r?.transfer_id && (
        <p className="text-sm">
          Transfer:{' '}
          <button type="button" className="font-medium text-primary hover:underline"
            onClick={() => drawer.open({ type: 'transfer', mode: 'edit', id: r.transfer_id!, title: `Transfer ${r.transfer_name ?? ''}` })}>
            {r.transfer_name}
          </button>
          {r.arrival_id && r.arrival_name && (
            <> · receipt{' '}
              <button type="button" className="font-medium text-primary hover:underline"
                onClick={() => drawer.open({ type: 'transfer', mode: 'edit', id: r.arrival_id!, title: `Transfer ${r.arrival_name}` })}>
                {r.arrival_name}
              </button>
            </>
          )}
        </p>
      )}

      {(isNew || r) && (
        <fieldset disabled={!editable || busy} className="grid gap-3 rounded-lg border p-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sr-req">Needed at (warehouse asking)</Label>
            <Select value={requesting} onValueChange={setRequesting} disabled={!isNew}>
              <SelectTrigger id="sr-req"><SelectValue placeholder="Choose a warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sr-sup">Ask (supplying warehouse, optional)</Label>
            <Select value={supplying || NONE} onValueChange={(v) => setSupplying(v === NONE ? '' : v)}>
              <SelectTrigger id="sr-sup"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Let the approver choose</SelectItem>
                {warehouses.rows.filter((w) => w.id !== requesting).map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sr-by">Needed by</Label>
            <DateInput id="sr-by" value={neededBy} onChange={(e) => setNeededBy(e.target.value)} />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="sr-reason">Why</Label>
            <Textarea id="sr-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. the shop runs out before the next delivery" />
          </div>
        </fieldset>
      )}

      {(isNew || r) && (
        <section aria-label="Products" className="rounded-lg border">
          <div className="border-b px-4 py-2"><h2 className="text-sm font-semibold">Products</h2></div>
          {editable ? (
            <div className="space-y-2 p-3">
              {lines.map((l, i) => (
                <div key={i} className="grid grid-cols-[1fr_7rem_1fr_auto] items-center gap-2">
                  <EntityPicker type="product" value={l.product_id || null} valueLabel={l.product_label}
                    onChange={(pid, rec) => patchLine(i, { product_id: pid ?? '', product_label: rec ? ((rec as { name?: string }).name ?? null) : null })}
                    placeholder="Product…" id={`sr-product-${i}`} />
                  <Input inputMode="decimal" aria-label="Quantity" placeholder="Qty" value={l.quantity}
                    onChange={(e) => patchLine(i, { quantity: e.target.value.replace(/[^0-9.]/g, '') })} />
                  <Input aria-label="Note" placeholder="Note (optional)" value={l.notes} onChange={(e) => patchLine(i, { notes: e.target.value })} />
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove line" title="Remove line"
                    onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((_, j) => j !== i) : ls))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, { product_id: '', product_label: null, quantity: '', notes: '' }])}>
                <Plus className="mr-1 h-4 w-4" /> Add a product
              </Button>
            </div>
          ) : r && <LinesTable r={r} />}
        </section>
      )}

      {r && <ApproveDialog open={approving} onClose={() => setApproving(false)} r={r} />}
      {r && <RejectDialog open={rejecting} onClose={() => setRejecting(false)} r={r} />}
    </div>
  );
}

function LinesTable({ r }: { r: StockRequestDetail }) {
  return (
    <Table>
      <TableHeader className="erp-table-header">
        <TableRow>
          <TableHead>Product</TableHead>
          <TableHead className="text-right">Asked</TableHead>
          {r.state === 'approved' && <TableHead className="text-right">Sent</TableHead>}
          <TableHead className="text-right">On hand here</TableHead>
          <TableHead className="text-right">At {r.supplying_warehouse_name ?? 'supplier'}</TableHead>
          <TableHead>Note</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {r.lines.map((l) => (
          <TableRow key={l.product_id} className="erp-table-row">
            <TableCell>{l.product_name ?? l.product_id}{l.sku ? <span className="ml-1 text-xs text-muted-foreground">{l.sku}</span> : null}</TableCell>
            <TableCell className="text-right tabular-nums">{qty(l.quantity)} {l.uom_name ?? ''}</TableCell>
            {r.state === 'approved' && <TableCell className="text-right tabular-nums">{qty(l.approved_quantity)}</TableCell>}
            <TableCell className="text-right tabular-nums">{qty(l.on_hand_requesting)}</TableCell>
            <TableCell className={`text-right tabular-nums ${shortAtSupplier(l) > 0 ? 'text-destructive' : ''}`}>
              {l.on_hand_supplying === null ? '—' : qty(l.on_hand_supplying)}
            </TableCell>
            <TableCell className="text-xs">{l.notes ?? ''}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ApproveDialog({ open, onClose, r }: { open: boolean; onClose: () => void; r: StockRequestDetail }) {
  const warehouses = useInfiniteInventoryWarehouses({});
  const act = useStockRequestAction();
  const [supplying, setSupplying] = useState(r.supplying_warehouse_id ?? '');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!open) return;
    setSupplying(r.supplying_warehouse_id ?? '');
    setAmounts(Object.fromEntries(r.lines.map((l) => [l.product_id, String(l.quantity)])));
    setNote('');
  }, [open, r]);

  const submit = async () => {
    try {
      const res = await act.mutateAsync({
        id: r.id, action: 'approve',
        body: {
          ...(supplying ? { supplying_warehouse_id: supplying } : {}),
          lines: r.lines.map((l) => ({ product_id: l.product_id, approved_quantity: Number(amounts[l.product_id] ?? l.quantity) || 0 })),
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      });
      toast.success(`${res.name} approved; transfer ${res.transfer_name ?? ''} created`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Approve {r.name}</DialogTitle>
          <DialogDescription>Choose the warehouse that sends the stock and how much of each product (0 sends none). The internal transfer is created.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ap-sup">Send from</Label>
            <Select value={supplying} onValueChange={setSupplying}>
              <SelectTrigger id="ap-sup"><SelectValue placeholder="Choose a warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.rows.filter((w) => w.id !== r.requesting_warehouse_id).map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">Asked</TableHead>
                <TableHead className="text-right">At supplier</TableHead>
                <TableHead className="w-28 text-right">Send</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.lines.map((l) => (
                <TableRow key={l.product_id} className="erp-table-row">
                  <TableCell>{l.product_name ?? l.product_id}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(l.quantity)}</TableCell>
                  <TableCell className="text-right tabular-nums">{supplying === r.supplying_warehouse_id && l.on_hand_supplying !== null ? qty(l.on_hand_supplying) : '—'}</TableCell>
                  <TableCell>
                    <Input inputMode="decimal" className="text-right" aria-label={`Send of ${l.product_name ?? 'product'}`} value={amounts[l.product_id] ?? ''}
                      onChange={(e) => setAmounts((a) => ({ ...a, [l.product_id]: e.target.value.replace(/[^0-9.]/g, '') }))} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="space-y-1.5">
            <Label htmlFor="ap-note">Note (optional)</Label>
            <Textarea id="ap-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={!supplying || act.isPending}>Approve and create the transfer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RejectDialog({ open, onClose, r }: { open: boolean; onClose: () => void; r: StockRequestDetail }) {
  const act = useStockRequestAction();
  const [note, setNote] = useState('');
  useEffect(() => { if (open) setNote(''); }, [open]);
  const submit = async () => {
    try {
      await act.mutateAsync({ id: r.id, action: 'reject', body: { note: note.trim() } });
      toast.success(`${r.name} rejected`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Reject {r.name}</DialogTitle>
          <DialogDescription>Say why; whoever asked sees it on the request.</DialogDescription>
        </DialogHeader>
        <Textarea rows={3} aria-label="Reason" value={note} onChange={(e) => setNote(e.target.value)} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" onClick={() => void submit()} disabled={!note.trim() || act.isPending}>Reject</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
