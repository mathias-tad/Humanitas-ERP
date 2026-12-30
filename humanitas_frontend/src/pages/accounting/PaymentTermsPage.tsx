import { useState } from 'react';
import { Edit2, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { usePaymentTerms, useSavePaymentTerm, type PaymentTerm } from '@/hooks/useAccounting';

export default function PaymentTermsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_payment_terms');
  const terms = usePaymentTerms();
  const save = useSavePaymentTerm();

  const [editing, setEditing] = useState<PaymentTerm | 'new' | null>(null);
  const [name, setName] = useState('');
  const [dueDays, setDueDays] = useState('30');
  const [discountDays, setDiscountDays] = useState('');
  const [discountPercent, setDiscountPercent] = useState('');
  const [active, setActive] = useState(true);

  const openNew = () => {
    setEditing('new');
    setName('');
    setDueDays('30');
    setDiscountDays('');
    setDiscountPercent('');
    setActive(true);
  };

  const openEdit = (t: PaymentTerm) => {
    setEditing(t);
    setName(t.name);
    setDueDays(String(t.due_days));
    setDiscountDays(t.discount_days != null ? String(t.discount_days) : '');
    setDiscountPercent(t.discount_percent != null ? String(Number(t.discount_percent)) : '');
    setActive(t.is_active);
  };

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined;
    save
      .mutateAsync({
        id,
        body: {
          name: name.trim(),
          due_days: Number(dueDays),
          discount_days: discountDays ? Number(discountDays) : null,
          discount_percent: discountPercent ? Number(discountPercent) : null,
          is_active: active,
        },
      })
      .then(() => {
        toast.success(id ? 'Payment term updated' : 'Payment term created');
        setEditing(null);
      })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const rows = (terms.data ?? []) as PaymentTerm[];

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Payment Terms"
        description="Define standard payment terms for invoices and bills."
        actions={
          canManage ? (
            <Button onClick={openNew}>
              <Plus className="mr-2 h-4 w-4" /> New term
            </Button>
          ) : undefined
        }
      />

      {terms.isLoading && (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}

      {!terms.isLoading && rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">
          No payment terms defined yet.
        </div>
      )}

      {rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Due days</TableHead>
                <TableHead className="text-right">Discount days</TableHead>
                <TableHead className="text-right">Discount %</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead className="w-16 text-right">Edit</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((t) => (
                <TableRow key={t.id} className={!t.is_active ? 'opacity-60' : ''}>
                  <TableCell className="font-medium">{t.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{t.due_days}</TableCell>
                  <TableCell className="text-right tabular-nums">{t.discount_days ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{t.discount_percent != null ? `${Number(t.discount_percent)}%` : '—'}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={t.is_active ? 'border-success text-success-foreground' : 'border-border text-muted-foreground'}>
                      {t.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${t.name}`} title={`Edit ${t.name}`} onClick={() => openEdit(t)}>
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New payment term' : `Edit ${editing ? (editing as PaymentTerm).name : ''}`}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pt-name">Name</Label>
              <Input id="pt-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Net 30" />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="pt-due">Due days</Label>
                <Input id="pt-due" type="number" min={0} max={365} value={dueDays} onChange={(e) => setDueDays(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pt-disc-days">Discount days</Label>
                <Input id="pt-disc-days" type="number" min={0} max={365} value={discountDays} onChange={(e) => setDiscountDays(e.target.value)} placeholder="Optional" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pt-disc-pct">Discount %</Label>
                <Input id="pt-disc-pct" type="number" min={0} max={100} step="0.01" value={discountPercent} onChange={(e) => setDiscountPercent(e.target.value)} placeholder="Optional" />
              </div>
            </div>
            {editing !== 'new' && (
              <div className="flex items-center justify-between rounded-md border p-3">
                <Label htmlFor="pt-active">Active</Label>
                <Switch id="pt-active" checked={active} onCheckedChange={setActive} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!name.trim() || !dueDays || save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
