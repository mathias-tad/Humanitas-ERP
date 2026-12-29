import { useState } from 'react';
import { Loader2, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useCarriers, useSaveCarrier, useDeleteCarrier, type CarrierRow } from '@/hooks/useSales';

const CARRIER_TYPES: { value: string; label: string }[] = [
  { value: 'local_courier', label: 'Local courier' },
  { value: 'manual', label: 'Manual' },
];

interface CarrierForm {
  name: string;
  code: string;
  carrier_type: string;
  tracking_url_template: string;
  is_default: boolean;
  active: boolean;
}

const emptyForm: CarrierForm = { name: '', code: '', carrier_type: 'local_courier', tracking_url_template: '', is_default: false, active: true };

export default function SalesCarriersPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('create_sales_carriers');
  const canEdit = hasPermission('edit_sales_carriers');
  const canDelete = hasPermission('delete_sales_carriers');

  const carriers = useCarriers();
  const save = useSaveCarrier();
  const del = useDeleteCarrier();

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>();
  const [form, setForm] = useState<CarrierForm>(emptyForm);
  const [delOpen, setDelOpen] = useState<CarrierRow | null>(null);

  const openNew = () => { setEditId(undefined); setForm(emptyForm); setOpen(true); };
  const openEdit = (c: CarrierRow) => {
    setEditId(c.id);
    setForm({
      name: c.name, code: c.code, carrier_type: c.carrier_type,
      tracking_url_template: c.tracking_url_template ?? '', is_default: c.is_default, active: c.active,
    });
    setOpen(true);
  };

  const doSave = async () => {
    if (!form.name.trim()) { toast.error('Name is required'); return; }
    if (!form.code.trim()) { toast.error('Code is required'); return; }
    try {
      await save.mutateAsync({ id: editId, name: form.name, code: form.code, carrier_type: form.carrier_type,
        tracking_url_template: form.tracking_url_template || null, is_default: form.is_default, active: form.active });
      toast.success(editId ? 'Carrier updated' : 'Carrier created');
      setOpen(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const doDelete = async () => {
    if (!delOpen) return;
    try {
      await del.mutateAsync(delOpen.id);
      toast.success(`Carrier "${delOpen.name}" deleted`);
      setDelOpen(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const data = carriers.data?.data ?? [];

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Carriers" description="Delivery carriers for shipping sales orders." />

      <div className="flex flex-wrap items-center gap-3">
        {canCreate && <Button onClick={openNew}><Plus className="mr-1 h-4 w-4" /> New carrier</Button>}
      </div>

      {carriers.isLoading ? (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Tracking URL template</TableHead>
                <TableHead>Default</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.length === 0 && (
                <TableRow><TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">No carriers configured yet.</TableCell></TableRow>
              )}
              {data.map((c) => (
                <TableRow key={c.id} className="erp-table-row">
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell><code className="text-xs">{c.code}</code></TableCell>
                  <TableCell>{CARRIER_TYPES.find((t) => t.value === c.carrier_type)?.label ?? c.carrier_type}</TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">{c.tracking_url_template ?? '—'}</TableCell>
                  <TableCell>{c.is_default && <Star className="h-4 w-4 text-warning-foreground" />}</TableCell>
                  <TableCell>{c.active ? <Badge className="bg-success-surface text-success-foreground border-0">Active</Badge> : <Badge variant="outline">Inactive</Badge>}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {canEdit && <Button variant="ghost" size="icon-sm" aria-label={`Edit ${c.name}`} onClick={() => openEdit(c)}><Pencil className="h-4 w-4" /></Button>}
                      {canDelete && <Button variant="ghost" size="icon-sm" aria-label={`Delete ${c.name}`} onClick={() => setDelOpen(c)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editId ? 'Edit carrier' : 'New carrier'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cr-name">Name</Label>
                <Input id="cr-name" value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Ride Express" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cr-code">Code</Label>
                <Input id="cr-code" value={form.code} maxLength={20} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g. RIDE" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Carrier type</Label>
              <Select value={form.carrier_type} onValueChange={(v) => setForm({ ...form, carrier_type: v })}>
                <SelectTrigger aria-label="Carrier type"><SelectValue /></SelectTrigger>
                <SelectContent>{CARRIER_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cr-tracking">Tracking URL template</Label>
              <Input id="cr-tracking" value={form.tracking_url_template} maxLength={500} onChange={(e) => setForm({ ...form, tracking_url_template: e.target.value })}
                placeholder="e.g. https://track.example.com/{tracking_number}" />
              <p className="text-xs text-muted-foreground">Use {'{tracking_number}'} as a placeholder for the actual tracking number.</p>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-2">
                <Switch id="cr-default" checked={form.is_default} onCheckedChange={(v) => setForm({ ...form, is_default: v })} />
                <Label htmlFor="cr-default" className="text-sm">Default carrier</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="cr-active" checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
                <Label htmlFor="cr-active" className="text-sm">Active</Label>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={doSave} disabled={save.isPending}>
              {save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              {editId ? 'Save changes' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!delOpen} onOpenChange={(v) => !v && setDelOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {delOpen?.name}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The carrier will be removed. Existing deliveries keep their tracking numbers.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDelOpen(null)}>Keep</Button>
            <Button variant="destructive" onClick={doDelete} disabled={del.isPending}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
