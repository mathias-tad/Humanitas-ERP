import { useEffect, useRef, useState } from 'react';
import { Plus, RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { EntityPicker } from '@/components/platform/EntityPicker';
import {
  useInfiniteUnbuildOrders,
  useCreateUnbuildOrder,
  useConfirmUnbuildOrder,
  useBomsByProduct,
  type UnbuildState,
  type UnbuildOrderInput,
} from '@/hooks/useManufacturing';

const ALL = '__all__';
const qty = (v: string | number | undefined) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

const STATE_BADGE: Record<UnbuildState, { label: string; variant: 'secondary' | 'success-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  done: { label: 'Done', variant: 'success-surface' },
};

export default function UnbuildPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<UnbuildOrderInput>({});
  const createMut = useCreateUnbuildOrder();
  const confirmMut = useConfirmUnbuildOrder();
  const productBoms = useBomsByProduct(form.product_id);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    state: stateFilter !== ALL ? (stateFilter as UnbuildState) : undefined,
  };
  const unbuild = useInfiniteUnbuildOrders(filters);

  useShortcuts([
    { keys: '/', description: 'Search unbuild orders', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_unbuild_orders')
      ? [{ keys: 'n', description: 'New unbuild order', group: 'Manufacturing', run: () => setCreating(true) }]
      : []),
  ]);

  const handleCreate = async () => {
    if (!form.product_id || !form.bom_id || !form.quantity) return;
    try {
      await createMut.mutateAsync(form);
      toast.success('Unbuild order created');
      setCreating(false);
      setForm({});
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const handleConfirm = async (id: string) => {
    try {
      await confirmMut.mutateAsync(id);
      toast.success('Unbuild order confirmed');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Unbuild Orders"
        description="Disassemble finished products back into their components."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Unbuild' }]}
        actions={
          hasPermission('create_unbuild_orders') ? (
            <Button onClick={() => setCreating(true)} title={shortcutHint('New unbuild order', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New unbuild
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search unbuild orders" aria-label="Search unbuild orders"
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
              <TableHead>BoM</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead>MO</TableHead>
              <TableHead>State</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {unbuild.rows.map((r) => {
              const badge = STATE_BADGE[r.state];
              return (
                <TableRow key={r.id} className="erp-table-row">
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.created_at.slice(0, 10)}</TableCell>
                  <TableCell>
                    <div>{r.product_name}</div>
                    {r.product_sku && <div className="text-xs text-muted-foreground">{r.product_sku}</div>}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{r.bom_reference || (r.bom_id ? 'BoM' : '—')}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(r.quantity)}</TableCell>
                  <TableCell>{r.uom_name ?? ''}</TableCell>
                  <TableCell>{r.mo_name ?? '—'}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell className="text-right">
                    {r.state === 'draft' && hasPermission('confirm_unbuild_orders') && (
                      <Button size="sm" variant="ghost" onClick={() => handleConfirm(r.id)}>Confirm</Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!unbuild.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {unbuild.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <RotateCcw className="h-8 w-8 opacity-40" />
                      No unbuild orders found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={unbuild.hasNextPage} isFetchingNextPage={unbuild.isFetchingNextPage}
        fetchNextPage={unbuild.fetchNextPage} loaded={unbuild.rows.length} total={unbuild.total} noun="unbuild orders" />

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New unbuild order</DialogTitle>
            <DialogDescription>Confirming it takes the finished product out of stock and puts its components back.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="unbuild-product">Product</Label>
              <EntityPicker id="unbuild-product" type="product" value={form.product_id ?? null} placeholder="Choose the finished product…"
                onChange={(id) => setForm((f) => ({ ...f, product_id: id ?? undefined, bom_id: undefined }))} />
            </div>
            <div>
              <Label htmlFor="unbuild-bom">Bill of materials</Label>
              <Select value={form.bom_id ?? ''} onValueChange={(v) => setForm((f) => ({ ...f, bom_id: v }))} disabled={!form.product_id}>
                <SelectTrigger id="unbuild-bom"><SelectValue placeholder={form.product_id ? (productBoms.data?.data.length ? 'Choose the BoM…' : 'This product has no BoM') : 'Choose the product first'} /></SelectTrigger>
                <SelectContent>
                  {(productBoms.data?.data ?? []).map((b) => (
                    <SelectItem key={b.id} value={b.id}>{b.reference || `Version ${b.version}`}{b.is_current ? ' (current)' : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="unbuild-qty">Quantity</Label>
              <Input id="unbuild-qty" type="number" min={0} step="any" placeholder="0"
                value={form.quantity ?? ''} onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))} />
            </div>
            <div>
              <Label htmlFor="unbuild-mo">Manufacturing Order (optional)</Label>
              <EntityPicker id="unbuild-mo" type="manufacturing_order" value={form.mo_id ?? null} placeholder="None"
                onChange={(id) => setForm((f) => ({ ...f, mo_id: id ?? undefined }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMut.isPending || !form.product_id || !form.bom_id || !form.quantity}>
              {createMut.isPending ? 'Creating...' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
