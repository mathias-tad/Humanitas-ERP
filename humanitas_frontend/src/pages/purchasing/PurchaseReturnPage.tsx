import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ClipboardCheck, Loader2, PackageCheck, Plus, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { TimelinePanel } from '@/components/platform/TimelinePanel';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  PURCHASE_RETURN_STATE_LABELS, PURCHASE_TAX_CODES, PURCHASE_TAX_LABELS,
  money, useDeletePurchaseReturn, usePurchaseReturn, usePurchaseReturnAction,
  usePurchaseReturnReasons, useSavePurchaseReturn,
  type PurchaseReturnDetail, type PurchaseReturnLine, type PurchaseReturnLineInput, type PurchaseReturnState, type PurchaseTaxCode,
} from '@/hooks/usePurchasing';

const STATE_VARIANT: Record<PurchaseReturnState, 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'outline' | 'destructive-surface'> = {
  draft: 'secondary', approved: 'info-surface', received: 'warning-surface',
  inspected: 'warning-surface', done: 'success-surface', cancel: 'destructive-surface',
};

interface FormLine {
  key: string;
  id?: string;
  product_id: string | null;
  product_label: string | null;
  name: string;
  quantity: number | string;
  unit_price: number | string;
  uom_id: string | null;
  uom_label: string | null;
  tax_code: PurchaseTaxCode | null;
  received_qty: number | string | null;
  restock_qty: number | string | null;
  scrap_qty: number | string | null;
}

let seq = 0;
const newKey = () => `rl${++seq}`;

const blankLine = (): FormLine => ({
  key: newKey(), product_id: null, product_label: null, name: '', quantity: 1,
  unit_price: '', uom_id: null, uom_label: null, tax_code: null,
  received_qty: null, restock_qty: null, scrap_qty: null,
});

const fromDetail = (lines: PurchaseReturnLine[]): FormLine[] =>
  lines.map((l) => ({
    key: newKey(), id: l.id, product_id: l.product_id, product_label: l.product_name ?? null,
    name: l.name ?? '', quantity: l.quantity, unit_price: l.unit_price,
    uom_id: null, uom_label: l.uom_name ?? null, tax_code: l.tax_code,
    received_qty: l.received_qty, restock_qty: l.restock_qty, scrap_qty: l.scrap_qty,
  }));

interface Header {
  vendor_id: string | null;
  vendor_label: string | null;
  order_id: string | null;
  order_label: string | null;
  reason_id: string | null;
  reason_notes: string;
  company_id: string | null;
  branch_id: string | null;
}

const emptyHeader: Header = {
  vendor_id: null, vendor_label: null, order_id: null, order_label: null,
  reason_id: null, reason_notes: '', company_id: null, branch_id: null,
};

function headerOf(r: PurchaseReturnDetail): Header {
  return {
    vendor_id: r.vendor_id, vendor_label: r.vendor_name, order_id: r.order_id,
    order_label: r.order_name, reason_id: r.reason_id, reason_notes: r.reason_notes ?? '',
    company_id: r.company_id, branch_id: r.branch_id,
  };
}

interface InspectLine {
  id: string;
  name: string;
  quantity: number;
  received_qty: string;
  restock_qty: string;
  scrap_qty: string;
}

export default function PurchaseReturnPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const ret = usePurchaseReturn(isNew ? undefined : id);
  const reasons = usePurchaseReturnReasons();
  const save = useSavePurchaseReturn();
  const act = usePurchaseReturnAction();
  const del = useDeletePurchaseReturn();

  const [header, setHeader] = useState<Header>(emptyHeader);
  const [lines, setLines] = useState<FormLine[]>([blankLine()]);
  const [dirty, setDirty] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [inspectLines, setInspectLines] = useState<InspectLine[]>([]);
  const [inspectNotes, setInspectNotes] = useState('');
  const [tab, setTab] = useState('lines');

  useEffect(() => {
    if (!ret.data) return;
    setHeader(headerOf(ret.data));
    setLines(fromDetail(ret.data.lines));
    setDirty(false);
  }, [ret.data]);

  const r = ret.data;
  const state: PurchaseReturnState = r?.state ?? 'draft';
  const editable = isNew ? hasPermission('create_purchase_returns') : state === 'draft' && hasPermission('edit_purchase_returns');

  const change = (patch: Partial<Header>) => { setHeader((h) => ({ ...h, ...patch })); setDirty(true); };
  const patchLine = (key: string, patch: Partial<FormLine>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); setDirty(true); };

  const buildInput = () => {
    const lineInputs: PurchaseReturnLineInput[] = lines
      .filter((l) => l.product_id || String(l.name).trim())
      .map((l) => ({
        ...(l.id ? { id: l.id } : {}),
        ...(l.product_id ? { product_id: l.product_id } : {}),
        name: String(l.name).trim(),
        quantity: Number(l.quantity) || 0,
        unit_price: Number(l.unit_price) || 0,
        ...(l.uom_id ? { uom_id: l.uom_id } : {}),
        ...(l.tax_code ? { tax_code: l.tax_code } : {}),
      }));
    return {
      vendor_id: header.vendor_id!,
      ...(header.order_id ? { order_id: header.order_id } : {}),
      ...(header.reason_id ? { reason_id: header.reason_id } : {}),
      reason_notes: header.reason_notes || undefined,
      lines: lineInputs,
    };
  };

  const doSave = async () => {
    if (!header.vendor_id) { toast.error('Select a vendor'); return; }
    try {
      const res = await save.mutateAsync({ id: isNew ? undefined : id, input: buildInput() });
      toast.success(isNew ? 'Return created' : 'Return saved');
      if (isNew) navigate(`/purchasing/returns/${res.id}`, { replace: true });
      setDirty(false);
    } catch (e) { toast.error(errorMessage(e)); }
  };

  const doAction = async (action: 'approve' | 'receive' | 'complete' | 'draft' | 'cancel', body?: Record<string, unknown>) => {
    try {
      await act.mutateAsync({ id: id!, action, body });
      const msg: Record<string, string> = { approve: 'Return approved', receive: 'Sent to the vendor: validate the return transfer in Inventory when the goods leave', complete: 'Return completed: a draft credit note was made from the order\'s bill when there is one', draft: 'Reset to draft', cancel: 'Return cancelled' };
      toast.success(msg[action] ?? 'Action completed');
      if (action === 'cancel') setCancelOpen(false);
    } catch (e) { toast.error(errorMessage(e)); }
  };

  const openInspect = () => {
    const il: InspectLine[] = lines.filter((l) => l.id).map((l) => ({
      id: l.id!,
      name: l.product_label || l.name,
      quantity: Number(l.quantity),
      received_qty: String(Number(l.received_qty ?? l.quantity)),
      restock_qty: String(Number(l.restock_qty ?? l.quantity)),
      scrap_qty: String(Number(l.scrap_qty ?? 0)),
    }));
    setInspectLines(il);
    setInspectNotes('');
    setInspectOpen(true);
  };

  const doInspect = async () => {
    try {
      await act.mutateAsync({
        id: id!, action: 'inspect',
        body: {
          lines: inspectLines.map((l) => ({
            id: l.id, received_qty: Number(l.received_qty), restock_qty: Number(l.restock_qty), scrap_qty: Number(l.scrap_qty),
          })),
          inspection_notes: inspectNotes || undefined,
        },
      });
      toast.success('Vendor check recorded');
      setInspectOpen(false);
    } catch (e) { toast.error(errorMessage(e)); }
  };

  const doDelete = async () => {
    try {
      await del.mutateAsync(id!);
      toast.success('Return deleted');
      navigate('/purchasing/returns', { replace: true });
    } catch (e) { toast.error(errorMessage(e)); }
  };

  useShortcuts([
    ...(editable && dirty ? [{ keys: 'ctrl+s', description: 'Save return', group: 'Purchase Returns', run: doSave }] : []),
  ]);

  if (!isNew && ret.isLoading) {
    return <div className="space-y-4 p-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div>;
  }

  const actions = r?.actions ?? [];

  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center gap-3">
        <Link to="/purchasing/returns" className="text-muted-foreground hover:text-foreground"><ArrowLeft className="h-5 w-5" /></Link>
        <h1 className="text-xl font-semibold">{isNew ? 'New Purchase Return' : r?.name ?? ''}</h1>
        {r && <Badge variant={STATE_VARIANT[state]}>{PURCHASE_RETURN_STATE_LABELS[state]}</Badge>}
        <div className="ml-auto flex gap-2">
          {editable && dirty && (
            <Button onClick={doSave} disabled={save.isPending} title={shortcutHint('Save', 'Ctrl+S')}>
              {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save
            </Button>
          )}
          {!isNew && actions.includes('approve') && hasPermission('approve_purchase_returns') && (
            <Button variant="default" onClick={() => doAction('approve')} disabled={act.isPending}><Check className="mr-2 h-4 w-4" /> Approve</Button>
          )}
          {!isNew && actions.includes('receive') && hasPermission('approve_purchase_returns') && (
            <Button variant="outline" onClick={() => doAction('receive')} disabled={act.isPending}><PackageCheck className="mr-2 h-4 w-4" /> Send to vendor</Button>
          )}
          {!isNew && actions.includes('inspect') && hasPermission('inspect_purchase_returns') && (
            <Button variant="outline" onClick={openInspect} disabled={act.isPending}><ClipboardCheck className="mr-2 h-4 w-4" /> Record vendor check</Button>
          )}
          {!isNew && actions.includes('complete') && hasPermission('approve_purchase_returns') && (
            <Button variant="default" onClick={() => doAction('complete')} disabled={act.isPending}><Check className="mr-2 h-4 w-4" /> Complete</Button>
          )}
          {!isNew && actions.includes('set_draft') && (
            <Button variant="outline" onClick={() => doAction('draft')} disabled={act.isPending}>Set to Draft</Button>
          )}
          {!isNew && actions.includes('cancel') && hasPermission('approve_purchase_returns') && (
            <Button variant="destructive" onClick={() => setCancelOpen(true)}><X className="mr-2 h-4 w-4" /> Cancel</Button>
          )}
          {!isNew && state === 'draft' && hasPermission('delete_purchase_returns') && (
            <Button variant="ghost" size="icon" aria-label="Delete return" onClick={() => setDeleteOpen(true)}><Trash2 className="h-4 w-4" /></Button>
          )}
        </div>
      </div>

      {r?.transfer_id && (
        <div className="rounded-lg border px-4 py-2 text-sm">
          <span className="font-medium">Return transfer: </span>
          <Link className="text-primary hover:underline" to="/purchasing/return-transfers">{r.transfer_name}</Link>
          {r.transfer_state !== 'done' && <span className="text-muted-foreground"> (validate it in Inventory when the goods leave)</span>}
        </div>
      )}
      {r?.credit_note_id && (
        <div className="rounded-lg border bg-success-surface/50 px-4 py-2 text-sm">
          <span className="font-medium">Draft credit note: </span>
          <Link className="text-primary hover:underline" to={`/invoicing/bills/${r.credit_note_id}`}>{r.credit_note_name ?? "Draft (numbered when posted)"}</Link>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <Label>Vendor</Label>
          {editable ? (
            <EntityPicker type="vendor" value={header.vendor_id} valueLabel={header.vendor_label}
              onChange={(vid, rec) => { const r = rec as { name?: string } | undefined; change({ vendor_id: vid, vendor_label: r?.name ?? null }); }} placeholder="Select vendor" />
          ) : (
            <p className="text-sm">{header.vendor_label ?? '—'}</p>
          )}
        </div>
        <div>
          <Label>Purchase order</Label>
          {editable ? (
            <EntityPicker type="purchase_order" value={header.order_id} valueLabel={header.order_label}
              onChange={(oid, rec) => change({ order_id: oid, order_label: (rec as { label?: string })?.label ?? null })} placeholder="Optional" />
          ) : (
            <p className="text-sm">{header.order_label ?? '—'}</p>
          )}
        </div>
        <div>
          <Label>Return reason</Label>
          {editable ? (
            <Select value={header.reason_id ?? 'none'} onValueChange={(v) => change({ reason_id: v === 'none' ? null : v })}>
              <SelectTrigger><SelectValue placeholder="Select reason" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                {(reasons.data ?? []).filter((r) => r.is_active).map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm">{r?.reason_name ?? '—'}</p>
          )}
        </div>
      </div>

      {(editable || header.reason_notes) && (
        <div>
          <Label>Reason notes</Label>
          {editable ? (
            <Textarea value={header.reason_notes} onChange={(e) => change({ reason_notes: e.target.value })} rows={2} placeholder="Describe why these goods are being returned" />
          ) : (
            <p className="text-sm">{header.reason_notes || '—'}</p>
          )}
        </div>
      )}

      {isNew && (
        <CompanyBranchSelect
          companyId={header.company_id} branchId={header.branch_id}
          onCompanyChange={(id) => change({ company_id: id })} onBranchChange={(id) => change({ branch_id: id })}
        />
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="lines">Lines ({lines.length})</TabsTrigger>
          {!isNew && <TabsTrigger value="timeline">Timeline</TabsTrigger>}
        </TabsList>

        <TabsContent value="lines">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Unit price</TableHead>
                  <TableHead>Tax</TableHead>
                  {!isNew && state !== 'draft' && <TableHead className="text-right">Sent back</TableHead>}
                  {!isNew && state !== 'draft' && <TableHead className="text-right">Accepted</TableHead>}
                  {!isNew && state !== 'draft' && <TableHead className="text-right">Refused</TableHead>}
                  {editable && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={l.key} className="erp-table-row">
                    <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                    <TableCell>
                      {editable ? (
                        <EntityPicker type="product" value={l.product_id} valueLabel={l.product_label}
                          onChange={(pid, rec) => { const lbl = (rec as { label?: string })?.label ?? ''; patchLine(l.key, { product_id: pid, product_label: lbl, name: lbl }); }} placeholder="Product" />
                      ) : (
                        <span>{l.product_label ?? '—'}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {editable ? (
                        <Input value={l.name} onChange={(e) => patchLine(l.key, { name: e.target.value })} className="h-8" />
                      ) : (
                        <span>{l.name}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable ? (
                        <Input type="number" min="0" step="0.01" value={l.quantity} onChange={(e) => patchLine(l.key, { quantity: e.target.value })} className="h-8 w-20 text-right" />
                      ) : (
                        <span className="tabular-nums">{Number(l.quantity).toLocaleString()}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable ? (
                        <Input type="number" min="0" step="0.01" value={l.unit_price} onChange={(e) => patchLine(l.key, { unit_price: e.target.value })} className="h-8 w-24 text-right" />
                      ) : (
                        <span className="tabular-nums">{money(l.unit_price)}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {editable ? (
                        <Select value={l.tax_code ?? 'none'} onValueChange={(v) => patchLine(l.key, { tax_code: (v === 'none' ? null : v) as PurchaseTaxCode | null })}>
                          <SelectTrigger className="h-8 w-28"><SelectValue placeholder="Tax" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">None</SelectItem>
                            {PURCHASE_TAX_CODES.map((c) => <SelectItem key={c} value={c}>{PURCHASE_TAX_LABELS[c]}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-sm">{l.tax_code ? PURCHASE_TAX_LABELS[l.tax_code] : '—'}</span>
                      )}
                    </TableCell>
                    {!isNew && state !== 'draft' && (
                      <>
                        <TableCell className="text-right tabular-nums">{l.received_qty != null ? Number(l.received_qty).toLocaleString() : '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{l.restock_qty != null ? Number(l.restock_qty).toLocaleString() : '—'}</TableCell>
                        <TableCell className="text-right tabular-nums">{l.scrap_qty != null ? Number(l.scrap_qty).toLocaleString() : '—'}</TableCell>
                      </>
                    )}
                    {editable && (
                      <TableCell>
                        <Button variant="ghost" size="icon-sm" aria-label="Remove line" onClick={() => { setLines((ls) => ls.filter((x) => x.key !== l.key)); setDirty(true); }}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {editable && (
            <Button variant="ghost" className="mt-2" onClick={() => { setLines((ls) => [...ls, blankLine()]); setDirty(true); }}>
              <Plus className="mr-2 h-4 w-4" /> Add line
            </Button>
          )}
        </TabsContent>

        {!isNew && (
          <TabsContent value="timeline">
            <TimelinePanel path={`/purchasing/returns/${id}/timeline`} />
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={inspectOpen} onOpenChange={setInspectOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>Record the vendor's check</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">For each line, enter how many the vendor accepted (credited on the note) and how many it refused.</p>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Sent back</TableHead>
                  <TableHead className="text-right">Accepted</TableHead>
                  <TableHead className="text-right">Refused</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inspectLines.map((il, i) => (
                  <TableRow key={il.id} className="erp-table-row">
                    <TableCell>{il.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{il.quantity}</TableCell>
                    <TableCell className="text-right">
                      <Input type="number" min="0" step="0.01" value={il.received_qty} className="h-8 w-20 text-right"
                        onChange={(e) => setInspectLines((ls) => ls.map((l, j) => j === i ? { ...l, received_qty: e.target.value } : l))} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Input type="number" min="0" step="0.01" value={il.restock_qty} className="h-8 w-20 text-right"
                        onChange={(e) => setInspectLines((ls) => ls.map((l, j) => j === i ? { ...l, restock_qty: e.target.value } : l))} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Input type="number" min="0" step="0.01" value={il.scrap_qty} className="h-8 w-20 text-right"
                        onChange={(e) => setInspectLines((ls) => ls.map((l, j) => j === i ? { ...l, scrap_qty: e.target.value } : l))} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div>
            <Label>Notes from the vendor</Label>
            <Textarea value={inspectNotes} onChange={(e) => setInspectNotes(e.target.value)} rows={2} placeholder="Optional notes" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInspectOpen(false)}>Cancel</Button>
            <Button onClick={doInspect} disabled={act.isPending}>
              {act.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ClipboardCheck className="mr-2 h-4 w-4" />} Record check
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel return</DialogTitle></DialogHeader>
          <Textarea placeholder="Reason for cancellation (optional)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={3} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Keep</Button>
            <Button variant="destructive" onClick={() => doAction('cancel', { reason: cancelReason })} disabled={act.isPending}>Cancel return</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete this return?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">This cannot be undone. Only draft returns can be deleted.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Keep</Button>
            <Button variant="destructive" onClick={doDelete} disabled={del.isPending}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
