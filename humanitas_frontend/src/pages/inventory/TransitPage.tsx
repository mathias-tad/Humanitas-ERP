import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, PackageCheck, QrCode, Search, Trash2, Truck } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { ScrapDialog } from '@/components/inventory/ScrapDialog';
import '@/components/inventory/registerInventoryEntities';
import { useInfiniteInventoryWarehouses } from '@/hooks/useInventory';
import { daysLabel, lookupTransferByCode, sortShipments, useInventoryTransit, type TransitStockRow } from '@/hooks/useInventoryTransit';

const ALL = '__all__';
const money = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * In transit (featureslist §2): shipments between warehouses still to receive, how long they have
 * been on the road (flagged after the company's alert days) and what each Transit location holds;
 * stock no receipt expects any more can be scrapped from here.
 */
export default function TransitPage() {
  const { hasPermission } = useAuth();
  const canMoney = hasPermission('view_stock_valuation');
  const canScrap = hasPermission('create_scrap');
  const drawer = useRecordDrawer();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [scanCode, setScanCode] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [warehouseId, setWarehouseId] = useState<string | undefined>(undefined);
  const [scrapping, setScrapping] = useState<TransitStockRow | null>(null);
  const warehouses = useInfiniteInventoryWarehouses({});

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const q = useInventoryTransit({ warehouse_id: warehouseId, search: term || undefined });
  const shipments = useMemo(() => sortShipments(q.data?.data ?? []), [q.data]);
  const stock = q.data?.stock ?? [];
  const totals = q.data?.totals;
  const open = (id: string, name: string) => drawer.open({ type: 'transfer', mode: 'edit', id, title: `Transfer ${name}` });

  const handleLookup = async () => {
    const trimmed = scanCode.trim();
    if (!trimmed || scanBusy) return;
    setScanBusy(true);
    setScanError(null);
    try {
      const found = await lookupTransferByCode(trimmed);
      setScanCode('');
      open(found.id, found.name);
    } catch (err) {
      setScanError(errorMessage(err));
    } finally {
      setScanBusy(false);
    }
  };

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="In Transit" description="Goods on the road between warehouses: shipped, not received yet." />
      <ActiveScopeBanner />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile icon={<Truck className="h-4 w-4" />} label="Shipments to receive" value={totals ? String(totals.shipments) : '—'} />
        <Tile icon={<AlertTriangle className="h-4 w-4" />} label={`On the road over ${q.data?.alert_days ?? 7} days`} value={totals ? String(totals.overdue) : '—'}
          tone={totals?.overdue ? 'warn' : undefined} />
        <Tile icon={<PackageCheck className="h-4 w-4" />} label="Units in transit" value={totals ? qty(totals.quantity) : '—'} />
        {canMoney
          ? <Tile label="Value in transit" value={totals?.value !== undefined ? money.format(totals.value) : '—'} />
          : <Tile label="Not expected by any receipt" value={totals ? qty(totals.unclaimed) : '—'} tone={totals?.unclaimed ? 'warn' : undefined} />}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void handleLookup();
          }}
        >
          <div className="relative w-64">
            <QrCode className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Scan or type reference"
              aria-label="Scan or type reference"
              value={scanCode}
              disabled={scanBusy}
              onChange={(e) => { setScanCode(e.target.value); if (scanError) setScanError(null); }}
            />
          </div>
          <Button type="submit" size="sm" variant="secondary" disabled={scanBusy || !scanCode.trim()}>
            {scanBusy ? 'Finding…' : 'Receive'}
          </Button>
        </form>
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Transfer, product or lot" aria-label="Search in transit" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={warehouseId ?? ALL} onValueChange={(v) => setWarehouseId(v === ALL ? undefined : v)}>
          <SelectTrigger className="w-48" aria-label="Warehouse"><SelectValue placeholder="Any warehouse" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any warehouse</SelectItem>
            {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {scanError && <p role="alert" className="text-sm text-destructive">{scanError}</p>}
      {q.isError && <p className="text-sm text-destructive">{errorMessage(q.error)}</p>}

      <section aria-label="Shipments to receive" className="rounded-lg border">
        <div className="border-b px-4 py-2">
          <h2 className="text-sm font-semibold">Shipments to receive</h2>
          <p className="text-xs text-muted-foreground">Open one to receive it: change any quantity that did not arrive, then Mark done.</p>
        </div>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Receipt</TableHead>
              <TableHead>Shipped by</TableHead>
              <TableHead>From</TableHead>
              <TableHead>To</TableHead>
              <TableHead>Shipped</TableHead>
              <TableHead>On the road</TableHead>
              <TableHead className="text-right">Lines</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              {canMoney && <TableHead className="text-right">Value</TableHead>}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {shipments.map((s) => (
              <TableRow key={s.id} className="erp-table-row cursor-pointer" onClick={() => open(s.id, s.name)}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell>
                  {s.previous_transfer_id && s.origin
                    ? <button type="button" className="text-primary hover:underline" onClick={(e) => { e.stopPropagation(); open(s.previous_transfer_id!, s.origin!); }}>{s.origin}</button>
                    : s.origin ?? '—'}
                </TableCell>
                <TableCell>{s.from_warehouse_name ?? '—'}</TableCell>
                <TableCell>{s.to_warehouse_name ?? '—'}</TableCell>
                <TableCell className="text-xs">{s.shipped_at ? String(s.shipped_at).slice(0, 10) : '—'}</TableCell>
                <TableCell>{s.overdue ? <Badge variant="destructive">{daysLabel(s.days)}</Badge> : daysLabel(s.days)}</TableCell>
                <TableCell className="text-right tabular-nums">{s.lines}</TableCell>
                <TableCell className="text-right tabular-nums">{qty(s.quantity)}</TableCell>
                {canMoney && <TableCell className="text-right tabular-nums">{s.stock_value !== undefined ? money.format(s.stock_value) : '—'}</TableCell>}
                <TableCell className="text-right">
                  <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); open(s.id, s.name); }}>Receive</Button>
                </TableCell>
              </TableRow>
            ))}
            {!shipments.length && (
              <TableRow>
                <TableCell colSpan={canMoney ? 10 : 9} className="py-10 text-center text-sm text-muted-foreground">
                  {q.isLoading ? 'Loading…' : 'Nothing is on the road between warehouses.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>

      <section aria-label="Held in transit" className="rounded-lg border">
        <div className="border-b px-4 py-2">
          <h2 className="text-sm font-semibold">Held in transit</h2>
          <p className="text-xs text-muted-foreground">What each warehouse's Transit location holds. Not expected: no open receipt will take it in (it was left out of a receipt); receive it with a new transfer or scrap it.</p>
        </div>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Warehouse</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Lot / serial</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead className="text-right">Not expected</TableHead>
              {canMoney && <TableHead className="text-right">Value</TableHead>}
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {stock.map((r) => (
              <TableRow key={`${r.location_id}|${r.product_id}|${r.lot_id ?? ''}`} className="erp-table-row">
                <TableCell>{r.warehouse_name ?? '—'}<div className="font-mono text-xs text-muted-foreground">{r.location_code}</div></TableCell>
                <TableCell>{r.product_name}{r.sku ? <span className="ml-1 text-xs text-muted-foreground">{r.sku}</span> : null}</TableCell>
                <TableCell>{r.lot_name ?? '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{qty(r.quantity)}</TableCell>
                <TableCell className="text-right tabular-nums">{r.unclaimed > 0 ? <Badge variant="outline">{qty(r.unclaimed)}</Badge> : '—'}</TableCell>
                {canMoney && <TableCell className="text-right tabular-nums">{r.stock_value !== undefined ? money.format(r.stock_value) : '—'}</TableCell>}
                <TableCell className="text-right">
                  {canScrap && r.unclaimed > 0 && (
                    <Button size="icon-sm" variant="ghost" aria-label={`Scrap ${r.product_name} from transit`} title={`Scrap ${r.product_name} from transit`}
                      onClick={() => setScrapping(r)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!stock.length && (
              <TableRow>
                <TableCell colSpan={canMoney ? 7 : 6} className="py-10 text-center text-sm text-muted-foreground">
                  {q.isLoading ? 'Loading…' : 'The Transit locations are empty.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>

      <ScrapDialog
        open={!!scrapping}
        onClose={() => setScrapping(null)}
        productId={scrapping?.product_id}
        productLabel={scrapping?.product_name}
        locationId={scrapping?.location_id}
        lotId={scrapping?.lot_id}
      />
    </div>
  );
}

function Tile({ label, value, icon, tone }: { label: string; value: string; icon?: ReactNode; tone?: 'warn' }) {
  return (
    <div className={`rounded-lg border p-3 ${tone === 'warn' ? 'border-warning/80 bg-warning-surface dark:bg-warning/20' : ''}`}>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">{icon}{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
