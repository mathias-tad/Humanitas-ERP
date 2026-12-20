import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Plus, RotateCcw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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

const STATE_VARIANTS: Record<string, 'secondary' | 'info-surface' | 'warning-surface' | 'default' | 'success-surface' | 'destructive-surface'> = {
  draft: 'secondary',
  approved: 'info-surface',
  received: 'warning-surface',
  inspected: 'default',
  done: 'success-surface',
  cancelled: 'destructive-surface',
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
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>RMA</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Origin</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead>Resolution</TableHead>
                  <TableHead>State</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow
                    key={r.id}
                    className="erp-table-row cursor-pointer"
                    onClick={() => navigate(`/sales/returns/${r.id}`)}
                  >
                    <TableCell className="font-medium text-primary">{r.name}</TableCell>
                    <TableCell>{r.customer_name}</TableCell>
                    <TableCell className="text-muted-foreground">{r.order_name || r.invoice_name || '—'}</TableCell>
                    <TableCell>{RETURN_REASON_LABELS[r.reason] ?? r.reason}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(r.total_qty ?? 0)}</TableCell>
                    <TableCell className="capitalize">{r.resolution_type?.replace('_', ' ') ?? '—'}</TableCell>
                    <TableCell><Badge variant={STATE_VARIANTS[r.state] ?? 'secondary'}>{RETURN_STATE_LABELS[r.state] ?? r.state}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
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
