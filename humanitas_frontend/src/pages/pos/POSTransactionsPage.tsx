import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Receipt, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ALL_OPTION, fromAllOption, toAllOption } from '@/lib/selectAll';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LoadMore } from '@/components/platform/InfiniteList';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { money } from '@/lib/printFormat';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  usePosOrders,
  usePosOrder,
  useRefundPosOrder,
  useRetryPosBridges,
  ORDER_TYPE_LABELS,
  downloadPosSalesCsv,
  type OrderFilters,
  type OrderState,
  type OrderType,
  type PosOrder,
  type PosOrderLine,
  type PosPayment,
} from '@/hooks/usePOS';

const STATE_VARIANT: Record<OrderState, 'secondary' | 'success-surface' | 'outline' | 'info-surface' | 'destructive-surface' | 'warning-surface'> = {
  draft: 'secondary',
  paid: 'success-surface',
  done: 'outline',
  invoiced: 'info-surface',
  cancelled: 'destructive-surface',
  refunded: 'warning-surface',
};

function OrderStateBadge({ state }: { state: OrderState }) {
  const labels: Record<OrderState, string> = { draft: 'Draft', paid: 'Paid', done: 'Done', invoiced: 'Invoiced', cancelled: 'Cancelled', refunded: 'Refunded' };
  const label = labels[state];
  return <Badge variant={STATE_VARIANT[state]}>{label}</Badge>;
}

function BridgeStatusBadge({ status, label }: { status: string | null; label: string }) {
  if (!status || status === 'na') return null;
  const variants: Record<string, 'success-surface' | 'warning-surface' | 'destructive-surface'> = {
    done: 'success-surface',
    pending: 'warning-surface',
    failed: 'destructive-surface',
  };
  return <Badge variant={variants[status] ?? 'outline'}>{label}: {status}</Badge>;
}

const datetime = (v: string | null | undefined) => (v ? new Date(v).toLocaleString() : '');

export default function POSTransactionsPage() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [state, setState] = useState<OrderState | ''>('');
  const [orderType, setOrderType] = useState<OrderType | ''>('');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: OrderFilters = {
    ...(debounced ? { q: debounced } : {}),
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
    ...(state ? { state } : {}),
  };

  const list = usePosOrders(filters);

  const exportCsv = async () => {
    try {
      await downloadPosSalesCsv({ from: dateFrom || undefined, to: dateTo || undefined });
      toast.success('CSV exported');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed');
    }
  };

  useShortcuts([
    { keys: '/', description: 'Search orders', group: 'POS', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_pos_orders') ? [{ keys: 'e', description: 'Export to CSV', group: 'POS', run: exportCsv }] : []),
  ]);

  const handleRowClick = (order: PosOrder) => {
    setSelectedOrderId(order.id);
    setDetailOpen(true);
  };

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Sales History"
        description="Transaction history for all POS orders, including dine-in, takeaway, delivery, and customer returns."
        actions={
          hasPermission('export_pos_orders') ? (
            <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}>
              <Download className="mr-2 h-4 w-4" /> Export
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            ref={searchRef}
            className="pl-8"
            placeholder="Order # or customer"
            aria-label="Search orders"
            title={shortcutHint('Search', '/')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="date-from" className="text-xs text-muted-foreground">From</Label>
          <DateInput id="date-from" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="date-to" className="text-xs text-muted-foreground">To</Label>
          <DateInput id="date-to" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <Select value={toAllOption(state)} onValueChange={(v) => setState(fromAllOption(v) as OrderState | '')}>
          <SelectTrigger>
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_OPTION}>All statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="invoiced">Invoiced</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
            <SelectItem value="refunded">Refunded</SelectItem>
          </SelectContent>
        </Select>
        <Select value={toAllOption(orderType)} onValueChange={(v) => setOrderType(fromAllOption(v) as OrderType | '')}>
          <SelectTrigger>
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_OPTION}>All types</SelectItem>
            <SelectItem value="dine_in">Dine-in</SelectItem>
            <SelectItem value="takeaway">Takeaway</SelectItem>
            <SelectItem value="delivery">Delivery</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Order #</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Items</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Payment</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Bridges</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            )}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="py-12 text-center text-muted-foreground">
                  {debounced || dateFrom || dateTo || state || orderType ? 'No orders match these filters.' : 'No orders yet.'}
                </TableCell>
              </TableRow>
            )}
            {list.rows.map((o) => (
              <TableRow key={o.id} className="erp-table-row cursor-pointer" onClick={() => handleRowClick(o)}>
                <TableCell className="font-medium">{o.name}</TableCell>
                <TableCell>{datetime(o.date_order)}</TableCell>
                <TableCell>{o.customer_name || '—'}</TableCell>
                <TableCell>
                  <Badge variant="outline">{ORDER_TYPE_LABELS[o.order_type]}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">{o.lines.length}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{money(o.amount_total)}</TableCell>
                <TableCell>
                  {o.payments && o.payments.length > 0 && (
                    <span className="text-sm text-muted-foreground">
                      {o.payments.map((p) => p.payment_method_name).join(', ')}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <OrderStateBadge state={o.state} />
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    <BridgeStatusBadge status={o.invoice_status} label="Inv" />
                    <BridgeStatusBadge status={o.stock_status} label="Stock" />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="transactions" />
      </div>

      <OrderDetailDialog orderId={selectedOrderId} open={detailOpen} onOpenChange={setDetailOpen} />
    </div>
  );
}

function OrderDetailDialog({ orderId, open, onOpenChange }: { orderId: string | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { hasPermission } = useAuth();
  const { data: order } = usePosOrder(orderId || '');
  const refundOrder = useRefundPosOrder();
  const retryBridges = useRetryPosBridges();

  if (!order) return null;

  const handleRefund = async () => {
    if (!hasPermission('approve_pos_refunds')) {
      toast.error('You do not have permission to refund orders');
      return;
    }
    if (!window.confirm(`Refund order ${order.name}?`)) return;
    try {
      await refundOrder.mutateAsync({ orderId: order.id, data: { reason: 'Customer refund request' } });
      toast.success('Order refunded successfully');
      onOpenChange(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const lines: PosOrderLine[] = order.lines || [];
  const payments: PosPayment[] = order.payments || [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Receipt className="h-5 w-5" />
            {order.name}
          </DialogTitle>
          <DialogDescription>{datetime(order.date_order)} • {ORDER_TYPE_LABELS[order.order_type]}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex items-start justify-between">
            <div>
              {order.customer_name && (
                <div className="text-sm">
                  <span className="text-muted-foreground">Customer: </span>
                  <span className="font-medium">{order.customer_name}</span>
                </div>
              )}
              {order.table_name && (
                <div className="text-sm text-muted-foreground">Table: {order.table_name}</div>
              )}
            </div>
            <OrderStateBadge state={order.state} />
          </div>

          <div>
            <h4 className="font-medium mb-2">Order Lines</h4>
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">Subtotal</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((line, idx) => (
                    <TableRow key={idx} className="erp-table-row">
                      <TableCell>{line.product_name}</TableCell>
                      <TableCell className="text-right tabular-nums">{line.quantity}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(line.unit_price)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{money(line.line_total)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell colSpan={3} className="text-right font-medium">Total</TableCell>
                    <TableCell className="text-right font-bold tabular-nums">{money(order.amount_total)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </div>

          {payments.length > 0 && (
            <div>
              <h4 className="font-medium mb-2">Payments</h4>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader className="erp-table-header">
                    <TableRow>
                      <TableHead>Method</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.map((p, idx) => (
                      <TableRow key={idx} className="erp-table-row">
                        <TableCell>{p.payment_method_name}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">{money(p.amount)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {(order.invoice_status || order.stock_status) && (
            <div className="flex items-center gap-2 flex-wrap">
              <BridgeStatusBadge status={order.invoice_status} label="Invoice" />
              <BridgeStatusBadge status={order.stock_status} label="Stock" />
              {order.invoice_error && <span className="text-sm text-destructive">{order.invoice_error}</span>}
              {order.stock_error && <span className="text-sm text-destructive">{order.stock_error}</span>}
              {(order.invoice_status === 'failed' || order.stock_status === 'failed') && hasPermission('edit_pos_orders') && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={retryBridges.isPending}
                  onClick={async () => {
                    try {
                      await retryBridges.mutateAsync(order.id);
                      toast.success('Bridges retried');
                    } catch (e) { toast.error(errorMessage(e)); }
                  }}
                  aria-label="Retry failed bridges"
                >
                  {retryBridges.isPending ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1 h-3 w-3" />}
                  Retry
                </Button>
              )}
            </div>
          )}

          {order.state === 'paid' && hasPermission('approve_pos_refunds') && (
            <div className="flex justify-end">
              <Button variant="outline" onClick={handleRefund} disabled={refundOrder.isPending}>
                {refundOrder.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                Refund Order
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
