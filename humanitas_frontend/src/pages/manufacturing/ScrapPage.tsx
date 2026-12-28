import { useEffect, useRef, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { EntityPicker } from '@/components/platform/EntityPicker';
import {
  useInfiniteScrapOrders,
  useCreateScrapOrder,
  useConfirmScrapOrder,
  type ScrapState,
  type ScrapOrderInput,
} from '@/hooks/useManufacturing';

const ALL = '__all__';
const qty = (v: string | number | undefined) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

const STATE_BADGE: Record<ScrapState, { label: string; variant: 'secondary' | 'success-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  done: { label: 'Done', variant: 'success-surface' },
};

export default function ScrapPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<ScrapOrderInput>({});
  const createMut = useCreateScrapOrder();
  const confirmMut = useConfirmScrapOrder();

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    state: stateFilter !== ALL ? (stateFilter as ScrapState) : undefined,
  };
  const scrap = useInfiniteScrapOrders(filters);

  useShortcuts([
    { keys: '/', description: 'Search scrap orders', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_scrap_orders')
      ? [{ keys: 'n', description: 'New scrap order', group: 'Manufacturing', run: () => setCreating(true) }]
      : []),
  ]);

  const handleCreate = async () => {
    if (!form.product_id || !form.quantity) return;
    try {
      await createMut.mutateAsync(form);
      toast.success('Scrap order created');
      setCreating(false);
      setForm({});
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const handleConfirm = async (id: string) => {
    try {
      await confirmMut.mutateAsync(id);
      toast.success('Scrap order confirmed');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Scrap Orders"
        description="Record scrapped materials from production."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Scrap' }]}
        actions={
          hasPermission('create_scrap_orders') ? (
            <Button onClick={() => setCreating(true)} title={shortcutHint('New scrap order', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New scrap
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search scrap orders" aria-label="Search scrap orders"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={stateFilter} onValueChange={setStateFilter}>
          <SelectTrigger className="w-36" aria-label="State"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All states</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="done">Done</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Product</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead>MO</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>State</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {scrap.rows.map((r) => {
              const badge = STATE_BADGE[r.state];
              return (
                <TableRow key={r.id} className="erp-table-row">
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.created_at.slice(0, 10)}</TableCell>
                  <TableCell>
                    <div>{r.product_name}</div>
                    {r.product_sku && <div className="text-xs text-muted-foreground">{r.product_sku}</div>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{qty(r.quantity)}</TableCell>
                  <TableCell>{r.uom_name ?? ''}</TableCell>
                  <TableCell>{r.mo_name ?? '—'}</TableCell>
                  <TableCell className="max-w-[200px] truncate">{r.reason ?? '—'}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell className="text-right">
                    {r.state === 'draft' && hasPermission('confirm_scrap_orders') && (
                      <Button size="sm" variant="ghost" onClick={() => handleConfirm(r.id)}>Confirm</Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!scrap.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {scrap.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <Trash2 className="h-8 w-8 opacity-40" />
                      No scrap orders found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={scrap.hasNextPage} isFetchingNextPage={scrap.isFetchingNextPage}
        fetchNextPage={scrap.fetchNextPage} loaded={scrap.rows.length} total={scrap.total} noun="scrap orders" />

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New scrap order</DialogTitle>
            <DialogDescription>Record scrapped material. Confirming it takes the quantity out of the warehouse's stock.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="scrap-product">Product</Label>
              <EntityPicker id="scrap-product" type="product" value={form.product_id ?? null} placeholder="Choose the product…"
                onChange={(id) => setForm((f) => ({ ...f, product_id: id ?? undefined }))} />
            </div>
            <div>
              <Label htmlFor="scrap-qty">Quantity</Label>
              <Input id="scrap-qty" type="number" min={0} step="any" placeholder="0"
                value={form.quantity ?? ''} onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))} />
            </div>
            <div>
              <Label htmlFor="scrap-mo">Manufacturing Order (optional)</Label>
              <EntityPicker id="scrap-mo" type="manufacturing_order" value={form.mo_id ?? null} placeholder="None"
                onChange={(id) => setForm((f) => ({ ...f, mo_id: id ?? undefined }))} />
            </div>
            <div>
              <Label htmlFor="scrap-reason">Reason</Label>
              <Textarea id="scrap-reason" placeholder="Why is this being scrapped?" value={form.reason ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value || undefined }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMut.isPending || !form.product_id || !form.quantity}>
              {createMut.isPending ? 'Creating...' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
