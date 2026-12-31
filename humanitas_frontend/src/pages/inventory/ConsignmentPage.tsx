import { useEffect, useRef, useState } from 'react';
import { Download, Package, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useInfiniteInventoryWarehouses } from '@/hooks/useInventory';
import {
  downloadConsignmentCsv, useConsignmentStock, useConsumeConsignment,
  type ConsignmentRow, type ConsumeInput,
} from '@/hooks/useStockRoutes';

const ALL = '__all__';
const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });
const money = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ConsignmentPage() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [warehouseId, setWarehouseId] = useState<string | undefined>(undefined);
  const [consuming, setConsuming] = useState<ConsignmentRow | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const warehouses = useInfiniteInventoryWarehouses({});

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = { warehouse_id: warehouseId, search: term || undefined };
  const stock = useConsignmentStock(filters);
  const canConsume = hasPermission('consume_consignment_stock');
  const canExport = hasPermission('export_consignment_stock');

  useShortcuts([
    { keys: '/', description: 'Search', group: 'Consignment', run: () => searchRef.current?.focus() },
  ]);

  const exportCsv = () => downloadConsignmentCsv(filters).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Consignment Stock"
        description="Vendor-owned stock in your warehouses. Consume it to transfer ownership when sold or used."
        actions={
          canExport ? (
            <Button variant="outline" onClick={exportCsv}><Download className="mr-1 h-4 w-4" /> Export CSV</Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Product, SKU or vendor" aria-label="Search consignment stock" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={warehouseId ?? ALL} onValueChange={(v) => setWarehouseId(v === ALL ? undefined : v)}>
          <SelectTrigger className="w-44" aria-label="Warehouse"><SelectValue placeholder="Any warehouse" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any warehouse</SelectItem>
            {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Lot / Serial</TableHead>
              <TableHead>Warehouse</TableHead>
              <TableHead>Location</TableHead>
              <TableHead>Owner (vendor)</TableHead>
              <TableHead className="text-right">On hand</TableHead>
              <TableHead className="text-right">Unit cost</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {stock.rows.map((r, i) => (
              <TableRow key={`${r.product_id}-${r.lot_id ?? ''}-${r.owner_id}-${i}`} className="erp-table-row">
                <TableCell>
                  <div className="font-medium">{r.product_name}</div>
                  {r.sku && <div className="text-xs text-muted-foreground">{r.sku}</div>}
                </TableCell>
                <TableCell className="text-sm">{r.lot_name || '—'}</TableCell>
                <TableCell className="text-sm">{r.warehouse_name}</TableCell>
                <TableCell className="text-sm">{r.location_name}</TableCell>
                <TableCell className="text-sm">{r.owner_name || r.owner_id}</TableCell>
                <TableCell className="text-right tabular-nums">{qty(r.quantity)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(r.unit_cost)}</TableCell>
                <TableCell className="text-right">
                  {canConsume && r.quantity > 0 && (
                    <Button size="sm" variant="outline" onClick={() => setConsuming(r)}>
                      <Package className="mr-1 h-3.5 w-3.5" /> Consume
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!stock.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {stock.isLoading ? 'Loading…' : 'No consignment stock. Vendor-owned goods appear here when a consignment stock route receives goods.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={stock.hasNextPage} isFetchingNextPage={stock.isFetchingNextPage} fetchNextPage={stock.fetchNextPage}
        loaded={stock.rows.length} total={stock.total} noun="rows" />

      {consuming && <ConsumeDialog row={consuming} onClose={() => setConsuming(null)} />}
    </div>
  );
}

function ConsumeDialog({ row, onClose }: { row: ConsignmentRow; onClose: () => void }) {
  const consume = useConsumeConsignment();
  const [form, setForm] = useState({
    quantity: String(row.quantity),
    reason: 'used' as ConsumeInput['reason'],
    source_document: '',
    notes: '',
  });
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    const q = Number(form.quantity);
    if (!q || q <= 0) return setError('Enter a quantity greater than zero');
    if (q > Number(row.quantity)) return setError(`Only ${qty(row.quantity)} available`);
    try {
      const result = await consume.mutateAsync({
        product_id: row.product_id,
        lot_id: row.lot_id ?? undefined,
        warehouse_id: row.warehouse_id,
        owner_id: row.owner_id,
        quantity: q,
        reason: form.reason,
        source_document: form.source_document.trim() || undefined,
        notes: form.notes.trim() || undefined,
      });
      toast.success(`Consumed ${qty(result.consumed)} of ${result.product_name} — now company-owned`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Consume consignment stock</DialogTitle>
          <DialogDescription>Transfer ownership from {row.owner_name || 'vendor'} to your company for {row.product_name}.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="cs-qty">Quantity *</Label>
              <Input id="cs-qty" inputMode="decimal" value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} />
              <p className="text-xs text-muted-foreground">Available: {qty(row.quantity)}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cs-reason">Reason</Label>
              <Select value={form.reason} onValueChange={(v) => setForm((f) => ({ ...f, reason: v as ConsumeInput['reason'] }))}>
                <SelectTrigger id="cs-reason" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sold">Sold</SelectItem>
                  <SelectItem value="used">Used in production</SelectItem>
                  <SelectItem value="manual">Manual adjustment</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cs-doc">Source document</Label>
            <Input id="cs-doc" value={form.source_document} maxLength={255} onChange={(e) => setForm((f) => ({ ...f, source_document: e.target.value }))} placeholder="SO number, invoice, etc." />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cs-notes">Notes</Label>
            <Textarea id="cs-notes" rows={2} value={form.notes} maxLength={2000} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} />
          </div>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={consume.isPending} onClick={() => void save()}>Consume</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
