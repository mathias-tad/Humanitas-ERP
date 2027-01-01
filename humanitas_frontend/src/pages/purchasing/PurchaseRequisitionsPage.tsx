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
  useInfiniteRequisitions, downloadRequisitionsCsv, money, REQUISITION_STATE_LABELS,
  type RequisitionRow, type RequisitionFilters, type RequisitionState,
} from '@/hooks/usePurchasing';

type TabValue = 'all' | RequisitionState;

const STATE_BADGE_PROPS: Record<RequisitionState, { variant?: 'secondary' | 'destructive' | 'default' | 'outline'; className?: string }> = {
  draft: { variant: 'secondary' },
  to_approve: { className: 'bg-warning-surface text-warning-foreground' },
  approved: { className: 'bg-success-surface text-success-foreground' },
  rejected: { variant: 'destructive' },
  done: { variant: 'default' },
  cancel: { variant: 'outline' },
};

const PRIORITY_VARIANT: Record<string, 'outline' | 'secondary' | 'destructive'> = {
  low: 'outline',
  normal: 'secondary',
  urgent: 'destructive',
};

const day = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString() : '');

const TABS: { value: TabValue; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Draft' },
  { value: 'to_approve', label: 'To Approve' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'done', label: 'Done' },
  { value: 'cancel', label: 'Cancelled' },
];

export default function PurchaseRequisitionsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<TabValue>('all');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: RequisitionFilters = {
    ...(tab !== 'all' ? { state: tab } : {}),
    ...(debounced ? { search: debounced } : {}),
  };
  const list = useInfiniteRequisitions(filters);
  const rows = list.rows;

  const create = () => navigate('/purchasing/requisitions/new');
  const exportCsv = () => downloadRequisitionsCsv(filters).catch((e) => toast.error(errorMessage(e)));

  useShortcuts([
    ...(hasPermission('create_purchase_requisitions') ? [{ keys: 'n', description: 'New requisition', group: 'Purchasing', run: create }] : []),
    { keys: '/', description: 'Search requisitions', group: 'Purchasing', run: () => searchRef.current?.focus() },
  ]);

  const empty = debounced
    ? 'Nothing matches this search.'
    : tab === 'all'
      ? 'No purchase requisitions yet.'
      : `No ${REQUISITION_STATE_LABELS[tab as RequisitionState].toLowerCase()} requisitions.`;
  const loading = list.isLoading;

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Purchase Requisitions"
        description="Request materials or services to be purchased. Approved requisitions become purchase orders."
        actions={(
          <div className="flex gap-2">
            {hasPermission('export_purchase_requisitions') && (
              <Button variant="outline" onClick={exportCsv} title="Export to CSV"><Download className="mr-2 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_purchase_requisitions') && (
              <Button onClick={create} title={shortcutHint('New requisition', 'n')}><Plus className="mr-2 h-4 w-4" /> New</Button>
            )}
          </div>
        )}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Name, requester or department" aria-label="Search requisitions"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabValue)}>
          <TabsList>
            {TABS.map((t) => <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>)}
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Requester</TableHead>
              <TableHead>Department</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Required date</TableHead>
              <TableHead className="text-right">Estimated amount</TableHead>
              <TableHead>State</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i} className="erp-table-row">
                <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                <TableCell><Skeleton className="h-5 w-14 rounded-full" /></TableCell>
                <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-4 w-16" /></TableCell>
                <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
              </TableRow>
            ))}
            {!loading && rows.length === 0 && (
              <TableRow><TableCell colSpan={7} className="py-12 text-center text-muted-foreground">{empty}</TableCell></TableRow>
            )}
            {rows.map((r: RequisitionRow) => (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/purchasing/requisitions/${r.id}`)}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell>{r.requester_name ?? ''}</TableCell>
                <TableCell>{r.department ?? ''}</TableCell>
                <TableCell><Badge variant={PRIORITY_VARIANT[r.priority] ?? 'secondary'}>{r.priority}</Badge></TableCell>
                <TableCell>{day(r.required_date)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(r.amount_estimated)}</TableCell>
                <TableCell><Badge {...STATE_BADGE_PROPS[r.state]}>{REQUISITION_STATE_LABELS[r.state]}</Badge></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun="requisitions" />
    </div>
  );
}
