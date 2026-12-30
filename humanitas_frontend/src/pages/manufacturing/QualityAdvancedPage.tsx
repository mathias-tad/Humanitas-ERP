import { useEffect, useRef, useState } from 'react';
import { Plus, Search, FlaskConical, BarChart3, GitBranch } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  useAqlPlans,
  useCreateAqlPlan,
  useUpdateAqlPlan,
  useDeleteAqlPlan,
  useSpcMeasurements,
  useRecordSpcMeasurement,
  useSpcStats,
  useBatchGenealogy,
  useCreateGenealogyLink,
  useLotTrace,
  type AqlPlan,
  type SpcStats,
  type BatchGenealogyLink,
} from '@/hooks/useManufacturing';

const num = (v: string | number | undefined | null) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

// ── AQL Plans Tab ─────────────────────────────────────────────────────────────

function AqlPlansTab() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AqlPlan | null>(null);
  const [form, setForm] = useState<Partial<AqlPlan> & { name?: string }>({});
  const createMut = useCreateAqlPlan();
  const updateMut = useUpdateAqlPlan();
  const deleteMut = useDeleteAqlPlan();

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const list = useAqlPlans({ search: term || undefined });

  const handleCreate = async () => {
    if (!form.name) return;
    try {
      await createMut.mutateAsync({ ...form, name: form.name } as Partial<AqlPlan> & { name: string });
      toast.success('AQL plan created');
      setCreating(false);
      setForm({});
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const openEdit = (plan: AqlPlan) => {
    setEditing(plan);
    setForm({
      name: plan.name,
      inspection_level: plan.inspection_level,
      aql_value: plan.aql_value,
      active: plan.active,
      notes: plan.notes ?? '',
    });
  };

  const handleUpdate = async () => {
    if (!editing) return;
    try {
      await updateMut.mutateAsync({ id: editing.id, ...form });
      toast.success('AQL plan updated');
      setEditing(null);
      setForm({});
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteMut.mutateAsync(id);
      toast.success('AQL plan deleted');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search AQL plans" aria-label="Search AQL plans"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {hasPermission('create_aql_plans') && (
          <Button onClick={() => { setForm({}); setEditing(null); setCreating(true); }}>
            <Plus className="mr-2 h-4 w-4" /> New AQL plan
          </Button>
        )}
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Inspection Level</TableHead>
              <TableHead>AQL Value</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Active</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((r) => (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => hasPermission('edit_aql_plans') && openEdit(r)}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell>{r.inspection_level}</TableCell>
                <TableCell className="tabular-nums">{r.aql_value}</TableCell>
                <TableCell>{r.product_name ?? '—'}</TableCell>
                <TableCell>
                  <Badge variant={r.active ? 'success-surface' : 'secondary'}>{r.active ? 'Active' : 'Inactive'}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  {hasPermission('delete_aql_plans') && (
                    <Button size="sm" variant="ghost" className="text-destructive" onClick={(e) => { e.stopPropagation(); handleDelete(r.id); }}
                      aria-label="Delete plan">Delete</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!list.rows.length && (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                  {list.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <FlaskConical className="h-8 w-8 opacity-40" />
                      No AQL plans found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="AQL plans" />

      <Dialog open={creating || !!editing} onOpenChange={(open) => { if (!open) { setCreating(false); setEditing(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.name}` : 'New AQL plan'}</DialogTitle>
            <DialogDescription>{editing ? 'Update the sampling plan parameters.' : 'Define an acceptance quality limit sampling plan.'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="aql-name">Name</Label>
              <Input id="aql-name" placeholder="Plan name" value={form.name ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="aql-level">Inspection level</Label>
                <Input id="aql-level" placeholder="e.g. II" value={form.inspection_level ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, inspection_level: e.target.value }))} />
              </div>
              <div>
                <Label htmlFor="aql-value">AQL value</Label>
                <Input id="aql-value" placeholder="e.g. 1.0" value={form.aql_value ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, aql_value: e.target.value }))} />
              </div>
            </div>
            <div>
              <Label htmlFor="aql-notes">Notes</Label>
              <Textarea id="aql-notes" placeholder="Optional notes" value={(form.notes as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value || null }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setCreating(false); setEditing(null); }}>Cancel</Button>
            <Button onClick={editing ? handleUpdate : handleCreate}
              disabled={(editing ? updateMut.isPending : createMut.isPending) || !form.name}>
              {(editing ? updateMut.isPending : createMut.isPending) ? 'Saving...' : (editing ? 'Save' : 'Create')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── SPC Measurements Tab ──────────────────────────────────────────────────────

function SpcTab() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [recording, setRecording] = useState(false);
  const [recForm, setRecForm] = useState<{ control_point_id: string; measured_value: string }>({ control_point_id: '', measured_value: '' });
  const [statsId, setStatsId] = useState<string | undefined>();
  const recordMut = useRecordSpcMeasurement();

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const list = useSpcMeasurements({ search: term || undefined });
  const stats = useSpcStats(statsId);

  const handleRecord = async () => {
    if (!recForm.control_point_id || !recForm.measured_value) return;
    try {
      await recordMut.mutateAsync({ control_point_id: recForm.control_point_id, measured_value: Number(recForm.measured_value) });
      toast.success('Measurement recorded');
      setRecording(false);
      setRecForm({ control_point_id: '', measured_value: '' });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search measurements" aria-label="Search measurements"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {hasPermission('create_quality_checks') && (
          <Button onClick={() => setRecording(true)}>
            <Plus className="mr-2 h-4 w-4" /> Record measurement
          </Button>
        )}
      </div>

      {stats.data && <SpcStatsCard stats={stats.data} />}

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Control Point</TableHead>
              <TableHead className="text-right">Value</TableHead>
              <TableHead>Min</TableHead>
              <TableHead>Max</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead>Sample #</TableHead>
              <TableHead>In Spec</TableHead>
              <TableHead>Measured At</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((r) => (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => setStatsId(r.control_point_id)}>
                <TableCell className="font-medium">{r.control_point_name}</TableCell>
                <TableCell className="text-right tabular-nums">{num(r.measured_value)}</TableCell>
                <TableCell className="tabular-nums">{r.measure_min != null ? num(r.measure_min) : '—'}</TableCell>
                <TableCell className="tabular-nums">{r.measure_max != null ? num(r.measure_max) : '—'}</TableCell>
                <TableCell>{r.measure_unit ?? '—'}</TableCell>
                <TableCell className="tabular-nums">{r.sample_number}</TableCell>
                <TableCell>
                  {r.in_spec != null && (
                    <Badge variant={r.in_spec ? 'success-surface' : 'destructive-surface'}>{r.in_spec ? 'Yes' : 'No'}</Badge>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.measured_at?.slice(0, 16).replace('T', ' ')}</TableCell>
              </TableRow>
            ))}
            {!list.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {list.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <BarChart3 className="h-8 w-8 opacity-40" />
                      No SPC measurements found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="measurements" />

      <Dialog open={recording} onOpenChange={setRecording}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record SPC measurement</DialogTitle>
            <DialogDescription>Record a measurement for a control point.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="spc-cp">Control point ID</Label>
              <Input id="spc-cp" placeholder="Control point UUID" value={recForm.control_point_id}
                onChange={(e) => setRecForm((f) => ({ ...f, control_point_id: e.target.value }))} />
            </div>
            <div>
              <Label htmlFor="spc-val">Measured value</Label>
              <Input id="spc-val" type="number" step="any" placeholder="0" value={recForm.measured_value}
                onChange={(e) => setRecForm((f) => ({ ...f, measured_value: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecording(false)}>Cancel</Button>
            <Button onClick={handleRecord} disabled={recordMut.isPending || !recForm.control_point_id || !recForm.measured_value}>
              {recordMut.isPending ? 'Recording...' : 'Record'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SpcStatsCard({ stats }: { stats: SpcStats }) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Mean</CardTitle></CardHeader>
        <CardContent><div className="text-2xl font-bold tabular-nums">{stats.mean.toFixed(3)}</div></CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Std Dev</CardTitle></CardHeader>
        <CardContent><div className="text-2xl font-bold tabular-nums">{stats.std_dev.toFixed(3)}</div></CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">UCL / LCL</CardTitle></CardHeader>
        <CardContent><div className="text-2xl font-bold tabular-nums">{stats.ucl.toFixed(2)} / {stats.lcl.toFixed(2)}</div></CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm text-muted-foreground">Cpk</CardTitle></CardHeader>
        <CardContent><div className="text-2xl font-bold tabular-nums">{stats.cpk != null ? stats.cpk.toFixed(2) : '—'}</div></CardContent>
      </Card>
    </div>
  );
}

// ── Batch Genealogy Tab ───────────────────────────────────────────────────────

function BatchGenealogyTab() {
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [linking, setLinking] = useState(false);
  const [traceId, setTraceId] = useState('');
  const [traceLot, setTraceLot] = useState<string | undefined>();
  const [linkForm, setLinkForm] = useState<{ parent_lot_id: string; child_lot_id: string; link_type: string; quantity: string }>({
    parent_lot_id: '', child_lot_id: '', link_type: 'consumed', quantity: '',
  });
  const createLinkMut = useCreateGenealogyLink();
  const trace = useLotTrace(traceLot);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const list = useBatchGenealogy({ search: term || undefined });

  const LINK_TYPES: BatchGenealogyLink['link_type'][] = ['consumed', 'produced', 'transferred', 'split', 'merged'];

  const handleLink = async () => {
    if (!linkForm.parent_lot_id || !linkForm.child_lot_id) return;
    try {
      await createLinkMut.mutateAsync({
        parent_lot_id: linkForm.parent_lot_id,
        child_lot_id: linkForm.child_lot_id,
        link_type: linkForm.link_type,
        quantity: linkForm.quantity ? Number(linkForm.quantity) : undefined,
      });
      toast.success('Genealogy link created');
      setLinking(false);
      setLinkForm({ parent_lot_id: '', child_lot_id: '', link_type: 'consumed', quantity: '' });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const handleTrace = () => {
    if (traceId.trim()) setTraceLot(traceId.trim());
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input className="pl-8" placeholder="Search genealogy links" aria-label="Search genealogy links"
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {hasPermission('create_quality_checks') && (
          <Button onClick={() => setLinking(true)}>
            <Plus className="mr-2 h-4 w-4" /> Link lots
          </Button>
        )}
      </div>

      {/* Trace section */}
      <Card>
        <CardHeader><CardTitle className="text-sm">Lot Trace</CardTitle></CardHeader>
        <CardContent>
          <div className="flex items-center gap-2">
            <Input placeholder="Enter lot ID to trace" value={traceId}
              onChange={(e) => setTraceId(e.target.value)} className="max-w-sm" />
            <Button onClick={handleTrace} disabled={!traceId.trim()}>Trace</Button>
          </div>
          {trace.data && (
            <div className="mt-4 space-y-2">
              <div className="text-sm font-medium">Upstream ({trace.data.upstream.length})</div>
              {trace.data.upstream.map((l) => (
                <div key={l.id} className="rounded border p-2 text-xs">
                  {l.parent_lot_id} → {l.child_lot_id} ({l.link_type}) {l.quantity ? `qty: ${num(l.quantity)}` : ''}
                </div>
              ))}
              <div className="text-sm font-medium">Downstream ({trace.data.downstream.length})</div>
              {trace.data.downstream.map((l) => (
                <div key={l.id} className="rounded border p-2 text-xs">
                  {l.parent_lot_id} → {l.child_lot_id} ({l.link_type}) {l.quantity ? `qty: ${num(l.quantity)}` : ''}
                </div>
              ))}
              {!trace.data.upstream.length && !trace.data.downstream.length && (
                <div className="text-xs text-muted-foreground">No genealogy links found for this lot.</div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Parent Lot</TableHead>
              <TableHead>Child Lot</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Linked At</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((r) => (
              <TableRow key={r.id} className="erp-table-row">
                <TableCell className="font-mono text-xs">{r.parent_lot_id}</TableCell>
                <TableCell className="font-mono text-xs">{r.child_lot_id}</TableCell>
                <TableCell className="capitalize">{r.link_type}</TableCell>
                <TableCell className="text-right tabular-nums">{r.quantity != null ? num(r.quantity) : '—'}</TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.linked_at?.slice(0, 16).replace('T', ' ')}</TableCell>
              </TableRow>
            ))}
            {!list.rows.length && (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">
                  {list.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <GitBranch className="h-8 w-8 opacity-40" />
                      No genealogy links found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="links" />

      <Dialog open={linking} onOpenChange={setLinking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Link lots</DialogTitle>
            <DialogDescription>Create a genealogy link between two lot/batch IDs.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="gen-parent">Parent lot ID</Label>
              <Input id="gen-parent" placeholder="Parent lot UUID" value={linkForm.parent_lot_id}
                onChange={(e) => setLinkForm((f) => ({ ...f, parent_lot_id: e.target.value }))} />
            </div>
            <div>
              <Label htmlFor="gen-child">Child lot ID</Label>
              <Input id="gen-child" placeholder="Child lot UUID" value={linkForm.child_lot_id}
                onChange={(e) => setLinkForm((f) => ({ ...f, child_lot_id: e.target.value }))} />
            </div>
            <div>
              <Label htmlFor="gen-type">Link type</Label>
              <Select value={linkForm.link_type} onValueChange={(v) => setLinkForm((f) => ({ ...f, link_type: v }))}>
                <SelectTrigger id="gen-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LINK_TYPES.map((t) => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="gen-qty">Quantity (optional)</Label>
              <Input id="gen-qty" type="number" step="any" placeholder="0" value={linkForm.quantity}
                onChange={(e) => setLinkForm((f) => ({ ...f, quantity: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinking(false)}>Cancel</Button>
            <Button onClick={handleLink} disabled={createLinkMut.isPending || !linkForm.parent_lot_id || !linkForm.child_lot_id}>
              {createLinkMut.isPending ? 'Linking...' : 'Create link'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────

export default function QualityAdvancedPage() {
  useShortcuts([]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Advanced Quality"
        description="AQL sampling, SPC monitoring, and batch genealogy."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Quality Advanced' }]}
      />
      <ActiveScopeBanner />

      <Tabs defaultValue="aql" className="space-y-4">
        <TabsList>
          <TabsTrigger value="aql">AQL Plans</TabsTrigger>
          <TabsTrigger value="spc">SPC Measurements</TabsTrigger>
          <TabsTrigger value="genealogy">Batch Genealogy</TabsTrigger>
        </TabsList>
        <TabsContent value="aql"><AqlPlansTab /></TabsContent>
        <TabsContent value="spc"><SpcTab /></TabsContent>
        <TabsContent value="genealogy"><BatchGenealogyTab /></TabsContent>
      </Tabs>
    </div>
  );
}
