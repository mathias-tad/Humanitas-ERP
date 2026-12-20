import { useEffect, useRef, useState } from 'react';
import { Download, Hourglass, Search, Trash2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { ScrapDialog } from '@/components/inventory/ScrapDialog';
import { useInfiniteInventoryWarehouses } from '@/hooks/useInventory';
import {
  SCRAP_REASONS, SCRAP_REASON_LABELS, downloadScrapCsv, share, useInfiniteScrap, useReverseScrap, useScrapExpired, useScrapReport,
  type ScrapReason, type ScrapRow,
} from '@/hooks/useScrap';
import { DateInput } from '@/components/ui/date-input';

const ALL = '__all__';
const money = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * Scrap (featureslist §2; Odoo Inventory -> Scrap, and more): every scrap with its reason, value
 * and who did it, scrapping expired lots in one go, undoing a scrap, and the scrap value report.
 */
export default function ScrapPage() {
  const { hasPermission } = useAuth();
  const canMoney = hasPermission('view_stock_valuation');
  const [tab, setTab] = useState<'list' | 'report'>('list');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [warehouseId, setWarehouseId] = useState<string | undefined>(undefined);
  const [reason, setReason] = useState<ScrapReason | undefined>(undefined);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [scrapping, setScrapping] = useState(false);
  const [expiredOpen, setExpiredOpen] = useState(false);
  const [undoing, setUndoing] = useState<ScrapRow | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const warehouses = useInfiniteInventoryWarehouses({});

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = { warehouse_id: warehouseId, reason, from: from || undefined, to: to || undefined, search: term || undefined };
  const list = useInfiniteScrap(filters);
  const report = useScrapReport({ ...filters, search: undefined }, tab === 'report');
  useShortcuts([
    ...(hasPermission('create_scrap') ? [{ keys: 'n', description: 'Scrap stock', group: 'Scrap', run: () => setScrapping(true) }] : []),
    { keys: '/', description: 'Search scraps', group: 'Scrap', run: () => searchRef.current?.focus() },
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Scrap"
        description="Stock taken out as damaged, expired, defective or lost: why, by whom and what it cost."
        actions={(
          <div className="flex flex-wrap gap-2">
            {hasPermission('export_scrap') && (
              <Button variant="outline" onClick={() => downloadScrapCsv(filters).catch((e) => toast.error(errorMessage(e)))}><Download className="mr-1 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_scrap') && (
              <>
                <Button variant="outline" onClick={() => setExpiredOpen(true)}><Hourglass className="mr-1 h-4 w-4" /> Scrap expired</Button>
                <Button variant="destructive" onClick={() => setScrapping(true)} title={shortcutHint('Scrap stock', 'n')}><Trash2 className="mr-1 h-4 w-4" /> Scrap</Button>
              </>
            )}
          </div>
        )}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={tab} onValueChange={(v) => setTab(v as 'list' | 'report')}>
          <TabsList><TabsTrigger value="list">Scraps</TabsTrigger><TabsTrigger value="report">Report</TabsTrigger></TabsList>
        </Tabs>
        {tab === 'list' && (
          <div className="relative w-full max-w-xs">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <Input ref={searchRef} className="pl-8" placeholder="Product, lot, reference or note" aria-label="Search scraps" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        )}
        <Select value={warehouseId ?? ALL} onValueChange={(v) => setWarehouseId(v === ALL ? undefined : v)}>
          <SelectTrigger className="w-44" aria-label="Warehouse"><SelectValue placeholder="Any warehouse" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any warehouse</SelectItem>
            {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={reason ?? ALL} onValueChange={(v) => setReason(v === ALL ? undefined : (v as ScrapReason))}>
          <SelectTrigger className="w-40" aria-label="Reason"><SelectValue placeholder="Any reason" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any reason</SelectItem>
            {SCRAP_REASONS.map((r) => <SelectItem key={r} value={r}>{SCRAP_REASON_LABELS[r]}</SelectItem>)}
          </SelectContent>
        </Select>
        <DateInput className="w-36" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
        <DateInput className="w-36" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {tab === 'list' ? (
        <>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  {canMoney && <TableHead className="text-right">Value</TableHead>}
                  <TableHead>Reason</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.rows.map((s) => (
                  <TableRow key={s.id} className={`erp-table-row ${s.reversed ? 'opacity-60' : ''}`}>
                    <TableCell className="font-medium">{s.reference}{s.reversed && <Badge variant="outline" className="ml-2">Undone</Badge>}</TableCell>
                    <TableCell className="text-xs">{s.done_at?.slice(0, 10) ?? '—'}</TableCell>
                    <TableCell>{s.product_name}{s.lot_name ? <span className="text-xs text-muted-foreground"> · {s.lot_name}</span> : null}</TableCell>
                    <TableCell className="text-xs">{s.warehouse_name ? `${s.warehouse_name} · ` : ''}{s.location_code}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(s.quantity)}</TableCell>
                    {canMoney && <TableCell className="text-right tabular-nums">{money.format(s.value ?? 0)}</TableCell>}
                    <TableCell className="text-xs">{s.reason_label}{s.notes ? <div className="text-muted-foreground">{s.notes}</div> : null}</TableCell>
                    <TableCell className="text-xs">{s.scrapped_by ?? '—'}</TableCell>
                    <TableCell className="text-right">
                      {!s.reversed && hasPermission('reverse_scrap') && (
                        <Button size="sm" variant="ghost" onClick={() => setUndoing(s)}><Undo2 className="mr-1 h-3.5 w-3.5" /> Undo</Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {!list.rows.length && (
                  <TableRow><TableCell colSpan={canMoney ? 9 : 8} className="py-12 text-center text-sm text-muted-foreground">{list.isLoading ? 'Loading…' : 'Nothing scrapped here.'}</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
            loaded={list.rows.length} total={list.total} noun="scraps" />
        </>
      ) : (
        <div className="space-y-4">
          {report.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
          {report.data && (
            <>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Scraps</div><div className="text-lg font-semibold tabular-nums">{report.data.count}</div></div>
                {canMoney && <div className="rounded-md border p-3"><div className="text-xs text-muted-foreground">Value lost</div><div className="text-lg font-semibold tabular-nums">{money.format(report.data.value ?? 0)}</div></div>}
              </div>
              <div className="grid gap-4 lg:grid-cols-3">
                <ReportTable title="By reason" rows={report.data.by_reason.map((r) => ({ key: r.reason, label: r.label, count: r.count, quantity: r.quantity, value: r.value }))} total={report.data.value} canMoney={canMoney} />
                <ReportTable title="Top products" rows={report.data.by_product.map((r) => ({ key: r.product_id, label: r.product_name, count: r.count, quantity: r.quantity, value: r.value }))} total={report.data.value} canMoney={canMoney} />
                <ReportTable title="By month" rows={report.data.by_month.map((r) => ({ key: r.month, label: r.month, count: r.count, quantity: r.quantity, value: r.value }))} total={report.data.value} canMoney={canMoney} />
              </div>
            </>
          )}
        </div>
      )}
      <ScrapDialog open={scrapping} onClose={() => setScrapping(false)} />
      <ScrapExpiredDialog open={expiredOpen} onClose={() => setExpiredOpen(false)} />
      <UndoDialog row={undoing} onClose={() => setUndoing(null)} />
    </div>
  );
}

function ReportTable({ title, rows, total, canMoney }: {
  title: string; rows: { key: string; label: string; count: number; quantity: number; value?: number }[]; total?: number; canMoney: boolean;
}) {
  return (
    <div className="rounded-lg border">
      <div className="border-b px-3 py-2 text-sm font-medium">{title}</div>
      <Table>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key} className="erp-table-row">
              <TableCell>{r.label}<div className="text-xs text-muted-foreground">{r.count} scrap{r.count === 1 ? '' : 's'} · {qty(r.quantity)}</div></TableCell>
              {canMoney && (
                <TableCell className="text-right tabular-nums">
                  {money.format(r.value ?? 0)}
                  <div className="mt-1 h-1 rounded bg-muted"><div className="h-1 rounded bg-destructive" style={{ width: `${share(r.value, total)}%` }} /></div>
                </TableCell>
              )}
            </TableRow>
          ))}
          {!rows.length && <TableRow><TableCell className="py-6 text-center text-xs text-muted-foreground">Nothing scrapped.</TableCell></TableRow>}
        </TableBody>
      </Table>
    </div>
  );
}

function ScrapExpiredDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const warehouses = useInfiniteInventoryWarehouses({});
  const run = useScrapExpired();
  const [warehouseId, setWarehouseId] = useState('');
  const [notes, setNotes] = useState('');
  useEffect(() => { if (open) { setWarehouseId(''); setNotes(''); } }, [open]);
  const go = async () => {
    try {
      const r = await run.mutateAsync({ warehouse_id: warehouseId, ...(notes.trim() ? { notes: notes.trim() } : {}) });
      toast.success(r.scrapped ? `${r.scrapped} expired lot line${r.scrapped === 1 ? '' : 's'} scrapped` : 'No expired stock in that warehouse');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Scrap expired stock</DialogTitle>
          <DialogDescription>Every lot past its expiry date held in the warehouse goes to scrap, one line per lot and location.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="exp-wh">Warehouse *</Label>
            <Select value={warehouseId || ALL} onValueChange={(v) => setWarehouseId(v === ALL ? '' : v)}>
              <SelectTrigger id="exp-wh" className="w-full"><SelectValue placeholder="Warehouse" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Choose…</SelectItem>
                {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="exp-notes">Note</Label><Textarea id="exp-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" disabled={!warehouseId || run.isPending} onClick={() => void go()}>Scrap expired</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UndoDialog({ row, onClose }: { row: ScrapRow | null; onClose: () => void }) {
  const reverse = useReverseScrap();
  const [note, setNote] = useState('');
  useEffect(() => setNote(''), [row?.id]);
  if (!row) return null;
  const go = async () => {
    try {
      await reverse.mutateAsync({ id: row.id, note: note.trim() });
      toast.success(`${row.reference} undone: the stock is back in ${row.location_code ?? 'its location'}`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Undo {row.reference}?</DialogTitle>
          <DialogDescription>{qty(row.quantity)} of {row.product_name} go back to {row.location_code}. This is recorded as its own move.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5"><Label htmlFor="undo-note">Why *</Label><Textarea id="undo-note" rows={2} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} /></div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Back</Button>
          <Button disabled={!note.trim() || reverse.isPending} onClick={() => void go()}>Undo scrap</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
