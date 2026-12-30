import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Download, Loader2, PieChart } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import '@/components/products/registerProductEntities';
import { useBarcodeAuditLog, useProductCategories } from '@/hooks/useProducts';
import { ISSUE_HELP, downloadGapsCsv, downloadLowStockCsv, useLowStockReport, useProductReport, type CatalogIssue } from '@/hooks/useProductExtras';

const ALL = '__all__';
const TYPE_LABEL: Record<string, string> = { storable: 'Stock items', consumable: 'Consumables', service: 'Services', digital: 'Digital' };
const BAND_COLOR: Record<string, string> = { negative: 'bg-destructive-surface', low: 'bg-warning-surface', fair: 'bg-warning', good: 'bg-success', high: 'bg-info' };

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-lg border p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

/** Products -> Product Reports: catalog make-up, completeness, margins and gaps (featureslist §1). */
export default function ProductReportsPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const drawer = useRecordDrawer();
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const categories = useProductCategories();
  const q = useProductReport(categoryId);
  const r = q.data;

  const openGap = (issue: CatalogIssue) => navigate(`/products?issue=${issue}${categoryId ? `&category_id=${categoryId}` : ''}`);
  const maxCategory = Math.max(1, ...(r?.by_category ?? []).map((c) => c.count));
  const bandTotal = (r?.margins.bands ?? []).reduce((t, b) => t + b.count, 0);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Product Reports"
        description="What your catalog holds, its margins and what is missing. Stock and sales figures come with Inventory and Sales."
        actions={
          <div className="flex gap-2">
            <Select value={categoryId ?? ALL} onValueChange={(v) => setCategoryId(v === ALL ? undefined : v)}>
              <SelectTrigger className="w-56" aria-label="Category"><SelectValue placeholder="All categories" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All categories</SelectItem>
                {(categories.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.full_path}</SelectItem>)}
              </SelectContent>
            </Select>
            {hasPermission('export_product_reports') && (
              <Button variant="outline" onClick={() => downloadGapsCsv({ category_id: categoryId }).catch((e) => toast.error(errorMessage(e)))}>
                <Download className="mr-2 h-4 w-4" /> Export gaps
              </Button>
            )}
          </div>
        }
      />

      {q.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}
      {q.isError && <p className="text-sm text-destructive">{errorMessage(q.error)}</p>}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
            <Stat label="Products" value={r.totals.products} hint={`${r.totals.variants} variants`} />
            <Stat label="Sold items" value={r.totals.sellable} hint="Products and variants" />
            <Stat label="Kits / combos" value={`${r.totals.kits} / ${r.totals.combos}`} />
            <Stat label="Archived" value={r.totals.archived} />
            <Stat label="Added in 30 days" value={r.totals.added_30d} hint={`${r.totals.changed_30d} changed`} />
            <Stat label="Complete" value={`${r.completeness}%`} hint="Sold items with no gap" />
            {r.low_stock_count !== null && <Stat label="Low stock" value={r.low_stock_count} hint="Below reorder point" />}
          </div>

          <section aria-label="Catalog gaps" className="space-y-3">
            <h2 className="text-base font-semibold">Gaps to fix</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {r.issues.map((i) => (
                <button key={i.key} type="button" onClick={() => openGap(i.key)} disabled={!i.count}
                  className={`rounded-lg border p-4 text-left transition-colors ${i.count ? 'hover:border-primary hover:bg-primary/5' : 'opacity-60'}`}>
                  <div className="flex items-baseline justify-between">
                    <span className="text-sm font-medium">{i.label}</span>
                    <span className={`text-xl font-semibold tabular-nums ${i.count ? 'text-warning-foreground' : 'text-success-foreground'}`}>{i.count}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{ISSUE_HELP[i.key]}</p>
                </button>
              ))}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section aria-label="Margins" className="space-y-3 rounded-lg border p-4">
              <h2 className="text-base font-semibold">Margins</h2>
              <p className="text-sm text-muted-foreground">
                {r.margins.priced_and_costed
                  ? `Average ${r.margins.avg_margin ?? '—'}%, median ${r.margins.median_margin ?? '—'}%, over ${r.margins.priced_and_costed} items with a price and a cost.`
                  : 'Add costs to your products to see margins.'}
              </p>
              {bandTotal > 0 && (
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label="Margin bands">
                  {r.margins.bands.filter((b) => b.count).map((b) => (
                    <div key={b.key} className={BAND_COLOR[b.key]} style={{ width: `${(b.count / bandTotal) * 100}%` }} title={`${b.label}: ${b.count}`} />
                  ))}
                </div>
              )}
              <ul className="grid grid-cols-2 gap-1 text-xs sm:grid-cols-5">
                {r.margins.bands.map((b) => (
                  <li key={b.key} className="flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${BAND_COLOR[b.key]}`} /> {b.label}: {b.count}</li>
                ))}
              </ul>
              {r.margins.lowest.length > 0 && (
                <Table>
                  <TableHeader className="erp-table-header"><TableRow><TableHead>Lowest margins</TableHead><TableHead className="text-right">Price</TableHead><TableHead className="text-right">Cost</TableHead><TableHead className="text-right">Margin</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {r.margins.lowest.map((p) => (
                      <TableRow key={p.id} className="erp-table-row cursor-pointer" onClick={() => drawer.open({ type: 'product', mode: 'edit', id: p.id, title: 'Product' })}>
                        <TableCell className="font-medium">{p.name}</TableCell>
                        <TableCell className="text-right tabular-nums">{Number(p.sales_price).toFixed(2)}</TableCell>
                        <TableCell className="text-right tabular-nums">{Number(p.cost_price).toFixed(2)}</TableCell>
                        <TableCell className={`text-right tabular-nums ${Number(p.margin) < 0 ? 'text-destructive' : ''}`}>{Number(p.margin).toFixed(1)}%</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>

            <section aria-label="By category" className="space-y-3 rounded-lg border p-4">
              <h2 className="text-base font-semibold">By category</h2>
              <ul className="space-y-2">
                {r.by_category.map((c) => (
                  <li key={c.id ?? 'none'} className="text-sm">
                    <div className="flex justify-between"><span>{c.name}</span><span className="tabular-nums text-muted-foreground">{c.count}{c.avg_price ? ` · avg ${Number(c.avg_price).toFixed(2)}` : ''}</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${(c.count / maxCategory) * 100}%` }} /></div>
                  </li>
                ))}
                {!r.by_category.length && <li className="flex items-center gap-2 text-sm text-muted-foreground"><PieChart className="h-4 w-4" /> No products yet.</li>}
              </ul>
              <div className="flex flex-wrap gap-3 border-t pt-3 text-xs text-muted-foreground">
                {r.by_type.map((t) => <span key={t.key}>{TYPE_LABEL[t.key] ?? t.key}: {t.count}</span>)}
              </div>
            </section>
          </div>

          <section aria-label="Prices and media" className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            <Stat label="Price lists" value={r.pricing.price_lists} />
            <Stat label="Price rules" value={r.pricing.price_rules} />
            <Stat label="Customers on lists" value={r.pricing.customers_on_lists} />
            <Stat label="Pictures" value={r.pricing.pictures} />
            <Stat label="Attachments" value={r.pricing.attachments} />
            <Stat label="Packagings" value={r.pricing.packagings} />
          </section>
        </>
      )}

      {hasPermission('view_product_reports') && <LowStockSection />}
      {hasPermission('view_product_reports') && <BarcodeAuditSection />}
    </div>
  );
}

function LowStockSection() {
  const { hasPermission } = useAuth();
  const drawer = useRecordDrawer();
  const [page, setPage] = useState(1);
  const lowStock = useLowStockReport({ page, limit: 25 });
  const result = lowStock.data;

  if (result === null) return null;
  if (!result?.data?.length && !lowStock.isLoading) return null;

  return (
    <section aria-label="Low-stock products" className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base font-semibold"><AlertTriangle className="h-4 w-4 text-warning-foreground" /> Low-stock products</h2>
        {hasPermission('export_product_reports') && result && result.data.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => downloadLowStockCsv().catch((e) => toast.error(errorMessage(e)))}>
            <Download className="mr-2 h-3 w-3" /> CSV
          </Button>
        )}
      </div>
      {lowStock.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}
      {result && result.data.length > 0 && (
        <>
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>Warehouse</TableHead>
                <TableHead className="text-right">On hand</TableHead>
                <TableHead className="text-right">Reserved</TableHead>
                <TableHead className="text-right">Reorder at</TableHead>
                <TableHead className="text-right">Deficit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.data.map((r, i) => (
                <TableRow key={`${r.product_id}-${r.warehouse_id}-${i}`} className="erp-table-row cursor-pointer"
                  onClick={() => drawer.open({ type: 'product', mode: 'edit', id: r.product_id, title: 'Product' })}>
                  <TableCell className="font-medium">{r.product_name}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">{r.sku ?? '—'}</TableCell>
                  <TableCell>{r.warehouse_name}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(r.on_hand).toFixed(0)}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(r.reserved).toFixed(0)}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(r.reorder_point).toFixed(0)}</TableCell>
                  <TableCell className="text-right tabular-nums text-warning-foreground font-semibold">{Number(r.deficit).toFixed(0)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {result.meta.total > 25 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Showing {result.data.length} of {result.meta.total}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={page * 25 >= result.meta.total} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function BarcodeAuditSection() {
  const [page, setPage] = useState(1);
  const audit = useBarcodeAuditLog({ page, limit: 25 });
  const drawer = useRecordDrawer();

  if (!audit.data?.data?.length && !audit.isLoading) return null;

  return (
    <section aria-label="Barcode audit log" className="space-y-3">
      <h2 className="text-base font-semibold">Barcode & QR generation log</h2>
      {audit.isLoading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}
      {audit.data && (
        <>
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead>Barcode</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Generated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {audit.data.data.map((e) => (
                <TableRow key={e.id} className="erp-table-row cursor-pointer" onClick={() => drawer.open({ type: 'product', mode: 'edit', id: e.product_id, title: 'Product' })}>
                  <TableCell className="font-medium">{e.product_name}</TableCell>
                  <TableCell className="font-mono text-xs">{e.barcode.length > 40 ? `${e.barcode.slice(0, 40)}…` : e.barcode}</TableCell>
                  <TableCell>{e.barcode_type.toUpperCase()}</TableCell>
                  <TableCell>{e.generation_type === 'qr_signed' ? 'Signed QR' : e.generation_type === 'auto' ? 'Auto' : 'Manual'}</TableCell>
                  <TableCell className="text-muted-foreground">{new Date(e.generated_at).toLocaleDateString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {audit.data.meta.total > 25 && (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Showing {audit.data.data.length} of {audit.data.meta.total}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={page * 25 >= audit.data.meta.total} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
