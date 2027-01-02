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
  AGREEMENT_STATE_LABELS, AGREEMENT_TYPE_LABELS, downloadAgreementsCsv, money, useAgreementList,
  type AgreementFilters, type AgreementState, type AgreementType,
} from '@/hooks/usePurchasing';

type TypeTab = 'all' | AgreementType;
type StateTab = 'all' | AgreementState;

const STATE_VARIANT: Record<AgreementState, 'secondary' | 'success-surface' | 'outline' | 'destructive-surface'> = {
  draft: 'secondary', confirmed: 'success-surface', closed: 'outline', cancel: 'destructive-surface',
};

const day = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString() : '—');

export default function PurchaseAgreementsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [typeTab, setTypeTab] = useState<TypeTab>('all');
  const [stateTab, setStateTab] = useState<StateTab>('all');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: AgreementFilters = {
    ...(typeTab !== 'all' ? { agreement_type: typeTab } : {}),
    ...(stateTab !== 'all' ? { state: stateTab } : {}),
    ...(debounced ? { search: debounced } : {}),
  };
  const list = useAgreementList(filters);
  const rows = list.rows;

  const create = () => navigate('/purchasing/agreements/new');
  const exportCsv = () => downloadAgreementsCsv(filters).catch((e) => toast.error(errorMessage(e)));
  useShortcuts([
    ...(hasPermission('create_purchase_agreements') ? [{ keys: 'n', description: 'New agreement', group: 'Purchase Agreements', run: create }] : []),
    { keys: '/', description: 'Search agreements', group: 'Purchase Agreements', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_purchase_agreements') ? [{ keys: 'e', description: 'Export to CSV', group: 'Purchase Agreements', run: exportCsv }] : []),
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Purchase Agreements"
        description="Blanket orders for recurring purchases and calls for tender for competitive bidding."
        actions={(
          <div className="flex gap-2">
            {hasPermission('export_purchase_agreements') && (
              <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}><Download className="mr-2 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_purchase_agreements') && (
              <Button onClick={create} title={shortcutHint('New agreement', 'n')}><Plus className="mr-2 h-4 w-4" /> New agreement</Button>
            )}
          </div>
        )}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Number, vendor or buyer" aria-label="Search agreements"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Tabs value={typeTab} onValueChange={(v) => setTypeTab(v as TypeTab)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="blanket">Blanket orders</TabsTrigger>
            <TabsTrigger value="tender">Calls for tender</TabsTrigger>
          </TabsList>
        </Tabs>
        <Tabs value={stateTab} onValueChange={(v) => setStateTab(v as StateTab)}>
          <TabsList>
            <TabsTrigger value="all">All states</TabsTrigger>
            <TabsTrigger value="draft">Draft</TabsTrigger>
            <TabsTrigger value="confirmed">Confirmed</TabsTrigger>
            <TabsTrigger value="closed">Closed</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Start</TableHead>
              <TableHead>End</TableHead>
              <TableHead className="text-right">Limit</TableHead>
              <TableHead className="text-right">Ordered</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i} className="erp-table-row">
                {Array.from({ length: 8 }).map((__, j) => <TableCell key={j}><Skeleton className="h-4 w-20" /></TableCell>)}
              </TableRow>
            ))}
            {!list.isLoading && rows.length === 0 && (
              <TableRow><TableCell colSpan={8} className="py-12 text-center text-muted-foreground">No purchase agreements found.</TableCell></TableRow>
            )}
            {rows.map((a) => (
              <TableRow key={a.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/purchasing/agreements/${a.id}`)}>
                <TableCell className="font-medium">{a.name}</TableCell>
                <TableCell><Badge variant="outline">{AGREEMENT_TYPE_LABELS[a.agreement_type]}</Badge></TableCell>
                <TableCell>{a.vendor_name ?? '—'}</TableCell>
                <TableCell className="text-sm">{day(a.start_date)}</TableCell>
                <TableCell className="text-sm">{day(a.end_date)}</TableCell>
                <TableCell className="text-right tabular-nums">{a.amount_limit != null ? `${money(a.amount_limit)} ${a.currency}` : '—'}</TableCell>
                <TableCell className="text-right tabular-nums font-medium">{money(a.amount_ordered)} {a.currency}</TableCell>
                <TableCell><Badge variant={STATE_VARIANT[a.state]}>{AGREEMENT_STATE_LABELS[a.state]}</Badge></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun="agreements" />
    </div>
  );
}
