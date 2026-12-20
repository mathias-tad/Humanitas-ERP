import { useEffect, useRef, useState } from 'react';
import { Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { DateInput } from '@/components/ui/date-input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { money, useDeleteVendorPrice, useSaveVendorPrice, useVendorPrices, type VendorPrice } from '@/hooks/usePurchasing';

interface Form {
  product_id: string | null;
  product_label: string | null;
  vendor_id: string | null;
  vendor_label: string | null;
  vendor_product_code: string;
  vendor_product_name: string;
  min_quantity: string;
  price: string;
  lead_days: string;
  sequence: string;
  valid_from: string;
  valid_to: string;
}

const emptyForm: Form = {
  product_id: null, product_label: null, vendor_id: null, vendor_label: null, vendor_product_code: '', vendor_product_name: '',
  min_quantity: '0', price: '', lead_days: '7', sequence: '10', valid_from: '', valid_to: '',
};

const formOf = (v: VendorPrice): Form => ({
  product_id: v.product_id, product_label: v.product_name, vendor_id: v.vendor_id, vendor_label: v.vendor_name,
  vendor_product_code: v.vendor_product_code ?? '', vendor_product_name: v.vendor_product_name ?? '', min_quantity: String(v.min_quantity ?? 0),
  price: String(v.price ?? ''), lead_days: String(v.lead_days ?? 0), sequence: String(v.sequence ?? 10),
  valid_from: v.valid_from ? String(v.valid_from).slice(0, 10) : '', valid_to: v.valid_to ? String(v.valid_to).slice(0, 10) : '',
});

const today = () => new Date().toISOString().slice(0, 10);

/** Whether a price applies today: inside its validity dates. */
export function priceActive(v: Pick<VendorPrice, 'valid_from' | 'valid_to'>, day = today()): boolean {
  const from = v.valid_from ? String(v.valid_from).slice(0, 10) : null;
  const to = v.valid_to ? String(v.valid_to).slice(0, 10) : null;
  return (!from || from <= day) && (!to || to >= day);
}

/**
 * Vendor price lists (Odoo product supplierinfo, and more): what each vendor charges for a product
 * from a minimum quantity, their product code and name, lead time and validity dates. Requests for
 * quotation take the price and the expected date from here; the lowest sequence wins on a tie.
 */
export default function VendorPricesPage() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [editing, setEditing] = useState<VendorPrice | 'new' | null>(null);
  const [form, setForm] = useState<Form>(emptyForm);
  const [deleting, setDeleting] = useState<VendorPrice | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const prices = useVendorPrices(term ? { search: term } : {});
  const save = useSaveVendorPrice();
  const remove = useDeleteVendorPrice();
  const canEdit = hasPermission('edit_vendor_prices');

  const open = (v: VendorPrice | 'new') => { setEditing(v); setForm(v === 'new' ? emptyForm : formOf(v)); };
  useShortcuts([
    ...(canEdit ? [{ keys: 'n', description: 'New vendor price', group: 'Vendor prices', run: () => open('new') }] : []),
    { keys: '/', description: 'Search', group: 'Vendor prices', run: () => searchRef.current?.focus() },
  ]);

  const submit = async () => {
    if (!form.product_id || !form.vendor_id) { toast.error('Choose the product and the vendor'); return; }
    if (form.price === '' || !(Number(form.price) >= 0)) { toast.error('Enter the price'); return; }
    try {
      await save.mutateAsync({
        id: editing && editing !== 'new' ? editing.id : undefined,
        input: {
          product_id: form.product_id, vendor_id: form.vendor_id, price: Number(form.price), min_quantity: Number(form.min_quantity || 0),
          lead_days: Number(form.lead_days || 0), sequence: Number(form.sequence || 10),
          vendor_product_code: form.vendor_product_code.trim(), vendor_product_name: form.vendor_product_name.trim(),
          valid_from: form.valid_from || null, valid_to: form.valid_to || null,
        },
      });
      toast.success('Vendor price saved');
      setEditing(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const rows = prices.data ?? [];
  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Vendor Prices"
        description="What each vendor charges, from which quantity and how fast they deliver. Requests for quotation are priced from here."
        actions={canEdit ? <Button onClick={() => open('new')} title={shortcutHint('New vendor price', 'n')}><Plus className="mr-1 h-4 w-4" /> New price</Button> : undefined}
      />
      <div className="relative w-full max-w-sm">
        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input ref={searchRef} className="pl-8" placeholder="Product, SKU, vendor or vendor code" aria-label="Search vendor prices" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Vendor code / name</TableHead>
              <TableHead className="text-right">From qty</TableHead>
              <TableHead className="text-right">Price</TableHead>
              <TableHead className="text-right">Lead time</TableHead>
              <TableHead>Valid</TableHead>
              {canEdit && <TableHead className="w-20" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {prices.isLoading && Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i} className="erp-table-row">
                <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-4 w-12" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-4 w-16" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-4 w-10" /></TableCell>
                <TableCell><Skeleton className="h-5 w-14 rounded-full" /></TableCell>
                {canEdit && <TableCell><Skeleton className="h-6 w-14" /></TableCell>}
              </TableRow>
            ))}
            {!prices.isLoading && rows.length === 0 && (
              <TableRow><TableCell colSpan={8} className="py-12 text-center text-muted-foreground">{term ? 'Nothing matches this search.' : 'No vendor prices yet. Add one so requests for quotation are priced for you.'}</TableCell></TableRow>
            )}
            {rows.map((v) => (
              <TableRow key={v.id} className="erp-table-row">
                <TableCell className="font-medium">{v.product_name}{v.sku && <span className="block text-xs text-muted-foreground">{v.sku}</span>}</TableCell>
                <TableCell>{v.vendor_name}</TableCell>
                <TableCell className="text-xs">{[v.vendor_product_code, v.vendor_product_name].filter(Boolean).join(' · ')}</TableCell>
                <TableCell className="text-right tabular-nums">{Number(v.min_quantity).toLocaleString()}</TableCell>
                <TableCell className="text-right tabular-nums">{money(v.price)}</TableCell>
                <TableCell className="text-right tabular-nums">{v.lead_days} d</TableCell>
                <TableCell>
                  {priceActive(v) ? <Badge variant="success-surface">Active</Badge> : <Badge variant="outline" className="text-muted-foreground">Not valid today</Badge>}
                  {(v.valid_from || v.valid_to) && <span className="block text-xs text-muted-foreground">{v.valid_from ? String(v.valid_from).slice(0, 10) : '…'} → {v.valid_to ? String(v.valid_to).slice(0, 10) : '…'}</span>}
                </TableCell>
                {canEdit && (
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon-sm" aria-label="Edit this price" title="Edit this price" onClick={() => open(v)}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon-sm" aria-label="Delete this price" title="Delete this price" onClick={() => setDeleting(v)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New vendor price' : 'Edit vendor price'}</DialogTitle></DialogHeader>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="vp-product">Product</Label>
              <EntityPicker id="vp-product" type="product" value={form.product_id} valueLabel={form.product_label}
                onChange={(id, rec) => setForm((f) => ({ ...f, product_id: id, product_label: (rec as { name?: string } | undefined)?.name ?? null }))} />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="vp-vendor">Vendor</Label>
              <EntityPicker id="vp-vendor" type="vendor" value={form.vendor_id} valueLabel={form.vendor_label}
                onChange={(id, rec) => setForm((f) => ({ ...f, vendor_id: id, vendor_label: (rec as { name?: string } | undefined)?.name ?? null }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vp-code">Vendor product code</Label>
              <Input id="vp-code" maxLength={64} value={form.vendor_product_code} onChange={(e) => setForm({ ...form, vendor_product_code: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vp-name">Vendor product name</Label>
              <Input id="vp-name" maxLength={255} value={form.vendor_product_name} onChange={(e) => setForm({ ...form, vendor_product_name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vp-price">Price (before tax)</Label>
              <Input id="vp-price" type="number" min={0} step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vp-min">From quantity</Label>
              <Input id="vp-min" type="number" min={0} step="any" value={form.min_quantity} onChange={(e) => setForm({ ...form, min_quantity: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vp-lead">Lead time (days)</Label>
              <Input id="vp-lead" type="number" min={0} max={365} value={form.lead_days} onChange={(e) => setForm({ ...form, lead_days: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vp-seq">Priority (lower first)</Label>
              <Input id="vp-seq" type="number" min={0} max={10000} value={form.sequence} onChange={(e) => setForm({ ...form, sequence: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vp-from">Valid from</Label>
              <DateInput id="vp-from" value={form.valid_from} onChange={(e) => setForm({ ...form, valid_from: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vp-to">Valid to</Label>
              <DateInput id="vp-to" value={form.valid_to} onChange={(e) => setForm({ ...form, valid_to: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={() => { void submit(); }} disabled={save.isPending}>{save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete this price?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{deleting?.vendor_name}'s price for {deleting?.product_name} is removed. Orders already made keep their prices.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>Keep it</Button>
            <Button variant="destructive" onClick={() => {
              if (!deleting) return;
              remove.mutateAsync(deleting.id).then(() => { toast.success('Deleted'); setDeleting(null); }).catch((e) => toast.error(errorMessage(e)));
            }}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
