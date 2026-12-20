import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Download, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useInfiniteInventoryWarehouses } from '@/hooks/useInventory';
import {
  EXPIRY_LABELS, MOVEMENT_LABELS, PIVOT_DIMENSIONS, PIVOT_DIMENSION_LABELS, REPORT_TAB_LABELS,
  downloadReportCsv, heat, percent, pivotLabel, pivotMax, signedMoney, useInventoryReport, visibleReportTabs,
  type AgingReport, type CostVarianceReport, type ExpiringReport, type PivotDimension, type PivotMeasure, type PivotReport, type ReportFilters, type ReportTab,
  type SlowMoversReport, type ValuationGroup, type ValuationReport, type VarianceReport,
} from '@/hooks/useInventoryReports';
import { DateInput } from '@/components/ui/date-input';

const ALL = '__all__';
const money = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (v: unknown) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });
const fmt = (v: number | undefined, measure: PivotMeasure) => (measure === 'value' ? money.format(v ?? 0) : qty(v));

/**
 * Inventory reports (featureslist §2; Odoo Inventory -> Reporting, and more): valuation by costing
 * method (today or any past day) with a layer check, a moves pivot, stock aging, slow movers and
 * dead stock, expiring lots and the stocktake variance audit. Each tab exports to CSV.
 */
export default function ReportsPage({ initialTab }: { initialTab?: ReportTab }) {
  const { hasPermission } = useAuth();
  const canMoney = hasPermission('view_stock_valuation');
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('tab') as ReportTab | null;
  const tabs = visibleReportTabs(canMoney);
  const [tab, setTabState] = useState<ReportTab>(fromUrl && tabs.includes(fromUrl) ? fromUrl : initialTab && tabs.includes(initialTab) ? initialTab : 'valuation');
  const setTab = (t: ReportTab) => {
    setTabState(t);
    setParams((p) => { p.set('tab', t); return p; }, { replace: true });
  };
  const [search, setSearch] = useState('');
  const [f, setF] = useState<ReportFilters>({ group: 'product', rows: 'product', cols: 'direction', measure: 'quantity', days: 90, cover: 180, within: 30 });
  const set = (patch: Partial<ReportFilters>) => setF((p) => ({ ...p, ...patch }));
  const warehouses = useInfiniteInventoryWarehouses({});

  useEffect(() => {
    const t = setTimeout(() => set({ search: search.trim() || undefined }), 300);
    return () => clearTimeout(t);
  }, [search]);
  // A status filter belongs to one tab (dead/slow or expired/week).
  useEffect(() => set({ status: undefined }), [tab]);

  const searchable = tab === 'valuation' || tab === 'aging' || tab === 'slow-movers' || tab === 'expiring';
  const dated = tab === 'moves' || tab === 'stocktake-variance' || tab === 'cost-variances';

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Inventory Reports"
        description="What the stock is worth, how it moves, how old it is, what does not sell, what expires and how well it is counted."
        actions={hasPermission('export_inventory_reports') ? (
          <Button variant="outline" onClick={() => downloadReportCsv(tab, f).catch((e) => toast.error(errorMessage(e)))}><Download className="mr-1 h-4 w-4" /> Export</Button>
        ) : undefined}
      />
      <ActiveScopeBanner />
      <Tabs value={tab} onValueChange={(v) => setTab(v as ReportTab)}>
        <TabsList className="flex-wrap">
          {tabs.map((t) => <TabsTrigger key={t} value={t}>{REPORT_TAB_LABELS[t]}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={f.warehouse_id ?? ALL} onValueChange={(v) => set({ warehouse_id: v === ALL ? undefined : v })}>
          <SelectTrigger className="w-44" aria-label="Warehouse"><SelectValue placeholder="All warehouses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All warehouses</SelectItem>
            {warehouses.rows.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {searchable && (
          <div className="relative w-full max-w-xs">
            <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder={tab === 'expiring' ? 'Lot, product or SKU' : 'Product or SKU'} aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
        )}
        {dated && (
          <>
            <DateInput className="w-36" aria-label="From" value={f.from ?? ''} onChange={(e) => set({ from: e.target.value || undefined })} />
            <DateInput className="w-36" aria-label="To" value={f.to ?? ''} onChange={(e) => set({ to: e.target.value || undefined })} />
          </>
        )}
        {tab === 'valuation' && (
          <>
            <Select value={f.group ?? 'product'} onValueChange={(v) => set({ group: v as ValuationGroup })}>
              <SelectTrigger className="w-40" aria-label="Group by"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="product">By product</SelectItem>
                <SelectItem value="category">By category</SelectItem>
                <SelectItem value="warehouse">By warehouse</SelectItem>
              </SelectContent>
            </Select>
            <label className="flex items-center gap-1 text-sm text-muted-foreground">At date
              <DateInput className="w-36" aria-label="Valuation at date" title="Leave empty for today; a past day is worked out from the stock ledger"
                value={f.at ?? ''} onChange={(e) => set({ at: e.target.value || undefined })} />
            </label>
          </>
        )}
        {tab === 'moves' && (
          <>
            <DimensionSelect label="Rows" value={f.rows ?? 'product'} onChange={(v) => set({ rows: v as PivotDimension })} />
            <DimensionSelect label="Columns" value={f.cols ?? 'direction'} onChange={(v) => set({ cols: v as PivotDimension | 'none' })} allowNone />
            <Select value={f.measure ?? 'quantity'} onValueChange={(v) => set({ measure: v as PivotMeasure })}>
              <SelectTrigger className="w-36" aria-label="Measure"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="quantity">Quantity</SelectItem>
                {canMoney && <SelectItem value="value">Value</SelectItem>}
                <SelectItem value="count">Number of moves</SelectItem>
              </SelectContent>
            </Select>
            <Select value={f.direction ?? ALL} onValueChange={(v) => set({ direction: v === ALL ? undefined : (v as ReportFilters['direction']) })}>
              <SelectTrigger className="w-36" aria-label="Direction"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>In, out and internal</SelectItem>
                <SelectItem value="in">In only</SelectItem>
                <SelectItem value="out">Out only</SelectItem>
                <SelectItem value="internal">Internal only</SelectItem>
              </SelectContent>
            </Select>
          </>
        )}
        {tab === 'slow-movers' && (
          <>
            <label className="flex items-center gap-1 text-sm text-muted-foreground">Window
              <Input type="number" min={7} max={730} className="w-20" aria-label="Window in days" value={f.days ?? 90} onChange={(e) => set({ days: Number(e.target.value) || 90 })} /> days
            </label>
            <label className="flex items-center gap-1 text-sm text-muted-foreground">Slow above
              <Input type="number" min={7} max={3650} className="w-20" aria-label="Slow above days of cover" value={f.cover ?? 180} onChange={(e) => set({ cover: Number(e.target.value) || 180 })} /> days of cover
            </label>
          </>
        )}
        {tab === 'expiring' && (
          <label className="flex items-center gap-1 text-sm text-muted-foreground">Within
            <Input type="number" min={0} max={730} className="w-20" aria-label="Expiring within days" value={f.within ?? 30} onChange={(e) => set({ within: Math.max(0, Number(e.target.value) || 0) })} /> days
          </label>
        )}
      </div>

      {tab === 'valuation' && <ValuationTab filters={f} canMoney={canMoney} />}
      {tab === 'moves' && <MovesTab filters={f} />}
      {tab === 'aging' && <AgingTab filters={f} canMoney={canMoney} />}
      {tab === 'slow-movers' && <SlowTab filters={f} canMoney={canMoney} onStatus={(s) => set({ status: s })} />}
      {tab === 'expiring' && <ExpiringTab filters={f} canMoney={canMoney} onStatus={(s) => set({ status: s })} />}
      {tab === 'stocktake-variance' && <VarianceTab filters={f} canMoney={canMoney} />}
      {tab === 'cost-variances' && canMoney && <CostVariancesTab filters={f} />}
    </div>
  );
}

function DimensionSelect({ label, value, onChange, allowNone }: { label: string; value: string; onChange: (v: string) => void; allowNone?: boolean }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-40" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        {allowNone && <SelectItem value="none">{label}: none</SelectItem>}
        {PIVOT_DIMENSIONS.map((d) => <SelectItem key={d} value={d}>{label}: {PIVOT_DIMENSION_LABELS[d]}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: 'warn' | 'bad' }) {
  return (
    <div className="rounded-md border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-semibold tabular-nums ${tone === 'bad' ? 'text-destructive' : tone === 'warn' ? 'text-warning-foreground' : ''}`}>{value}</div>
    </div>
  );
}

function Loading({ q }: { q: { isLoading: boolean; isError: boolean; error: unknown } }) {
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (q.isError) return <p className="text-sm text-destructive">{errorMessage(q.error)}</p>;
  return null;
}

function Bar({ pct, tone = 'bg-primary' }: { pct: number; tone?: string }) {
  return <div className="mt-1 h-1 rounded bg-muted"><div className={`h-1 rounded ${tone}`} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}

// ── Valuation ────────────────────────────────────────────────────────────────────────
function ValuationTab({ filters, canMoney }: { filters: ReportFilters; canMoney: boolean }) {
  const q = useInventoryReport<ValuationReport>('valuation', filters);
  const r = q.data;
  const [showLines, setShowLines] = useState(false);
  return (
    <div className="space-y-4">
      <Loading q={q} />
      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {canMoney && <Stat label={r.as_of_today ? 'Stock value today' : `Stock value at ${r.at}`} value={money.format(r.totals.value ?? 0)} />}
            <Stat label="Products" value={r.totals.products} />
            <Stat label="Units" value={qty(r.totals.quantity)} />
            {canMoney && r.by_method.filter((m) => m.products).map((m) => (
              <Stat key={m.method} label={`${m.method.toUpperCase()} · ${m.products} product${m.products === 1 ? '' : 's'}`} value={money.format(m.value ?? 0)} />
            ))}
          </div>
          {!r.as_of_today && <p className="text-xs text-muted-foreground">Quantities at the end of {r.at} come from the stock ledger; they are valued at each product's cost today.</p>}
          {r.mismatches.length > 0 && (
            <div className="rounded-md border border-warning/40 bg-warning-surface p-3 text-sm dark:bg-warning/30">
              <div className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4 text-warning-foreground" /> Valuation check: {r.mismatches.length} product{r.mismatches.length === 1 ? '' : 's'} whose valuation layers do not hold the stock</div>
              <p className="mt-1 text-xs text-muted-foreground">The valuation engine is behind or was down when stock moved; it catches up on its next run.</p>
              <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
                {r.mismatches.slice(0, 12).map((m) => <li key={m.product_id}>{m.product_name}: {qty(m.on_hand)} on hand, layers hold {qty(m.layer_qty)}</li>)}
              </ul>
            </div>
          )}
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>{r.group === 'product' ? 'Product' : r.group === 'category' ? 'Category' : 'Warehouse'}</TableHead>
                  {r.group !== 'product' && <TableHead className="text-right">Products</TableHead>}
                  <TableHead className="text-right">Quantity</TableHead>
                  {canMoney && <TableHead className="text-right">Unit cost</TableHead>}
                  {canMoney && <TableHead className="w-48 text-right">Value</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.data.map((g) => (
                  <TableRow key={g.key} className="erp-table-row">
                    <TableCell className="font-medium">{g.label}{g.sku ? <span className="text-xs text-muted-foreground"> · {g.sku}</span> : null}</TableCell>
                    {r.group !== 'product' && <TableCell className="text-right tabular-nums">{g.products}</TableCell>}
                    <TableCell className="text-right tabular-nums">{qty(g.quantity)}</TableCell>
                    {canMoney && <TableCell className="text-right tabular-nums">{money.format(g.unit_cost ?? 0)}</TableCell>}
                    {canMoney && (
                      <TableCell className="text-right tabular-nums">{money.format(g.value ?? 0)} <span className="text-xs text-muted-foreground">{g.share}%</span><Bar pct={g.share} /></TableCell>
                    )}
                  </TableRow>
                ))}
                {!r.data.length && <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">No stock here.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          {r.lines.length > 0 && (
            <div>
              <Button variant="ghost" size="sm" onClick={() => setShowLines((s) => !s)}>{showLines ? 'Hide' : 'Show'} each product and warehouse with its costing</Button>
              {showLines && (
                <div className="mt-2 rounded-lg border">
                  <Table>
                    <TableHeader className="erp-table-header">
                      <TableRow>
                        <TableHead>Product</TableHead><TableHead>Warehouse</TableHead><TableHead>Costing</TableHead>
                        <TableHead className="text-right">Quantity</TableHead>
                        {canMoney && <TableHead className="text-right">Unit cost</TableHead>}
                        {canMoney && <TableHead className="text-right">Value</TableHead>}
                        {canMoney && r.as_of_today && <TableHead className="text-right">At stock cost</TableHead>}
                        <TableHead>Oldest layer</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {r.lines.map((l) => (
                        <TableRow key={`${l.product_id}-${l.warehouse_id}`} className="erp-table-row">
                          <TableCell>{l.product_name}</TableCell>
                          <TableCell className="text-xs">{l.warehouse_name ?? '—'}</TableCell>
                          <TableCell className="text-xs">{l.method.toUpperCase()}{l.basis === 'stock_cost' || l.basis === 'product_cost' ? <Badge variant="outline" className="ml-1">no layers yet</Badge> : null}</TableCell>
                          <TableCell className="text-right tabular-nums">{qty(l.quantity)}</TableCell>
                          {canMoney && <TableCell className="text-right tabular-nums">{money.format(l.unit_cost ?? 0)}</TableCell>}
                          {canMoney && <TableCell className="text-right tabular-nums">{money.format(l.value ?? 0)}</TableCell>}
                          {canMoney && r.as_of_today && <TableCell className="text-right tabular-nums text-muted-foreground">{money.format(l.book_value ?? 0)}</TableCell>}
                          <TableCell className="text-xs">{l.oldest_layer ?? '—'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Moves pivot ──────────────────────────────────────────────────────────────────────
function MovesTab({ filters }: { filters: ReportFilters }) {
  const q = useInventoryReport<PivotReport>('moves', filters, filters.rows !== filters.cols);
  const r = q.data;
  if (filters.rows === filters.cols) return <p className="text-sm text-muted-foreground">Choose different rows and columns.</p>;
  const max = r ? pivotMax(r) : 0;
  return (
    <div className="space-y-2">
      <Loading q={q} />
      {r && (
        <>
          <p className="text-xs text-muted-foreground">Done moves from {r.from} to {r.to} that touch storage. {r.measure === 'value' ? 'Values at the cost on each move.' : ''}</p>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>{PIVOT_DIMENSION_LABELS[r.rows_by]}</TableHead>
                  {r.cols.map((c) => <TableHead key={c} className="text-right">{pivotLabel(r.cols_by, c)}</TableHead>)}
                  {r.cols.length > 1 && <TableHead className="text-right">Total</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.rows.map((row) => (
                  <TableRow key={row.key} className="erp-table-row">
                    <TableCell className="font-medium">{pivotLabel(r.rows_by, row.key)}</TableCell>
                    {r.cols.map((c) => (
                      <TableCell key={c} className="text-right tabular-nums" style={{ backgroundColor: `hsl(var(--primary) / ${heat(row.values[c], max) / 400})` }}>
                        {row.values[c] ? fmt(row.values[c], r.measure) : <span className="text-muted-foreground">·</span>}
                      </TableCell>
                    ))}
                    {r.cols.length > 1 && <TableCell className="text-right font-medium tabular-nums">{fmt(row.total, r.measure)}</TableCell>}
                  </TableRow>
                ))}
                {r.rows.length > 0 && (
                  <TableRow className="border-t-2 font-semibold">
                    <TableCell>Total</TableCell>
                    {r.cols.map((c) => <TableCell key={c} className="text-right tabular-nums">{fmt(r.col_totals[c], r.measure)}</TableCell>)}
                    {r.cols.length > 1 && <TableCell className="text-right tabular-nums">{fmt(r.total, r.measure)}</TableCell>}
                  </TableRow>
                )}
                {!r.rows.length && <TableRow><TableCell colSpan={r.cols.length + 2} className="py-12 text-center text-sm text-muted-foreground">No moves in these dates.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

// ── Aging ────────────────────────────────────────────────────────────────────────────
function AgingTab({ filters, canMoney }: { filters: ReportFilters; canMoney: boolean }) {
  const q = useInventoryReport<AgingReport>('aging', filters);
  const r = q.data;
  const totalQty = r ? r.buckets.reduce((s, b) => s + b.quantity, 0) : 0;
  return (
    <div className="space-y-4">
      <Loading q={q} />
      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {r.buckets.map((b, i) => (
              <div key={b.key} className="rounded-md border p-3">
                <div className="text-xs text-muted-foreground">{b.label}</div>
                <div className={`text-lg font-semibold tabular-nums ${i >= 3 && b.quantity ? 'text-warning-foreground' : ''}`}>{canMoney ? money.format(b.value ?? 0) : qty(b.quantity)}</div>
                <div className="text-xs text-muted-foreground">{qty(b.quantity)} units · {totalQty ? Math.round((b.quantity / totalQty) * 100) : 0}%</div>
                <Bar pct={totalQty ? (b.quantity / totalQty) * 100 : 0} tone={i >= 3 ? 'bg-warning' : 'bg-primary'} />
              </div>
            ))}
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead><TableHead>Warehouse</TableHead><TableHead className="text-right">On hand</TableHead>
                  {r.buckets.map((b) => <TableHead key={b.key} className="text-right">{b.label}</TableHead>)}
                  <TableHead className="text-right">Average age</TableHead>
                  {canMoney && <TableHead className="text-right">Value</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.data.map((l) => (
                  <TableRow key={`${l.product_id}-${l.warehouse_id}`} className="erp-table-row">
                    <TableCell>{l.product_name}{l.unknown_age_qty > 0 && <Badge variant="outline" className="ml-2" title="Stock no receipt explains (opening balance) is counted as the oldest">{qty(l.unknown_age_qty)} of unknown age</Badge>}</TableCell>
                    <TableCell className="text-xs">{l.warehouse_name ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(l.quantity)}</TableCell>
                    {r.buckets.map((b) => <TableCell key={b.key} className="text-right tabular-nums">{l.buckets[b.key].quantity ? qty(l.buckets[b.key].quantity) : <span className="text-muted-foreground">·</span>}</TableCell>)}
                    <TableCell className="text-right tabular-nums">{l.average_age_days === null ? '—' : `${l.average_age_days} d`}</TableCell>
                    {canMoney && <TableCell className="text-right tabular-nums">{money.format(l.value ?? 0)}</TableCell>}
                  </TableRow>
                ))}
                {!r.data.length && <TableRow><TableCell colSpan={10} className="py-12 text-center text-sm text-muted-foreground">No stock here.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

// ── Slow movers ──────────────────────────────────────────────────────────────────────
function SlowTab({ filters, canMoney, onStatus }: { filters: ReportFilters; canMoney: boolean; onStatus: (s: string | undefined) => void }) {
  const q = useInventoryReport<SlowMoversReport>('slow-movers', filters);
  const r = q.data;
  return (
    <div className="space-y-4">
      <Loading q={q} />
      {r && (
        <>
          <div className="grid grid-cols-3 gap-3">
            {r.summary.map((s) => (
              <button key={s.status} type="button" onClick={() => onStatus(filters.status === s.status ? undefined : s.status)}
                className={`rounded-md border p-3 text-left transition-colors hover:bg-muted/50 ${filters.status === s.status ? 'ring-2 ring-primary' : ''}`}
                title={filters.status === s.status ? 'Show every product' : `Show only ${MOVEMENT_LABELS[s.status].toLowerCase()}`}>
                <div className="text-xs text-muted-foreground">{MOVEMENT_LABELS[s.status]}</div>
                <div className={`text-lg font-semibold tabular-nums ${s.status === 'dead' && s.products ? 'text-destructive' : s.status === 'slow' && s.products ? 'text-warning-foreground' : ''}`}>
                  {s.products} product{s.products === 1 ? '' : 's'}
                </div>
                {canMoney && <div className="text-xs text-muted-foreground">{money.format(s.value ?? 0)} tied up</div>}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Dead: nothing went out in {r.window_days} days. Slow: more than {r.slow_cover_days} days of cover at the pace of the last {r.window_days} days. Scrap and stocktake adjustments are not sales.</p>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead><TableHead className="text-right">On hand</TableHead><TableHead className="text-right">Out in {r.window_days} d</TableHead>
                  <TableHead>Last out</TableHead><TableHead className="text-right">Days of cover</TableHead><TableHead className="text-right">Turnover</TableHead><TableHead>Status</TableHead>
                  {canMoney && <TableHead className="text-right">Value</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.data.map((l) => (
                  <TableRow key={l.product_id} className="erp-table-row">
                    <TableCell>{l.product_name}{l.category_name ? <div className="text-xs text-muted-foreground">{l.category_name}</div> : null}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(l.quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(l.out_qty)}</TableCell>
                    <TableCell className="text-xs">{l.last_out ? `${l.last_out} (${l.days_since_out} d ago)` : 'Never'}</TableCell>
                    <TableCell className="text-right tabular-nums">{l.days_of_cover ?? '∞'}</TableCell>
                    <TableCell className="text-right tabular-nums">{l.turnover ?? '—'}</TableCell>
                    <TableCell><Badge variant={l.status === 'dead' ? 'destructive' : l.status === 'slow' ? 'secondary' : 'outline'}>{MOVEMENT_LABELS[l.status]}</Badge></TableCell>
                    {canMoney && <TableCell className="text-right tabular-nums">{money.format(l.value ?? 0)}</TableCell>}
                  </TableRow>
                ))}
                {!r.data.length && <TableRow><TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">Nothing here.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

// ── Expiring lots ────────────────────────────────────────────────────────────────────
function ExpiringTab({ filters, canMoney, onStatus }: { filters: ReportFilters; canMoney: boolean; onStatus: (s: string | undefined) => void }) {
  const q = useInventoryReport<ExpiringReport>('expiring', filters);
  const r = q.data;
  return (
    <div className="space-y-4">
      <Loading q={q} />
      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {r.summary.filter((s) => s.status !== 'later' || r.within > 30).map((s) => (
              <button key={s.status} type="button" onClick={() => onStatus(filters.status === s.status ? undefined : s.status)}
                className={`rounded-md border p-3 text-left transition-colors hover:bg-muted/50 ${filters.status === s.status ? 'ring-2 ring-primary' : ''}`}
                title={filters.status === s.status ? 'Show every lot' : `Show only ${EXPIRY_LABELS[s.status].toLowerCase()}`}>
                <div className="text-xs text-muted-foreground">{EXPIRY_LABELS[s.status]}</div>
                <div className={`text-lg font-semibold tabular-nums ${s.status === 'expired' && s.lots ? 'text-destructive' : ''}`}>{s.lots} lot{s.lots === 1 ? '' : 's'}</div>
                <div className="text-xs text-muted-foreground">{qty(s.quantity)} units{canMoney ? ` · ${money.format(s.value ?? 0)}` : ''}</div>
              </button>
            ))}
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Lot / serial</TableHead><TableHead>Product</TableHead><TableHead>Expiry</TableHead><TableHead className="text-right">Days left</TableHead>
                  <TableHead>Quality</TableHead><TableHead className="text-right">Quantity</TableHead><TableHead>Where</TableHead>
                  {canMoney && <TableHead className="text-right">Value</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.data.map((l) => (
                  <TableRow key={l.lot_id} className="erp-table-row">
                    <TableCell className="font-medium">{l.lot_name}</TableCell>
                    <TableCell>{l.product_name}</TableCell>
                    <TableCell className="text-xs">{l.expiry_date}</TableCell>
                    <TableCell className={`text-right tabular-nums ${l.days_left < 0 ? 'text-destructive' : l.days_left <= 7 ? 'text-warning-foreground' : ''}`}>{l.days_left}</TableCell>
                    <TableCell className="text-xs">{l.quality_state}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(l.quantity)}</TableCell>
                    <TableCell className="text-xs">{l.warehouses ? `${l.warehouses} · ` : ''}{l.locations}</TableCell>
                    {canMoney && <TableCell className="text-right tabular-nums">{money.format(l.value ?? 0)}</TableCell>}
                  </TableRow>
                ))}
                {!r.data.length && <TableRow><TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">No lot in stock expires within {r.within} days.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

// ── Stocktake variance ───────────────────────────────────────────────────────────────
function VarianceTab({ filters, canMoney }: { filters: ReportFilters; canMoney: boolean }) {
  const q = useInventoryReport<VarianceReport>('stocktake-variance', filters);
  const r = q.data;
  return (
    <div className="space-y-4">
      <Loading q={q} />
      {r && (
        <>
          <p className="text-xs text-muted-foreground">Stocktakes posted from {r.from} to {r.to}. A difference is what was counted against what was on hand when the count was posted.</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Stocktakes" value={r.totals.counts} />
            <Stat label="Lines counted" value={r.totals.lines} />
            <Stat label="Record accuracy" value={percent(r.totals.accuracy)} tone={r.totals.accuracy !== null && r.totals.accuracy < 95 ? 'warn' : undefined} />
            {canMoney && <Stat label="Gained" value={money.format(r.totals.gain_value ?? 0)} />}
            {canMoney && <Stat label="Lost" value={money.format(r.totals.loss_value ?? 0)} tone={(r.totals.loss_value ?? 0) > 0 ? 'bad' : undefined} />}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border">
              <div className="border-b px-3 py-2 text-sm font-medium">Products off</div>
              <Table>
                <TableBody>
                  {r.products.map((p) => (
                    <TableRow key={p.product_id} className="erp-table-row">
                      <TableCell>{p.product_name}{p.repeat && <Badge variant="destructive" className="ml-2">Off in {p.counts} counts</Badge>}
                        <div className="text-xs text-muted-foreground">Off {p.times_off}× · net {qty(p.net_quantity)} · last {p.last_off ?? '—'}</div></TableCell>
                      {canMoney && <TableCell className="text-right tabular-nums">{money.format(p.value_off ?? 0)}</TableCell>}
                    </TableRow>
                  ))}
                  {!r.products.length && <TableRow><TableCell className="py-6 text-center text-xs text-muted-foreground">Every count matched.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
            <div className="rounded-lg border">
              <div className="border-b px-3 py-2 text-sm font-medium">Who counted</div>
              <Table>
                <TableBody>
                  {r.counters.map((c) => (
                    <TableRow key={c.counted_by ?? 'unknown'} className="erp-table-row">
                      <TableCell>{c.name}<div className="text-xs text-muted-foreground">{c.lines} line{c.lines === 1 ? '' : 's'} · {c.off} off</div></TableCell>
                      <TableCell className="w-40 text-right tabular-nums">{percent(c.accuracy)}<Bar pct={c.accuracy ?? 0} tone={(c.accuracy ?? 0) < 95 ? 'bg-warning' : 'bg-emerald-500'} /></TableCell>
                    </TableRow>
                  ))}
                  {!r.counters.length && <TableRow><TableCell className="py-6 text-center text-xs text-muted-foreground">No posted counts in these dates.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Stocktake</TableHead><TableHead>Warehouse</TableHead><TableHead>Posted</TableHead><TableHead className="text-right">Lines</TableHead>
                  <TableHead className="text-right">Off</TableHead><TableHead className="text-right">Accuracy</TableHead><TableHead className="text-right">Net quantity</TableHead>
                  {canMoney && <TableHead className="text-right">Net value</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.counts.map((c) => (
                  <TableRow key={c.id} className="erp-table-row">
                    <TableCell className="font-medium">{c.name} <span className="text-xs text-muted-foreground">{c.count_type}{c.is_blind ? ' · blind' : ''}</span></TableCell>
                    <TableCell className="text-xs">{c.warehouse_name ?? '—'}</TableCell>
                    <TableCell className="text-xs">{c.posted_at ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.lines}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.with_variance}</TableCell>
                    <TableCell className="text-right tabular-nums">{percent(c.accuracy)}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(c.net_quantity)}</TableCell>
                    {canMoney && <TableCell className={`text-right tabular-nums ${(c.net_value ?? 0) < 0 ? 'text-destructive' : ''}`}>{money.format(c.net_value ?? 0)}</TableCell>}
                  </TableRow>
                ))}
                {!r.counts.length && <TableRow><TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">No stocktake was posted in these dates.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

/** Standard costing: what was paid against the standard, by product, vendor and month, and the revaluations. */
function CostVariancesTab({ filters }: { filters: ReportFilters }) {
  const q = useInventoryReport<CostVarianceReport>('cost-variances', filters);
  const r = q.data;
  const sm = (v: number) => signedMoney(v, (n) => money.format(n));
  const tone = (v: number) => (v > 0 ? 'text-destructive' : v < 0 ? 'text-success-foreground' : '');
  return (
    <div className="space-y-4">
      <Loading q={q} />
      {r && (
        <>
          <p className="text-xs text-muted-foreground">
            Products valued at standard cost, {r.from} to {r.to}. They enter stock at their standard; paying more is unfavourable (+), paying less is favourable (−).
            Changing a product's cost price revalues the stock on hand.
          </p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Stat label="Purchase price variance" value={sm(r.totals.purchase_price_variance)} tone={r.totals.purchase_price_variance > 0 ? 'bad' : undefined} />
            <Stat label="Paid above standard" value={money.format(r.totals.unfavourable)} tone={r.totals.unfavourable > 0 ? 'warn' : undefined} />
            <Stat label="Paid below standard" value={money.format(r.totals.favourable)} />
            <Stat label="Receipts with a variance" value={r.totals.receipts} />
            <Stat label="Revaluations" value={sm(r.totals.revaluation)} />
          </div>
          <div className="rounded-lg border">
            <div className="border-b px-3 py-2 text-sm font-medium">By product</div>
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead><TableHead className="text-right">Received</TableHead><TableHead className="text-right">Standard</TableHead>
                  <TableHead className="text-right">Average paid</TableHead><TableHead className="text-right">Gap</TableHead><TableHead className="text-right">Variance</TableHead>
                  <TableHead>Suggestion</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.products.map((p) => (
                  <TableRow key={p.product_id} className="erp-table-row">
                    <TableCell>{p.product_name}<div className="text-xs text-muted-foreground">{p.sku ?? ''}{p.sku ? ' · ' : ''}{p.receipts} receipt{p.receipts === 1 ? '' : 's'}</div></TableCell>
                    <TableCell className="text-right tabular-nums">{qty(p.quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money.format(p.standard_cost)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money.format(p.average_paid)}</TableCell>
                    <TableCell className={`text-right tabular-nums ${tone(p.gap_percent ?? 0)}`}>{p.gap_percent === null ? '—' : `${p.gap_percent > 0 ? '+' : ''}${p.gap_percent}%`}</TableCell>
                    <TableCell className={`text-right tabular-nums ${tone(p.variance)}`}>{sm(p.variance)}</TableCell>
                    <TableCell className="text-xs">
                      {p.suggested_standard !== null
                        ? <Badge variant="outline" className="border-warning text-warning-foreground">Set standard to {money.format(p.suggested_standard)}</Badge>
                        : <span className="text-muted-foreground">Standard is close</span>}
                    </TableCell>
                  </TableRow>
                ))}
                {!r.products.length && <TableRow><TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">No standard-cost product was received at another price in these dates.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border">
              <div className="border-b px-3 py-2 text-sm font-medium">By vendor</div>
              <Table>
                <TableBody>
                  {r.vendors.map((v) => (
                    <TableRow key={v.partner_name} className="erp-table-row">
                      <TableCell>{v.partner_name}<div className="text-xs text-muted-foreground">{v.receipts} receipt{v.receipts === 1 ? '' : 's'} · {qty(v.quantity)} units</div></TableCell>
                      <TableCell className={`text-right tabular-nums ${tone(v.variance)}`}>{sm(v.variance)}</TableCell>
                    </TableRow>
                  ))}
                  {!r.vendors.length && <TableRow><TableCell className="py-6 text-center text-xs text-muted-foreground">No vendor variance.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
            <div className="rounded-lg border">
              <div className="border-b px-3 py-2 text-sm font-medium">By month</div>
              <Table>
                <TableHeader className="erp-table-header"><TableRow><TableHead>Month</TableHead><TableHead className="text-right">Purchase price</TableHead><TableHead className="text-right">Revaluation</TableHead></TableRow></TableHeader>
                <TableBody>
                  {r.months.map((m) => (
                    <TableRow key={m.month} className="erp-table-row">
                      <TableCell>{m.month}</TableCell>
                      <TableCell className={`text-right tabular-nums ${tone(m.purchase_price)}`}>{sm(m.purchase_price)}</TableCell>
                      <TableCell className="text-right tabular-nums">{sm(m.revaluation)}</TableCell>
                    </TableRow>
                  ))}
                  {!r.months.length && <TableRow><TableCell colSpan={3} className="py-6 text-center text-xs text-muted-foreground">Nothing in these dates.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </div>
          </div>
          <div className="rounded-lg border">
            <div className="border-b px-3 py-2 text-sm font-medium">Revaluations</div>
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Date</TableHead><TableHead>Product</TableHead><TableHead>Warehouse</TableHead><TableHead className="text-right">On hand</TableHead>
                  <TableHead className="text-right">Old standard</TableHead><TableHead className="text-right">New standard</TableHead><TableHead className="text-right">Stock value change</TableHead><TableHead>By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.revaluations.map((x) => (
                  <TableRow key={x.id} className="erp-table-row">
                    <TableCell className="text-xs">{x.date ?? '—'}</TableCell>
                    <TableCell>{x.product_name}</TableCell>
                    <TableCell className="text-xs">{x.warehouse_name ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(x.quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money.format(x.old_cost)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money.format(x.new_cost)}</TableCell>
                    <TableCell className="text-right tabular-nums">{sm(x.amount)}</TableCell>
                    <TableCell className="text-xs">{x.by ?? ''}</TableCell>
                  </TableRow>
                ))}
                {!r.revaluations.length && <TableRow><TableCell colSpan={8} className="py-6 text-center text-xs text-muted-foreground">No standard was changed while stock was on hand.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </div>
  );
}
