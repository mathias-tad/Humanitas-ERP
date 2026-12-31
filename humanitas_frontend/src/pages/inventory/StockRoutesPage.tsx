import { useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useInfiniteInventoryWarehouses } from '@/hooks/useInventory';
import {
  routeTypeLabel, useStockRoutes, useCreateStockRoute, useUpdateStockRoute, useDeleteStockRoute,
  type StockRoute, type StockRouteInput, type StockRouteType, type StockRouteFilters,
} from '@/hooks/useStockRoutes';
import '@/components/products/registerProductEntities';

const ALL = '__all__';
const ROUTE_TYPES: StockRouteType[] = ['buy', 'make_to_order', 'dropship', 'consignment'];

export default function StockRoutesPage() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [warehouseId, setWarehouseId] = useState<string | undefined>(undefined);
  const [routeType, setRouteType] = useState<StockRouteType | undefined>(undefined);
  const [editing, setEditing] = useState<StockRoute | 'new' | null>(null);
  const [deleting, setDeleting] = useState<StockRoute | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const warehouses = useInfiniteInventoryWarehouses({});

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: StockRouteFilters = {
    search: term || undefined,
    warehouse_id: warehouseId,
    route_type: routeType,
  };
  const routes = useStockRoutes(filters);
  const remove = useDeleteStockRoute();

  useShortcuts([
    ...(hasPermission('create_stock_routes') ? [{ keys: 'n', description: 'New stock route', group: 'Stock Routes', run: () => setEditing('new') }] : []),
    { keys: '/', description: 'Search', group: 'Stock Routes', run: () => searchRef.current?.focus() },
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Stock Routes"
        description="Configure how each product is procured: buy, make to order, dropship or consignment."
        actions={
          hasPermission('create_stock_routes') ? (
            <Button onClick={() => setEditing('new')} title={shortcutHint('New stock route', 'n')}><Plus className="mr-1 h-4 w-4" /> New route</Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Product, SKU or supplier" aria-label="Search stock routes" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={warehouseId ?? ALL} onValueChange={(v) => setWarehouseId(v === ALL ? undefined : v)}>
          <SelectTrigger className="w-44" aria-label="Warehouse"><SelectValue placeholder="Any warehouse" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any warehouse</SelectItem>
            {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={routeType ?? ALL} onValueChange={(v) => setRouteType(v === ALL ? undefined : v as StockRouteType)}>
          <SelectTrigger className="w-40" aria-label="Route type"><SelectValue placeholder="Any type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any type</SelectItem>
            {ROUTE_TYPES.map((t) => <SelectItem key={t} value={t}>{routeTypeLabel(t)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Route type</TableHead>
              <TableHead>Warehouse</TableHead>
              <TableHead>Supplier / Source</TableHead>
              <TableHead className="text-right">Lead (days)</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {routes.rows.map((r) => (
              <TableRow key={r.id} className={`erp-table-row ${r.is_active ? '' : 'opacity-60'}`}>
                <TableCell>
                  <div className="font-medium">{r.product_name}</div>
                  {r.sku && <div className="text-xs text-muted-foreground">{r.sku}</div>}
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{routeTypeLabel(r.route_type)}</Badge>
                </TableCell>
                <TableCell className="text-sm">{r.warehouse_name ?? 'All warehouses'}</TableCell>
                <TableCell className="text-sm">
                  {r.route_type === 'consignment' || r.route_type === 'buy' || r.route_type === 'dropship'
                    ? (r.vendor_name || '—')
                    : (r.source_warehouse_name || '—')}
                </TableCell>
                <TableCell className="text-right tabular-nums">{r.lead_days ?? '—'}</TableCell>
                <TableCell>
                  <Badge variant={r.is_active ? 'default' : 'secondary'}>{r.is_active ? 'Active' : 'Inactive'}</Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  {hasPermission('edit_stock_routes') && (
                    <Button size="icon-sm" variant="ghost" aria-label="Edit route" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></Button>
                  )}
                  {hasPermission('delete_stock_routes') && (
                    <Button size="icon-sm" variant="ghost" aria-label="Delete route" onClick={() => setDeleting(r)}><Trash2 className="h-4 w-4" /></Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!routes.rows.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {routes.isLoading ? 'Loading…' : 'No stock routes configured. Add one to define how a product is procured.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={routes.hasNextPage} isFetchingNextPage={routes.isFetchingNextPage} fetchNextPage={routes.fetchNextPage}
        loaded={routes.rows.length} total={routes.total} noun="routes" />

      {editing && <RouteDialog route={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the {routeTypeLabel(deleting?.route_type ?? 'buy')} route for {deleting?.product_name}?</AlertDialogTitle>
            <AlertDialogDescription>Existing transfers made by this route will not be affected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              const r = deleting;
              setDeleting(null);
              if (r) remove.mutateAsync(r.id).then(() => toast.success('Route deleted')).catch((e) => toast.error(errorMessage(e)));
            }}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function RouteDialog({ route, onClose }: { route: StockRoute | null; onClose: () => void }) {
  const create = useCreateStockRoute();
  const update = useUpdateStockRoute();
  const warehouses = useInfiniteInventoryWarehouses({});
  const [form, setForm] = useState({
    product_id: route?.product_id ?? '',
    warehouse_id: route?.warehouse_id ?? '',
    route_type: (route?.route_type ?? 'buy') as StockRouteType,
    vendor_name: route?.vendor_name ?? '',
    source_warehouse_id: route?.source_warehouse_id ?? '',
    lead_days: route?.lead_days?.toString() ?? '',
    notes: route?.notes ?? '',
    is_active: route?.is_active ?? true,
  });
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const needsVendor = form.route_type === 'buy' || form.route_type === 'dropship' || form.route_type === 'consignment';
  const needsSource = form.route_type === 'make_to_order';

  const save = async () => {
    setError(null);
    if (!route && !form.product_id) return setError('Choose a product');
    const input: StockRouteInput = {
      route_type: form.route_type,
      warehouse_id: form.warehouse_id || null,
      vendor_name: needsVendor ? form.vendor_name.trim() : '',
      source_warehouse_id: needsSource ? (form.source_warehouse_id || null) : null,
      lead_days: form.lead_days.trim() === '' ? null : Number(form.lead_days),
      notes: form.notes.trim(),
      is_active: form.is_active,
    };
    try {
      if (route) {
        await update.mutateAsync({ id: route.id, input });
        toast.success('Route saved');
      } else {
        await create.mutateAsync({ ...input, product_id: form.product_id });
        toast.success('Route created');
      }
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const whOptions = warehouses.rows;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{route ? `Edit route for ${route.product_name}` : 'New stock route'}</DialogTitle>
          <DialogDescription>Define how a product is procured: buy, make to order, dropship, or consignment.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!route && (
            <div className="space-y-1.5">
              <Label htmlFor="sr-product">Product *</Label>
              <EntityPicker type="product" value={form.product_id || null} onChange={(id) => set('product_id', id ?? '')} placeholder="Product…" id="sr-product" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="sr-type">Route type *</Label>
              <Select value={form.route_type} onValueChange={(v) => set('route_type', v as StockRouteType)}>
                <SelectTrigger id="sr-type" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="buy">Buy (purchase from vendor)</SelectItem>
                  <SelectItem value="make_to_order">Make to Order</SelectItem>
                  <SelectItem value="dropship">Dropship (vendor ships directly)</SelectItem>
                  <SelectItem value="consignment">Consignment (vendor-owned stock)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sr-wh">Warehouse</Label>
              <Select value={form.warehouse_id || ALL} onValueChange={(v) => set('warehouse_id', v === ALL ? '' : v)}>
                <SelectTrigger id="sr-wh" className="w-full"><SelectValue placeholder="All warehouses" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All warehouses</SelectItem>
                  {whOptions.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          {needsVendor && (
            <div className="space-y-1.5">
              <Label htmlFor="sr-vendor">Supplier name</Label>
              <Input id="sr-vendor" value={form.vendor_name} maxLength={255} onChange={(e) => set('vendor_name', e.target.value)} placeholder="Vendor or contact name" />
            </div>
          )}
          {needsSource && (
            <div className="space-y-1.5">
              <Label htmlFor="sr-source">Source warehouse</Label>
              <Select value={form.source_warehouse_id || ALL} onValueChange={(v) => set('source_warehouse_id', v === ALL ? '' : v)}>
                <SelectTrigger id="sr-source" className="w-full"><SelectValue placeholder="Choose…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Choose…</SelectItem>
                  {whOptions.filter((w) => w.id !== form.warehouse_id).map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="sr-lead">Lead time (days)</Label>
            <Input id="sr-lead" className="w-32" inputMode="numeric" value={form.lead_days} onChange={(e) => set('lead_days', e.target.value.replace(/[^0-9]/g, ''))} placeholder="Default" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sr-notes">Notes</Label>
            <Textarea id="sr-notes" rows={2} value={form.notes} maxLength={2000} onChange={(e) => set('notes', e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <Switch id="sr-active" checked={form.is_active} onCheckedChange={(v: boolean) => set('is_active', v)} />
            <Label htmlFor="sr-active">Active</Label>
          </div>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={create.isPending || update.isPending} onClick={() => void save()}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
