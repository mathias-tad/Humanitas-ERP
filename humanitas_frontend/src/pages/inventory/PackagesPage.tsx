import { useEffect, useMemo, useState } from 'react';
import { Loader2, MoveRight, Package, PackageOpen, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { useInfiniteInventoryStock, useInfiniteInventoryWarehouses, useLocations } from '@/hooks/useInventory';
import {
  PACKAGE_TYPES, PACKAGE_TYPE_LABELS, historyText, packLines, packageLine, useCreatePackage, usePackage, usePackageAction, usePackages,
  type PackageType,
} from '@/hooks/usePackages';

const ALL = '__all__';
const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * Packages and pallets (Odoo Inventory -> Packages, and more): boxes, pallets, crates and bags
 * holding stock. Pack loose stock into one, move the whole package in one go, unpack it; scan a
 * package label to open it. Transfers take whole packages and put their lines in a pack.
 */
export default function PackagesPage() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [type, setType] = useState<string | undefined>();
  const [state, setState] = useState<'empty' | 'in_use' | undefined>();
  const [warehouseId, setWarehouseId] = useState<string | undefined>();
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const warehouses = useInfiniteInventoryWarehouses({});
  const list = usePackages({ search: debounced || undefined, package_type: type, state, warehouse_id: warehouseId });
  // A scanned package label opens it (or filters to it).
  useBarcodeScanner((code) => {
    const hit = list.data?.data.find((p) => p.name.toLowerCase() === code.trim().toLowerCase());
    if (hit) setOpenId(hit.id);
    else setSearch(code.trim());
  });

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Packages & Pallets"
        description="Boxes, pallets and crates that hold stock: pack, move the whole package, unpack. Scan a package label to open it."
        actions={hasPermission('create_packages') ? <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" /> New package</Button> : undefined}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Package number or product" aria-label="Search" data-barcode-input value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={warehouseId ?? ALL} onValueChange={(v) => setWarehouseId(v === ALL ? undefined : v)}>
          <SelectTrigger className="w-44" aria-label="Warehouse"><SelectValue placeholder="All warehouses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All warehouses</SelectItem>
            {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={type ?? ALL} onValueChange={(v) => setType(v === ALL ? undefined : v)}>
          <SelectTrigger className="w-36" aria-label="Type"><SelectValue placeholder="Every type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Every type</SelectItem>
            {PACKAGE_TYPES.map((t) => <SelectItem key={t} value={t}>{PACKAGE_TYPE_LABELS[t]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={state ?? ALL} onValueChange={(v) => setState(v === ALL ? undefined : (v as 'empty' | 'in_use'))}>
          <SelectTrigger className="w-36" aria-label="State"><SelectValue placeholder="Full and empty" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Full and empty</SelectItem>
            <SelectItem value="in_use">Holding stock</SelectItem>
            <SelectItem value="empty">Empty</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Package</TableHead><TableHead>Type</TableHead><TableHead>Where</TableHead>
              <TableHead className="text-right">Products</TableHead><TableHead className="text-right">Units</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(list.data?.data ?? []).map((p) => (
              <TableRow key={p.id} className="erp-table-row cursor-pointer" tabIndex={0} onClick={() => setOpenId(p.id)} onKeyDown={(e) => e.key === 'Enter' && setOpenId(p.id)}>
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell>{PACKAGE_TYPE_LABELS[p.package_type] ?? p.package_type}</TableCell>
                <TableCell className="text-xs">{p.location_code ? `${p.location_code}${p.warehouse_name ? ` · ${p.warehouse_name}` : ''}` : <Badge variant="outline">Empty</Badge>}</TableCell>
                <TableCell className="text-right tabular-nums">{p.product_count}</TableCell>
                <TableCell className="text-right tabular-nums">{qty(p.quantity)}</TableCell>
              </TableRow>
            ))}
            {list.isLoading && <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">Loading…</TableCell></TableRow>}
            {!list.isLoading && !list.data?.data.length && (
              <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">No packages yet. Make one, then pack stock into it.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {creating && <CreatePackageDialog onClose={(id) => { setCreating(false); if (id) setOpenId(id); }} />}
      {openId && <PackageDialog id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function CreatePackageDialog({ onClose }: { onClose: (id?: string) => void }) {
  const create = useCreatePackage();
  const [type, setType] = useState<PackageType>('box');
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const submit = async () => {
    try {
      const p = await create.mutateAsync({ package_type: type, ...(name.trim() ? { name: name.trim() } : {}), ...(notes.trim() ? { notes: notes.trim() } : {}) });
      toast.success(`Package ${p.name} made`);
      onClose(p.id);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>New package</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="pk-type">Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as PackageType)}>
              <SelectTrigger id="pk-type"><SelectValue /></SelectTrigger>
              <SelectContent>{PACKAGE_TYPES.map((t) => <SelectItem key={t} value={t}>{PACKAGE_TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-name">Number</Label>
            <Input id="pk-name" placeholder="Leave empty to number it (PACK00001)" maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pk-notes">Notes</Label>
            <Textarea id="pk-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onClose()}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={create.isPending}>{create.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Make package</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PackageDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { hasPermission } = useAuth();
  const q = usePackage(id);
  const act = usePackageAction();
  const [mode, setMode] = useState<'view' | 'pack' | 'move'>('view');
  const p = q.data;
  const canEdit = hasPermission('edit_packages');
  const run = async (action: 'pack' | 'unpack' | 'move', body?: object, done?: string) => {
    try {
      await act.mutateAsync({ id, action, body });
      toast.success(done ?? 'Done');
      setMode('view');
      void q.refetch();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{p ? `${PACKAGE_TYPE_LABELS[p.package_type] ?? 'Package'} ${p.name}` : 'Package'}</DialogTitle></DialogHeader>
        {!p && <p className="text-sm text-muted-foreground">Loading…</p>}
        {p && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {packageLine(p)}{p.state === 'split' && <span className="text-warning-foreground"> · split over several locations</span>}
            </p>
            {mode === 'view' && (
              <>
                <div className="rounded-md border">
                  <Table>
                    <TableHeader className="erp-table-header"><TableRow><TableHead>Product</TableHead><TableHead>Lot / serial</TableHead><TableHead>Where</TableHead><TableHead className="text-right">Quantity</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {p.contents.map((c) => (
                        <TableRow key={`${c.product_id}-${c.lot_id}-${c.location_id}`} className="erp-table-row">
                          <TableCell>{c.product_name}{c.sku ? <span className="text-xs text-muted-foreground"> · {c.sku}</span> : null}</TableCell>
                          <TableCell className="text-xs">{c.lot_name ?? '—'}{c.expiry_date ? ` (exp. ${c.expiry_date.slice(0, 10)})` : ''}</TableCell>
                          <TableCell className="text-xs">{c.location_code}</TableCell>
                          <TableCell className="text-right tabular-nums">{qty(c.quantity)}</TableCell>
                        </TableRow>
                      ))}
                      {!p.contents.length && <TableRow><TableCell colSpan={4} className="py-6 text-center text-xs text-muted-foreground">Empty. Pack stock into it.</TableCell></TableRow>}
                    </TableBody>
                  </Table>
                </div>
                {p.history.length > 0 && (
                  <div className="max-h-40 overflow-y-auto text-xs">
                    <p className="mb-1 font-medium">History</p>
                    {p.history.map((h) => (
                      <p key={h.id} className="text-muted-foreground">{h.done_at?.slice(0, 16).replace('T', ' ') ?? ''} · {historyText(h)} · {h.product_name} × {qty(h.quantity)}</p>
                    ))}
                  </div>
                )}
              </>
            )}
            {mode === 'pack' && <PackForm locationId={p.location_id} busy={act.isPending} onCancel={() => setMode('view')}
              onPack={(body) => void run('pack', body, `Packed into ${p.name}`)} />}
            {mode === 'move' && <MoveForm currentId={p.location_id} busy={act.isPending} onCancel={() => setMode('view')}
              onMove={(locationId) => void run('move', { location_id: locationId }, `${p.name} moved`)} />}
          </div>
        )}
        {p && mode === 'view' && canEdit && (
          <DialogFooter className="flex-wrap gap-2 sm:justify-start">
            {p.is_active && <Button variant="outline" onClick={() => setMode('pack')}><Package className="mr-1 h-4 w-4" /> Pack</Button>}
            {p.contents.length > 0 && <Button variant="outline" onClick={() => setMode('move')}><MoveRight className="mr-1 h-4 w-4" /> Move</Button>}
            {p.contents.length > 0 && (
              <Button variant="outline" disabled={act.isPending} onClick={() => void run('unpack', undefined, `${p.name} unpacked`)}>
                <PackageOpen className="mr-1 h-4 w-4" /> Unpack
              </Button>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Choose a location, then how much of each loose stock line there goes in. */
function PackForm({ locationId, busy, onPack, onCancel }: { locationId: string | null; busy: boolean; onPack: (b: object) => void; onCancel: () => void }) {
  const [loc, setLoc] = useState<string | undefined>(locationId ?? undefined);
  const locations = useLocations({});
  const stock = useInfiniteInventoryStock(loc ? { location_id: loc, in_stock_only: true } : { location_id: '00000000-0000-0000-0000-000000000000' });
  const loose = useMemo(() => stock.rows.filter((r) => !(r as { package_id?: string | null }).package_id), [stock.rows]);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const lines = packLines(loose.map((r) => ({ product_id: r.product_id, lot_id: r.lot_id, quantity: amounts[r.id] ?? '' })));
  return (
    <div className="space-y-2">
      <div className="space-y-1.5">
        <Label htmlFor="pk-loc">Location</Label>
        <Select value={loc ?? ''} onValueChange={(v) => { setLoc(v); setAmounts({}); }} disabled={!!locationId}>
          <SelectTrigger id="pk-loc"><SelectValue placeholder="Where is the stock?" /></SelectTrigger>
          <SelectContent>{(locations.data ?? []).filter((l) => l.usage === 'internal').map((l) => <SelectItem key={l.id} value={l.id}>{l.code}</SelectItem>)}</SelectContent>
        </Select>
        {locationId && <p className="text-xs text-muted-foreground">A package stays in one location; move it to pack somewhere else.</p>}
      </div>
      {loc && (
        <div className="max-h-64 overflow-y-auto rounded-md border">
          <Table>
            <TableHeader className="erp-table-header"><TableRow><TableHead>Loose stock here</TableHead><TableHead className="text-right">Have</TableHead><TableHead className="w-28 text-right">Pack</TableHead></TableRow></TableHeader>
            <TableBody>
              {loose.map((r) => (
                <TableRow key={r.id} className="erp-table-row">
                  <TableCell>{r.product_name}{r.lot_name ? <span className="text-xs text-muted-foreground"> · {r.lot_name}</span> : null}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(r.quantity)}</TableCell>
                  <TableCell className="text-right">
                    <Input type="number" min={0} max={Number(r.quantity)} step="any" className="h-8 text-right" aria-label={`Pack ${r.product_name}`}
                      value={amounts[r.id] ?? ''} onChange={(e) => setAmounts((a) => ({ ...a, [r.id]: e.target.value }))} />
                  </TableCell>
                </TableRow>
              ))}
              {!loose.length && <TableRow><TableCell colSpan={3} className="py-6 text-center text-xs text-muted-foreground">No loose stock in this location.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Back</Button>
        <Button disabled={busy || !loc || !lines.length} onClick={() => onPack({ location_id: loc, lines })}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Pack {lines.length || ''}</Button>
      </div>
    </div>
  );
}

function MoveForm({ currentId, busy, onMove, onCancel }: { currentId: string | null; busy: boolean; onMove: (id: string) => void; onCancel: () => void }) {
  const [to, setTo] = useState<string | undefined>();
  const locations = useLocations({});
  return (
    <div className="space-y-2">
      <Label htmlFor="pk-to">Move the whole package to</Label>
      <Select value={to ?? ''} onValueChange={setTo}>
        <SelectTrigger id="pk-to"><SelectValue placeholder="Location…" /></SelectTrigger>
        <SelectContent>{(locations.data ?? []).filter((l) => l.usage === 'internal' && l.id !== currentId).map((l) => <SelectItem key={l.id} value={l.id}>{l.code}</SelectItem>)}</SelectContent>
      </Select>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onCancel}>Back</Button>
        <Button disabled={busy || !to} onClick={() => to && onMove(to)}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Move</Button>
      </div>
    </div>
  );
}
