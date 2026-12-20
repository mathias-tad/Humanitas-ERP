import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, Check, Loader2, Pause, Play, Receipt, RefreshCw, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { TimelinePanel } from '@/components/platform/TimelinePanel';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { SubscriptionStateBadge } from './SubscriptionsPage';
import {
  BILLING_MODES, BILLING_MODE_LABELS, RECURRENCE_LABELS, RECURRENCE_UNITS, money,
  useDeleteSubscription, useSaveSubscription, useSubscription, useSubscriptionAction, useSubscriptionPlans,
  type BillingMode, type RecurrenceUnit, type SubscriptionAction, type SubscriptionDetail, type SubscriptionInput, type SubscriptionLine,
} from '@/hooks/useSubscriptions';

interface FormLine {
  key: string;
  product_id: string | null;
  product_name: string | null;
  name: string;
  quantity: string;
  unit_price: string;
  discount_percent: string;
  tax_code: string;
}

let seq = 0;
const newKey = () => `l${++seq}`;
const emptyLine = (): FormLine => ({ key: newKey(), product_id: null, product_name: null, name: '', quantity: '1', unit_price: '0', discount_percent: '0', tax_code: 'VAT15' });
const dateOnly = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');

interface Header {
  customer_id: string | null;
  customer_label: string | null;
  plan_id: string | null;
  start_date: string;
  end_date: string;
  billing_mode: BillingMode;
  recurrence_unit: RecurrenceUnit;
  recurrence_interval: string;
  currency: string;
  notes: string;
}

const emptyHeader: Header = {
  customer_id: null, customer_label: null, plan_id: null, start_date: '', end_date: '', billing_mode: 'advance',
  recurrence_unit: 'month', recurrence_interval: '1', currency: 'ETB', notes: '',
};

function headerOf(s: SubscriptionDetail): Header {
  return {
    customer_id: s.customer_id, customer_label: s.customer_name, plan_id: s.plan_id,
    start_date: dateOnly(s.start_date), end_date: dateOnly(s.end_date),
    billing_mode: s.billing_mode, recurrence_unit: s.recurrence_unit,
    recurrence_interval: String(s.recurrence_interval), currency: s.currency, notes: s.notes ?? '',
  };
}

function linesOf(lines: SubscriptionLine[]): FormLine[] {
  return lines.map((l) => ({
    key: newKey(), product_id: l.product_id, product_name: l.product_name ?? null,
    name: l.name, quantity: String(l.quantity), unit_price: String(l.unit_price),
    discount_percent: String(l.discount_percent ?? 0), tax_code: l.tax_code ?? 'VAT15',
  }));
}

export default function SubscriptionPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = !id;
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const sub = useSubscription(id);
  const plans = useSubscriptionPlans();
  const save = useSaveSubscription();
  const action = useSubscriptionAction();
  const del = useDeleteSubscription();

  const o = sub.data;
  const state = o?.state ?? 'draft';
  const editable = isNew || state === 'draft';
  const canEdit = hasPermission('edit_subscriptions');
  const canClose = hasPermission('close_subscriptions');
  const canInvoice = hasPermission('invoice_subscriptions');

  const [header, setHeader] = useState<Header>(emptyHeader);
  const [lines, setLines] = useState<FormLine[]>([emptyLine()]);
  const [dirty, setDirty] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeReason, setCloseReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (o) { setHeader(headerOf(o)); setLines(o.lines.length ? linesOf(o.lines) : [emptyLine()]); setDirty(false); }
  }, [o]);

  const change = (patch: Partial<Header>) => { setHeader((h) => ({ ...h, ...patch })); setDirty(true); };
  const changeLine = (key: string, patch: Partial<FormLine>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setDirty(true);
  };
  const addLine = () => setLines((ls) => [...ls, emptyLine()]);
  const removeLine = (key: string) => { setLines((ls) => ls.filter((l) => l.key !== key)); setDirty(true); };

  const busy = save.isPending || action.isPending || del.isPending;

  const toInput = (): SubscriptionInput => ({
    customer_id: header.customer_id ?? undefined,
    plan_id: header.plan_id ?? undefined,
    start_date: header.start_date || undefined,
    end_date: header.end_date || undefined,
    billing_mode: header.billing_mode,
    recurrence_unit: header.recurrence_unit,
    recurrence_interval: Number(header.recurrence_interval) || 1,
    currency: header.currency,
    notes: header.notes || undefined,
    lines: lines
      .filter((l) => l.product_id && Number(l.quantity) > 0)
      .map((l) => ({
        product_id: l.product_id!, name: l.name, quantity: Number(l.quantity),
        unit_price: Number(l.unit_price), discount_percent: Number(l.discount_percent || 0),
      })),
  });

  const doSave = async () => {
    try {
      const res = await save.mutateAsync({ id, input: toInput() });
      toast.success(isNew ? `Subscription ${res.number} created` : 'Subscription saved');
      if (isNew) navigate(`/sales/subscriptions/${res.id}`, { replace: true });
      setDirty(false);
    } catch (e) { toast.error(errorMessage(e)); }
  };

  const run = async (act: SubscriptionAction, body?: Record<string, unknown>) => {
    try {
      const res = await action.mutateAsync({ id: id!, action: act, body });
      const msgs: Record<string, string> = {
        activate: 'Subscription activated', pause: 'Subscription paused',
        close: 'Subscription closed', invoice: 'Invoice generated', renew: 'Subscription renewed',
      };
      toast.success(msgs[act] ?? 'Done');
      if (act === 'invoice' && res && typeof res === 'object' && 'invoice_id' in res) {
        toast.info('Invoice created');
      }
    } catch (e) { toast.error(errorMessage(e)); }
  };

  const doDelete = async () => {
    try { await del.mutateAsync(id!); toast.success('Subscription deleted'); navigate('/sales/subscriptions'); }
    catch (e) { toast.error(errorMessage(e)); }
  };

  useShortcuts([
    ...(canEdit && (editable || !isNew) ? [{ keys: 'mod+s', description: 'Save subscription', group: 'Sales', run: () => { void doSave(); } }] : []),
  ]);

  if (!isNew && sub.isLoading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!isNew && !o) return <div className="p-6 text-muted-foreground">Subscription not found.</div>;

  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center gap-3">
        <Link to="/sales/subscriptions" className="text-muted-foreground hover:text-foreground" aria-label="Back to subscriptions">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="text-xl font-semibold">{isNew ? 'New subscription' : o!.number}</h1>
        {o && <SubscriptionStateBadge state={o.state} />}
      </div>

      {/* Action buttons */}
      <div className="flex flex-wrap gap-2">
        {canEdit && editable && (
          <Button onClick={() => { void doSave(); }} disabled={busy || (!dirty && !isNew)} title={shortcutHint('Save', 'mod+s')}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
          </Button>
        )}
        {canEdit && state === 'draft' && !isNew && (
          <Button onClick={() => run('activate')} disabled={busy}><Check className="mr-1 h-4 w-4" /> Activate</Button>
        )}
        {canEdit && state === 'active' && (
          <Button variant="outline" onClick={() => run('pause')} disabled={busy}><Pause className="mr-1 h-4 w-4" /> Pause</Button>
        )}
        {canEdit && state === 'paused' && (
          <Button onClick={() => run('activate')} disabled={busy}><Play className="mr-1 h-4 w-4" /> Resume</Button>
        )}
        {canInvoice && state === 'active' && (
          <Button variant="outline" onClick={() => run('invoice')} disabled={busy}><Receipt className="mr-1 h-4 w-4" /> Generate invoice</Button>
        )}
        {canEdit && state === 'to_renew' && (
          <Button onClick={() => run('renew')} disabled={busy}><RefreshCw className="mr-1 h-4 w-4" /> Renew</Button>
        )}
        {canClose && state !== 'draft' && state !== 'closed' && (
          <Button variant="outline" onClick={() => setCloseOpen(true)} disabled={busy}><Ban className="mr-1 h-4 w-4" /> Close</Button>
        )}
        {canEdit && state === 'draft' && !isNew && (
          <Button variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)} disabled={busy}><Trash2 className="mr-1 h-4 w-4" /> Delete</Button>
        )}
      </div>

      {/* Form */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4 rounded-lg border p-5">
          <h2 className="text-sm font-medium text-muted-foreground">Subscription details</h2>
          <div className="space-y-1.5">
            <Label>Customer</Label>
            <EntityPicker type="customer" value={header.customer_id} valueLabel={header.customer_label} disabled={!editable || !canEdit}
              onChange={(id, rec: any) => change({ customer_id: id, customer_label: rec?.name ?? null })} />
          </div>
          <div className="space-y-1.5">
            <Label>Plan</Label>
            <Select value={header.plan_id ?? ''} disabled={!editable || !canEdit} onValueChange={(v) => {
              const plan = plans.data?.find((p) => p.id === v);
              if (plan) change({
                plan_id: v, recurrence_unit: plan.recurrence_unit, recurrence_interval: String(plan.recurrence_interval), billing_mode: plan.billing_mode,
              });
              else change({ plan_id: v || null });
            }}>
              <SelectTrigger aria-label="Subscription plan"><SelectValue placeholder="Select a plan" /></SelectTrigger>
              <SelectContent>
                {(plans.data ?? []).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Start date</Label>
              <DateInput value={header.start_date} disabled={!editable || !canEdit} onChange={(e) => change({ start_date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>End date</Label>
              <DateInput value={header.end_date} disabled={!editable || !canEdit} onChange={(e) => change({ end_date: e.target.value })} />
              <p className="text-xs text-muted-foreground">Leave empty for open-ended</p>
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-lg border p-5">
          <h2 className="text-sm font-medium text-muted-foreground">Billing</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Recurrence</Label>
              <Select value={header.recurrence_unit} disabled={!editable || !canEdit} onValueChange={(v) => change({ recurrence_unit: v as RecurrenceUnit })}>
                <SelectTrigger aria-label="Recurrence unit"><SelectValue /></SelectTrigger>
                <SelectContent>{RECURRENCE_UNITS.map((u) => <SelectItem key={u} value={u}>{RECURRENCE_LABELS[u]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Interval</Label>
              <Input type="number" min={1} max={99} value={header.recurrence_interval} disabled={!editable || !canEdit}
                onChange={(e) => change({ recurrence_interval: e.target.value })} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Billing mode</Label>
            <Select value={header.billing_mode} disabled={!editable || !canEdit} onValueChange={(v) => change({ billing_mode: v as BillingMode })}>
              <SelectTrigger aria-label="Billing mode"><SelectValue /></SelectTrigger>
              <SelectContent>{BILLING_MODES.map((m) => <SelectItem key={m} value={m}>{BILLING_MODE_LABELS[m]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Currency</Label>
            <Input value={header.currency} disabled={!editable || !canEdit} onChange={(e) => change({ currency: e.target.value.toUpperCase() })} className="w-24" />
          </div>
          <div className="space-y-1.5">
            <Label>Notes</Label>
            <Textarea value={header.notes} disabled={!canEdit} onChange={(e) => change({ notes: e.target.value })} rows={2} />
          </div>
        </div>
      </div>

      {/* Lines */}
      <div className="rounded-lg border">
        <div className="flex items-center justify-between p-3">
          <h2 className="text-sm font-medium">Recurring lines</h2>
          {editable && canEdit && <Button size="sm" variant="outline" onClick={addLine} aria-label="Add line">+ Add line</Button>}
        </div>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead className="w-[200px]">Product</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="w-20 text-right">Qty</TableHead>
              <TableHead className="w-28 text-right">Unit price</TableHead>
              <TableHead className="w-20 text-right">Disc %</TableHead>
              <TableHead className="w-20">Tax</TableHead>
              {editable && canEdit && <TableHead className="w-10" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.key} className="erp-table-row">
                <TableCell>
                  {editable && canEdit ? (
                    <EntityPicker type="product" value={l.product_id} valueLabel={l.product_name}
                      onChange={(pid, rec: any) => changeLine(l.key, { product_id: pid, product_name: rec?.name ?? null, name: rec?.name ?? '' })} />
                  ) : (l.product_name ?? '—')}
                </TableCell>
                <TableCell>
                  {editable && canEdit ? (
                    <Input value={l.name} onChange={(e) => changeLine(l.key, { name: e.target.value })} className="h-8" />
                  ) : l.name}
                </TableCell>
                <TableCell className="text-right">
                  {editable && canEdit ? (
                    <Input type="number" min={0} value={l.quantity} onChange={(e) => changeLine(l.key, { quantity: e.target.value })} className="h-8 w-16 text-right" />
                  ) : l.quantity}
                </TableCell>
                <TableCell className="text-right">
                  {editable && canEdit ? (
                    <Input type="number" min={0} step={0.01} value={l.unit_price} onChange={(e) => changeLine(l.key, { unit_price: e.target.value })} className="h-8 w-24 text-right" />
                  ) : money(l.unit_price)}
                </TableCell>
                <TableCell className="text-right">
                  {editable && canEdit ? (
                    <Input type="number" min={0} max={100} value={l.discount_percent} onChange={(e) => changeLine(l.key, { discount_percent: e.target.value })} className="h-8 w-16 text-right" />
                  ) : `${l.discount_percent}%`}
                </TableCell>
                <TableCell>{l.tax_code}</TableCell>
                {editable && canEdit && (
                  <TableCell>
                    <Button size="icon-sm" variant="ghost" onClick={() => removeLine(l.key)} aria-label="Remove line"><Trash2 className="h-3.5 w-3.5" /></Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {o && (
          <div className="flex justify-end border-t p-3">
            <span className="text-sm text-muted-foreground">Recurring total: <span className="font-semibold text-foreground">{money(o.amount_recurring)} {o.currency}</span></span>
          </div>
        )}
      </div>

      {/* Timeline */}
      {!isNew && id && (
        <TimelinePanel path={`/sales/subscriptions/${id}/timeline`} />
      )}

      {/* Close dialog */}
      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Close subscription</DialogTitle></DialogHeader>
          <div className="space-y-2">
            <Label>Reason</Label>
            <Textarea value={closeReason} onChange={(e) => setCloseReason(e.target.value)} placeholder="Why is this subscription being closed?" rows={3} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCloseOpen(false)}>Cancel</Button>
            <Button variant="destructive" disabled={busy} onClick={() => { run('close', { reason: closeReason }); setCloseOpen(false); }}>
              Close subscription
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete subscription</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">This draft subscription will be permanently deleted.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Cancel</Button>
            <Button variant="destructive" disabled={busy} onClick={() => { void doDelete(); setDeleteOpen(false); }}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
