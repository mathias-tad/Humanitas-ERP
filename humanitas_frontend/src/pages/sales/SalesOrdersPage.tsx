import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Download, Loader2, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  DELIVERY_LABELS, INVOICE_STATUS_LABELS, ORDER_STATE_LABELS, downloadOrdersCsv, money, useInfiniteOrders, useOrderCounts,
  type OrderFilters, type OrderState,
} from '@/hooks/useSales';

type Kind = 'quotations' | 'orders' | 'to_invoice' | 'all';

const STATE_STYLE: Record<OrderState, string> = {
  draft: 'bg-slate-500/10 text-slate-700 border-slate-500/20',
  sent: 'bg-sky-500/10 text-sky-700 border-sky-500/20',
  sale: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20',
  done: 'bg-violet-500/10 text-violet-700 border-violet-500/20',
  cancel: 'bg-rose-500/10 text-rose-700 border-rose-500/20',
};

export function OrderStateBadge({ state }: { state: OrderState }) {
  return <Badge variant="outline" className={STATE_STYLE[state]}>{ORDER_STATE_LABELS[state]}</Badge>;
}

const day = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString() : '');

/**
 * Quotations and sales orders (Odoo Sales -> Quotations / Orders, and more): one list with tabs,
 * search by number, customer or reference, delivery and invoice status, orders to invoice, live
 * totals and CSV export. Rows
 * open the order form. Salespeople see their own orders unless they may see everyone's.
 */
export default function SalesOrdersPage({ kind: initialKind = 'quotations' }: { kind?: Kind }) {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [kind, setKind] = useState<Kind>(initialKind);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => setKind(initialKind), [initialKind]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: OrderFilters = {
    ...(kind === 'to_invoice' ? { kind: 'orders', invoice_status: 'to_invoice' } : kind !== 'all' ? { kind } : {}),
    ...(debounced ? { search: debounced } : {}),
  };
  const list = useInfiniteOrders(filters);
  const counts = useOrderCounts(debounced ? { search: debounced } : {});

  const create = () => navigate('/sales/orders/new');
  const exportCsv = () => downloadOrdersCsv(filters).catch((e) => toast.error(errorMessage(e)));
  useShortcuts([
    ...(hasPermission('create_sales_orders') ? [{ keys: 'n', description: 'New quotation', group: 'Sales', run: create }] : []),
    { keys: '/', description: 'Search quotations and orders', group: 'Sales', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_sales_orders') ? [{ keys: 'e', description: 'Export to CSV', group: 'Sales', run: exportCsv }] : []),
  ]);

  const title = kind === 'orders' ? 'Sales Orders' : kind === 'to_invoice' ? 'Orders to Invoice' : kind === 'all' ? 'Quotations & Orders' : 'Quotations';
  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title={title}
        description="Quotations become sales orders when the customer accepts. Prices come from the customer's price list; taxes follow the MoR rules."
        actions={(
          <div className="flex gap-2">
            {hasPermission('export_sales_orders') && (
              <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}><Download className="mr-2 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_sales_orders') && (
              <Button onClick={create} title={shortcutHint('New quotation', 'n')}><Plus className="mr-2 h-4 w-4" /> New quotation</Button>
            )}
          </div>
        )}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Number, customer or reference" aria-label="Search quotations and orders"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Tabs value={kind} onValueChange={(v) => setKind(v as Kind)}>
          <TabsList>
            <TabsTrigger value="quotations">Quotations{counts.data ? ` (${counts.data.quotations})` : ''}</TabsTrigger>
            <TabsTrigger value="orders">Sales orders{counts.data ? ` (${counts.data.orders})` : ''}</TabsTrigger>
            <TabsTrigger value="to_invoice">To invoice{counts.data ? ` (${counts.data.to_invoice ?? 0})` : ''}</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        {kind === 'orders' && counts.data && (
          <span className="text-sm text-muted-foreground">Confirmed: <span className="font-medium text-foreground">{money(counts.data.orders_total)}</span></span>
        )}
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>{kind === 'orders' || kind === 'to_invoice' ? 'Order date' : 'Date'}</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Salesperson</TableHead>
              <TableHead className="text-right">Untaxed</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && (
              <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></TableCell></TableRow>
            )}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                  {debounced ? 'Nothing matches this search.' : kind === 'to_invoice' ? 'Nothing to invoice. Confirmed orders with something to bill show here.' : kind === 'orders' ? 'No sales orders yet. Confirm a quotation to make one.' : 'No quotations yet. Create one to send your customer a price.'}
                </TableCell>
              </TableRow>
            )}
            {list.rows.map((o) => (
              <TableRow key={o.id} className="cursor-pointer" onClick={() => navigate(`/sales/orders/${o.id}`)}>
                <TableCell className="font-medium">{o.name}</TableCell>
                <TableCell>{day(o.order_date)}{o.validity_date && (o.state === 'draft' || o.state === 'sent') && <span className="block text-xs text-muted-foreground">Expires {day(o.validity_date)}</span>}</TableCell>
                <TableCell>{o.customer_name}{o.customer_reference && <span className="block text-xs text-muted-foreground">Ref. {o.customer_reference}</span>}</TableCell>
                <TableCell>{o.salesperson_name ?? ''}</TableCell>
                <TableCell className="text-right tabular-nums">{money(o.amount_untaxed)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {o.totals_stale ? <span className="inline-flex items-center gap-1 text-amber-600" title="The tax calculator was not reachable; the totals update when it is back"><AlertTriangle className="h-3 w-3" /> Pending</span> : `${money(o.amount_total)} ${o.currency}`}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1">
                    <OrderStateBadge state={o.state} />
                    {o.delivery_status && o.delivery_status !== 'none' && (o.state === 'sale' || o.state === 'done') && (
                      <Badge variant="outline" className={o.delivery_status === 'full' ? 'text-emerald-700' : 'text-amber-700'}>{DELIVERY_LABELS[o.delivery_status]}</Badge>
                    )}
                    {o.invoice_status && o.invoice_status !== 'no' && (
                      <Badge variant="outline" className={o.invoice_status === 'invoiced' ? 'text-emerald-700' : 'text-sky-700'}>{INVOICE_STATUS_LABELS[o.invoice_status]}</Badge>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun={kind === 'orders' || kind === 'to_invoice' ? 'orders' : 'quotations'} />
    </div>
  );
}
