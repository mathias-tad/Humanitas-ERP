import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { PAYMENT_MODES, PAYMENT_MODE_LABELS, useInvoicingSettings, useSaveInvoicingSettings, type InvoicingSettings } from '@/hooks/useInvoicing';

/** Invoicing settings for the selected company (Odoo Invoicing -> Settings): default payment mode, terms and payment instructions. */
export default function InvoicingSettingsPage() {
  const { hasPermission } = useAuth();
  const settings = useInvoicingSettings();
  const save = useSaveInvoicingSettings();
  const [form, setForm] = useState<InvoicingSettings | null>(null);
  useEffect(() => { if (settings.data) setForm(settings.data); }, [settings.data]);
  const canEdit = hasPermission('edit_invoicing_settings');

  if (settings.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(settings.error)}</div>;
  if (!form) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  const submit = () => save.mutateAsync({
    default_payment_mode: form.default_payment_mode, default_terms: form.default_terms ?? '', payment_instructions: form.payment_instructions ?? '',
    discount_entry: form.discount_entry ?? 'percent',
  }).then(() => toast.success('Invoicing settings saved')).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="max-w-3xl space-y-4 p-6">
      <PageHeader title="Invoicing Settings" description="For the company selected at the top. A company that changes a setting gets its own; the others keep the shared ones." />
      <div className="space-y-5 rounded-lg border p-5">
        <div className="space-y-1.5">
          <Label>Default payment mode</Label>
          <Select value={form.default_payment_mode} disabled={!canEdit} onValueChange={(v) => setForm({ ...form, default_payment_mode: v })}>
            <SelectTrigger className="w-72" aria-label="Default payment mode"><SelectValue /></SelectTrigger>
            <SelectContent>{PAYMENT_MODES.map((m) => <SelectItem key={m} value={m}>{PAYMENT_MODE_LABELS[m]}</SelectItem>)}</SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Set on every new invoice (MoR payment mode); it can be changed on the invoice.</p>
        </div>
        <div className="space-y-1.5">
          <Label>Line discounts typed as</Label>
          <Select value={form.discount_entry ?? 'percent'} disabled={!canEdit} onValueChange={(v) => setForm({ ...form, discount_entry: v as 'percent' | 'amount' })}>
            <SelectTrigger className="w-72" aria-label="Line discounts typed as"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="percent">A percent (the amount shown)</SelectItem>
              <SelectItem value="amount">A fixed amount (the percent shown)</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">How the discount column of invoice lines is filled in. A fixed amount is kept to the cent on the invoice and at MoR.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="is-instructions">Payment instructions</Label>
          <Textarea id="is-instructions" rows={3} disabled={!canEdit} value={form.payment_instructions ?? ''}
            onChange={(e) => setForm({ ...form, payment_instructions: e.target.value })} placeholder="Bank: Commercial Bank of Ethiopia, account 1000…" />
          <p className="text-xs text-muted-foreground">Printed under the totals of every invoice.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="is-terms">Default terms and conditions</Label>
          <Textarea id="is-terms" rows={6} disabled={!canEdit} value={form.default_terms ?? ''} onChange={(e) => setForm({ ...form, default_terms: e.target.value })}
            placeholder="Printed on every new invoice that does not come with its own" />
        </div>
        <p className="text-xs text-muted-foreground">Whether sales orders bill ordered or delivered quantities is set in Sales → Settings.</p>
        {canEdit && (
          <Button onClick={() => { void submit(); }} disabled={save.isPending}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
          </Button>
        )}
      </div>
    </div>
  );
}
