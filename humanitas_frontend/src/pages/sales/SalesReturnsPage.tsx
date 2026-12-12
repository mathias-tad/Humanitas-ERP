import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Plus, RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { CustomerField } from '@/components/invoicing/CustomerField';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  downloadSalesReturnsCsv,
  RETURN_REASON_LABELS,
  RETURN_REASONS,
  RETURN_STATE_LABELS,
  RETURN_STATES,
  useSalesReturnMutations,
  useSalesReturns,
  type ReturnReason,
} from '@/hooks/useSalesReturns';

const STATE_TONES: Record<string, string> = {
  draft: 'bg-slate-100 text-slate-700',
  approved: 'bg-sky-100 text-sky-800',
  received: 'bg-amber-100 text-amber-800',
  inspected: 'bg-violet-100 text-violet-800',
  done: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-rose-100 text-rose-700',
};

export default function SalesReturnsPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('create_returns');
  const canExport = hasPermission('export_returns');

  const [state, setState] = useState('');
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const saleOrderId = params.get('sale_order_id') ?? undefined;
  const invoiceId = params.get('invoice_id') ?? undefined;

  const { data, isLoading } = useSalesReturns({ state, reason, search, sale_order_id: saleOrderId, invoice_id: invoiceId });
  const { create } = useSalesReturnMutations();

  const [openNew, setOpenNew] = useState(false);
  const [customerId, setCustomerId] = useState<string | null>(params.get('customer_id'));
  const [customerName, setCustomerName] = useState<string | null>(null);
  const [newReason, setNewReason] = useState<ReturnReason>('damaged');
  const [reasonNote, setReasonNote] = useState('');
  const [productId, setProductId] = useState<string | null>(null);
  const [qty, setQty] = useState('1');

  const handleCreate = async () => {
    if (!customerId || !productId) return toast.error('Select a customer and product');
    try {
      const created = await create.mutateAsync({
        customer_id: customerId,
        sale_order_id: saleOrderId ?? null,
        invoice_id: invoiceId ?? null,
        reason: newReason,
        reason_note: reasonNote,
        lines: [{ product_id: productId, quantity: Number(qty) || 1 }],
      });
      setOpenNew(false);
      toast.success(`Created ${created.name}`);
      navigate(`/sales/returns/${created.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const rows = data?.data ?? [];

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <RotateCcw className="h-5 w-5 text-primary" /> Customer Returns (RMA)
          </h1>
          <p className="text-sm text-muted-foreground">Return authorizations, warehouse inspection, restock/scrap routing, and refunds.</p>
        </div>
        <div className="flex items-center gap-2">
          {canExport && (
            <Button size="sm" variant="outline" onClick={() => downloadSalesReturnsCsv({ state, reason, search }).catch((e) => toast.error(errorMessage(e)))}>
              <Download className="mr-1.5 h-4 w-4" /> Export CSV
            </Button>
          )}
          {canCreate && (
            <Button size="sm" onClick={() => setOpenNew(true)}>
              <Plus className="mr-1.5 h-4 w-4" /> New Return
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="pt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Search RMA, customer, order…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={state || '__all__'} onValueChange={(v) => setState(v === '__all__' ? '' : v)}>
            <SelectTrigger aria-label="Filter by state"><SelectValue placeholder="All states" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All states</SelectItem>
              {RETURN_STATES.map((s) => <SelectItem key={s} value={s}>{RETURN_STATE_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={reason || '__all__'} onValueChange={(v) => setReason(v === '__all__' ? '' : v)}>
            <SelectTrigger aria-label="Filter by reason"><SelectValue placeholder="All reasons" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All reasons</SelectItem>
              {RETURN_REASONS.map((r) => <SelectItem key={r} value={r}>{RETURN_REASON_LABELS[r]}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4 overflow-x-auto">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading returns…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No customer returns found.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-2 pr-3">RMA</th>
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 pr-3">Origin</th>
                  <th className="py-2 pr-3">Reason</th>
                  <th className="py-2 pr-3 text-right">Qty</th>
                  <th className="py-2 pr-3">Resolution</th>
                  <th className="py-2">State</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    className="border-b last:border-0 hover:bg-muted/40 cursor-pointer"
                    onClick={() => navigate(`/sales/returns/${r.id}`)}
                  >
                    <td className="py-2 pr-3 font-medium text-primary">{r.name}</td>
                    <td className="py-2 pr-3">{r.customer_name}</td>
                    <td className="py-2 pr-3 text-muted-foreground">{r.order_name || r.invoice_name || '—'}</td>
                    <td className="py-2 pr-3">{RETURN_REASON_LABELS[r.reason] ?? r.reason}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{Number(r.total_qty ?? 0)}</td>
                    <td className="py-2 pr-3 capitalize">{r.resolution_type?.replace('_', ' ') ?? '—'}</td>
                    <td className="py-2"><Badge className={STATE_TONES[r.state] ?? ''}>{RETURN_STATE_LABELS[r.state] ?? r.state}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      <Dialog open={openNew} onOpenChange={setOpenNew}>
        <DialogContent>
          <DialogHeader><DialogTitle>New Customer Return (RMA)</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Customer</Label>
              <CustomerField value={customerId} valueLabel={customerName} transactionType="B2C" onChange={(id, rec) => { setCustomerId(id); setCustomerName(rec?.name ?? null); }} />
            </div>
            <div className="space-y-1">
              <Label>Reason</Label>
              <Select value={newReason} onValueChange={(v) => setNewReason(v as ReturnReason)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{RETURN_REASONS.map((r) => <SelectItem key={r} value={r}>{RETURN_REASON_LABELS[r]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Product</Label>
              <EntityPicker type="product" value={productId} placeholder="Product…" onChange={(id) => setProductId(id)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rma-qty">Quantity</Label>
              <Input id="rma-qty" type="number" min={0.01} step="0.01" value={qty} onChange={(e) => setQty(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rma-note">Note</Label>
              <Textarea id="rma-note" rows={2} value={reasonNote} onChange={(e) => setReasonNote(e.target.value)} placeholder="Describe the issue" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpenNew(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={create.isPending}>Create RMA</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
