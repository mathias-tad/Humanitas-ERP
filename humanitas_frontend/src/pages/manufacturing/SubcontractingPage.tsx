import { useEffect, useRef, useState } from 'react';
import { Plus, Search, Truck } from 'lucide-react';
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
import { DateInput } from '@/components/ui/date-input';
import {
  useSubcontractingOrders,
  useCreateSubcontractingOrder,
  useSendSubcontractingOrder,
  useReceiveSubcontractingOrder,
  useCancelSubcontractingOrder,
  type SubcontractingOrder,
  type SubcontractingOrderInput,
} from '@/hooks/useManufacturing';

const ALL = '__all__';
const qty = (v: string | number | undefined) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

type SubState = SubcontractingOrder['state'];
const STATE_BADGE: Record<SubState, { label: string; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  sent: { label: 'Sent', variant: 'info-surface' },
  received: { label: 'Received', variant: 'warning-surface' },
  done: { label: 'Done', variant: 'success-surface' },
  cancelled: { label: 'Cancelled', variant: 'destructive-surface' },
};

const EMPTY_INPUT: Partial<SubcontractingOrderInput> = {};

export default function SubcontractingPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [receiving, setReceiving] = useState<SubcontractingOrder | null>(null);
  const [form, setForm] = useState<Partial<SubcontractingOrderInput>>(EMPTY_INPUT);
  const [recvQty, setRecvQty] = useState<number>(0);
  const [recvNotes, setRecvNotes] = useState('');
  const createMut = useCreateSubcontractingOrder();
  const sendMut = useSendSubcontractingOrder();
  const receiveMut = useReceiveSubcontractingOrder();
  const cancelMut = useCancelSubcontractingOrder();

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    state: stateFilter !== ALL ? stateFilter : undefined,
  };
  const list = useSubcontractingOrders(filters);

  useShortcuts([
    { keys: '/', description: 'Search subcontracting orders', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_subcontracting_orders')
      ? [{ keys: 'n', description: 'New subcontracting order', group: 'Manufacturing', run: () => setCreating(true) }]
      : []),
  ]);

  const handleCreate = async () => {
    if (!form.bom_id || !form.product_id || !form.vendor_id || !form.quantity) return;
    try {
      await createMut.mutateAsync(form as SubcontractingOrderInput);
      toast.success('Subcontracting order created');
      setCreating(false);
      setForm(EMPTY_INPUT);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const handleSend = async (id: string) => {
    try {
      await sendMut.mutateAsync(id);
      toast.success('Order sent to vendor');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const handleReceive = async () => {
    if (!receiving || !recvQty) return;
    try {
      await receiveMut.mutateAsync({ id: receiving.id, quantity: recvQty, notes: recvNotes || undefined });
      toast.success('Receipt recorded');
      setReceiving(null);
      setRecvQty(0);
      setRecvNotes('');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const handleCancel = async (id: string) => {
    try {
      await cancelMut.mutateAsync(id);
      toast.success('Order cancelled');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Subcontracting"
        description="Manage outsourced manufacturing operations."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Subcontracting' }]}
        actions={
          hasPermission('create_subcontracting_orders') ? (
            <Button onClick={() => setCreating(true)} title={shortcutHint('New subcontracting order', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New order
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search subcontracting orders" aria-label="Search subcontracting orders"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={stateFilter} onValueChange={setStateFilter}>
          <SelectTrigger className="w-36" aria-label="State"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All states</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="sent">Sent</SelectItem>
            <SelectItem value="received">Received</SelectItem>
            <SelectItem value="done">Done</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="text-right">Received</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Planned</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((r) => {
              const badge = STATE_BADGE[r.state];
              return (
                <TableRow key={r.id} className="erp-table-row cursor-pointer">
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell>
                    <div>{r.product_name}</div>
                    {r.product_sku && <div className="text-xs text-muted-foreground">{r.product_sku}</div>}
                  </TableCell>
                  <TableCell>{r.vendor_name}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(r.quantity)}</TableCell>
                  <TableCell className="text-right tabular-nums">{qty(r.quantity_received)}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {r.date_planned?.slice(0, 10) ?? '—'}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {r.state === 'draft' && hasPermission('edit_subcontracting_orders') && (
                        <Button size="sm" variant="ghost" onClick={() => handleSend(r.id)} aria-label="Send to vendor">Send</Button>
                      )}
                      {(r.state === 'sent' || r.state === 'received') && hasPermission('edit_subcontracting_orders') && (
                        <Button size="sm" variant="ghost" onClick={() => { setReceiving(r); setRecvQty(0); setRecvNotes(''); }}
                          aria-label="Receive goods">Receive</Button>
                      )}
                      {(r.state === 'draft' || r.state === 'sent') && hasPermission('delete_subcontracting_orders') && (
                        <Button size="sm" variant="ghost" className="text-destructive" onClick={() => handleCancel(r.id)}
                          aria-label="Cancel order">Cancel</Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {!list.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {list.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <Truck className="h-8 w-8 opacity-40" />
                      No subcontracting orders found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="orders" />

      {/* Create dialog */}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New subcontracting order</DialogTitle>
            <DialogDescription>Send materials to a vendor for outsourced manufacturing.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="sub-product">Product</Label>
              <EntityPicker id="sub-product" type="product" value={form.product_id ?? null} placeholder="Choose the product…"
                onChange={(id) => setForm((f) => ({ ...f, product_id: id ?? undefined }))} />
            </div>
            <div>
              <Label htmlFor="sub-vendor">Vendor</Label>
              <EntityPicker id="sub-vendor" type="contact" value={form.vendor_id ?? null} placeholder="Choose the vendor…"
                onChange={(id) => setForm((f) => ({ ...f, vendor_id: id ?? undefined }))} />
            </div>
            <div>
              <Label htmlFor="sub-bom">Bill of Materials ID</Label>
              <Input id="sub-bom" placeholder="BoM UUID" value={form.bom_id ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, bom_id: e.target.value || undefined }))} />
            </div>
            <div>
              <Label htmlFor="sub-qty">Quantity</Label>
              <Input id="sub-qty" type="number" min={0} step="any" placeholder="0"
                value={form.quantity ?? ''} onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))} />
            </div>
            <div>
              <Label htmlFor="sub-cost">Unit cost</Label>
              <Input id="sub-cost" type="number" min={0} step="any" placeholder="0.00"
                value={form.unit_cost ?? ''} onChange={(e) => setForm((f) => ({ ...f, unit_cost: Number(e.target.value) }))} />
            </div>
            <div>
              <Label htmlFor="sub-planned">Planned date</Label>
              <DateInput id="sub-planned" value={form.date_planned ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, date_planned: e.target.value || undefined }))} />
            </div>
            <div>
              <Label htmlFor="sub-notes">Notes</Label>
              <Textarea id="sub-notes" placeholder="Optional notes" value={form.notes ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value || undefined }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMut.isPending || !form.product_id || !form.vendor_id || !form.bom_id || !form.quantity}>
              {createMut.isPending ? 'Creating...' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Receive dialog */}
      <Dialog open={!!receiving} onOpenChange={(open) => { if (!open) setReceiving(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Receive goods</DialogTitle>
            <DialogDescription>
              {receiving ? `Record receipt for ${receiving.name} — ${qty(receiving.quantity_received)} of ${qty(receiving.quantity)} already received.` : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="recv-qty">Quantity received</Label>
              <Input id="recv-qty" type="number" min={0} step="any" placeholder="0"
                value={recvQty || ''} onChange={(e) => setRecvQty(Number(e.target.value))} />
            </div>
            <div>
              <Label htmlFor="recv-notes">Notes</Label>
              <Textarea id="recv-notes" placeholder="Optional notes" value={recvNotes}
                onChange={(e) => setRecvNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiving(null)}>Cancel</Button>
            <Button onClick={handleReceive} disabled={receiveMut.isPending || !recvQty}>
              {receiveMut.isPending ? 'Recording...' : 'Record receipt'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
