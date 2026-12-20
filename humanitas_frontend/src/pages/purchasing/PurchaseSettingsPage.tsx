import { useEffect, useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { usePurchaseSettings, useSavePurchaseSettings, type PurchaseSettings } from '@/hooks/usePurchasing';

/**
 * Purchasing settings for the selected company (Odoo Purchase -> Settings): order approval above an
 * amount, default lead time, locking fully received orders and the default terms printed on requests.
 */
export default function PurchaseSettingsPage() {
  const { hasPermission } = useAuth();
  const settings = usePurchaseSettings();
  const save = useSavePurchaseSettings();
  const [form, setForm] = useState<PurchaseSettings | null>(null);
  const [approvalOn, setApprovalOn] = useState(false);
  useEffect(() => {
    if (!settings.data) return;
    setForm(settings.data);
    setApprovalOn(settings.data.approval_amount !== null && settings.data.approval_amount !== undefined);
  }, [settings.data]);
  const canEdit = hasPermission('edit_purchase_settings');

  if (settings.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(settings.error)}</div>;
  if (!form) return (
    <div className="max-w-3xl space-y-4 p-6">
      <div><Skeleton className="h-6 w-48" /><Skeleton className="mt-1 h-3 w-72" /></div>
      <div className="space-y-5 rounded-lg border p-5">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="space-y-1.5"><Skeleton className="h-3 w-32" /><Skeleton className="h-8 w-full" /></div>)}
      </div>
    </div>
  );
  const amount = Number(form.approval_amount ?? 0);
  const submit = () => {
    if (approvalOn && !(amount >= 0)) { toast.error('Enter the amount that needs approval'); return; }
    save.mutateAsync({
      approval_amount: approvalOn ? amount : null,
      default_lead_days: Number(form.default_lead_days) || 0,
      lock_received_orders: form.lock_received_orders,
      default_terms: form.default_terms ?? '',
    }).then(() => toast.success('Purchasing settings saved')).catch((e) => toast.error(errorMessage(e)));
  };

  return (
    <div className="max-w-3xl space-y-4 p-6">
      <PageHeader title="Purchasing Settings" description="For the company selected at the top. A company that changes a setting gets its own; the others keep the shared ones." />
      <div className="space-y-5 rounded-lg border p-5">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-4">
            <div>
              <Label htmlFor="ps-approval">Large orders need a manager's approval</Label>
              <p className="text-xs text-muted-foreground">Orders at or above this untaxed amount wait in "To approve" until someone with approve_purchase_orders approves them.</p>
            </div>
            <Switch id="ps-approval" checked={approvalOn} disabled={!canEdit} onCheckedChange={setApprovalOn} />
          </div>
          {approvalOn && (
            <div className="flex items-center gap-2">
              <Input type="number" min={0} step="0.01" className="w-48" aria-label="Approval amount" disabled={!canEdit}
                value={form.approval_amount ?? ''} onChange={(e) => setForm({ ...form, approval_amount: e.target.value })} />
              <span className="text-sm text-muted-foreground">ETB, before tax</span>
            </div>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ps-lead">Default lead time (days)</Label>
          <Input id="ps-lead" type="number" min={0} max={365} className="w-32" disabled={!canEdit} value={form.default_lead_days}
            onChange={(e) => setForm({ ...form, default_lead_days: Number(e.target.value) })} />
          <p className="text-xs text-muted-foreground">Sets the expected date of a line when the vendor price list has no lead time for that product.</p>
        </div>
        <div className="flex items-center justify-between gap-4">
          <div>
            <Label htmlFor="ps-lock">Lock orders once everything is received</Label>
            <p className="text-xs text-muted-foreground">A fully received order is locked so nobody changes it by mistake; unlocking needs lock_purchase_orders.</p>
          </div>
          <Switch id="ps-lock" checked={form.lock_received_orders} disabled={!canEdit} onCheckedChange={(v) => setForm({ ...form, lock_received_orders: v })} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ps-terms">Default terms and conditions</Label>
          <Textarea id="ps-terms" rows={5} disabled={!canEdit} value={form.default_terms ?? ''} placeholder="Printed on new requests for quotation and purchase orders"
            onChange={(e) => setForm({ ...form, default_terms: e.target.value })} />
        </div>
        {canEdit && (
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
          </Button>
        )}
      </div>
    </div>
  );
}
