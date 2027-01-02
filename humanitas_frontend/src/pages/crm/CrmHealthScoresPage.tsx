import { useState } from 'react';
import { Activity, GitMerge, Loader2, Network, RefreshCw, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  useHealthScores, useCalculateHealthScore, useFindDuplicates, useCustomerMerge, useInfiniteCustomers,
  type HealthScore, type CustomerDuplicateMatch,
} from '@/hooks/useCrm';

const RISK_VARIANT: Record<string, 'success-surface' | 'warning-surface' | 'destructive-surface' | 'destructive'> = {
  low: 'success-surface', medium: 'warning-surface', high: 'destructive-surface', critical: 'destructive',
};

function HealthScoresTab() {
  const { hasPermission } = useAuth();
  const [riskFilter, setRiskFilter] = useState<string>('');
  const scores = useHealthScores(riskFilter && riskFilter !== 'all' ? { risk_level: riskFilter } : undefined);
  const calculate = useCalculateHealthScore();

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Select value={riskFilter} onValueChange={setRiskFilter}>
          <SelectTrigger className="w-40"><SelectValue placeholder="All risks" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All risks</SelectItem>
            <SelectItem value="low">Low</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {scores.rows.length > 0 ? (
        <>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead>Trend</TableHead>
                  <TableHead>Top Factors</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {scores.rows.map((s: HealthScore) => (
                  <TableRow key={s.contact_id}>
                    <TableCell>
                      <Link to={`/crm/customers/${s.contact_id}`} className="font-medium hover:underline">{s.contact_name}</Link>
                      {s.contact_code && <span className="ml-1 text-xs text-muted-foreground">{s.contact_code}</span>}
                    </TableCell>
                    <TableCell className="font-semibold">{s.overall_score}</TableCell>
                    <TableCell><Badge variant={RISK_VARIANT[s.risk_level] ?? 'secondary'}>{s.risk_level}</Badge></TableCell>
                    <TableCell className="text-sm">{s.score_trend === 'up' ? '↑' : s.score_trend === 'down' ? '↓' : '—'}</TableCell>
                    <TableCell className="max-w-xs text-xs text-muted-foreground">
                      {s.factors.slice(0, 2).map(f => `${f.name}: ${f.score}`).join(', ')}
                    </TableCell>
                    <TableCell className="text-right">
                      {hasPermission('calculate_crm_health_scores') && (
                        <Button size="icon-sm" variant="ghost" aria-label={`Recalculate ${s.contact_name}`}
                          disabled={calculate.isPending}
                          onClick={() => calculate.mutate(s.contact_id, {
                            onSuccess: () => toast.success('Score recalculated'),
                            onError: (e) => toast.error(errorMessage(e)),
                          })}>
                          <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={scores.hasNextPage} isFetchingNextPage={scores.isFetchingNextPage} fetchNextPage={scores.fetchNextPage} loaded={scores.rows.length} total={scores.total} noun="scores" />
        </>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {scores.isLoading ? 'Loading…' : 'No health scores calculated yet.'}
        </p>
      )}
    </div>
  );
}

function DuplicatesTab() {
  const { hasPermission } = useAuth();
  const [searchId, setSearchId] = useState('');
  const [activeId, setActiveId] = useState('');
  const { data: duplicates, isLoading } = useFindDuplicates(activeId || undefined);
  const merge = useCustomerMerge();
  const [mergeTarget, setMergeTarget] = useState<{ keepId: string; match: CustomerDuplicateMatch } | null>(null);

  const handleSearch = () => { if (searchId.trim()) setActiveId(searchId.trim()); };

  const handleMerge = () => {
    if (!mergeTarget) return;
    merge.mutate({ keep_id: mergeTarget.keepId, merge_id: mergeTarget.match.id }, {
      onSuccess: () => { toast.success('Records merged'); setMergeTarget(null); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Input placeholder="Enter a customer ID to check…" value={searchId} onChange={(e) => setSearchId(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch()} className="max-w-sm" />
        <Button size="sm" variant="outline" onClick={handleSearch} disabled={isLoading}>
          <Search className="mr-1 h-3 w-3" /> Check
        </Button>
      </div>

      {isLoading && <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Scanning…</div>}

      {duplicates && duplicates.length > 0 && (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Confidence</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {duplicates.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="text-xs text-muted-foreground">{d.code}</TableCell>
                  <TableCell className="font-medium">{d.name}</TableCell>
                  <TableCell className="text-sm">{d.reason}</TableCell>
                  <TableCell><Badge variant={d.confidence >= 80 ? 'destructive-surface' : d.confidence >= 50 ? 'warning-surface' : 'secondary'}>{d.confidence}%</Badge></TableCell>
                  <TableCell className="text-right">
                    {hasPermission('merge_crm_customers') && (
                      <Button size="sm" variant="outline" onClick={() => setMergeTarget({ keepId: activeId, match: d })}>
                        <GitMerge className="mr-1 h-3 w-3" /> Merge
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {duplicates && duplicates.length === 0 && activeId && (
        <p className="py-4 text-center text-sm text-muted-foreground">No duplicates found for this customer.</p>
      )}

      <Dialog open={!!mergeTarget} onOpenChange={(o) => !o && setMergeTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Merge Duplicate</DialogTitle></DialogHeader>
          <p className="text-sm">
            Keep the primary record and merge <strong>{mergeTarget?.match.name}</strong> into it? Records with different TINs cannot be merged.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMergeTarget(null)}>Cancel</Button>
            <Button variant="destructive" disabled={merge.isPending} onClick={handleMerge}>
              {merge.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Merge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function HierarchyTab() {
  const customers = useInfiniteCustomers({});

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        View company hierarchies from individual customer pages. Customers with a parent are displayed as subsidiaries in their parent's hierarchy tree.
      </p>
      {customers.rows.length > 0 ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {customers.rows.filter((c) => c.contact_type === 'company').map((c) => (
              <Card key={c.id}>
                <CardContent className="flex items-center gap-3 pt-4">
                  <Network className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <Link to={`/crm/customers/${c.id}`} className="text-sm font-medium hover:underline">{c.name}</Link>
                    <p className="text-xs text-muted-foreground">{c.tin ?? c.email ?? ''}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
          <LoadMore hasNextPage={customers.hasNextPage} isFetchingNextPage={customers.isFetchingNextPage} fetchNextPage={customers.fetchNextPage} loaded={customers.rows.length} total={customers.total} noun="companies" />
        </>
      ) : (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {customers.isLoading ? 'Loading…' : 'No company customers yet.'}
        </p>
      )}
    </div>
  );
}

export default function CrmHealthScoresPage() {
  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Customer Insights" description="Health scores, duplicate detection and company hierarchies" />

      <Tabs defaultValue="scores">
        <TabsList>
          <TabsTrigger value="scores"><Activity className="mr-1 h-3.5 w-3.5" /> Health Scores</TabsTrigger>
          <TabsTrigger value="duplicates"><GitMerge className="mr-1 h-3.5 w-3.5" /> Duplicates</TabsTrigger>
          <TabsTrigger value="hierarchy"><Network className="mr-1 h-3.5 w-3.5" /> Hierarchy</TabsTrigger>
        </TabsList>

        <TabsContent value="scores" className="mt-4"><HealthScoresTab /></TabsContent>
        <TabsContent value="duplicates" className="mt-4"><DuplicatesTab /></TabsContent>
        <TabsContent value="hierarchy" className="mt-4"><HierarchyTab /></TabsContent>
      </Tabs>
    </div>
  );
}
