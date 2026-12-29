import { useEffect, useState } from 'react';
import { Loader2, Plus, Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { DateInput } from '@/components/ui/date-input';
import {
  INVOICE_ON_DELIVERY_LABELS, INVOICE_POLICY_LABELS, OVERDUE_CHECK_LABELS, useSalesSettings, useSaveSalesSettings, type InvoiceOnDelivery, type InvoicePolicy, type SalesSettings,
  useExchangeRates, useSetExchangeRate,
} from '@/hooks/useSales';
import {
  BILLING_MODES, BILLING_MODE_LABELS, RECURRENCE_LABELS, RECURRENCE_UNITS, recurrenceLabel, useSavePlan, useSubscriptionPlans,
  type BillingMode, type RecurrenceUnit, type SubscriptionPlan,
} from '@/hooks/useSubscriptions';

const CREDIT: Record<SalesSettings['credit_limit_check'], string> = {
  off: 'Off: no check',
  warn: 'Warn: confirm and show a warning',
  block: 'Block: only someone allowed to override can confirm',
};

/** Sales settings for the selected company (Odoo Sales -> Settings): quotation validity, credit check, locking, invoicing policy, default terms. */
export default function SalesSettingsPage() {
  const { hasPermission } = useAuth();
  const settings = useSalesSettings();
  const save = useSaveSalesSettings();
  const [form, setForm] = useState<SalesSettings | null>(null);
  useEffect(() => { if (settings.data) setForm(settings.data); }, [settings.data]);
  const canEdit = hasPermission('edit_sales_settings');

  if (!form) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  const submit = () => save.mutateAsync({
    quotation_validity_days: Number(form.quotation_validity_days), credit_limit_check: form.credit_limit_check,
    lock_confirmed_orders: form.lock_confirmed_orders, default_terms: form.default_terms ?? '', invoice_policy: form.invoice_policy ?? 'order',
    overdue_check: form.overdue_check ?? 'off', overdue_grace_days: Number(form.overdue_grace_days ?? 0) || 0,
    invoice_on_delivery: form.invoice_on_delivery ?? 'off',
    return_window_days: Number(form.return_window_days ?? 0) || 0,
    return_approval_required: form.return_approval_required ?? true,
  }).then(() => toast.success('Sales settings saved')).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="max-w-3xl space-y-4 p-6">
      <PageHeader title="Sales Settings" description="For the company selected at the top. A company that changes a setting gets its own; the others keep the shared ones." />
      <div className="space-y-5 rounded-lg border p-5">
        <div className="space-y-1.5">
          <Label htmlFor="ss-validity">Quotations are valid for (days)</Label>
          <Input id="ss-validity" type="number" min={0} max={365} className="w-32" disabled={!canEdit} value={form.quotation_validity_days}
            onChange={(e) => setForm({ ...form, quotation_validity_days: Number(e.target.value) })} />
          <p className="text-xs text-muted-foreground">Sets the expiry date of a new quotation. 0 = no expiry.</p>
        </div>
        <div className="space-y-1.5">
          <Label>When an order takes a customer over their credit limit</Label>
          <Select value={form.credit_limit_check} disabled={!canEdit} onValueChange={(v) => setForm({ ...form, credit_limit_check: v as SalesSettings['credit_limit_check'] })}>
            <SelectTrigger className="w-96" aria-label="Credit limit check"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(CREDIT) as SalesSettings['credit_limit_check'][]).map((k) => <SelectItem key={k} value={k}>{CREDIT[k]}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Open confirmed orders plus the new one are compared with the credit limit on the customer.</p>
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="ss-lock">Lock orders as soon as they are confirmed</Label>
            <p className="text-xs text-muted-foreground">Nobody can change a locked order; unlocking needs lock_sales_orders.</p>
          </div>
          <Switch id="ss-lock" checked={form.lock_confirmed_orders} disabled={!canEdit} onCheckedChange={(v) => setForm({ ...form, lock_confirmed_orders: v })} />
        </div>
        <div className="space-y-1.5">
          <Label>Invoicing policy</Label>
          <Select value={form.invoice_policy ?? 'order'} disabled={!canEdit} onValueChange={(v) => setForm({ ...form, invoice_policy: v as InvoicePolicy })}>
            <SelectTrigger className="w-72" aria-label="Invoicing policy"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(INVOICE_POLICY_LABELS) as InvoicePolicy[]).map((k) => <SelectItem key={k} value={k}>{INVOICE_POLICY_LABELS[k]}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">What new orders bill: everything ordered, or only what was delivered (services always bill what was ordered). Each order can change it.</p>
        </div>
        <div className="space-y-1.5">
          <Label>Invoice on shipment</Label>
          <Select value={form.invoice_on_delivery ?? 'off'} disabled={!canEdit} onValueChange={(v) => setForm({ ...form, invoice_on_delivery: v as InvoiceOnDelivery })}>
            <SelectTrigger className="w-72" aria-label="Invoice on shipment"><SelectValue /></SelectTrigger>
            <SelectContent>{(Object.keys(INVOICE_ON_DELIVERY_LABELS) as InvoiceOnDelivery[]).map((k) => <SelectItem key={k} value={k}>{INVOICE_ON_DELIVERY_LABELS[k]}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">When an order's delivery is marked done, invoice what can now be invoiced under the order's invoicing policy. No second invoice is made while a draft is waiting; if posting fails, the draft stays and the order notes why.</p>
        </div>
        <div className="space-y-1.5">
          <Label>Customers with overdue invoices</Label>
          <div className="flex flex-wrap items-center gap-3">
            <Select value={form.overdue_check ?? 'off'} disabled={!canEdit} onValueChange={(v) => setForm({ ...form, overdue_check: v as NonNullable<SalesSettings['overdue_check']> })}>
              <SelectTrigger className="w-72" aria-label="Customers with overdue invoices"><SelectValue /></SelectTrigger>
              <SelectContent>{(Object.keys(OVERDUE_CHECK_LABELS) as NonNullable<SalesSettings['overdue_check']>[]).map((k) => <SelectItem key={k} value={k}>{OVERDUE_CHECK_LABELS[k]}</SelectItem>)}</SelectContent>
            </Select>
            <Label htmlFor="ss-grace" className="text-xs font-normal text-muted-foreground">Grace days</Label>
            <Input id="ss-grace" type="number" min={0} max={365} className="w-24" disabled={!canEdit || (form.overdue_check ?? 'off') === 'off'}
              value={String(form.overdue_grace_days ?? 0)} onChange={(e) => setForm({ ...form, overdue_grace_days: Number(e.target.value) })} />
          </div>
          <p className="text-xs text-muted-foreground">
            Warn shows the customer's overdue invoices on their orders. Block also stops their deliveries from being marked done until they pay; people allowed to ship to customers with overdue invoices can still ship. An invoice counts once it is this many days past its due date.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ss-ret-win">Customer return window (days)</Label>
          <Input id="ss-ret-win" type="number" min={0} max={3650} className="w-32" disabled={!canEdit} value={String(form.return_window_days ?? 0)}
            onChange={(e) => setForm({ ...form, return_window_days: Number(e.target.value) })} />
          <p className="text-xs text-muted-foreground">Days after delivery or invoice a customer can open an RMA. 0 = no limit.</p>
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="ss-ret-app">Require manager approval for customer returns</Label>
            <p className="text-xs text-muted-foreground">When off, a new RMA is approved at once and creates the return transfer immediately.</p>
          </div>
          <Switch id="ss-ret-app" checked={form.return_approval_required ?? true} disabled={!canEdit} onCheckedChange={(v) => setForm({ ...form, return_approval_required: v })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ss-terms">Default terms and conditions</Label>
          <Textarea id="ss-terms" rows={6} disabled={!canEdit} value={form.default_terms ?? ''} onChange={(e) => setForm({ ...form, default_terms: e.target.value })}
            placeholder="Printed on every new quotation" />
        </div>
        {canEdit && (
          <Button onClick={() => { void submit(); }} disabled={save.isPending}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
          </Button>
        )}
      </div>

      <ExchangeRatesSection canEdit={canEdit} />

      <SubscriptionPlansSection canEdit={canEdit} />
    </div>
  );
}

function ExchangeRatesSection({ canEdit }: { canEdit: boolean }) {
  const rates = useExchangeRates({ limit: 50 });
  const setRate = useSetExchangeRate();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ from_currency: '', to_currency: '', rate: '', rate_date: '' });

  const doSave = async () => {
    if (!form.from_currency.trim() || !form.to_currency.trim() || !form.rate || Number(form.rate) <= 0) {
      toast.error('All fields are required'); return;
    }
    try {
      await setRate.mutateAsync({
        from_currency: form.from_currency.toUpperCase().trim(),
        to_currency: form.to_currency.toUpperCase().trim(),
        rate: Number(form.rate),
        rate_date: form.rate_date || new Date().toISOString().slice(0, 10),
      });
      toast.success('Exchange rate saved');
      setOpen(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const data = rates.data?.data ?? [];

  return (
    <div className="space-y-3 rounded-lg border p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold">Exchange Rates</h2>
          <p className="text-xs text-muted-foreground">Currency conversion rates for multi-currency sales invoicing and FX gain/loss.</p>
        </div>
        {canEdit && (
          <Button size="sm" onClick={() => { setForm({ from_currency: '', to_currency: '', rate: '', rate_date: new Date().toISOString().slice(0, 10) }); setOpen(true); }}>
            <Plus className="mr-1 h-4 w-4" /> Set rate
          </Button>
        )}
      </div>

      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead>From</TableHead>
            <TableHead>To</TableHead>
            <TableHead className="text-right">Rate</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Source</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((r) => (
            <TableRow key={r.id} className="erp-table-row">
              <TableCell className="font-medium">{r.from_currency}</TableCell>
              <TableCell className="font-medium">{r.to_currency}</TableCell>
              <TableCell className="text-right tabular-nums">{r.rate}</TableCell>
              <TableCell className="text-xs">{r.rate_date}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{r.source ?? 'manual'}</TableCell>
            </TableRow>
          ))}
          {data.length === 0 && (
            <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">No exchange rates set</TableCell></TableRow>
          )}
        </TableBody>
      </Table>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Set exchange rate</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="fx-from">From currency</Label>
                <Input id="fx-from" maxLength={3} placeholder="e.g. USD" value={form.from_currency}
                  onChange={(e) => setForm({ ...form, from_currency: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="fx-to">To currency</Label>
                <Input id="fx-to" maxLength={3} placeholder="e.g. ETB" value={form.to_currency}
                  onChange={(e) => setForm({ ...form, to_currency: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="fx-rate">Rate</Label>
                <Input id="fx-rate" type="number" min={0} step="0.000001" placeholder="e.g. 56.50" value={form.rate}
                  onChange={(e) => setForm({ ...form, rate: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="fx-date">Rate date</Label>
                <DateInput id="fx-date" value={form.rate_date}
                  onChange={(e) => setForm({ ...form, rate_date: e.target.value })} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">If a rate already exists for this pair and date it will be updated.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => { void doSave(); }} disabled={setRate.isPending}>
              {setRate.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SubscriptionPlansSection({ canEdit }: { canEdit: boolean }) {
  const plans = useSubscriptionPlans();
  const savePlan = useSavePlan();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<SubscriptionPlan> & { id?: string }>({});

  const openNew = () => { setEditing({ recurrence_unit: 'month', recurrence_interval: 1, billing_mode: 'advance', auto_renew: true, renewal_lead_days: 30, min_term_months: 0 }); setOpen(true); };
  const openEdit = (p: SubscriptionPlan) => { setEditing({ ...p }); setOpen(true); };
  const doSave = async () => {
    try {
      await savePlan.mutateAsync({ id: editing.id, input: editing });
      toast.success(editing.id ? 'Plan updated' : 'Plan created');
      setOpen(false);
    } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div className="space-y-3 rounded-lg border p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold">Subscription Plans</h2>
          <p className="text-xs text-muted-foreground">Recurring billing templates; each subscription picks one.</p>
        </div>
        {canEdit && <Button size="sm" onClick={openNew}><Plus className="mr-1 h-4 w-4" /> Add plan</Button>}
      </div>

      <Table>
        <TableHeader className="erp-table-header">
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Recurrence</TableHead>
            <TableHead>Billing</TableHead>
            <TableHead>Min term</TableHead>
            <TableHead>Auto-renew</TableHead>
            <TableHead>Lead days</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(plans.data ?? []).map((p) => (
            <TableRow key={p.id} className={canEdit ? 'erp-table-row cursor-pointer' : 'erp-table-row'} onClick={() => canEdit && openEdit(p)}>
              <TableCell className="font-medium">{p.name}</TableCell>
              <TableCell>{recurrenceLabel(p.recurrence_unit, p.recurrence_interval)}</TableCell>
              <TableCell>{BILLING_MODE_LABELS[p.billing_mode]}</TableCell>
              <TableCell>{p.min_term_months ? `${p.min_term_months} months` : '—'}</TableCell>
              <TableCell>{p.auto_renew ? 'Yes' : 'No'}</TableCell>
              <TableCell>{p.renewal_lead_days}</TableCell>
            </TableRow>
          ))}
          {plans.data?.length === 0 && (
            <TableRow><TableCell colSpan={6} className="py-6 text-center text-muted-foreground">No plans yet</TableCell></TableRow>
          )}
        </TableBody>
      </Table>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing.id ? 'Edit plan' : 'New subscription plan'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Name</Label>
              <Input value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Recurrence</Label>
                <Select value={editing.recurrence_unit ?? 'month'} onValueChange={(v) => setEditing({ ...editing, recurrence_unit: v as RecurrenceUnit })}>
                  <SelectTrigger aria-label="Recurrence unit"><SelectValue /></SelectTrigger>
                  <SelectContent>{RECURRENCE_UNITS.map((u) => <SelectItem key={u} value={u}>{RECURRENCE_LABELS[u]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Interval</Label>
                <Input type="number" min={1} max={99} value={String(editing.recurrence_interval ?? 1)} onChange={(e) => setEditing({ ...editing, recurrence_interval: Number(e.target.value) })} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Billing mode</Label>
              <Select value={editing.billing_mode ?? 'advance'} onValueChange={(v) => setEditing({ ...editing, billing_mode: v as BillingMode })}>
                <SelectTrigger aria-label="Billing mode"><SelectValue /></SelectTrigger>
                <SelectContent>{BILLING_MODES.map((m) => <SelectItem key={m} value={m}>{BILLING_MODE_LABELS[m]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Min term (months)</Label>
                <Input type="number" min={0} value={String(editing.min_term_months ?? 0)} onChange={(e) => setEditing({ ...editing, min_term_months: Number(e.target.value) || null })} />
              </div>
              <div className="space-y-1">
                <Label>Renewal lead days</Label>
                <Input type="number" min={0} value={String(editing.renewal_lead_days ?? 30)} onChange={(e) => setEditing({ ...editing, renewal_lead_days: Number(e.target.value) })} />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={editing.auto_renew ?? true} onCheckedChange={(v) => setEditing({ ...editing, auto_renew: v })} id="plan-renew" />
              <Label htmlFor="plan-renew">Auto-renew</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => { void doSave(); }} disabled={savePlan.isPending || !editing.name?.trim()}>
              {savePlan.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} {editing.id ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
