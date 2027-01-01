import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  ALLOCATION_METHOD_LABELS, LANDED_COST_STATE_LABELS, money, useInfiniteLandedCosts,
  type LandedCostFilters, type LandedCostRow, type LandedCostState,
} from '@/hooks/usePurchasing';

type StateTab = 'all' | LandedCostState;

const STATE_BADGE: Record<LandedCostState, { variant?: 'secondary' | 'destructive'; className?: string }> = {
  draft: { variant: 'secondary' },
  posted: { className: 'bg-success-surface text-success-foreground' },
  cancelled: { variant: 'destructive' },
};

function StateBadge({ state }: { state: LandedCostState }) {
  const cfg = STATE_BADGE[state];
  return <Badge variant={cfg.variant} className={cfg.className}>{LANDED_COST_STATE_LABELS[state]}</Badge>;
}

const day = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString() : '');

export default function LandedCostsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<StateTab>('all');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: LandedCostFilters = {
    ...(tab !== 'all' ? { state: tab } : {}),
    ...(debounced ? { search: debounced } : {}),
  };
  const list = useInfiniteLandedCosts(filters);
  const rows = list.rows;
  const loading = list.isLoading;

  const create = () => navigate('/purchasing/landed-costs/new');
  useShortcuts([
    ...(hasPermission('create_landed_costs') ? [{ keys: 'n', description: 'New landed cost', group: 'Purchasing', run: create }] : []),
    { keys: '/', description: 'Search landed costs', group: 'Purchasing', run: () => searchRef.current?.focus() },
  ]);

  const empty = debounced ? 'Nothing matches this search.' : 'No landed costs yet. Create one to allocate additional costs to receipts.';

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Landed Costs"
        description="Allocate freight, customs and other charges across receipt lines to get the true cost of goods."
        actions={hasPermission('create_landed_costs') ? (
          <Button onClick={create} title={shortcutHint('New landed cost', 'n')}>
            <Plus className="mr-2 h-4 w-4" /> New
          </Button>
        ) : undefined}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search landed costs" aria-label="Search landed costs"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Tabs value={tab} onValueChange={(v) => setTab(v as StateTab)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="draft">Draft</TabsTrigger>
            <TabsTrigger value="posted">Posted</TabsTrigger>
            <TabsTrigger value="cancelled">Cancelled</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Method</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Posted</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i} className="erp-table-row">
                <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                <TableCell><Skeleton className="h-4 w-16" /></TableCell>
                <TableCell><Skeleton className="h-4 w-20" /></TableCell>
                <TableCell className="text-right"><Skeleton className="ml-auto h-4 w-16" /></TableCell>
                <TableCell><Skeleton className="h-5 w-16 rounded-full" /></TableCell>
                <TableCell><Skeleton className="h-4 w-16" /></TableCell>
              </TableRow>
            ))}
            {!loading && rows.length === 0 && (
              <TableRow><TableCell colSpan={6} className="py-12 text-center text-muted-foreground">{empty}</TableCell></TableRow>
            )}
            {rows.map((r: LandedCostRow) => (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/purchasing/landed-costs/${r.id}`)}>
                <TableCell className="font-medium">{r.name || '(Draft)'}</TableCell>
                <TableCell>{day(r.date)}</TableCell>
                <TableCell>{ALLOCATION_METHOD_LABELS[r.allocation_method]}</TableCell>
                <TableCell className="text-right tabular-nums">{money(r.amount_total)}</TableCell>
                <TableCell><StateBadge state={r.state} /></TableCell>
                <TableCell>{day(r.posted_at)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun="landed costs" />
    </div>
  );
}
