import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  FULFILMENT_LABELS, REQUEST_STATE_LABELS, useInfiniteStockRequests, type StockRequestState,
} from '@/hooks/useStockRequests';

type Tab = 'open' | 'mine' | 'approved' | 'all';
const TONE: Record<StockRequestState, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  draft: 'outline', submitted: 'secondary', approved: 'default', rejected: 'destructive', cancelled: 'outline',
};

/**
 * Stock requests between warehouses (featureslist §2): a warehouse asks another for stock; an
 * approver decides what is sent, which creates the internal transfer.
 */
export default function StockRequestsPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('open');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const list = useInfiniteStockRequests({
    ...(tab === 'open' ? { state: 'open' as const } : tab === 'approved' ? { state: 'approved' as const } : {}),
    ...(tab === 'mine' ? { mine: 'true' as const } : {}),
    search: term || undefined,
  });

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Stock Requests"
        description="Warehouses asking each other for stock: approve what is sent, and the transfer is made."
        actions={hasPermission('create_stock_requests')
          ? <Button onClick={() => navigate('/inventory/stock-requests/new')}><Plus className="mr-1 h-4 w-4" /> New request</Button>
          : undefined}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList>
            <TabsTrigger value="open">Open</TabsTrigger>
            <TabsTrigger value="mine">Mine</TabsTrigger>
            <TabsTrigger value="approved">Approved</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Request number or reason" aria-label="Search requests" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Request</TableHead>
              <TableHead>Needed at</TableHead>
              <TableHead>From</TableHead>
              <TableHead>Needed by</TableHead>
              <TableHead>Asked by</TableHead>
              <TableHead className="text-right">Products</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((r) => (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/inventory/stock-requests/${r.id}`)}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell>{r.requesting_warehouse_name ?? '—'}</TableCell>
                <TableCell>{r.supplying_warehouse_name ?? '—'}</TableCell>
                <TableCell className="text-xs">{r.needed_by ? String(r.needed_by).slice(0, 10) : '—'}</TableCell>
                <TableCell>{r.requested_by_name ?? '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{r.line_count ?? '—'}</TableCell>
                <TableCell>
                  <Badge variant={TONE[r.state]}>{REQUEST_STATE_LABELS[r.state]}</Badge>
                  {r.fulfilment && <span className="ml-1 text-xs text-muted-foreground">{FULFILMENT_LABELS[r.fulfilment]}</span>}
                </TableCell>
              </TableRow>
            ))}
            {!list.rows.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {list.isLoading ? 'Loading…' : 'No stock requests here.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun="requests" />
    </div>
  );
}
