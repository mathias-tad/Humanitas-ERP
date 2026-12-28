import { useEffect, useRef, useState } from 'react';
import { Plus, Search } from 'lucide-react';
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
import { Switch } from '@/components/ui/switch';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useInfiniteWorkCenters,
  useCreateWorkCenter,
  useUpdateWorkCenter,
  type WorkCenter,
  type WorkCenterInput,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const pct = (v: string | number | undefined) => `${Number(v ?? 100).toFixed(0)}%`;
const money = (v: string | number | undefined) => Number(v ?? 0).toFixed(2);

export default function WorkCentersPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [editing, setEditing] = useState<WorkCenter | 'new' | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    active_only: statusFilter === 'active' ? true : undefined,
  };
  const workCenters = useInfiniteWorkCenters(filters);

  useShortcuts([
    { keys: '/', description: 'Search work centers', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_work_centers')
      ? [{ keys: 'n', description: 'New work center', group: 'Manufacturing', run: () => setEditing('new') }]
      : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Work Centers"
        description="Machines or stations on the production floor where operations are performed."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Work Centers' }]}
        actions={
          hasPermission('create_work_centers') ? (
            <Button onClick={() => setEditing('new')} title={shortcutHint('New work center', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New work center
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            ref={searchRef}
            className="pl-8"
            placeholder="Search work centers"
            aria-label="Search work centers"
            title={shortcutHint('Search work centers', '/')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-44" aria-label="Status filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All work centers</SelectItem>
            <SelectItem value="active">Active only</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Code</TableHead>
              <TableHead className="text-right">Capacity</TableHead>
              <TableHead className="text-right">Efficiency</TableHead>
              <TableHead className="text-right">Cost / hr</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {workCenters.rows.map((wc) => (
              <TableRow
                key={wc.id}
                className="erp-table-row cursor-pointer"
                tabIndex={0}
                onClick={() => hasPermission('edit_work_centers') && setEditing(wc)}
                onKeyDown={(e) => e.key === 'Enter' && hasPermission('edit_work_centers') && setEditing(wc)}
              >
                <TableCell className="font-medium">{wc.name}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{wc.code}</TableCell>
                <TableCell className="text-right tabular-nums">{Number(wc.capacity).toLocaleString()}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(wc.time_efficiency)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(wc.cost_per_hour)}</TableCell>
                <TableCell>
                  <Badge variant={wc.active ? 'success-surface' : 'secondary'}>{wc.active ? 'Active' : 'Archived'}</Badge>
                </TableCell>
                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  {hasPermission('edit_work_centers') && (
                    <Button size="sm" variant="ghost" onClick={() => setEditing(wc)}>
                      Edit
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!workCenters.rows.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {workCenters.isLoading ? 'Loading...' : 'No work centers yet.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <LoadMore
        hasNextPage={!!workCenters.hasNextPage}
        isFetchingNextPage={workCenters.isFetchingNextPage}
        fetchNextPage={workCenters.fetchNextPage}
        loaded={workCenters.rows.length}
        total={workCenters.total}
        noun="work centers"
      />

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === 'new' ? 'New work center' : 'Edit work center'}</DialogTitle>
            <DialogDescription>
              {editing === 'new'
                ? 'Add a machine or station to the production floor.'
                : 'Update work center details.'}
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <WorkCenterForm
              initial={editing === 'new' ? undefined : editing}
              onDone={() => setEditing(null)}
              onCancel={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WorkCenterForm({
  initial,
  onDone,
  onCancel,
}: {
  initial?: WorkCenter;
  onDone: () => void;
  onCancel: () => void;
}) {
  const create = useCreateWorkCenter();
  const update = useUpdateWorkCenter();
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    code: initial?.code ?? '',
    capacity: initial ? Number(initial.capacity) : 1,
    time_efficiency: initial ? Number(initial.time_efficiency) : 100,
    oee_target: initial ? Number(initial.oee_target) : 90,
    cost_per_hour: initial ? Number(initial.cost_per_hour) : 0,
    setup_time: initial ? Number(initial.setup_time) : 0,
    cleanup_time: initial ? Number(initial.cleanup_time) : 0,
    active: initial?.active ?? true,
    description: initial?.description ?? '',
    company_id: initial?.company_id ?? null as string | null,
    branch_id: initial?.branch_id ?? null as string | null,
  });

  const saving = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: WorkCenterInput = {
      name: form.name.trim(),
      code: form.code.trim() || undefined,
      capacity: form.capacity,
      time_efficiency: form.time_efficiency,
      oee_target: form.oee_target,
      cost_per_hour: form.cost_per_hour,
      setup_time: form.setup_time,
      cleanup_time: form.cleanup_time,
      description: form.description.trim() || undefined,
    };
    try {
      if (initial) {
        await update.mutateAsync({ id: initial.id, input: { ...body, active: form.active } });
        toast.success('Work center updated');
      } else {
        await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id });
        toast.success('Work center created');
      }
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const numField = (id: string, label: string, key: 'capacity' | 'time_efficiency' | 'oee_target' | 'cost_per_hour' | 'setup_time' | 'cleanup_time', step: number, min = 0) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" min={min} step={step} value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: Number(e.target.value) }))} />
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wc-name">Name</Label>
          <Input id="wc-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-code">Code</Label>
          <Input id="wc-code" value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} placeholder="ASM-1" />
        </div>
        {numField('wc-capacity', 'Capacity (parallel units)', 'capacity', 1, 0)}
        {numField('wc-efficiency', 'Time efficiency (%)', 'time_efficiency', 1)}
        {numField('wc-oee', 'OEE target (%)', 'oee_target', 1)}
        {numField('wc-cost', 'Cost per hour', 'cost_per_hour', 0.01)}
        {numField('wc-setup', 'Setup time (minutes)', 'setup_time', 1)}
        {numField('wc-cleanup', 'Cleanup time (minutes)', 'cleanup_time', 1)}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="wc-notes">Description</Label>
        <Textarea id="wc-notes" rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      {initial ? (
        <div className="flex items-center gap-2">
          <Switch id="wc-active" checked={form.active} onCheckedChange={(v: boolean) => setForm((f) => ({ ...f, active: v }))} />
          <Label htmlFor="wc-active" className="font-normal">Active (can take new operations)</Label>
        </div>
      ) : (
        <CompanyBranchSelect
          companyId={form.company_id}
          onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))}
          branchId={form.branch_id}
          onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))}
          showBranch
        />
      )}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save changes' : 'Create'}</Button>
      </div>
    </form>
  );
}
