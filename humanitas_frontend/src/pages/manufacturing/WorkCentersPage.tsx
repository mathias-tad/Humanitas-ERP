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
  type WorkCenterStatus,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const STATUS_BADGE: Record<WorkCenterStatus, 'success-surface' | 'warning-surface' | 'secondary'> = {
  active: 'success-surface',
  maintenance: 'warning-surface',
  inactive: 'secondary',
};

const STATUS_LABELS: Record<WorkCenterStatus, string> = {
  active: 'Active',
  maintenance: 'Maintenance',
  inactive: 'Inactive',
};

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
    status: statusFilter !== ALL ? (statusFilter as WorkCenterStatus) : undefined,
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
            <SelectItem value={ALL}>All statuses</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="maintenance">Maintenance</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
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
                <TableCell className="text-right tabular-nums">{wc.capacity}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(wc.time_efficiency)}</TableCell>
                <TableCell className="text-right tabular-nums">{money(wc.costs_per_hour)}</TableCell>
                <TableCell>
                  <Badge variant={STATUS_BADGE[wc.status]}>{STATUS_LABELS[wc.status]}</Badge>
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
  const [form, setForm] = useState<WorkCenterInput>({
    name: initial?.name ?? '',
    code: initial?.code ?? '',
    capacity: initial?.capacity ?? 1,
    time_efficiency: initial ? Number(initial.time_efficiency) : 100,
    costs_per_hour: initial ? Number(initial.costs_per_hour) : 0,
    status: initial?.status ?? 'active',
    notes: initial?.notes ?? '',
    company_id: initial?.company_id ?? null,
    branch_id: initial?.branch_id ?? null,
  });

  const saving = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (initial) {
        await update.mutateAsync({ id: initial.id, input: form });
        toast.success('Work center updated');
      } else {
        await create.mutateAsync(form);
        toast.success('Work center created');
      }
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wc-name">Name</Label>
          <Input id="wc-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-code">Code</Label>
          <Input id="wc-code" required value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-capacity">Capacity</Label>
          <Input id="wc-capacity" type="number" min={1} required value={form.capacity} onChange={(e) => setForm((f) => ({ ...f, capacity: Number(e.target.value) }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-efficiency">Time efficiency (%)</Label>
          <Input id="wc-efficiency" type="number" min={0} max={200} step={1} value={form.time_efficiency} onChange={(e) => setForm((f) => ({ ...f, time_efficiency: Number(e.target.value) }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-cost">Cost per hour</Label>
          <Input id="wc-cost" type="number" min={0} step={0.01} value={form.costs_per_hour} onChange={(e) => setForm((f) => ({ ...f, costs_per_hour: Number(e.target.value) }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-status">Status</Label>
          <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v as WorkCenterStatus }))}>
            <SelectTrigger id="wc-status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="maintenance">Maintenance</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="wc-notes">Notes</Label>
        <Textarea id="wc-notes" rows={3} value={form.notes ?? ''} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value || null }))} />
      </div>
      <CompanyBranchSelect
        companyId={form.company_id}
        onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))}
        branchId={form.branch_id}
        onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))}
        showBranch
      />
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save changes' : 'Create'}</Button>
      </div>
    </form>
  );
}
