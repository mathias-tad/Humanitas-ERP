import { useState } from 'react';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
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
import {
  TAX_TYPE_LABELS, useDeleteTaxRule, useSaveTaxRule, useTaxRules,
  type TaxRule, type TaxRuleInput, type TaxType,
} from '@/hooks/useSales';

const TAX_TYPES = Object.keys(TAX_TYPE_LABELS) as TaxType[];

const emptyForm: TaxRuleInput = {
  name: '', code: '', tax_type: 'vat', rate: 0, region: '', country_code: '', applies_to: 'sale',
  is_compound: false, is_group: false, sequence: 10,
};

export default function SalesTaxRulesPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('edit_tax_rules');
  const canCreate = hasPermission('create_tax_rules');
  const canDelete = hasPermission('delete_tax_rules');

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const rules = useTaxRules({ search: search || undefined, tax_type: typeFilter || undefined });
  const save = useSaveTaxRule();
  const del = useDeleteTaxRule();

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | undefined>();
  const [form, setForm] = useState<TaxRuleInput>(emptyForm);
  const [delOpen, setDelOpen] = useState<TaxRule | null>(null);

  const openNew = () => { setEditId(undefined); setForm(emptyForm); setOpen(true); };
  const openEdit = (r: TaxRule) => {
    setEditId(r.id);
    setForm({
      name: r.name, code: r.code, tax_type: r.tax_type, rate: r.rate, region: r.region ?? '',
      country_code: r.country_code ?? '', applies_to: r.applies_to, is_compound: r.is_compound,
      is_group: r.is_group, sequence: r.sequence,
    });
    setOpen(true);
  };

  const doSave = async () => {
    if (!form.name.trim()) { toast.error('Name is required'); return; }
    if (!form.code.trim()) { toast.error('Code is required'); return; }
    try {
      await save.mutateAsync({ ...form, id: editId });
      toast.success(editId ? 'Tax rule updated' : 'Tax rule created');
      setOpen(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const doDelete = async () => {
    if (!delOpen) return;
    try {
      await del.mutateAsync(delOpen.id);
      toast.success(`Tax rule "${delOpen.name}" archived`);
      setDelOpen(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const data = rules.data?.data ?? [];

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Tax rules" description="Regional tax configuration: GST, state taxes, compound taxes and tax groups for non-Ethiopian regions." />

      <div className="flex flex-wrap items-center gap-3">
        <Input className="w-64" placeholder="Search by name or code" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select value={typeFilter || '__all__'} onValueChange={(v) => setTypeFilter(v === '__all__' ? '' : v)}>
          <SelectTrigger className="w-40" aria-label="Filter by tax type"><SelectValue placeholder="All types" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All types</SelectItem>
            {TAX_TYPES.map((t) => <SelectItem key={t} value={t}>{TAX_TYPE_LABELS[t]}</SelectItem>)}
          </SelectContent>
        </Select>
        {canCreate && (
          <Button onClick={openNew}><Plus className="mr-1 h-4 w-4" /> New tax rule</Button>
        )}
      </div>

      {rules.isLoading ? (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead>Country</TableHead>
                <TableHead>Region</TableHead>
                <TableHead>Applies to</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.length === 0 && (
                <TableRow><TableCell colSpan={9} className="py-8 text-center text-sm text-muted-foreground">No tax rules found. Ethiopian MoR taxes are managed by the calculation service.</TableCell></TableRow>
              )}
              {data.map((r) => (
                <TableRow key={r.id} className="erp-table-row">
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell><code className="text-xs">{r.code}</code></TableCell>
                  <TableCell><Badge variant="outline">{TAX_TYPE_LABELS[r.tax_type] ?? r.tax_type}</Badge></TableCell>
                  <TableCell className="text-right tabular-nums">{r.is_group ? '—' : `${r.rate}%`}</TableCell>
                  <TableCell>{r.country_code ?? '—'}</TableCell>
                  <TableCell>{r.region ?? '—'}</TableCell>
                  <TableCell className="text-xs">{r.applies_to === 'both' ? 'Sale & purchase' : r.applies_to === 'sale' ? 'Sale' : 'Purchase'}</TableCell>
                  <TableCell>{r.active ? <Badge className="bg-success-surface text-success-foreground border-0">Active</Badge> : <Badge variant="outline">Inactive</Badge>}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {canEdit && <Button variant="ghost" size="icon-sm" aria-label={`Edit ${r.name}`} onClick={() => openEdit(r)}><Pencil className="h-4 w-4" /></Button>}
                      {canDelete && <Button variant="ghost" size="icon-sm" aria-label={`Archive ${r.name}`} onClick={() => setDelOpen(r)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}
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
          <DialogHeader><DialogTitle>{editId ? 'Edit tax rule' : 'New tax rule'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tr-name">Name</Label>
                <Input id="tr-name" value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. India GST 18%" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tr-code">Code</Label>
                <Input id="tr-code" value={form.code} maxLength={20} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g. GST18" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Tax type</Label>
                <Select value={form.tax_type} onValueChange={(v) => setForm({ ...form, tax_type: v as TaxType })}>
                  <SelectTrigger aria-label="Tax type"><SelectValue /></SelectTrigger>
                  <SelectContent>{TAX_TYPES.map((t) => <SelectItem key={t} value={t}>{TAX_TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tr-rate">Rate (%)</Label>
                <Input id="tr-rate" type="number" min={0} max={100} step="0.01" value={form.rate} onChange={(e) => setForm({ ...form, rate: Number(e.target.value) })} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="tr-country">Country code</Label>
                <Input id="tr-country" value={form.country_code ?? ''} maxLength={3} onChange={(e) => setForm({ ...form, country_code: e.target.value })} placeholder="e.g. IN, US, KE" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tr-region">Region</Label>
                <Input id="tr-region" value={form.region ?? ''} maxLength={50} onChange={(e) => setForm({ ...form, region: e.target.value })} placeholder="e.g. Maharashtra, California" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Applies to</Label>
                <Select value={form.applies_to ?? 'sale'} onValueChange={(v) => setForm({ ...form, applies_to: v })}>
                  <SelectTrigger aria-label="Applies to"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sale">Sales only</SelectItem>
                    <SelectItem value="purchase">Purchases only</SelectItem>
                    <SelectItem value="both">Both</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="tr-seq">Sequence</Label>
                <Input id="tr-seq" type="number" min={0} value={form.sequence ?? 10} onChange={(e) => setForm({ ...form, sequence: Number(e.target.value) })} />
              </div>
            </div>
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-2">
                <Switch id="tr-compound" checked={form.is_compound ?? false} onCheckedChange={(v) => setForm({ ...form, is_compound: v })} />
                <Label htmlFor="tr-compound" className="text-sm">Compound (tax on tax)</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="tr-group" checked={form.is_group ?? false} onCheckedChange={(v) => setForm({ ...form, is_group: v })} />
                <Label htmlFor="tr-group" className="text-sm">Tax group</Label>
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
          <DialogHeader><DialogTitle>Archive {delOpen?.name}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The tax rule will be deactivated and hidden from new transactions.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDelOpen(null)}>Keep</Button>
            <Button variant="destructive" onClick={doDelete} disabled={del.isPending}>Archive</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
