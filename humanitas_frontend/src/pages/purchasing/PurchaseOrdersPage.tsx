import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  PURCHASE_STATE_LABELS, RECEIPT_LABELS, downloadPurchaseCsv, isPurchaseConfirmed, money, useInfinitePurchaseOrders, usePurchaseCounts,
  type PurchaseFilters, type PurchaseState,
} from '@/hooks/usePurchasing';

export type PurchaseListKind = 'rfqs' | 'to_approve' | 'orders' | 'to_receive' | 'all';

const STATE_VARIANT: Record<PurchaseState, 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'outline' | 'destructive-surface'> = {
  draft: 'secondary',
  sent: 'info-surface',
  to_approve: 'warning-surface',
  purchase: 'success-surface',
  done: 'outline',
  cancel: 'destructive-surface',
};

export function PurchaseStateBadge({ state }: { state: PurchaseState }) {
  return <Badge variant={STATE_VARIANT[state]}>{PURCHASE_STATE_LABELS[state]}</Badge>;
}

const day = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString() : '');

export function filtersFor(kind: PurchaseListKind, search: string): PurchaseFilters {
  const base: PurchaseFilters = kind === 'rfqs' ? { kind: 'rfqs' } : kind === 'to_approve' ? { state: 'to_approve' }
    : kind === 'orders' ? { kind: 'orders' } : kind === 'to_receive' ? { kind: 'orders', receipt_status: 'to_receive' } : {};
  return { ...base, ...(search ? { search } : {}) };
}

/**
 * Requests for quotation and purchase orders (Odoo Purchase -> Requests for Quotation / Purchase
 * Orders, and more): one list with tabs for requests, orders waiting for approval, orders and
 * orders with goods still to arrive, search by number, vendor, vendor reference or source,
 * receipt status, the confirmed total and CSV export. Buyers see their own unless they may see all.
 */
export default function PurchaseOrdersPage({ kind: initialKind = 'rfqs' }: { kind?: PurchaseListKind }) {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [kind, setKind] = useState<PurchaseListKind>(initialKind);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => setKind(initialKind), [initialKind]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = filtersFor(kind, debounced);
  const list = useInfinitePurchaseOrders(filters);
  const rows = list.rows;
  const counts = usePurchaseCounts(debounced ? { search: debounced } : {});

  const create = () => navigate('/purchasing/orders/new');
  const exportCsv = () => downloadPurchaseCsv(filters).catch((e) => toast.error(errorMessage(e)));
  useShortcuts([
    ...(hasPermission('create_purchase_orders') ? [{ keys: 'n', description: 'New request for quotation', group: 'Purchasing', run: create }] : []),
    { keys: '/', description: 'Search requests and orders', group: 'Purchasing', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_purchase_orders') ? [{ keys: 'e', description: 'Export to CSV', group: 'Purchasing', run: exportCsv }] : []),
  ]);

  const title = kind === 'orders' ? 'Purchase Orders' : kind === 'to_approve' ? 'Orders to Approve' : kind === 'to_receive' ? 'Orders to Receive'
    : kind === 'all' ? 'Requests & Orders' : 'Requests for Quotation';
  const empty = debounced ? 'Nothing matches this search.'
    : kind === 'to_approve' ? 'Nothing waits for approval.'
      : kind === 'to_receive' ? 'Nothing to receive. Confirmed orders with goods on the way show here.'
        : kind === 'orders' ? 'No purchase orders yet. Confirm a request for quotation to make one.'
          : 'No requests for quotation yet. Create one to ask a vendor for a price.';
  const loading = list.isLoading;

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title={title}
        description="Ask vendors for prices, confirm the best offer as a purchase order and receive the goods into stock."
        actions={(
          <div className="flex gap-2">
            {hasPermission('export_purchase_orders') && (
              <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}><Download className="mr-2 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_purchase_orders') && (
              <Button onClick={create} title={shortcutHint('New request for quotation', 'n')}><Plus className="mr-2 h-4 w-4" /> New request</Button>
            )}
          </div>
        )}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Number, vendor, reference or source" aria-label="Search requests and orders"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Tabs value={kind} onValueChange={(v) => setKind(v as PurchaseListKind)}>
          <TabsList>
            <TabsTrigger value="rfqs">Requests{counts.data ? ` (${counts.data.rfqs})` : ''}</TabsTrigger>
            {(counts.data?.to_approve ?? 0) > 0 && <TabsTrigger value="to_approve">To approve ({counts.data?.to_approve})</TabsTrigger>}
            <TabsTrigger value="orders">Purchase orders{counts.data ? ` (${counts.data.orders})` : ''}</TabsTrigger>
            <TabsTrigger value="to_receive">To receive{counts.data ? ` (${counts.data.to_receive})` : ''}</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        {kind === 'orders' && counts.data && (
          <span className="text-sm text-muted-foreground">Confirmed: <span className="font-medium text-foreground">{money(counts.data.orders_total)}</span></span>
        )}
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>{kind === 'orders' || kind === 'to_receive' ? 'Expected' : 'Date'}</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Buyer</TableHead>
              <TableHead>Source</TableHead>
              <TableHead className="text-right">Untaxed</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i} className="erp-table-row">
                <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                <TableCell><Skeleton className="h-4 w-28" /></TableCell>
                <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-4 w-16" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-4 w-20" /></TableCell>
                <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
              </TableRow>
            ))}
            {!loading && rows.length === 0 && (
              <TableRow><TableCell colSpan={8} className="py-12 text-center text-muted-foreground">{empty}</TableCell></TableRow>
            )}
            {rows.map((o) => (
              <TableRow key={o.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/purchasing/orders/${o.id}`)}>
                <TableCell className="font-medium">{o.name}</TableCell>
                <TableCell>
                  {isPurchaseConfirmed(o.state) ? day(o.date_planned) || day(o.confirmed_at) : day(o.order_date)}
                  {isPurchaseConfirmed(o.state) && o.date_planned && o.receipt_status !== 'full' && new Date(o.date_planned) < new Date(new Date().toDateString()) && (
                    <span className="block text-xs text-destructive">Late</span>
                  )}
                </TableCell>
                <TableCell>{o.vendor_name}{o.vendor_reference && <span className="block text-xs text-muted-foreground">Ref. {o.vendor_reference}</span>}</TableCell>
                <TableCell>{o.buyer_name ?? ''}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{o.origin ?? ''}</TableCell>
                <TableCell className="text-right tabular-nums">{money(o.amount_untaxed)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{money(o.amount_total)} {o.currency}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1">
                    <PurchaseStateBadge state={o.state} />
                    {isPurchaseConfirmed(o.state) && o.receipt_status && o.receipt_status !== 'none' && (
                      <Badge variant={o.receipt_status === 'full' ? 'success-surface' : 'warning-surface'}>{RECEIPT_LABELS[o.receipt_status]}</Badge>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun={kind === 'rfqs' ? 'requests' : 'orders'} />
    </div>
  );
}
