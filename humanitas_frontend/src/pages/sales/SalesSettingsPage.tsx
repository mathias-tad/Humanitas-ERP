import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  INVOICE_ON_DELIVERY_LABELS, INVOICE_POLICY_LABELS, OVERDUE_CHECK_LABELS, useSalesSettings, useSaveSalesSettings, type InvoiceOnDelivery, type InvoicePolicy, type SalesSettings,
} from '@/hooks/useSales';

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
    </div>
  );
}
