import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Download, Loader2, Plus, Search, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { DateInput } from '@/components/ui/date-input';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  STATE_LABELS, downloadSubscriptionsCsv, money, recurrenceLabel, useInfiniteSubscriptions, useMrrDashboard,
  type MrrEntry, type SubscriptionFilters, type SubscriptionState,
} from '@/hooks/useSubscriptions';

type StateTab = SubscriptionState | 'all';

const STATE_VARIANT: Record<SubscriptionState, 'secondary' | 'success-surface' | 'warning-surface' | 'info-surface' | 'destructive-surface'> = {
  draft: 'secondary',
  active: 'success-surface',
  paused: 'warning-surface',
  to_renew: 'info-surface',
  closed: 'destructive-surface',
};

export function SubscriptionStateBadge({ state }: { state: SubscriptionState }) {
  return <Badge variant={STATE_VARIANT[state]}>{STATE_LABELS[state]}</Badge>;
}

const day = (v: string | null | undefined) => (v ? new Date(v).toLocaleDateString() : '—');
const m = (v: number) => money(String(Math.round(v * 100) / 100));

export default function SubscriptionsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [page, setPage] = useState<'list' | 'mrr'>('list');
  const [stateTab, setStateTab] = useState<StateTab>('active');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: SubscriptionFilters = {
    ...(stateTab !== 'all' ? { state: stateTab } : {}),
    ...(debounced ? { search: debounced } : {}),
  };
  const list = useInfiniteSubscriptions(filters);

  const now = new Date();
  const [mrrFrom, setMrrFrom] = useState(`${now.getFullYear()}-01-01`);
  const [mrrTo, setMrrTo] = useState(`${now.getFullYear()}-12-31`);
  const mrr = useMrrDashboard({ from: mrrFrom, to: mrrTo });
  const mrrData: MrrEntry[] = mrr.data ?? [];
  const lastRow = mrrData[mrrData.length - 1];

  const create = () => navigate('/sales/subscriptions/new');
  const exportCsv = () => downloadSubscriptionsCsv(filters).catch((e) => toast.error(errorMessage(e)));
  useShortcuts([
    ...(hasPermission('edit_subscriptions') ? [{ keys: 'n', description: 'New subscription', group: 'Sales', run: create }] : []),
    { keys: '/', description: 'Search subscriptions', group: 'Sales', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_subscriptions') ? [{ keys: 'e', description: 'Export to CSV', group: 'Sales', run: exportCsv }] : []),
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Subscriptions"
        description="Recurring invoicing: each subscription generates invoices automatically on the billing schedule."
        actions={(
          <div className="flex gap-2">
            {hasPermission('export_subscriptions') && page === 'list' && (
              <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}><Download className="mr-2 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('edit_subscriptions') && page === 'list' && (
              <Button onClick={create} title={shortcutHint('New subscription', 'n')}><Plus className="mr-2 h-4 w-4" /> New</Button>
            )}
          </div>
        )}
      />

      <Tabs value={page} onValueChange={(v) => setPage(v as 'list' | 'mrr')}>
        <TabsList>
          <TabsTrigger value="list">Subscriptions</TabsTrigger>
          <TabsTrigger value="mrr"><TrendingUp className="mr-1 h-3.5 w-3.5" /> MRR Dashboard</TabsTrigger>
        </TabsList>

        <TabsContent value="list" className="space-y-4 pt-2">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input ref={searchRef} className="pl-8" placeholder="Number, customer or plan" aria-label="Search subscriptions"
                title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Tabs value={stateTab} onValueChange={(v) => setStateTab(v as StateTab)}>
              <TabsList>
                <TabsTrigger value="active">Active</TabsTrigger>
                <TabsTrigger value="draft">Draft</TabsTrigger>
                <TabsTrigger value="paused">Paused</TabsTrigger>
                <TabsTrigger value="to_renew">To renew</TabsTrigger>
                <TabsTrigger value="closed">Closed</TabsTrigger>
                <TabsTrigger value="all">All</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Customer</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Recurrence</TableHead>
                  <TableHead>Start</TableHead>
                  <TableHead>Next invoice</TableHead>
                  <TableHead className="text-right">Recurring</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.rows.map((s) => (
                  <TableRow key={s.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/sales/subscriptions/${s.id}`)}>
                    <TableCell className="font-medium">{s.number}</TableCell>
                    <TableCell>{s.customer_name}</TableCell>
                    <TableCell>{s.plan_name ?? '—'}</TableCell>
                    <TableCell>{recurrenceLabel(s.recurrence_unit, s.recurrence_interval)}</TableCell>
                    <TableCell>{day(s.start_date)}</TableCell>
                    <TableCell>{day(s.next_invoice_date)}</TableCell>
                    <TableCell className="text-right font-medium">{money(s.amount_recurring)}</TableCell>
                    <TableCell><SubscriptionStateBadge state={s.state} /></TableCell>
                  </TableRow>
                ))}
                {list.rows.length === 0 && !list.isLoading && (
                  <TableRow><TableCell colSpan={8} className="py-12 text-center text-muted-foreground">No subscriptions found</TableCell></TableRow>
                )}
                {list.isLoading && (
                  <TableRow><TableCell colSpan={8} className="py-12 text-center"><Loader2 className="inline h-5 w-5 animate-spin text-muted-foreground" /></TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="subscriptions" />
        </TabsContent>

        <TabsContent value="mrr" className="space-y-4 pt-2">
          <div className="flex items-center gap-3">
            <DateInput value={mrrFrom} onChange={(e) => setMrrFrom(e.target.value)} className="w-40" aria-label="MRR from date" />
            <span className="text-muted-foreground">to</span>
            <DateInput value={mrrTo} onChange={(e) => setMrrTo(e.target.value)} className="w-40" aria-label="MRR to date" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Current MRR</CardTitle></CardHeader>
              <CardContent><p className="text-2xl font-bold tabular-nums">{lastRow ? m(lastRow.total_mrr) : '—'}</p></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Current ARR</CardTitle></CardHeader>
              <CardContent><p className="text-2xl font-bold tabular-nums">{lastRow ? m(lastRow.total_mrr * 12) : '—'}</p></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Net MRR (latest)</CardTitle></CardHeader>
              <CardContent>
                <p className="flex items-center gap-1 text-2xl font-bold tabular-nums">
                  {lastRow ? (
                    <>
                      {lastRow.net_mrr >= 0 ? <ArrowUpRight className="h-5 w-5 text-success-foreground" /> : <ArrowDownRight className="h-5 w-5 text-destructive" />}
                      {m(lastRow.net_mrr)}
                    </>
                  ) : '—'}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">Months</CardTitle></CardHeader>
              <CardContent><p className="text-2xl font-bold">{mrrData.length}</p></CardContent>
            </Card>
          </div>

          {mrr.isLoading && <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>}

          {mrrData.length > 0 && (
            <div className="rounded-lg border">
              <Table>
                <TableHeader className="erp-table-header">
                  <TableRow>
                    <TableHead>Month</TableHead>
                    <TableHead className="text-right">New</TableHead>
                    <TableHead className="text-right">Expansion</TableHead>
                    <TableHead className="text-right">Contraction</TableHead>
                    <TableHead className="text-right">Churn</TableHead>
                    <TableHead className="text-right">Net</TableHead>
                    <TableHead className="text-right">Ending MRR</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {mrrData.map((r) => (
                    <TableRow key={r.month} className="erp-table-row">
                      <TableCell className="font-medium">{r.month}</TableCell>
                      <TableCell className="text-right text-success-foreground">{r.new_mrr ? `+${m(r.new_mrr)}` : '—'}</TableCell>
                      <TableCell className="text-right text-success-foreground">{r.expansion ? `+${m(r.expansion)}` : '—'}</TableCell>
                      <TableCell className="text-right text-destructive">{r.contraction ? m(r.contraction) : '—'}</TableCell>
                      <TableCell className="text-right text-destructive">{r.churn ? m(r.churn) : '—'}</TableCell>
                      <TableCell className={`text-right font-medium ${r.net_mrr >= 0 ? 'text-success-foreground' : 'text-destructive'}`}>{r.net_mrr >= 0 ? '+' : ''}{m(r.net_mrr)}</TableCell>
                      <TableCell className="text-right font-semibold">{m(r.total_mrr)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {!mrr.isLoading && mrrData.length === 0 && (
            <p className="py-8 text-center text-muted-foreground">No MRR data for this period. Activate subscriptions and generate invoices to see movement.</p>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
