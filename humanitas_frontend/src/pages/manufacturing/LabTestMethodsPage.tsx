import { useEffect, useRef, useState } from 'react';
import { Beaker, FlaskConical, Plus, Search, Trash2, Microscope, Archive } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useLabTestMethods,
  useCreateLabTestMethod,
  useUpdateLabTestMethod,
  useDeleteLabTestMethod,
  useLabSpecifications,
  useCreateLabSpecification,
  useUpdateLabSpecification,
  useDeleteLabSpecification,
  useStabilityStudies,
  useCreateStabilityStudy,
  useUpdateStabilityStudy,
  useRetainedSamples,
  useCreateRetainedSample,
  useUpdateRetainedSample,
  useDisposeRetainedSample,
  type LabTestMethod,
  type LabSpecification,
  type StabilityStudy,
  type RetainedSample,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const CATEGORY_LABELS: Record<string, string> = {
  chemical: 'Chemical',
  physical: 'Physical',
  microbiological: 'Microbiological',
  organoleptic: 'Organoleptic',
};

const SAMPLE_STATUS: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'destructive-surface' | 'secondary' }> = {
  stored: { label: 'Stored', variant: 'success-surface' },
  tested: { label: 'Tested', variant: 'warning-surface' },
  disposed: { label: 'Disposed', variant: 'secondary' },
};

export default function LabTestMethodsPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState('methods');
  const [catFilter, setCatFilter] = useState<string>(ALL);
  const [editing, setEditing] = useState<LabTestMethod | 'new' | null>(null);
  const [editingSpec, setEditingSpec] = useState<LabSpecification | 'new' | null>(null);
  const [editingStudy, setEditingStudy] = useState<StabilityStudy | 'new' | null>(null);
  const [editingSample, setEditingSample] = useState<RetainedSample | 'new' | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = { search: term || undefined, category: catFilter !== ALL ? catFilter : undefined };
  const methods = useLabTestMethods(filters);
  const specs = useLabSpecifications(filters);
  const studies = useStabilityStudies(filters);
  const samples = useRetainedSamples(filters);

  useShortcuts([
    { keys: '/', description: 'Search lab records', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_lab_tests')
      ? [{ keys: 'n', description: 'New record', group: 'Manufacturing', run: () => {
            if (tab === 'methods') setEditing('new');
            else if (tab === 'specifications') setEditingSpec('new');
            else if (tab === 'stability') setEditingStudy('new');
            else setEditingSample('new');
          } }]
      : []),
  ]);

  const getNewAction = () => {
    if (!hasPermission('create_lab_tests')) return undefined;
    const actions: Record<string, () => void> = {
      methods: () => setEditing('new'),
      specifications: () => setEditingSpec('new'),
      stability: () => setEditingStudy('new'),
      samples: () => setEditingSample('new'),
    };
    return (
      <Button onClick={actions[tab]} title={shortcutHint('New record', 'n')}>
        <Plus className="mr-2 h-4 w-4" /> New
      </Button>
    );
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Lab Information (LIMS)"
        description="Manage test methods, specifications, stability studies and retained samples."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Lab Information' }]}
        actions={getNewAction()}
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search lab records" aria-label="Search lab records"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {tab === 'methods' && (
          <Select value={catFilter} onValueChange={setCatFilter}>
            <SelectTrigger className="w-44" aria-label="Category"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {Object.entries(CATEGORY_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="methods"><Beaker className="mr-1.5 h-4 w-4" />Test Methods</TabsTrigger>
          <TabsTrigger value="specifications"><FlaskConical className="mr-1.5 h-4 w-4" />Specifications</TabsTrigger>
          <TabsTrigger value="stability"><Microscope className="mr-1.5 h-4 w-4" />Stability Studies</TabsTrigger>
          <TabsTrigger value="samples"><Archive className="mr-1.5 h-4 w-4" />Retained Samples</TabsTrigger>
        </TabsList>

        <TabsContent value="methods" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Equipment</TableHead>
                  <TableHead>Standard Ref</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {methods.rows.map((m) => (
                  <TableRow key={m.id} className="erp-table-row cursor-pointer" onClick={() => setEditing(m)}>
                    <TableCell className="font-mono text-xs">{m.code}</TableCell>
                    <TableCell className="font-medium">{m.name}</TableCell>
                    <TableCell><Badge variant="secondary">{CATEGORY_LABELS[m.category] ?? m.category}</Badge></TableCell>
                    <TableCell>{m.equipment ?? '—'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{m.standard_reference ?? '—'}</TableCell>
                    <TableCell className="text-right">
                      {hasPermission('delete_lab_tests') && (
                        <DeleteTestMethodButton id={m.id} />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
                {!methods.rows.length && (
                  <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                    {methods.isLoading ? 'Loading...' : <div className="flex flex-col items-center gap-2"><Beaker className="h-8 w-8 opacity-40" />No test methods found.</div>}
                  </TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={methods.hasNextPage} isFetchingNextPage={methods.isFetchingNextPage}
            fetchNextPage={methods.fetchNextPage} loaded={methods.rows.length} total={methods.total} noun="test methods" />
        </TabsContent>

        <TabsContent value="specifications" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Parameter</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Test Method</TableHead>
                  <TableHead className="text-right">Min</TableHead>
                  <TableHead className="text-right">Target</TableHead>
                  <TableHead className="text-right">Max</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {specs.rows.map((s) => (
                  <TableRow key={s.id} className="erp-table-row cursor-pointer" onClick={() => setEditingSpec(s)}>
                    <TableCell className="font-medium">{s.parameter}</TableCell>
                    <TableCell>{s.product_name ?? s.product_id}</TableCell>
                    <TableCell>{s.test_method_name ?? s.test_method_id}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.min_value ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.target_value ?? '—'}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.max_value ?? '—'}</TableCell>
                    <TableCell>{s.unit ?? '—'}</TableCell>
                    <TableCell className="text-right">
                      {hasPermission('delete_lab_tests') && <DeleteSpecButton id={s.id} />}
                    </TableCell>
                  </TableRow>
                ))}
                {!specs.rows.length && (
                  <TableRow><TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                    {specs.isLoading ? 'Loading...' : 'No specifications found.'}
                  </TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={specs.hasNextPage} isFetchingNextPage={specs.isFetchingNextPage}
            fetchNextPage={specs.fetchNextPage} loaded={specs.rows.length} total={specs.total} noun="specifications" />
        </TabsContent>

        <TabsContent value="stability" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead>Condition</TableHead>
                  <TableHead>Start Date</TableHead>
                  <TableHead>Duration (months)</TableHead>
                  <TableHead>Protocol</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {studies.rows.map((st) => (
                  <TableRow key={st.id} className="erp-table-row cursor-pointer" onClick={() => setEditingStudy(st)}>
                    <TableCell className="font-medium">{st.product_name ?? st.product_id}</TableCell>
                    <TableCell className="font-mono text-xs">{st.batch_number}</TableCell>
                    <TableCell>{st.condition}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{st.start_date?.slice(0, 10) ?? '—'}</TableCell>
                    <TableCell className="tabular-nums">{st.duration_months}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{st.protocol ?? '—'}</TableCell>
                  </TableRow>
                ))}
                {!studies.rows.length && (
                  <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                    {studies.isLoading ? 'Loading...' : 'No stability studies found.'}
                  </TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={studies.hasNextPage} isFetchingNextPage={studies.isFetchingNextPage}
            fetchNextPage={studies.fetchNextPage} loaded={studies.rows.length} total={studies.total} noun="studies" />
        </TabsContent>

        <TabsContent value="samples" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Batch</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Qty</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Collected</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {samples.rows.map((sa) => {
                  const badge = SAMPLE_STATUS[sa.status] ?? SAMPLE_STATUS.stored;
                  return (
                    <TableRow key={sa.id} className="erp-table-row cursor-pointer" onClick={() => setEditingSample(sa)}>
                      <TableCell className="font-mono text-xs">{sa.batch_number}</TableCell>
                      <TableCell className="font-medium">{sa.product_name ?? sa.product_id}</TableCell>
                      <TableCell className="tabular-nums">{sa.quantity}</TableCell>
                      <TableCell>{sa.unit ?? '—'}</TableCell>
                      <TableCell>{sa.storage_location ?? '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{sa.collection_date?.slice(0, 10) ?? '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{sa.expiry_date?.slice(0, 10) ?? '—'}</TableCell>
                      <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                    </TableRow>
                  );
                })}
                {!samples.rows.length && (
                  <TableRow><TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                    {samples.isLoading ? 'Loading...' : 'No retained samples found.'}
                  </TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={samples.hasNextPage} isFetchingNextPage={samples.isFetchingNextPage}
            fetchNextPage={samples.fetchNextPage} loaded={samples.rows.length} total={samples.total} noun="samples" />
        </TabsContent>
      </Tabs>

      {/* Test Method Dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === 'new' ? 'New test method' : 'Edit test method'}</DialogTitle>
            <DialogDescription>Define a laboratory test method.</DialogDescription>
          </DialogHeader>
          {editing && <TestMethodForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>

      {/* Specification Dialog */}
      <Dialog open={!!editingSpec} onOpenChange={(o) => !o && setEditingSpec(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingSpec === 'new' ? 'New specification' : 'Edit specification'}</DialogTitle>
            <DialogDescription>Define quality specification limits.</DialogDescription>
          </DialogHeader>
          {editingSpec && <SpecForm initial={editingSpec === 'new' ? undefined : editingSpec} onDone={() => setEditingSpec(null)} onCancel={() => setEditingSpec(null)} />}
        </DialogContent>
      </Dialog>

      {/* Stability Study Dialog */}
      <Dialog open={!!editingStudy} onOpenChange={(o) => !o && setEditingStudy(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingStudy === 'new' ? 'New stability study' : 'Edit stability study'}</DialogTitle>
            <DialogDescription>Track product stability over time.</DialogDescription>
          </DialogHeader>
          {editingStudy && <StabilityForm initial={editingStudy === 'new' ? undefined : editingStudy} onDone={() => setEditingStudy(null)} onCancel={() => setEditingStudy(null)} />}
        </DialogContent>
      </Dialog>

      {/* Retained Sample Dialog */}
      <Dialog open={!!editingSample} onOpenChange={(o) => !o && setEditingSample(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingSample === 'new' ? 'New retained sample' : 'Edit retained sample'}</DialogTitle>
            <DialogDescription>Record a retained sample for future reference.</DialogDescription>
          </DialogHeader>
          {editingSample && <SampleForm initial={editingSample === 'new' ? undefined : editingSample} onDone={() => setEditingSample(null)} onCancel={() => setEditingSample(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeleteTestMethodButton({ id }: { id: string }) {
  const del = useDeleteLabTestMethod();
  return (
    <Button size="sm" variant="ghost" aria-label="Delete test method" onClick={(e) => {
      e.stopPropagation();
      if (!confirm('Delete this test method?')) return;
      del.mutate(id, { onSuccess: () => toast.success('Deleted'), onError: (e) => toast.error(errorMessage(e)) });
    }}><Trash2 className="h-3.5 w-3.5" /></Button>
  );
}

function DeleteSpecButton({ id }: { id: string }) {
  const del = useDeleteLabSpecification();
  return (
    <Button size="sm" variant="ghost" aria-label="Delete specification" onClick={(e) => {
      e.stopPropagation();
      if (!confirm('Delete this specification?')) return;
      del.mutate(id, { onSuccess: () => toast.success('Deleted'), onError: (e) => toast.error(errorMessage(e)) });
    }}><Trash2 className="h-3.5 w-3.5" /></Button>
  );
}

function TestMethodForm({ initial, onDone, onCancel }: { initial?: LabTestMethod; onDone: () => void; onCancel: () => void }) {
  const create = useCreateLabTestMethod();
  const update = useUpdateLabTestMethod();
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    code: initial?.code ?? '',
    description: initial?.description ?? '',
    category: initial?.category ?? 'chemical',
    equipment: initial?.equipment ?? '',
    standard_reference: initial?.standard_reference ?? '',
    company_id: initial?.company_id ?? null as string | null,
    branch_id: initial?.branch_id ?? null as string | null,
  });
  const saving = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { name: form.name.trim(), code: form.code.trim(), description: form.description.trim() || undefined, category: form.category, equipment: form.equipment.trim() || undefined, standard_reference: form.standard_reference.trim() || undefined };
    try {
      if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); }
      else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); }
      onDone();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="tm-name">Name</Label><Input id="tm-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="tm-code">Code</Label><Input id="tm-code" required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} /></div>
        <div className="space-y-1.5">
          <Label htmlFor="tm-cat">Category</Label>
          <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v as typeof form.category }))}>
            <SelectTrigger id="tm-cat"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(CATEGORY_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label htmlFor="tm-eq">Equipment</Label><Input id="tm-eq" value={form.equipment} onChange={(e) => setForm((f) => ({ ...f, equipment: e.target.value }))} /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="tm-ref">Standard Reference</Label><Input id="tm-ref" value={form.standard_reference} onChange={(e) => setForm((f) => ({ ...f, standard_reference: e.target.value }))} /></div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="tm-desc">Description</Label><Textarea id="tm-desc" rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} /></div>
      {!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save changes' : 'Create'}</Button>
      </div>
    </form>
  );
}

function SpecForm({ initial, onDone, onCancel }: { initial?: LabSpecification; onDone: () => void; onCancel: () => void }) {
  const create = useCreateLabSpecification();
  const update = useUpdateLabSpecification();
  const [form, setForm] = useState({
    product_id: initial?.product_id ?? '',
    test_method_id: initial?.test_method_id ?? '',
    parameter: initial?.parameter ?? '',
    min_value: initial?.min_value ?? '',
    max_value: initial?.max_value ?? '',
    target_value: initial?.target_value ?? '',
    unit: initial?.unit ?? '',
    company_id: initial?.company_id ?? null as string | null,
    branch_id: initial?.branch_id ?? null as string | null,
  });
  const saving = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { product_id: form.product_id, test_method_id: form.test_method_id || undefined, parameter: form.parameter.trim(), min_value: form.min_value || undefined, max_value: form.max_value || undefined, target_value: form.target_value || undefined, unit: form.unit.trim() || undefined };
    try {
      if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); }
      else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); }
      onDone();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="sp-prod">Product ID</Label><Input id="sp-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="sp-tm">Test Method ID</Label><Input id="sp-tm" value={form.test_method_id} onChange={(e) => setForm((f) => ({ ...f, test_method_id: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="sp-param">Parameter</Label><Input id="sp-param" required value={form.parameter} onChange={(e) => setForm((f) => ({ ...f, parameter: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="sp-unit">Unit</Label><Input id="sp-unit" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="sp-min">Min Value</Label><Input id="sp-min" type="number" step="any" value={form.min_value} onChange={(e) => setForm((f) => ({ ...f, min_value: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="sp-target">Target Value</Label><Input id="sp-target" type="number" step="any" value={form.target_value} onChange={(e) => setForm((f) => ({ ...f, target_value: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="sp-max">Max Value</Label><Input id="sp-max" type="number" step="any" value={form.max_value} onChange={(e) => setForm((f) => ({ ...f, max_value: e.target.value }))} /></div>
      </div>
      {!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save changes' : 'Create'}</Button>
      </div>
    </form>
  );
}

function StabilityForm({ initial, onDone, onCancel }: { initial?: StabilityStudy; onDone: () => void; onCancel: () => void }) {
  const create = useCreateStabilityStudy();
  const update = useUpdateStabilityStudy();
  const [form, setForm] = useState({
    product_id: initial?.product_id ?? '',
    batch_number: initial?.batch_number ?? '',
    condition: initial?.condition ?? '',
    start_date: initial?.start_date?.slice(0, 10) ?? '',
    duration_months: initial?.duration_months ?? 12,
    protocol: initial?.protocol ?? '',
    company_id: initial?.company_id ?? null as string | null,
    branch_id: initial?.branch_id ?? null as string | null,
  });
  const saving = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { product_id: form.product_id, batch_number: form.batch_number.trim(), condition: form.condition.trim(), start_date: form.start_date || undefined, duration_months: Number(form.duration_months), protocol: form.protocol.trim() || undefined };
    try {
      if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); }
      else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); }
      onDone();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="ss-prod">Product ID</Label><Input id="ss-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="ss-batch">Batch Number</Label><Input id="ss-batch" required value={form.batch_number} onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="ss-cond">Condition</Label><Input id="ss-cond" required value={form.condition} onChange={(e) => setForm((f) => ({ ...f, condition: e.target.value }))} placeholder="e.g. 25°C / 60% RH" /></div>
        <div className="space-y-1.5"><Label htmlFor="ss-dur">Duration (months)</Label><Input id="ss-dur" type="number" min={1} value={form.duration_months} onChange={(e) => setForm((f) => ({ ...f, duration_months: Number(e.target.value) }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="ss-start">Start Date</Label><DateInput id="ss-start" value={form.start_date} onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="ss-proto">Protocol</Label><Input id="ss-proto" value={form.protocol} onChange={(e) => setForm((f) => ({ ...f, protocol: e.target.value }))} /></div>
      </div>
      {!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save changes' : 'Create'}</Button>
      </div>
    </form>
  );
}

function SampleForm({ initial, onDone, onCancel }: { initial?: RetainedSample; onDone: () => void; onCancel: () => void }) {
  const { hasPermission } = useAuth();
  const create = useCreateRetainedSample();
  const update = useUpdateRetainedSample();
  const dispose = useDisposeRetainedSample();
  const [form, setForm] = useState({
    batch_number: initial?.batch_number ?? '',
    product_id: initial?.product_id ?? '',
    quantity: initial?.quantity ?? '',
    unit: initial?.unit ?? '',
    storage_location: initial?.storage_location ?? '',
    collection_date: initial?.collection_date?.slice(0, 10) ?? '',
    expiry_date: initial?.expiry_date?.slice(0, 10) ?? '',
    company_id: initial?.company_id ?? null as string | null,
    branch_id: initial?.branch_id ?? null as string | null,
  });
  const saving = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { batch_number: form.batch_number.trim(), product_id: form.product_id, quantity: form.quantity, unit: form.unit.trim() || undefined, storage_location: form.storage_location.trim() || undefined, collection_date: form.collection_date || undefined, expiry_date: form.expiry_date || undefined };
    try {
      if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); }
      else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); }
      onDone();
    } catch (err) { toast.error(errorMessage(err)); }
  };

  const handleDispose = async () => {
    if (!initial || !confirm('Dispose this retained sample?')) return;
    try { await dispose.mutateAsync({ id: initial.id, reason: 'Manual disposal' }); toast.success('Sample disposed'); onDone(); }
    catch (err) { toast.error(errorMessage(err)); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="rs-batch">Batch Number</Label><Input id="rs-batch" required value={form.batch_number} onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="rs-prod">Product ID</Label><Input id="rs-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="rs-qty">Quantity</Label><Input id="rs-qty" type="number" step="any" min={0} required value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="rs-unit">Unit</Label><Input id="rs-unit" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="rs-loc">Storage Location</Label><Input id="rs-loc" value={form.storage_location} onChange={(e) => setForm((f) => ({ ...f, storage_location: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="rs-coll">Collection Date</Label><DateInput id="rs-coll" value={form.collection_date} onChange={(e) => setForm((f) => ({ ...f, collection_date: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="rs-exp">Expiry Date</Label><DateInput id="rs-exp" value={form.expiry_date} onChange={(e) => setForm((f) => ({ ...f, expiry_date: e.target.value }))} /></div>
      </div>
      {!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}
      <div className="flex justify-end gap-2 pt-2">
        {initial && initial.status !== 'disposed' && hasPermission('delete_lab_tests') && (
          <Button type="button" variant="destructive" onClick={handleDispose} disabled={dispose.isPending}>{dispose.isPending ? 'Disposing...' : 'Dispose'}</Button>
        )}
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save changes' : 'Create'}</Button>
      </div>
    </form>
  );
}
