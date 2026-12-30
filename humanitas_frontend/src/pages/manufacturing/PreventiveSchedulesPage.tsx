import { useEffect, useRef, useState } from 'react';
import { CalendarClock, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  usePreventiveSchedules,
  useDueSchedules,
  useCreatePreventiveSchedule,
  useUpdatePreventiveSchedule,
  useDeletePreventiveSchedule,
  type PreventiveSchedule,
  type PreventiveScheduleInput,
} from '@/hooks/useManufacturing';

export default function PreventiveSchedulesPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState<'all' | 'due'>('all');
  const [editing, setEditing] = useState<PreventiveSchedule | 'new' | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: Record<string, string | number | boolean | null | undefined> = { search: term || undefined };
  const schedules = usePreventiveSchedules(filters);
  const { data: dueSchedules } = useDueSchedules();

  useShortcuts([
    { keys: '/', description: 'Search schedules', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_preventive_schedules')
      ? [{ keys: 'n', description: 'New schedule', group: 'Manufacturing', run: () => setEditing('new') }]
      : []),
  ]);

  const displayRows = tab === 'due' ? (dueSchedules ?? []) : schedules.rows;

  const isOverdue = (nextDue: string) => {
    const d = new Date(nextDue);
    return d < new Date();
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Preventive Schedules"
        description="Schedule recurring maintenance to prevent breakdowns."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Preventive Schedules' }]}
        actions={
          hasPermission('create_preventive_schedules') ? (
            <Button onClick={() => setEditing('new')} title={shortcutHint('New schedule', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New schedule
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search schedules" aria-label="Search schedules"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-1 rounded-lg border p-0.5">
          <Button size="sm" variant={tab === 'all' ? 'default' : 'ghost'} onClick={() => setTab('all')}>All Schedules</Button>
          <Button size="sm" variant={tab === 'due' ? 'default' : 'ghost'} onClick={() => setTab('due')}>
            Due Now {dueSchedules?.length ? `(${dueSchedules.length})` : ''}
          </Button>
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Equipment</TableHead>
              <TableHead className="text-right">Frequency (days)</TableHead>
              <TableHead>Last Performed</TableHead>
              <TableHead>Next Due</TableHead>
              <TableHead>Active</TableHead>
              <TableHead>Created</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {displayRows.map((s) => (
              <TableRow key={s.id} className="erp-table-row cursor-pointer" tabIndex={0}
                onClick={() => hasPermission('edit_preventive_schedules') && setEditing(s)}
                onKeyDown={(e) => e.key === 'Enter' && hasPermission('edit_preventive_schedules') && setEditing(s)}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell>{s.equipment_name ?? '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{s.frequency_days}</TableCell>
                <TableCell className="whitespace-nowrap text-xs">{s.last_performed?.slice(0, 10) ?? '—'}</TableCell>
                <TableCell className="whitespace-nowrap text-xs">
                  <span className={isOverdue(s.next_due) ? 'text-destructive font-medium' : ''}>
                    {s.next_due.slice(0, 10)}
                  </span>
                  {isOverdue(s.next_due) && <Badge variant="destructive-surface" className="ml-1 text-[10px]">Overdue</Badge>}
                </TableCell>
                <TableCell><Badge variant={s.active ? 'success-surface' : 'secondary'}>{s.active ? 'Active' : 'Inactive'}</Badge></TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{s.created_at.slice(0, 10)}</TableCell>
                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  {hasPermission('delete_preventive_schedules') && (
                    <DeleteScheduleButton id={s.id} />
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!displayRows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {schedules.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <CalendarClock className="h-8 w-8 opacity-40" />
                      {tab === 'due' ? 'No schedules due right now.' : 'No preventive schedules found.'}
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {tab === 'all' && (
        <LoadMore hasNextPage={schedules.hasNextPage} isFetchingNextPage={schedules.isFetchingNextPage}
          fetchNextPage={schedules.fetchNextPage} loaded={schedules.rows.length} total={schedules.total} noun="schedules" />
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === 'new' ? 'New preventive schedule' : 'Edit schedule'}</DialogTitle>
            <DialogDescription>{editing === 'new' ? 'Set up a recurring maintenance schedule.' : 'Update schedule details.'}</DialogDescription>
          </DialogHeader>
          {editing && (
            <ScheduleForm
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

function ScheduleForm({ initial, onDone, onCancel }: { initial?: PreventiveSchedule; onDone: () => void; onCancel: () => void }) {
  const create = useCreatePreventiveSchedule();
  const update = useUpdatePreventiveSchedule();
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    equipment_id: initial?.equipment_id ?? '',
    frequency_days: initial?.frequency_days ?? 30,
    last_performed: initial?.last_performed?.slice(0, 10) ?? '',
    description: initial?.description ?? '',
    active: initial?.active ?? true,
    company_id: null as string | null,
    branch_id: null as string | null,
  });
  const saving = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: PreventiveScheduleInput = {
      name: form.name.trim(),
      equipment_id: form.equipment_id,
      frequency_days: form.frequency_days,
      last_performed: form.last_performed || undefined,
      description: form.description || undefined,
      active: form.active,
    };
    try {
      if (initial) {
        await update.mutateAsync({ id: initial.id, ...body });
        toast.success('Schedule updated');
      } else {
        await create.mutateAsync(body);
        toast.success('Schedule created');
      }
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="ps-name">Name</Label>
        <Input id="ps-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ps-equip">Equipment ID</Label>
        <Input id="ps-equip" required value={form.equipment_id} onChange={(e) => setForm((f) => ({ ...f, equipment_id: e.target.value }))} placeholder="Equipment UUID" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ps-freq">Frequency (days)</Label>
          <Input id="ps-freq" type="number" min={1} required value={form.frequency_days} onChange={(e) => setForm((f) => ({ ...f, frequency_days: Number(e.target.value) }))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ps-last">Last Performed</Label>
          <DateInput id="ps-last" value={form.last_performed} onChange={(e) => setForm((f) => ({ ...f, last_performed: e.target.value }))} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ps-desc">Description</Label>
        <Textarea id="ps-desc" rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
      </div>
      {!initial && (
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

function DeleteScheduleButton({ id }: { id: string }) {
  const deleteMut = useDeletePreventiveSchedule();
  const handleDelete = async () => {
    if (!confirm('Delete this preventive schedule?')) return;
    try {
      await deleteMut.mutateAsync(id);
      toast.success('Schedule deleted');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <Button size="sm" variant="ghost" className="text-destructive" onClick={handleDelete}
      disabled={deleteMut.isPending} aria-label="Delete schedule">
      {deleteMut.isPending ? '...' : 'Delete'}
    </Button>
  );
}
