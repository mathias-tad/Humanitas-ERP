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
  PURCHASE_RETURN_STATE_LABELS, downloadPurchaseReturnsCsv, money, usePurchaseReturnList,
  type PurchaseReturnFilters, type PurchaseReturnState,
} from '@/hooks/usePurchasing';

type StateTab = 'all' | PurchaseReturnState;

const STATE_VARIANT: Record<PurchaseReturnState, 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'outline' | 'destructive-surface'> = {
  draft: 'secondary', approved: 'info-surface', received: 'warning-surface',
  inspected: 'warning-surface', done: 'success-surface', cancel: 'destructive-surface',
};

export default function PurchaseReturnsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [stateTab, setStateTab] = useState<StateTab>('all');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: PurchaseReturnFilters = {
    ...(stateTab !== 'all' ? { state: stateTab } : {}),
    ...(debounced ? { search: debounced } : {}),
  };
  const list = usePurchaseReturnList(filters);

  const create = () => navigate('/purchasing/returns/new');
  const exportCsv = () => downloadPurchaseReturnsCsv(filters).catch((e) => toast.error(errorMessage(e)));
  useShortcuts([
    ...(hasPermission('create_purchase_returns') ? [{ keys: 'n', description: 'New return', group: 'Purchase Returns', run: create }] : []),
    { keys: '/', description: 'Search returns', group: 'Purchase Returns', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_purchase_returns') ? [{ keys: 'e', description: 'Export to CSV', group: 'Purchase Returns', run: exportCsv }] : []),
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Purchase Returns"
        description="Send goods back to vendors with a reason: a return transfer takes them out of stock, and a draft credit note is made from the order's bill."
        actions={(
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate('/purchasing/return-transfers')}>Return transfers</Button>
            {hasPermission('export_purchase_returns') && (
              <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}><Download className="mr-2 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_purchase_returns') && (
              <Button onClick={create} title={shortcutHint('New return', 'n')}><Plus className="mr-2 h-4 w-4" /> New return</Button>
            )}
          </div>
        )}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Number, vendor or order" aria-label="Search returns"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Tabs value={stateTab} onValueChange={(v) => setStateTab(v as StateTab)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="draft">Draft</TabsTrigger>
            <TabsTrigger value="approved">Approved</TabsTrigger>
            <TabsTrigger value="received">Received</TabsTrigger>
            <TabsTrigger value="inspected">Inspected</TabsTrigger>
            <TabsTrigger value="done">Done</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Order</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead className="text-right">Lines</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Credit note</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i} className="erp-table-row">
                {Array.from({ length: 8 }).map((__, j) => <TableCell key={j}><Skeleton className="h-4 w-20" /></TableCell>)}
              </TableRow>
            ))}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow><TableCell colSpan={8} className="py-12 text-center text-muted-foreground">No purchase returns found.</TableCell></TableRow>
            )}
            {list.rows.map((r) => (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/purchasing/returns/${r.id}`)}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell>{r.vendor_name}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{r.order_name ?? '—'}</TableCell>
                <TableCell className="text-sm">{r.reason_name ?? '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{r.line_count}</TableCell>
                <TableCell className="text-right tabular-nums font-medium">{money(r.amount_total)}</TableCell>
                <TableCell className="text-sm">
                  {r.credit_note_name ? (
                    <Badge variant="success-surface">{r.credit_note_name}</Badge>
                  ) : '—'}
                </TableCell>
                <TableCell><Badge variant={STATE_VARIANT[r.state]}>{PURCHASE_RETURN_STATE_LABELS[r.state]}</Badge></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun="returns" />
    </div>
  );
}
