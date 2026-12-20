import { useEffect, useState } from 'react';
import { ArrowRight, Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useInfiniteInventoryWarehouses, useLocations, type LocationRow } from '@/hooks/useInventory';
import {
  capacityText, ruleScope, useDeletePutawayRule, usePutawayPreview, usePutawayRules, useSavePutawayRule,
  type PutawayRule, type PutawayRuleInput,
} from '@/hooks/useInventoryRoutes';
import '@/components/products/registerProductEntities';

const ALL = '__all__';

/** Storage locations a rule may use (views only group others). */
const storable = (rows: LocationRow[] | undefined) => (rows ?? []).filter((l) => l.usage === 'internal' && l.is_active);

/**
 * Putaway rules (Odoo Inventory -> Configuration -> Putaway Rules, and more): when goods arrive in
 * a location they are stored in a better one, by product, by category or for anything; a rule can
 * cap what its target holds, and the tester shows where a product would go now.
 */
export default function PutawayPage() {
  const { hasPermission } = useAuth();
  const [warehouseId, setWarehouseId] = useState<string | undefined>();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const warehouses = useInfiniteInventoryWarehouses({});
  const rules = usePutawayRules({ warehouse_id: warehouseId, search: debounced || undefined });
  const remove = useDeletePutawayRule();
  const [editing, setEditing] = useState<PutawayRule | 'new' | null>(null);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Putaway Rules"
        description="Where arriving goods are stored: by product, by category or for anything, with an optional limit per location."
        actions={hasPermission('create_putaway_rules') ? <Button onClick={() => setEditing('new')}><Plus className="mr-1 h-4 w-4" /> New rule</Button> : undefined}
      />
      <ActiveScopeBanner />
      <Tester warehouseId={warehouseId} />
      <div className="flex flex-wrap items-center gap-2">
        <Select value={warehouseId ?? ALL} onValueChange={(v) => setWarehouseId(v === ALL ? undefined : v)}>
          <SelectTrigger className="w-48" aria-label="Warehouse"><SelectValue placeholder="All warehouses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All warehouses</SelectItem>
            {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Product, category or location" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>When it arrives in</TableHead>
              <TableHead>For</TableHead>
              <TableHead>Store in</TableHead>
              <TableHead className="text-right">Holds now</TableHead>
              <TableHead className="text-right">Order</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(rules.data?.data ?? []).map((r) => (
              <TableRow key={r.id} className={`erp-table-row ${r.is_active ? '' : 'opacity-60'}`}>
                <TableCell className="font-medium">{r.location_in_code}{r.warehouse_name ? <div className="text-xs text-muted-foreground">{r.warehouse_name}</div> : null}</TableCell>
                <TableCell>{ruleScope(r)}</TableCell>
                <TableCell><span className="flex items-center gap-1"><ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /> {r.location_out_code}</span></TableCell>
                <TableCell className="text-right tabular-nums">
                  {capacityText(r)} {r.full && <Badge variant="destructive" className="ml-1">Full</Badge>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{r.sequence}</TableCell>
                <TableCell className="w-px whitespace-nowrap text-right">
                  {!r.is_active && <Badge variant="outline" className="mr-1">Off</Badge>}
                  {hasPermission('edit_putaway_rules') && (
                    <Button size="icon" variant="ghost" aria-label="Edit rule" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></Button>
                  )}
                  {hasPermission('delete_putaway_rules') && (
                    <Button size="icon" variant="ghost" aria-label="Delete rule" disabled={remove.isPending}
                      onClick={() => remove.mutateAsync(r.id).then(() => toast.success('Rule deleted')).catch((e) => toast.error(errorMessage(e)))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {rules.isLoading && <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">Loading…</TableCell></TableRow>}
            {!rules.isLoading && !rules.data?.data.length && (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                  No putaway rules yet: arriving goods stay where they arrive. Add one to send, say, dairy to the cold room.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        The most specific rule wins: a product rule, then a category rule, then a rule for anything; then the lowest order. A location that is full hands over to the next rule.
      </p>
      {editing && <RuleDialog rule={editing === 'new' ? null : editing} warehouseId={warehouseId} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Tester({ warehouseId }: { warehouseId?: string }) {
  const [productId, setProductId] = useState<string | null>(null);
  const [locationId, setLocationId] = useState<string | undefined>();
  const [quantity, setQuantity] = useState('1');
  const locations = useLocations({ warehouse_id: warehouseId });
  const preview = usePutawayPreview({ product_id: productId ?? undefined, location_id: locationId, quantity: Number(quantity) || 1 });
  return (
    <div className="rounded-md border bg-muted/30 p-3">
      <p className="mb-2 text-sm font-medium">Where would it go?</p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-56"><EntityPicker type="product" value={productId} onChange={(id) => setProductId(id ?? null)} placeholder="Product…" id="putaway-test-product" /></div>
        <Select value={locationId ?? ''} onValueChange={(v) => setLocationId(v || undefined)}>
          <SelectTrigger className="w-48" aria-label="Arrives in"><SelectValue placeholder="Arrives in…" /></SelectTrigger>
          <SelectContent>{storable(locations.data).map((l) => <SelectItem key={l.id} value={l.id}>{l.code}</SelectItem>)}</SelectContent>
        </Select>
        <Input type="number" min={0.0001} step="any" className="w-24" aria-label="Quantity" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <div className="text-sm">
          {preview.isFetching && <Loader2 className="h-4 w-4 animate-spin" />}
          {preview.data && (
            <span>
              Goes to <span className="font-semibold">{preview.data.goes_to?.code ?? preview.data.arrives_in.code}</span>
              {!preview.data.rule_id && <span className="text-muted-foreground"> (no rule: stays where it arrives)</span>}
              {preview.data.skipped_full > 0 && <span className="text-warning-foreground"> · {preview.data.skipped_full} full location{preview.data.skipped_full === 1 ? '' : 's'} skipped</span>}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function RuleDialog({ rule, warehouseId, onClose }: { rule: PutawayRule | null; warehouseId?: string; onClose: () => void }) {
  const save = useSavePutawayRule();
  const [wh, setWh] = useState<string | undefined>(rule?.warehouse_id ?? warehouseId);
  const warehouses = useInfiniteInventoryWarehouses({});
  const locations = useLocations({ warehouse_id: wh });
  const [inId, setInId] = useState(rule?.location_in_id ?? '');
  const [outId, setOutId] = useState(rule?.location_out_id ?? '');
  const [kind, setKind] = useState<'product' | 'category' | 'any'>(rule?.product_id ? 'product' : rule?.category_id ? 'category' : 'any');
  const [productId, setProductId] = useState<string | null>(rule?.product_id ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(rule?.category_id ?? null);
  const [sequence, setSequence] = useState(String(rule?.sequence ?? 10));
  const [max, setMax] = useState(rule?.max_quantity == null ? '' : String(rule.max_quantity));
  const [notes, setNotes] = useState(rule?.notes ?? '');
  const [active, setActive] = useState(rule?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);
  const options = storable(locations.data);

  const submit = async () => {
    if (!inId || !outId) return setError('Choose where goods arrive and where to store them');
    if (inId === outId) return setError('Store them somewhere other than where they arrive');
    if (kind === 'product' && !productId) return setError('Choose the product');
    if (kind === 'category' && !categoryId) return setError('Choose the category');
    if (max && !(Number(max) > 0)) return setError('The limit must be more than zero');
    setError(null);
    const input: PutawayRuleInput = {
      location_in_id: inId, location_out_id: outId,
      product_id: kind === 'product' ? productId : null, category_id: kind === 'category' ? categoryId : null,
      sequence: Number(sequence) || 10, max_quantity: max ? Number(max) : null, notes: notes.trim(), is_active: active,
    };
    if (!rule) {
      // A new rule leaves out the empty choices instead of sending null.
      if (!input.product_id) delete input.product_id;
      if (!input.category_id) delete input.category_id;
      if (input.max_quantity == null) delete input.max_quantity;
    }
    try {
      await save.mutateAsync({ id: rule?.id, input });
      toast.success(rule ? 'Rule saved' : 'Rule added');
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{rule ? 'Edit putaway rule' : 'New putaway rule'}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="pr-wh">Warehouse</Label>
            <Select value={wh ?? ''} onValueChange={(v) => { setWh(v); setInId(''); setOutId(''); }}>
              <SelectTrigger id="pr-wh"><SelectValue placeholder="Choose a warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pr-in">When it arrives in</Label>
              <Select value={inId} onValueChange={setInId} disabled={!wh}>
                <SelectTrigger id="pr-in"><SelectValue placeholder="Location…" /></SelectTrigger>
                <SelectContent>{options.map((l) => <SelectItem key={l.id} value={l.id}>{l.code}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pr-out">Store it in</Label>
              <Select value={outId} onValueChange={setOutId} disabled={!wh}>
                <SelectTrigger id="pr-out"><SelectValue placeholder="Location…" /></SelectTrigger>
                <SelectContent>{options.filter((l) => l.id !== inId).map((l) => <SelectItem key={l.id} value={l.id}>{l.code}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pr-kind">For</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
              <SelectTrigger id="pr-kind"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="product">One product</SelectItem>
                <SelectItem value="category">A product category</SelectItem>
                <SelectItem value="any">Any product</SelectItem>
              </SelectContent>
            </Select>
            {kind === 'product' && <EntityPicker type="product" value={productId} valueLabel={rule?.product_name ?? undefined} onChange={(id) => setProductId(id ?? null)} placeholder="Product…" id="pr-product" />}
            {kind === 'category' && <EntityPicker type="product_category" value={categoryId} valueLabel={rule?.category_name ?? undefined} onChange={(id) => setCategoryId(id ?? null)} placeholder="Category…" id="pr-category" />}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="pr-max">Most it may hold</Label>
              <Input id="pr-max" type="number" min={0} step="any" placeholder="No limit" value={max} onChange={(e) => setMax(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pr-seq">Order</Label>
              <Input id="pr-seq" type="number" min={0} value={sequence} onChange={(e) => setSequence(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pr-notes">Notes</Label>
            <Textarea id="pr-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm"><Switch checked={active} onCheckedChange={setActive} /> Rule is on</label>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={save.isPending}>{save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
