import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Ban, Camera, Download, Hash, PackageCheck, Pencil, Plus, Search, ShieldAlert, ShieldCheck, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { BarcodeScanDialog } from '@/components/platform/BarcodeScanDialog';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useInfiniteInventoryWarehouses } from '@/hooks/useInventory';
import {
  LOT_STATUS_LABELS, LOT_STATUS_TONE, TRACKING_LABELS, downloadLotsCsv, expiryLabel, useCreateLot, useGenerateSerials, useInfiniteLots,
  useLot, useLotCounts, useLotQuality, useLotTrace, useUpdateLot,
  type LotDetail, type LotFilter, type LotInput, type TraceMove,
} from '@/hooks/useLots';
import { DateInput } from '@/components/ui/date-input';
import '@/components/products/registerProductEntities';
import '@/components/inventory/registerInventoryEntities';

const ALL = '__all__';
const FILTERS: { value: LotFilter; label: string; count?: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'in_stock', label: 'In stock' },
  { value: 'expiring', label: 'Expiring', count: 'expiring' },
  { value: 'remove', label: 'To remove', count: 'remove' },
  { value: 'expired', label: 'Expired', count: 'expired' },
  { value: 'quarantined', label: 'Quarantined', count: 'quarantined' },
  { value: 'recalled', label: 'Recalled', count: 'recalled' },
];
const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });
const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : '—');

/**
 * Lots & serial numbers (featureslist §2; Odoo Lots/Serial Numbers + product expiry, and more):
 * expiry, best-before, removal and alert dates, stock by location, quarantine and recall, and
 * upstream/downstream traceability.
 */
export default function LotsPage() {
  const [params, setParams] = useSearchParams();
  const id = params.get('id');
  const open = (lotId: string | null) => setParams((p) => {
    if (lotId) p.set('id', lotId);
    else p.delete('id');
    return p;
  });
  return id ? <LotView id={id} onBack={() => open(null)} /> : <LotList onOpen={open} initialProduct={params.get('product_id') ?? undefined} />;
}

function LotList({ onOpen, initialProduct }: { onOpen: (id: string) => void; initialProduct?: string }) {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [status, setStatus] = useState<LotFilter>('all');
  const [kind, setKind] = useState<'lot' | 'serial' | undefined>(undefined);
  const [warehouseId, setWarehouseId] = useState<string | undefined>(undefined);
  const [productId, setProductId] = useState<string | undefined>(initialProduct);
  const [creating, setCreating] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const warehouses = useInfiniteInventoryWarehouses({});

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = { status, search: term || undefined, kind, warehouse_id: warehouseId, product_id: productId };
  const lots = useInfiniteLots(filters);
  const counts = useLotCounts();
  // A scanned lot or serial number searches for it (rule 18).
  useBarcodeScanner((code) => setSearch(code), { enabled: true });
  useShortcuts([
    ...(hasPermission('create_inventory_lots') ? [{ keys: 'n', description: 'New lot', group: 'Lots', run: () => setCreating(true) }] : []),
    { keys: '/', description: 'Search lots', group: 'Lots', run: () => searchRef.current?.focus() },
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Lots & Serial Numbers"
        description="Every lot and serial number: where it is, when it expires, and where it came from and went."
        actions={(
          <div className="flex flex-wrap gap-2">
            {hasPermission('export_inventory_lots') && (
              <Button variant="outline" onClick={() => downloadLotsCsv(filters).catch((e) => toast.error(errorMessage(e)))}><Download className="mr-1 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_inventory_lots') && (
              <>
                <Button variant="outline" onClick={() => setGenerating(true)}><Hash className="mr-1 h-4 w-4" /> Generate serials</Button>
                <Button onClick={() => setCreating(true)} title={shortcutHint('New lot', 'n')}><Plus className="mr-1 h-4 w-4" /> New lot</Button>
              </>
            )}
          </div>
        )}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Number, reference, product or supplier" aria-label="Search lots" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button variant="outline" size="icon" aria-label="Scan a lot or serial number" onClick={() => setScanOpen(true)}><Camera className="h-4 w-4" /></Button>
        <div className="w-56">
          <EntityPicker type="product" value={productId ?? null} onChange={(pid) => setProductId(pid ?? undefined)} placeholder="Any product" id="lots-product" />
        </div>
        <Select value={warehouseId ?? ALL} onValueChange={(v) => setWarehouseId(v === ALL ? undefined : v)}>
          <SelectTrigger className="w-44" aria-label="Warehouse"><SelectValue placeholder="Any warehouse" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any warehouse</SelectItem>
            {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={kind ?? ALL} onValueChange={(v) => setKind(v === ALL ? undefined : (v as 'lot' | 'serial'))}>
          <SelectTrigger className="w-36" aria-label="Kind"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Lots & serials</SelectItem>
            <SelectItem value="lot">Lots</SelectItem>
            <SelectItem value="serial">Serial numbers</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => {
          const n = f.count ? Number(counts.data?.[f.count] ?? 0) : null;
          return (
            <Button key={f.value} size="sm" variant={status === f.value ? 'default' : 'outline'} onClick={() => setStatus(f.value)} aria-pressed={status === f.value}>
              {f.label}{n ? <span className="ml-1 rounded bg-background/20 px-1 tabular-nums">{n}</span> : null}
            </Button>
          );
        })}
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Lot / serial</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">On hand</TableHead>
              <TableHead>Expiry</TableHead>
              <TableHead>Best before</TableHead>
              <TableHead>Removal</TableHead>
              <TableHead>Supplier</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lots.rows.map((l) => (
              <TableRow key={l.id} className="erp-table-row cursor-pointer" tabIndex={0} onClick={() => onOpen(l.id)} onKeyDown={(e) => e.key === 'Enter' && onOpen(l.id)}>
                <TableCell className="font-medium">
                  {l.name}
                  {l.kind === 'serial' && <span className="ml-1 text-xs text-muted-foreground">SN</span>}
                  {l.ref && <div className="text-xs text-muted-foreground">{l.ref}</div>}
                </TableCell>
                <TableCell>{l.product_name}{l.sku ? <span className="text-xs text-muted-foreground"> · {l.sku}</span> : null}</TableCell>
                <TableCell><Badge variant={LOT_STATUS_TONE[l.status]}>{LOT_STATUS_LABELS[l.status]}</Badge></TableCell>
                <TableCell className="text-right tabular-nums">{qty(l.on_hand)}</TableCell>
                <TableCell className="text-xs">
                  {day(l.expiry_date)}
                  {l.days_to_expiry !== null && <div className={l.days_to_expiry < 0 ? 'text-destructive' : 'text-muted-foreground'}>{expiryLabel(l.days_to_expiry)}</div>}
                </TableCell>
                <TableCell className="text-xs">{day(l.best_before_date)}</TableCell>
                <TableCell className="text-xs">{day(l.removal_date)}</TableCell>
                <TableCell className="text-xs">{l.supplier_name ?? '—'}</TableCell>
              </TableRow>
            ))}
            {!lots.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {lots.isLoading ? 'Loading…' : 'No lots here. Turn on lot or serial tracking in a product\'s Stock tab, then receive it.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={lots.hasNextPage} isFetchingNextPage={lots.isFetchingNextPage} fetchNextPage={lots.fetchNextPage}
        loaded={lots.rows.length} total={lots.total} noun="lots" />
      <LotFormDialog open={creating} onClose={() => setCreating(false)} onSaved={(lid) => { setCreating(false); onOpen(lid); }} productId={productId} />
      <GenerateSerialsDialog open={generating} onClose={() => setGenerating(false)} productId={productId} />
      <BarcodeScanDialog open={scanOpen} onOpenChange={setScanOpen} onDetected={(code: string) => { setScanOpen(false); setSearch(code); }} title="Scan a lot or serial number" />
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm">{children}</div>
    </div>
  );
}

type QualityAction = 'quarantine' | 'release' | 'reject' | 'recall' | 'end-recall';
const ACTION_TEXT: Record<QualityAction, { title: string; button: string; reason: boolean }> = {
  quarantine: { title: 'Put this lot in quarantine', button: 'Quarantine', reason: true },
  release: { title: 'Release this lot', button: 'Release', reason: false },
  reject: { title: 'Reject this lot', button: 'Reject', reason: true },
  recall: { title: 'Recall this lot', button: 'Recall', reason: true },
  'end-recall': { title: 'End the recall', button: 'End recall', reason: false },
};

function LotView({ id, onBack }: { id: string; onBack: () => void }) {
  const { hasPermission } = useAuth();
  const drawer = useRecordDrawer();
  const lotQ = useLot(id);
  const [tab, setTab] = useState('details');
  const trace = useLotTrace(id, tab === 'trace');
  const [editing, setEditing] = useState(false);
  const [action, setAction] = useState<QualityAction | null>(null);
  const lot = lotQ.data;
  if (lotQ.isError) {
    return (
      <div className="space-y-4 p-6">
        <Button variant="ghost" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" /> Lots</Button>
        <p className="text-sm text-muted-foreground">{errorMessage(lotQ.error)}</p>
      </div>
    );
  }
  if (!lot) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  const canQuality = hasPermission('quarantine_inventory_lots');
  const canRecall = hasPermission('recall_inventory_lots');
  const money = hasPermission('view_stock_valuation');

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" /> Lots</Button>
        <h1 className="text-lg font-semibold">{lot.name}</h1>
        <Badge variant={LOT_STATUS_TONE[lot.status]}>{LOT_STATUS_LABELS[lot.status]}</Badge>
        <span className="text-sm text-muted-foreground">{lot.kind === 'serial' ? 'Serial number' : 'Lot'} of {lot.product_name}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {hasPermission('edit_inventory_lots') && <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="mr-1 h-3.5 w-3.5" /> Edit</Button>}
          {canQuality && lot.quality_state === 'available' && <Button size="sm" variant="outline" onClick={() => setAction('quarantine')}><ShieldAlert className="mr-1 h-3.5 w-3.5" /> Quarantine</Button>}
          {canQuality && (lot.quality_state === 'quarantined' || lot.quality_state === 'rejected' || lot.quality_state === 'expired') && (
            <Button size="sm" variant="outline" onClick={() => setAction('release')}><ShieldCheck className="mr-1 h-3.5 w-3.5" /> Release</Button>
          )}
          {canQuality && lot.quality_state !== 'rejected' && lot.quality_state !== 'recalled' && <Button size="sm" variant="outline" onClick={() => setAction('reject')}><Ban className="mr-1 h-3.5 w-3.5" /> Reject</Button>}
          {canRecall && lot.quality_state !== 'recalled' && <Button size="sm" variant="destructive" onClick={() => setAction('recall')}><Undo2 className="mr-1 h-3.5 w-3.5" /> Recall</Button>}
          {canRecall && lot.quality_state === 'recalled' && <Button size="sm" variant="outline" onClick={() => setAction('end-recall')}><PackageCheck className="mr-1 h-3.5 w-3.5" /> End recall</Button>}
        </div>
      </div>
      {lot.quality_note && lot.quality_state !== 'available' && (
        <p className="rounded-md border border-destructive/30 bg-destructive/5 p-2 text-sm">
          {LOT_STATUS_LABELS[lot.quality_state]}: {lot.quality_note}{lot.quality_changed_at ? ` (${day(lot.quality_changed_at)})` : ''}
        </p>
      )}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="stock">Stock ({lot.stock.length})</TabsTrigger>
          <TabsTrigger value="trace">Traceability</TabsTrigger>
        </TabsList>
        <TabsContent value="details" className="pt-3">
          <div className="grid grid-cols-2 gap-4 rounded-lg border p-4 md:grid-cols-4">
            <Field label="Product">
              <button type="button" className="text-primary underline" onClick={() => drawer.open({ type: 'product', mode: 'edit', id: lot.product_id, title: lot.product_name ?? 'Product' })}>{lot.product_name}</button>
              {lot.sku ? ` · ${lot.sku}` : ''}
            </Field>
            <Field label="On hand">{qty(lot.on_hand)}{money && lot.stock_value !== undefined ? ` · value ${qty(lot.stock_value)}` : ''}</Field>
            <Field label="Reference">{lot.ref ?? '—'}</Field>
            <Field label="Supplier">{lot.supplier_name ?? '—'}</Field>
            <Field label="Made on">{day(lot.manufacture_date)}</Field>
            <Field label="Expiry">{day(lot.expiry_date)} {lot.days_to_expiry !== null && <span className="text-xs text-muted-foreground">({expiryLabel(lot.days_to_expiry)})</span>}</Field>
            <Field label="Best before">{day(lot.best_before_date)}</Field>
            <Field label="Removal">{day(lot.removal_date)}</Field>
            <Field label="Alert">{day(lot.alert_date)}</Field>
            <Field label="Tracking">{TRACKING_LABELS[lot.tracking.tracking]}{lot.tracking.shelf_life_days ? ` · shelf life ${lot.tracking.shelf_life_days} days` : ''}</Field>
            <Field label="Created">{day(lot.created_at)}</Field>
            <div className="col-span-2 md:col-span-4"><Field label="Notes">{lot.notes || '—'}</Field></div>
          </div>
        </TabsContent>
        <TabsContent value="stock" className="pt-3">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Warehouse</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead className="text-right">On hand</TableHead>
                  <TableHead className="text-right">Reserved</TableHead>
                  <TableHead className="text-right">Free</TableHead>
                  {money && <TableHead className="text-right">Value</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lot.stock.map((s) => (
                  <TableRow key={s.location_id} className="erp-table-row">
                    <TableCell>{s.warehouse_name ?? '—'}</TableCell>
                    <TableCell className="text-xs">{s.location_code}{s.usage !== 'internal' ? ` (${s.usage})` : ''}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(s.quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(s.reserved_quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(s.free_quantity)}</TableCell>
                    {money && <TableCell className="text-right tabular-nums">{qty(s.stock_value)}</TableCell>}
                  </TableRow>
                ))}
                {!lot.stock.length && <TableRow><TableCell colSpan={money ? 6 : 5} className="py-6 text-center text-sm text-muted-foreground">Nothing of this lot is in stock.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
        <TabsContent value="trace" className="space-y-3 pt-3">
          {trace.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {trace.data && (
            <>
              <div className="grid gap-3 md:grid-cols-2">
                <PartnerCard title="Came from" empty="No receipt recorded (it may have been counted or adjusted in)." rows={trace.data.suppliers} />
                <PartnerCard title="Went to (customers)" empty="Not delivered to anyone yet." rows={trace.data.customers} />
              </div>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader className="erp-table-header">
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Document</TableHead>
                      <TableHead>Partner</TableHead>
                      <TableHead>From</TableHead>
                      <TableHead>To</TableHead>
                      <TableHead className="text-right">Quantity</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {trace.data.moves.map((m) => (
                      <TraceRow key={m.id} m={m} onOpen={(tid, name) => drawer.open({ type: 'transfer', mode: 'edit', id: tid, title: `Transfer ${name}` })} />
                    ))}
                    {!trace.data.moves.length && <TableRow><TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">No stock has moved under this number yet.</TableCell></TableRow>}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>
      {editing && <LotFormDialog open onClose={() => setEditing(false)} onSaved={() => setEditing(false)} lot={lot} />}
      <QualityDialog lot={lot} action={action} onClose={() => setAction(null)} onDone={() => { if (action === 'recall') setTab('trace'); setAction(null); }} />
    </div>
  );
}

function PartnerCard({ title, empty, rows }: { title: string; empty: string; rows: { partner_name: string; quantity: number; transfers: string[]; last_date: string | null }[] }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 text-sm font-medium">{title}</div>
      {rows.length ? (
        <ul className="space-y-1 text-sm">
          {rows.map((r) => (
            <li key={`${r.partner_name}-${r.transfers.join()}`} className="flex justify-between gap-2">
              <span>{r.partner_name}<span className="text-xs text-muted-foreground"> · {r.transfers.join(', ') || '—'}</span></span>
              <span className="tabular-nums">{qty(r.quantity)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-muted-foreground">{empty}</p>}
    </div>
  );
}

function TraceRow({ m, onOpen }: { m: TraceMove; onOpen: (transferId: string, name: string) => void }) {
  const doc = m.transfer_name ?? m.reference ?? m.move_type;
  return (
    <TableRow className="erp-table-row">
      <TableCell className="text-xs">{day(m.done_at)}</TableCell>
      <TableCell className="text-xs">{m.transfer_id ? <button type="button" className="text-primary underline" onClick={() => onOpen(m.transfer_id as string, doc)}>{doc}</button> : doc}</TableCell>
      <TableCell className="text-xs">{m.partner_name ?? '—'}</TableCell>
      <TableCell className="text-xs">{m.from_location_code ?? '—'}</TableCell>
      <TableCell className="text-xs">{m.to_location_code ?? '—'}</TableCell>
      <TableCell className="text-right tabular-nums">{qty(m.quantity)}</TableCell>
    </TableRow>
  );
}

function QualityDialog({ lot, action, onClose, onDone }: { lot: LotDetail; action: QualityAction | null; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('');
  const quality = useLotQuality();
  useEffect(() => setNote(''), [action]);
  if (!action) return null;
  const text = ACTION_TEXT[action];
  const run = async () => {
    try {
      await quality.mutateAsync({ id: lot.id, action, note: note.trim() || undefined });
      toast.success(`${lot.name}: ${text.button.toLowerCase()} done`);
      onDone();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>
            {action === 'recall'
              ? `${lot.name} can no longer be delivered. You will see which customers received it and where the rest still is.`
              : action === 'quarantine' ? 'It stays in stock but cannot be delivered until it is released.'
                : action === 'reject' ? 'It cannot be delivered; move it to scrap or back to the supplier.'
                  : 'It can be picked and delivered again.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="lot-note">{text.reason ? 'Reason *' : 'Note'}</Label>
          <Textarea id="lot-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Back</Button>
          <Button variant={action === 'recall' || action === 'reject' ? 'destructive' : 'default'} disabled={quality.isPending || (text.reason && !note.trim())} onClick={() => void run()}>
            {text.button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LotFormDialog({ open, onClose, onSaved, lot, productId }: {
  open: boolean; onClose: () => void; onSaved: (id: string) => void; lot?: LotDetail; productId?: string;
}) {
  const create = useCreateLot();
  const update = useUpdateLot();
  const [form, setForm] = useState<LotInput>({ product_id: productId ?? '' });
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(lot ? {
      product_id: lot.product_id, name: lot.name, ref: lot.ref ?? '', manufacture_date: lot.manufacture_date?.slice(0, 10) ?? '',
      expiry_date: lot.expiry_date?.slice(0, 10) ?? '', best_before_date: lot.best_before_date?.slice(0, 10) ?? '',
      removal_date: lot.removal_date?.slice(0, 10) ?? '', alert_date: lot.alert_date?.slice(0, 10) ?? '',
      supplier_name: lot.supplier_name ?? '', notes: lot.notes ?? '',
    } : { product_id: productId ?? '' });
  }, [open, lot, productId]);
  const set = (k: keyof LotInput, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    setError(null);
    // Blank dates on a new lot are worked out from the product; on an edit they are cleared.
    const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v])
      .filter(([, v]) => (lot ? true : v !== ''))) as unknown as LotInput;
    try {
      if (lot) {
        const { product_id: _p, ...rest } = clean;
        const dates = ['manufacture_date', 'expiry_date', 'best_before_date', 'removal_date', 'alert_date'] as const;
        const body: Record<string, unknown> = { ...rest };
        for (const d of dates) if (body[d] === '') body[d] = null;
        const saved = await update.mutateAsync({ id: lot.id, input: body });
        toast.success('Lot saved');
        onSaved(saved.id);
      } else {
        if (!clean.product_id) return setError('Choose the product');
        const saved = await create.mutateAsync(clean);
        toast.success(`${saved.kind === 'serial' ? 'Serial' : 'Lot'} ${saved.name} created`);
        onSaved(saved.id);
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const date = (k: 'manufacture_date' | 'expiry_date' | 'best_before_date' | 'removal_date' | 'alert_date', label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`lot-${k}`}>{label}</Label>
      <DateInput id={`lot-${k}`} value={String(form[k] ?? '')} onChange={(e) => set(k, e.target.value)} />
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{lot ? `Edit ${lot.name}` : 'New lot or serial number'}</DialogTitle>
          {!lot && <DialogDescription>Leave the number blank to number it automatically, and the dates blank to work them out from the product's shelf life.</DialogDescription>}
        </DialogHeader>
        <div className="space-y-3">
          {!lot && (
            <div className="space-y-1.5">
              <Label htmlFor="lot-product">Product *</Label>
              <EntityPicker type="product" value={form.product_id || null} onChange={(pid) => set('product_id', pid ?? '')} placeholder="Product…" id="lot-product" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="lot-name">Lot / serial number</Label>
              <Input id="lot-name" data-barcode-input value={form.name ?? ''} onChange={(e) => set('name', e.target.value)} placeholder={lot ? '' : 'Automatic'} maxLength={128} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lot-ref">Reference</Label>
              <Input id="lot-ref" value={form.ref ?? ''} onChange={(e) => set('ref', e.target.value)} placeholder="Supplier's batch number" maxLength={128} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {date('manufacture_date', 'Made on')}
            {date('expiry_date', 'Expiry')}
            {date('best_before_date', 'Best before')}
            {date('removal_date', 'Removal')}
            {date('alert_date', 'Alert')}
            <div className="space-y-1.5">
              <Label htmlFor="lot-supplier">Supplier</Label>
              <Input id="lot-supplier" value={form.supplier_name ?? ''} onChange={(e) => set('supplier_name', e.target.value)} maxLength={255} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lot-notes">Notes</Label>
            <Textarea id="lot-notes" rows={2} value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value)} maxLength={2000} />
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

function GenerateSerialsDialog({ open, onClose, productId }: { open: boolean; onClose: () => void; productId?: string }) {
  const generate = useGenerateSerials();
  const [product, setProduct] = useState(productId ?? '');
  const [mode, setMode] = useState<'range' | 'list'>('range');
  const [first, setFirst] = useState('');
  const [count, setCount] = useState('10');
  const [names, setNames] = useState('');
  const [expiry, setExpiry] = useState('');
  useEffect(() => { if (open) setProduct(productId ?? ''); }, [open, productId]);
  const run = async () => {
    try {
      const r = await generate.mutateAsync({
        product_id: product,
        ...(mode === 'range' ? { first: first.trim(), count: Number(count) } : { names }),
        ...(expiry ? { expiry_date: expiry } : {}),
      });
      toast.success(`${r.created.length} created${r.skipped.length ? `, ${r.skipped.length} already existed` : ''}`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const ready = !!product && (mode === 'range' ? !!first.trim() && Number(count) >= 1 : !!names.trim());
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Generate serial numbers</DialogTitle>
          <DialogDescription>From a first number and how many (SN-0001 and 50 give SN-0001 to SN-0050), or paste a list. Existing numbers are skipped.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="gen-product">Product *</Label>
            <EntityPicker type="product" value={product || null} onChange={(pid) => setProduct(pid ?? '')} placeholder="Product…" id="gen-product" />
          </div>
          <Tabs value={mode} onValueChange={(v) => setMode(v as 'range' | 'list')}>
            <TabsList><TabsTrigger value="range">First number</TabsTrigger><TabsTrigger value="list">Paste a list</TabsTrigger></TabsList>
          </Tabs>
          {mode === 'range' ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label htmlFor="gen-first">First number *</Label><Input id="gen-first" value={first} onChange={(e) => setFirst(e.target.value)} placeholder="SN-0001" /></div>
              <div className="space-y-1.5"><Label htmlFor="gen-count">How many *</Label><Input id="gen-count" inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value)} /></div>
            </div>
          ) : (
            <div className="space-y-1.5"><Label htmlFor="gen-names">Numbers, one per line *</Label><Textarea id="gen-names" rows={6} value={names} onChange={(e) => setNames(e.target.value)} /></div>
          )}
          <div className="space-y-1.5"><Label htmlFor="gen-expiry">Expiry</Label><DateInput id="gen-expiry" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!ready || generate.isPending} onClick={() => void run()}>Generate</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
