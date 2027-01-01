import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Loader2, Plus, Save, Send, ShoppingCart, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DateInput } from '@/components/ui/date-input';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useRequisition, useSaveRequisition, useRequisitionAction, useDeleteRequisition, money,
  REQUISITION_STATE_LABELS, type RequisitionDetail, type RequisitionLineInput, type RequisitionInput,
} from '@/hooks/usePurchasing';

type ReqState = RequisitionDetail['state'];

const STATE_BADGE_PROPS: Record<string, { variant?: 'secondary' | 'destructive' | 'default' | 'outline'; className?: string }> = {
  draft: { variant: 'secondary' },
  to_approve: { className: 'bg-warning-surface text-warning-foreground' },
  approved: { className: 'bg-success-surface text-success-foreground' },
  rejected: { variant: 'destructive' },
  done: { variant: 'default' },
  cancel: { variant: 'outline' },
};

interface FormLine {
  key: string;
  product_id: string | null;
  product_label: string | null;
  name: string;
  quantity: number | string;
  uom_id: string | null;
  uom_label: string | null;
  estimated_price: number | string;
  notes: string;
}

let seq = 0;
const newKey = () => `rl${++seq}`;

const blankLine = (): FormLine => ({
  key: newKey(), product_id: null, product_label: null, name: '', quantity: 1,
  uom_id: null, uom_label: null, estimated_price: '', notes: '',
});

const fromDetail = (lines: RequisitionDetail['lines']): FormLine[] =>
  lines.map((l) => ({
    key: newKey(),
    product_id: l.product_id,
    product_label: l.product_name ?? null,
    name: l.name ?? '',
    quantity: l.quantity,
    uom_id: l.uom_id ?? null,
    uom_label: l.uom_name ?? null,
    estimated_price: l.estimated_price ?? '',
    notes: l.notes ?? '',
  }));

const lineSubtotal = (l: FormLine) => {
  const qty = Number(l.quantity) || 0;
  const price = Number(l.estimated_price) || 0;
  return qty * price;
};

interface Header {
  description: string;
  department: string;
  priority: 'low' | 'normal' | 'urgent';
  required_date: string;
  notes: string;
  company_id: string | null;
  branch_id: string | null;
}

const emptyHeader: Header = {
  description: '', department: '', priority: 'normal', required_date: '', notes: '',
  company_id: null, branch_id: null,
};

function headerOf(r: RequisitionDetail): Header {
  return {
    description: r.description ?? '',
    department: r.department ?? '',
    priority: (['low', 'normal', 'urgent'].includes(r.priority) ? r.priority : 'normal') as Header['priority'],
    required_date: r.required_date ? String(r.required_date).slice(0, 10) : '',
    notes: r.notes ?? '',
    company_id: r.company_id ?? null,
    branch_id: r.branch_id ?? null,
  };
}

export default function PurchaseRequisitionPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const req = useRequisition(isNew ? undefined : id);
  const save = useSaveRequisition();
  const act = useRequisitionAction();
  const del = useDeleteRequisition();

  const [header, setHeader] = useState<Header>(emptyHeader);
  const [lines, setLines] = useState<FormLine[]>([blankLine()]);
  const [dirty, setDirty] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [convertOpen, setConvertOpen] = useState(false);
  const [vendorId, setVendorId] = useState<string | null>(null);
  const [vendorLabel, setVendorLabel] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (!req.data) return;
    setHeader(headerOf(req.data));
    setLines(fromDetail(req.data.lines));
    setDirty(false);
  }, [req.data]);

  const r = req.data;
  const state: ReqState = r?.state ?? 'draft';
  const editable = isNew
    ? hasPermission('create_purchase_requisitions')
    : (state === 'draft' || state === 'rejected') && hasPermission('edit_purchase_requisitions');

  const change = (patch: Partial<Header>) => { setHeader((h) => ({ ...h, ...patch })); setDirty(true); };
  const patchLine = (key: string, patch: Partial<FormLine>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); setDirty(true); };
  const addLine = () => { setLines((ls) => [...ls, blankLine()]); setDirty(true); };
  const removeLine = (key: string) => { setLines((ls) => ls.filter((l) => l.key !== key)); setDirty(true); };

  const total = useMemo(() => lines.reduce((sum, l) => sum + lineSubtotal(l), 0), [lines]);

  const toLineInputs = (): RequisitionLineInput[] =>
    lines.map((l) => ({
      product_id: l.product_id ?? undefined,
      name: l.name,
      quantity: Number(l.quantity) || 0,
      uom_id: l.uom_id ?? undefined,
      estimated_price: Number(l.estimated_price) || 0,
      notes: l.notes || undefined,
    }));

  const doSave = async () => {
    const input: RequisitionInput = {
      description: header.description,
      department: header.department,
      priority: header.priority,
      required_date: header.required_date || undefined,
      notes: header.notes,
      lines: toLineInputs(),
      ...(isNew ? { company_id: header.company_id ?? undefined, branch_id: header.branch_id ?? undefined } : {}),
    };
    try {
      const saved = await save.mutateAsync({ id: isNew ? undefined : id, input });
      toast.success(isNew ? `Requisition ${saved.name} created` : 'Saved');
      setDirty(false);
      if (isNew) navigate(`/purchasing/requisitions/${saved.id}`, { replace: true });
      return saved;
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  };

  const runAction = async (action: string, body?: Record<string, unknown>) => {
    if (!r) return;
    if (dirty && editable) {
      const saved = await doSave();
      if (!saved) return;
    }
    try {
      const res = await act.mutateAsync({ id: r.id, action: action as 'submit' | 'approve' | 'reject' | 'cancel' | 'convert', body });
      const messages: Record<string, string> = {
        submit: `${res.name} submitted for approval`,
        approve: `${res.name} approved`,
        reject: `${res.name} rejected`,
        cancel: `${res.name} cancelled`,
        convert: 'Purchase order created',
      };
      toast.success(messages[action] ?? 'Done');
      if (action === 'convert' && res.purchase_order_id) {
        navigate(`/purchasing/orders/${res.purchase_order_id}`);
      }
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const doDelete = async () => {
    if (!r) return;
    try {
      await del.mutateAsync(r.id);
      toast.success('Requisition deleted');
      navigate('/purchasing/requisitions');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  useShortcuts([
    ...(editable ? [{ keys: 'mod+s', allowInInputs: true, description: 'Save', group: 'Requisition', run: () => { void doSave(); } }] : []),
  ]);

  if (!isNew && req.isLoading) return (
    <div className="space-y-4 p-6">
      <div className="flex items-center gap-3"><Skeleton className="h-8 w-8 rounded-lg" /><div><Skeleton className="h-5 w-48" /><Skeleton className="mt-1 h-3 w-32" /></div></div>
      <div className="flex gap-2"><Skeleton className="h-8 w-20" /><Skeleton className="h-8 w-28" /></div>
      <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="space-y-1.5"><Skeleton className="h-3 w-16" /><Skeleton className="h-8 w-full" /></div>)}
      </div>
      <div className="rounded-lg border"><Skeleton className="h-48 w-full" /></div>
    </div>
  );
  if (!isNew && req.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(req.error)}</div>;

  const busy = save.isPending || act.isPending || del.isPending;
  const colCount = editable ? 8 : 7;

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to requisitions" title="Back to requisitions">
            <Link to="/purchasing/requisitions"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">{isNew ? 'New purchase requisition' : r?.name}</h1>
            <p className="text-xs text-muted-foreground">
              {isNew ? 'Describe what you need and submit for approval' : `${r?.requester_name ?? ''} · ${REQUISITION_STATE_LABELS[state]}`}
            </p>
          </div>
        </div>
        {!isNew && <Badge {...STATE_BADGE_PROPS[state]}>{REQUISITION_STATE_LABELS[state]}</Badge>}
      </div>

      {r?.approval && state === 'to_approve' && (
        <div className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning-surface px-3 py-2 text-sm text-warning-foreground">
          Approval step {r.approval.current_step_order} of {r.approval.total_steps}
        </div>
      )}
      {state === 'rejected' && r?.reject_reason && (
        <p className="text-sm text-destructive">Rejected: {r.reject_reason}</p>
      )}
      {state === 'cancel' && r?.cancel_reason && (
        <p className="text-sm text-muted-foreground">Cancelled: {r.cancel_reason}</p>
      )}

      <div className="flex flex-wrap gap-2">
        {editable && (
          <Button onClick={() => { void doSave(); }} disabled={busy || (!dirty && !isNew)} title={shortcutHint('Save', 'mod+s')}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
          </Button>
        )}
        {!isNew && (state === 'draft') && hasPermission('edit_purchase_requisitions') && (
          <Button variant="secondary" onClick={() => runAction('submit')} disabled={busy}>
            <Send className="mr-1 h-4 w-4" /> Submit for Approval
          </Button>
        )}
        {state === 'to_approve' && hasPermission('approve_purchase_requisitions') && (
          <>
            <Button className="bg-success-surface text-success-foreground hover:bg-success-surface/80" onClick={() => runAction('approve')} disabled={busy}>
              <Check className="mr-1 h-4 w-4" /> Approve
            </Button>
            <Button variant="destructive" onClick={() => setRejectOpen(true)} disabled={busy}>
              <X className="mr-1 h-4 w-4" /> Reject
            </Button>
          </>
        )}
        {state === 'approved' && hasPermission('convert_purchase_requisitions') && (
          <Button onClick={() => setConvertOpen(true)} disabled={busy}>
            <ShoppingCart className="mr-1 h-4 w-4" /> Convert to Purchase Order
          </Button>
        )}
        {state === 'done' && r?.purchase_order_id && (
          <Button variant="outline" asChild>
            <Link to={`/purchasing/orders/${r.purchase_order_id}`}><ShoppingCart className="mr-1 h-4 w-4" /> View Purchase Order</Link>
          </Button>
        )}
        {!isNew && state !== 'done' && state !== 'cancel' && (
          <Button variant="outline" onClick={() => setCancelOpen(true)} disabled={busy}>
            <X className="mr-1 h-4 w-4" /> Cancel
          </Button>
        )}
        {!isNew && (state === 'draft' || state === 'cancel') && hasPermission('delete_purchase_requisitions') && (
          <Button variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)} disabled={busy}>
            <Trash2 className="mr-1 h-4 w-4" /> Delete
          </Button>
        )}
      </div>

      <div className="space-y-4">
        {isNew && (
          <div className="rounded-lg border p-4">
            <CompanyBranchSelect
              companyId={header.company_id}
              onCompanyChange={(id) => change({ company_id: id })}
              branchId={header.branch_id}
              onBranchChange={(id) => change({ branch_id: id })}
              showBranch
            />
          </div>
        )}

        <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="req-desc">Description</Label>
            <Textarea id="req-desc" value={header.description} disabled={!editable} placeholder="What do you need and why?"
              onChange={(e) => change({ description: e.target.value })} rows={2} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="req-dept">Department</Label>
            <Input id="req-dept" value={header.department} disabled={!editable} placeholder="Requesting department"
              onChange={(e) => change({ department: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="req-priority">Priority</Label>
            <Select value={header.priority} disabled={!editable} onValueChange={(v) => change({ priority: v as Header['priority'] })}>
              <SelectTrigger id="req-priority"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="low">Low</SelectItem>
                <SelectItem value="normal">Normal</SelectItem>
                <SelectItem value="urgent">Urgent</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="req-date">Required date</Label>
            <DateInput id="req-date" value={header.required_date} disabled={!editable}
              onChange={(e) => change({ required_date: e.target.value })} />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="req-notes">Notes</Label>
            <Textarea id="req-notes" value={header.notes} disabled={!editable} placeholder="Additional notes"
              onChange={(e) => change({ notes: e.target.value })} rows={2} />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Lines</h2>
            {editable && (
              <Button variant="outline" size="sm" onClick={addLine}><Plus className="mr-1 h-4 w-4" /> Add line</Button>
            )}
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="w-[22%]">Product</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="w-24 text-right">Quantity</TableHead>
                  <TableHead className="w-[14%]">UOM</TableHead>
                  <TableHead className="w-28 text-right">Est. price</TableHead>
                  <TableHead className="w-28 text-right">Subtotal</TableHead>
                  <TableHead>Notes</TableHead>
                  {editable && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.length === 0 && (
                  <TableRow><TableCell colSpan={colCount} className="py-8 text-center text-sm text-muted-foreground">No lines yet. Add the products or services you need.</TableCell></TableRow>
                )}
                {lines.map((l) => (
                  <TableRow key={l.key} className="erp-table-row">
                    <TableCell>
                      {editable
                        ? <EntityPicker type="product" value={l.product_id} valueLabel={l.product_label} placeholder="Product..."
                            onChange={(pid, rec) => {
                              const p = rec as { name?: string } | undefined;
                              patchLine(l.key, { product_id: pid, product_label: p?.name ?? null, name: p?.name ?? l.name });
                            }} />
                        : <span className="font-medium">{l.product_label ?? ''}</span>}
                    </TableCell>
                    <TableCell>
                      {editable
                        ? <Input value={l.name} onChange={(e) => patchLine(l.key, { name: e.target.value })} aria-label="Name" placeholder="Product or service name" />
                        : l.name}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable
                        ? <Input type="number" min={0} step="any" className="text-right" value={String(l.quantity)} aria-label="Quantity"
                            onChange={(e) => patchLine(l.key, { quantity: e.target.value })} />
                        : Number(l.quantity).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      {editable
                        ? <EntityPicker type="uom" value={l.uom_id} valueLabel={l.uom_label} placeholder="Unit"
                            onChange={(uid, rec) => {
                              const u = rec as { name?: string } | undefined;
                              patchLine(l.key, { uom_id: uid, uom_label: u?.name ?? null });
                            }} />
                        : <span className="text-sm">{l.uom_label ?? ''}</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable
                        ? <Input type="number" min={0} step="0.01" className="text-right" value={String(l.estimated_price)} aria-label="Estimated price"
                            onChange={(e) => patchLine(l.key, { estimated_price: e.target.value })} />
                        : <span className="tabular-nums">{money(l.estimated_price)}</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(lineSubtotal(l))}</TableCell>
                    <TableCell>
                      {editable
                        ? <Input value={l.notes} onChange={(e) => patchLine(l.key, { notes: e.target.value })} aria-label="Notes" placeholder="Notes" />
                        : <span className="text-sm text-muted-foreground">{l.notes}</span>}
                    </TableCell>
                    {editable && (
                      <TableCell>
                        <Button variant="ghost" size="icon-sm" aria-label="Remove this line" title="Remove this line" onClick={() => removeLine(l.key)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex justify-end pr-4">
            <span className="text-sm font-semibold">Total: <span className="tabular-nums">{money(total)}</span></span>
          </div>
        </div>
      </div>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Reject Requisition</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reject-reason">Reason</Label>
            <Textarea id="reject-reason" value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Why is this requisition being rejected?" rows={3} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
            <Button variant="destructive" disabled={!rejectReason.trim() || busy}
              onClick={() => { void runAction('reject', { reason: rejectReason }); setRejectOpen(false); setRejectReason(''); }}>
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={convertOpen} onOpenChange={setConvertOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Convert to Purchase Order</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label>Vendor</Label>
            <EntityPicker type="vendor" value={vendorId} valueLabel={vendorLabel} placeholder="Select vendor..."
              onChange={(vid, rec) => { setVendorId(vid); setVendorLabel((rec as { name?: string } | undefined)?.name ?? null); }} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConvertOpen(false)}>Cancel</Button>
            <Button disabled={!vendorId || busy}
              onClick={() => { void runAction('convert', { vendor_id: vendorId }); setConvertOpen(false); setVendorId(null); setVendorLabel(null); }}>
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel Requisition</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="cancel-reason">Reason (optional)</Label>
            <Textarea id="cancel-reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Why is this requisition being cancelled?" rows={3} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Back</Button>
            <Button variant="destructive" disabled={busy}
              onClick={() => { void runAction('cancel', { reason: cancelReason }); setCancelOpen(false); setCancelReason(''); }}>
              Cancel Requisition
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete Requisition</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">This requisition will be permanently removed. This cannot be undone.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Keep</Button>
            <Button variant="destructive" disabled={busy} onClick={() => { void doDelete(); setDeleteOpen(false); }}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
