import { useEffect, useRef, useState } from 'react';
import { Bot, Calendar, Search, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useAiPlanningRuns, useRequestAiPlanningRun, useAiPlanningRun,
  useAiQualityAnalyses, useRequestAiQualityAnalysis, useAiQualityAnalysis,
} from '@/hooks/useManufacturing';

const RUN_STATUS: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'secondary' | 'destructive-surface' }> = {
  pending: { label: 'Pending', variant: 'secondary' }, running: { label: 'Running', variant: 'warning-surface' },
  completed: { label: 'Completed', variant: 'success-surface' }, failed: { label: 'Failed', variant: 'destructive-surface' },
};

export default function AiManufacturingPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState('planner');
  const [dialog, setDialog] = useState<{ type: string; id?: string } | null>(null);

  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  const filters = { search: term || undefined };
  const plans = useAiPlanningRuns(filters);
  const analyses = useAiQualityAnalyses(filters);

  useShortcuts([
    { keys: '/', description: 'Search AI runs', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('request_ai_planning') ? [{ keys: 'n', description: 'New request', group: 'Manufacturing', run: () => setDialog({ type: tab === 'planner' ? 'plan' : 'quality' }) }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="AI Manufacturing" description="AI-powered production planning and quality anomaly detection."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'AI Manufacturing' }]}
        actions={<div className="flex gap-2">
          {hasPermission('request_ai_planning') && tab === 'planner' && <Button onClick={() => setDialog({ type: 'plan' })} title={shortcutHint('New plan', 'n')}><Calendar className="mr-2 h-4 w-4" /> Request Plan</Button>}
          {hasPermission('request_ai_quality') && tab === 'quality' && <Button onClick={() => setDialog({ type: 'quality' })} title={shortcutHint('New analysis', 'n')}><ShieldCheck className="mr-2 h-4 w-4" /> Request Analysis</Button>}
        </div>}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-3"><div className="relative w-full max-w-sm"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input ref={searchRef} className="pl-8" placeholder="Search AI runs" aria-label="Search AI runs" title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="planner"><Calendar className="mr-1.5 h-4 w-4" />Production Planner</TabsTrigger>
          <TabsTrigger value="quality"><ShieldCheck className="mr-1.5 h-4 w-4" />Quality Assistant</TabsTrigger>
        </TabsList>

        <TabsContent value="planner" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Run ID</TableHead><TableHead>Status</TableHead><TableHead>Horizon</TableHead><TableHead>Requested</TableHead><TableHead>Completed</TableHead></TableRow></TableHeader>
            <TableBody>
              {plans.rows.map((r) => { const badge = RUN_STATUS[r.status] ?? RUN_STATUS.pending; return (
                <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => setDialog({ type: 'plan-detail', id: r.id })}>
                  <TableCell className="font-mono text-xs">{r.id.slice(0, 8)}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell>{r.horizon_days ? `${r.horizon_days} days` : '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{r.created_at?.slice(0, 16).replace('T', ' ')}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{r.completed_at?.slice(0, 16).replace('T', ' ') ?? '—'}</TableCell>
                </TableRow>
              ); })}
              {!plans.rows.length && <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">{plans.isLoading ? 'Loading...' : 'No planning runs.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={plans.hasNextPage} isFetchingNextPage={plans.isFetchingNextPage} fetchNextPage={plans.fetchNextPage} loaded={plans.rows.length} total={plans.total} noun="runs" />
        </TabsContent>

        <TabsContent value="quality" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Analysis ID</TableHead><TableHead>Status</TableHead><TableHead>Anomalies</TableHead><TableHead>Requested</TableHead><TableHead>Completed</TableHead></TableRow></TableHeader>
            <TableBody>
              {analyses.rows.map((a) => { const badge = RUN_STATUS[a.status] ?? RUN_STATUS.pending; return (
                <TableRow key={a.id} className="erp-table-row cursor-pointer" onClick={() => setDialog({ type: 'quality-detail', id: a.id })}>
                  <TableCell className="font-mono text-xs">{a.id.slice(0, 8)}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell className="tabular-nums">{a.anomaly_count ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{a.created_at?.slice(0, 16).replace('T', ' ')}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{a.completed_at?.slice(0, 16).replace('T', ' ') ?? '—'}</TableCell>
                </TableRow>
              ); })}
              {!analyses.rows.length && <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">{analyses.isLoading ? 'Loading...' : 'No quality analyses.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={analyses.hasNextPage} isFetchingNextPage={analyses.isFetchingNextPage} fetchNextPage={analyses.fetchNextPage} loaded={analyses.rows.length} total={analyses.total} noun="analyses" />
        </TabsContent>
      </Tabs>

      <Dialog open={dialog?.type === 'plan'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle><Bot className="mr-2 inline h-5 w-5" />Request AI Planning Run</DialogTitle><DialogDescription>The AI planner uses demand, capacity, power-outage history and material ETAs to suggest a schedule.</DialogDescription></DialogHeader>
          <PlanForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>

      <Dialog open={dialog?.type === 'quality'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle><Bot className="mr-2 inline h-5 w-5" />Request Quality Analysis</DialogTitle><DialogDescription>The AI quality assistant detects anomalies in measurements, drafts CAPAs, and answers SOP questions.</DialogDescription></DialogHeader>
          <QualityForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>

      <Dialog open={dialog?.type === 'plan-detail'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Planning Run Detail</DialogTitle></DialogHeader>
          {dialog?.id && <PlanDetail id={dialog.id} />}</DialogContent></Dialog>

      <Dialog open={dialog?.type === 'quality-detail'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Quality Analysis Detail</DialogTitle></DialogHeader>
          {dialog?.id && <QualityDetail id={dialog.id} />}</DialogContent></Dialog>
    </div>
  );
}

function PlanForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const request = useRequestAiPlanningRun();
  const [form, setForm] = useState({ horizon_days: '7', notes: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await request.mutateAsync({ horizon_days: Number(form.horizon_days) || 7, notes: form.notes.trim() || undefined }); toast.success('Planning run requested'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="space-y-1.5"><Label htmlFor="ap-horizon">Planning Horizon (days)</Label><Input id="ap-horizon" type="number" min={1} max={90} value={form.horizon_days} onChange={(e) => setForm((f) => ({ ...f, horizon_days: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ap-notes">Notes</Label><Textarea id="ap-notes" rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Special constraints, rush orders..." /></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={request.isPending}>{request.isPending ? 'Requesting...' : 'Request'}</Button></div></form>);
}

function QualityForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const request = useRequestAiQualityAnalysis();
  const [form, setForm] = useState({ notes: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await request.mutateAsync({ notes: form.notes.trim() || undefined }); toast.success('Quality analysis requested'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="space-y-1.5"><Label htmlFor="aq-notes">What to analyse</Label><Textarea id="aq-notes" rows={3} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Anomalies in QC measurements, SOP question..." /></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={request.isPending}>{request.isPending ? 'Requesting...' : 'Request'}</Button></div></form>);
}

function PlanDetail({ id }: { id: string }) {
  const { data, isLoading } = useAiPlanningRun(id);
  if (isLoading) return <p className="py-8 text-center text-sm text-muted-foreground">Loading...</p>;
  if (!data) return <p className="py-8 text-center text-sm text-muted-foreground">Not found.</p>;
  const badge = RUN_STATUS[data.status] ?? RUN_STATUS.pending;
  return (<div className="space-y-4"><div className="flex flex-wrap gap-4 text-sm"><span><strong>Status:</strong> <Badge variant={badge.variant}>{badge.label}</Badge></span><span><strong>Horizon:</strong> {data.horizon_days} days</span><span><strong>Requested:</strong> {data.created_at?.slice(0, 16).replace('T', ' ')}</span>{data.completed_at && <span><strong>Completed:</strong> {data.completed_at.slice(0, 16).replace('T', ' ')}</span>}</div>{data.notes && <div className="text-sm"><strong>Notes:</strong> {data.notes}</div>}{data.result && <div className="rounded-md bg-muted/40 p-4"><h4 className="mb-2 text-sm font-semibold">Plan Result</h4><pre className="max-h-60 overflow-auto whitespace-pre-wrap text-xs">{typeof data.result === 'string' ? data.result : JSON.stringify(data.result, null, 2)}</pre></div>}{data.error && <div className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">{data.error}</div>}</div>);
}

function QualityDetail({ id }: { id: string }) {
  const { data, isLoading } = useAiQualityAnalysis(id);
  if (isLoading) return <p className="py-8 text-center text-sm text-muted-foreground">Loading...</p>;
  if (!data) return <p className="py-8 text-center text-sm text-muted-foreground">Not found.</p>;
  const badge = RUN_STATUS[data.status] ?? RUN_STATUS.pending;
  return (<div className="space-y-4"><div className="flex flex-wrap gap-4 text-sm"><span><strong>Status:</strong> <Badge variant={badge.variant}>{badge.label}</Badge></span>{data.anomaly_count != null && <span><strong>Anomalies:</strong> {data.anomaly_count}</span>}<span><strong>Requested:</strong> {data.created_at?.slice(0, 16).replace('T', ' ')}</span>{data.completed_at && <span><strong>Completed:</strong> {data.completed_at.slice(0, 16).replace('T', ' ')}</span>}</div>{data.notes && <div className="text-sm"><strong>Notes:</strong> {data.notes}</div>}{data.result && <div className="rounded-md bg-muted/40 p-4"><h4 className="mb-2 text-sm font-semibold">Analysis Result</h4><pre className="max-h-60 overflow-auto whitespace-pre-wrap text-xs">{typeof data.result === 'string' ? data.result : JSON.stringify(data.result, null, 2)}</pre></div>}{data.error && <div className="rounded-md bg-destructive/10 p-4 text-sm text-destructive">{data.error}</div>}</div>);
}
