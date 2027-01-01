import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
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
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  ALLOCATION_METHODS, ALLOCATION_METHOD_LABELS, COST_TYPES, COST_TYPE_LABELS, LANDED_COST_STATE_LABELS,
  money, useDeleteLandedCost, useLandedCost, useLandedCostAction, useSaveLandedCost,
  type AllocationMethod, type CostType, type LandedCostDetail, type LandedCostInput, type LandedCostLineInput,
} from '@/hooks/usePurchasing';

interface FormLine {
  key: string;
  name: string;
  cost_type: CostType | '';
  amount: string;
}

let seq = 0;
const newKey = () => `lc${++seq}`;

const emptyLine = (): FormLine => ({ key: newKey(), name: '', cost_type: '', amount: '' });

const fromDetail = (d: LandedCostDetail): FormLine[] =>
  d.lines.map((l) => ({ key: newKey(), name: l.name, cost_type: l.cost_type, amount: String(l.amount ?? '') }));

interface ReceiptTag {
  id: string;
  label: string;
}

const STATE_BADGE: Record<string, { variant?: 'secondary' | 'destructive'; className?: string }> = {
  draft: { variant: 'secondary' },
  posted: { className: 'bg-success-surface text-success-foreground' },
  cancelled: { variant: 'destructive' },
};

export default function LandedCostPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const detail = useLandedCost(isNew ? undefined : id);
  const save = useSaveLandedCost();
  const act = useLandedCostAction();
  const del = useDeleteLandedCost();

  const [date, setDate] = useState('');
  const [method, setMethod] = useState<AllocationMethod>(ALLOCATION_METHODS[0]);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<FormLine[]>([emptyLine()]);
  const [receipts, setReceipts] = useState<ReceiptTag[]>([]);
  const [receiptInput, setReceiptInput] = useState('');
  const [companyId, setCompanyId] = useState<string | null>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (!detail.data) return;
    const d = detail.data;
    setDate(d.date ? String(d.date).slice(0, 10) : '');
    setMethod(d.allocation_method);
    setNotes(d.notes ?? '');
    setLines(d.lines.length ? fromDetail(d) : [emptyLine()]);
    setReceipts((d.receipts ?? []).map((r) => ({ id: r.transfer_id, label: r.transfer_name ?? r.transfer_id })));
    setDirty(false);
  }, [detail.data]);

  const d = detail.data;
  const state = d?.state ?? 'draft';
  const editable = state === 'draft';
  const canEdit = isNew ? hasPermission('create_landed_costs') : editable && hasPermission('edit_landed_costs');

  const lineTotal = lines.reduce((sum, l) => sum + (Number(l.amount) || 0), 0);

  const patchLine = (key: string, patch: Partial<FormLine>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setDirty(true);
  };
  const addLine = () => { setLines((ls) => [...ls, emptyLine()]); setDirty(true); };
  const removeLine = (key: string) => { setLines((ls) => ls.filter((l) => l.key !== key)); setDirty(true); };

  const addReceipt = () => {
    const val = receiptInput.trim();
    if (!val || receipts.some((r) => r.id === val)) return;
    setReceipts((rs) => [...rs, { id: val, label: val }]);
    setReceiptInput('');
    setDirty(true);
  };
  const removeReceipt = (rid: string) => { setReceipts((rs) => rs.filter((r) => r.id !== rid)); setDirty(true); };

  const buildInput = (): LandedCostInput => ({
    date: date || undefined,
    allocation_method: method,
    notes: notes || undefined,
    lines: lines
      .filter((l) => l.name && l.cost_type && Number(l.amount) > 0)
      .map((l): LandedCostLineInput => ({ name: l.name, cost_type: l.cost_type as CostType, amount: Number(l.amount) })),
    receipt_ids: receipts.map((r) => r.id),
    ...(isNew ? { company_id: companyId ?? undefined, branch_id: branchId ?? undefined } : {}),
  });

  const doSave = async () => {
    try {
      const saved = await save.mutateAsync({ id: isNew ? undefined : id, input: buildInput() });
      toast.success(isNew ? 'Landed cost created' : 'Saved');
      setDirty(false);
      if (isNew) navigate(`/purchasing/landed-costs/${saved.id}`, { replace: true });
      return saved;
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  };

  const doPost = async () => {
    if (dirty) {
      const saved = await doSave();
      if (!saved) return;
    }
    if (!d) return;
    try {
      await act.mutateAsync({ id: d.id, action: 'post' });
      toast.success('Landed cost posted');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const doCancel = async () => {
    if (!d) return;
    try {
      await act.mutateAsync({ id: d.id, action: 'cancel', body: { reason: cancelReason } });
      toast.success('Landed cost cancelled');
      setCancelOpen(false);
      setCancelReason('');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const doDelete = async () => {
    if (!d) return;
    try {
      await del.mutateAsync(d.id);
      toast.success('Landed cost deleted');
      navigate('/purchasing/landed-costs');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const busy = save.isPending || act.isPending || del.isPending;

  useShortcuts([
    ...(canEdit ? [{ keys: 'mod+s', allowInInputs: true, description: 'Save', group: 'Landed cost', run: () => { void doSave(); } }] : []),
  ]);

  if (!isNew && detail.isLoading) return (
    <div className="space-y-4 p-6">
      <div className="flex items-center gap-3"><Skeleton className="h-8 w-8 rounded-lg" /><div><Skeleton className="h-5 w-48" /><Skeleton className="mt-1 h-3 w-32" /></div></div>
      <div className="flex gap-2"><Skeleton className="h-8 w-20" /><Skeleton className="h-8 w-28" /></div>
      <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="space-y-1.5"><Skeleton className="h-3 w-16" /><Skeleton className="h-8 w-full" /></div>)}
      </div>
      <div className="rounded-lg border"><Skeleton className="h-48 w-full" /></div>
    </div>
  );
  if (!isNew && detail.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(detail.error)}</div>;

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to landed costs" title="Back to landed costs">
            <Link to="/purchasing/landed-costs"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold">{isNew ? 'New landed cost' : d?.name ?? '(Draft)'}</h1>
            {!isNew && (
              <Badge variant={STATE_BADGE[state]?.variant} className={STATE_BADGE[state]?.className}>
                {LANDED_COST_STATE_LABELS[state]}
              </Badge>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <Button onClick={() => { void doSave(); }} disabled={busy || (!dirty && !isNew)} title={shortcutHint('Save', 'mod+s')}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
          </Button>
        )}
        {!isNew && editable && hasPermission('post_landed_costs') && (
          <Button variant="outline" onClick={() => { void doPost(); }} disabled={busy}>Post</Button>
        )}
        {state === 'posted' && hasPermission('post_landed_costs') && (
          <Button variant="outline" onClick={() => setCancelOpen(true)} disabled={busy}><X className="mr-1 h-4 w-4" /> Cancel</Button>
        )}
        {!isNew && editable && hasPermission('delete_landed_costs') && (
          <Button variant="ghost" className="text-destructive" onClick={() => { void doDelete(); }} disabled={busy}>
            <Trash2 className="mr-1 h-4 w-4" /> Delete
          </Button>
        )}
      </div>

      {state === 'cancelled' && d?.cancel_reason && (
        <p className="text-sm text-muted-foreground">Cancelled: {d.cancel_reason}</p>
      )}

      <div className="grid gap-4 rounded-lg border bg-card p-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Date</Label>
          <DateInput value={date} onChange={(e) => { setDate(e.target.value); setDirty(true); }} disabled={!canEdit} />
        </div>
        <div className="space-y-1.5">
          <Label>Allocation method</Label>
          <Select value={method} onValueChange={(v) => { setMethod(v as AllocationMethod); setDirty(true); }} disabled={!canEdit}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {ALLOCATION_METHODS.map((m) => <SelectItem key={m} value={m}>{ALLOCATION_METHOD_LABELS[m]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5 md:col-span-2">
          <Label>Notes</Label>
          <Textarea value={notes} onChange={(e) => { setNotes(e.target.value); setDirty(true); }} disabled={!canEdit} rows={2} />
        </div>
        {isNew && (
          <div className="space-y-1.5 md:col-span-2">
            <CompanyBranchSelect companyId={companyId} branchId={branchId} onCompanyChange={setCompanyId} onBranchChange={setBranchId} />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Cost lines</h2>
          {canEdit && (
            <Button variant="outline" size="sm" onClick={addLine}><Plus className="mr-1 h-3 w-3" /> Add line</Button>
          )}
        </div>
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Cost type</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                {canEdit && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l) => (
                <TableRow key={l.key} className="erp-table-row">
                  <TableCell>
                    {canEdit ? (
                      <Input value={l.name} onChange={(e) => patchLine(l.key, { name: e.target.value })} placeholder="Cost name" />
                    ) : l.name}
                  </TableCell>
                  <TableCell>
                    {canEdit ? (
                      <Select value={l.cost_type} onValueChange={(v) => patchLine(l.key, { cost_type: v as CostType })}>
                        <SelectTrigger><SelectValue placeholder="Type" /></SelectTrigger>
                        <SelectContent>
                          {COST_TYPES.map((ct) => <SelectItem key={ct} value={ct}>{COST_TYPE_LABELS[ct]}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : COST_TYPE_LABELS[l.cost_type as CostType] ?? l.cost_type}
                  </TableCell>
                  <TableCell className="text-right">
                    {canEdit ? (
                      <Input type="number" className="text-right" value={l.amount} onChange={(e) => patchLine(l.key, { amount: e.target.value })} placeholder="0.00" />
                    ) : money(Number(l.amount) || 0)}
                  </TableCell>
                  {canEdit && (
                    <TableCell>
                      <Button variant="ghost" size="icon-sm" onClick={() => removeLine(l.key)} aria-label="Remove line">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
              {lines.length === 0 && (
                <TableRow><TableCell colSpan={canEdit ? 4 : 3} className="py-6 text-center text-muted-foreground">No cost lines yet.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <p className="text-right text-sm font-medium">Total: {money(lineTotal)}</p>
      </div>

      <div className="space-y-2">
        <h2 className="text-base font-semibold">Receipts</h2>
        <div className="flex flex-wrap gap-2">
          {receipts.map((r) => (
            <Badge key={r.id} variant="secondary" className="gap-1 pr-1">
              {r.label}
              {canEdit && (
                <button type="button" onClick={() => removeReceipt(r.id)} className="ml-1 rounded-full p-0.5 hover:bg-muted" aria-label={`Remove receipt ${r.label}`}>
                  <X className="h-3 w-3" />
                </button>
              )}
            </Badge>
          ))}
          {receipts.length === 0 && <span className="text-sm text-muted-foreground">No receipts attached.</span>}
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <Input value={receiptInput} onChange={(e) => setReceiptInput(e.target.value)} placeholder="Receipt ID"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addReceipt(); } }} className="max-w-xs" />
            <Button variant="outline" size="sm" onClick={addReceipt} disabled={!receiptInput.trim()}>Add</Button>
          </div>
        )}
      </div>

      {state === 'posted' && d?.adjustments && d.adjustments.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-base font-semibold">Adjustments</h2>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Original value</TableHead>
                  <TableHead className="text-right">Additional cost</TableHead>
                  <TableHead className="text-right">New cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.adjustments.map((a, i) => (
                  <TableRow key={i} className="erp-table-row">
                    <TableCell className="font-medium">{a.product_name}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(a.original_value)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(a.additional_cost)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(a.new_cost)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel landed cost</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>Reason</Label>
            <Textarea value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={3} placeholder="Why is this being cancelled?" />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Back</Button>
            <Button variant="destructive" onClick={() => { void doCancel(); }} disabled={act.isPending}>
              {act.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null} Cancel landed cost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
