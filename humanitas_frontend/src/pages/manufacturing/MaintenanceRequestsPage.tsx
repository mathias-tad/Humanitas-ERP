import { useEffect, useRef, useState } from 'react';
import { Plus, Search, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useMaintenanceRequests,
  useCreateMaintenanceRequest,
  useUpdateMaintenanceRequest,
  type MaintenanceRequest,
  type MaintenanceRequestInput,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const STATE_BADGE: Record<MaintenanceRequest['state'], { label: string; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  waiting: { label: 'Waiting', variant: 'info-surface' },
  in_progress: { label: 'In Progress', variant: 'warning-surface' },
  done: { label: 'Done', variant: 'success-surface' },
  cancelled: { label: 'Cancelled', variant: 'destructive-surface' },
};

const PRIORITY_BADGE: Record<MaintenanceRequest['priority'], { label: string; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'destructive-surface' }> = {
  low: { label: 'Low', variant: 'secondary' },
  medium: { label: 'Medium', variant: 'info-surface' },
  high: { label: 'High', variant: 'warning-surface' },
  urgent: { label: 'Urgent', variant: 'destructive-surface' },
};

const TYPE_LABELS: Record<MaintenanceRequest['request_type'], string> = {
  corrective: 'Corrective',
  preventive: 'Preventive',
  predictive: 'Predictive',
};

export default function MaintenanceRequestsPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [typeFilter, setTypeFilter] = useState<string>(ALL);
  const [priorityFilter, setPriorityFilter] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MaintenanceRequest | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: Record<string, string | number | boolean | null | undefined> = {
    search: term || undefined,
    state: stateFilter !== ALL ? stateFilter : undefined,
    request_type: typeFilter !== ALL ? typeFilter : undefined,
    priority: priorityFilter !== ALL ? priorityFilter : undefined,
  };
  const requests = useMaintenanceRequests(filters);
  const createMut = useCreateMaintenanceRequest();
  const updateMut = useUpdateMaintenanceRequest();

  useShortcuts([
    { keys: '/', description: 'Search maintenance requests', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_maintenance_requests')
      ? [{ keys: 'n', description: 'New maintenance request', group: 'Manufacturing', run: () => setCreating(true) }]
      : []),
  ]);

  const [form, setForm] = useState<Partial<MaintenanceRequestInput>>({
    request_type: 'corrective',
    priority: 'medium',
  });

  const handleCreate = async () => {
    if (!form.equipment_id) return;
    try {
      await createMut.mutateAsync(form as MaintenanceRequestInput);
      toast.success('Maintenance request created');
      setCreating(false);
      setForm({ request_type: 'corrective', priority: 'medium' });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleStateChange = async (id: string, state: MaintenanceRequest['state']) => {
    try {
      await updateMut.mutateAsync({ id, state });
      toast.success(`Request ${state === 'done' ? 'completed' : state}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Maintenance Requests"
        description="Track corrective, preventive and predictive maintenance work."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Maintenance' }]}
        actions={
          hasPermission('create_maintenance_requests') ? (
            <Button onClick={() => setCreating(true)} title={shortcutHint('New request', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New request
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search requests" aria-label="Search maintenance requests"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={stateFilter} onValueChange={setStateFilter}>
          <SelectTrigger className="w-36" aria-label="State"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All states</SelectItem>
            {Object.entries(STATE_BADGE).map(([k, { label }]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-36" aria-label="Type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All types</SelectItem>
            {Object.entries(TYPE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="w-32" aria-label="Priority"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All priorities</SelectItem>
            {Object.entries(PRIORITY_BADGE).map(([k, { label }]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Equipment</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Scheduled</TableHead>
              <TableHead>Duration (h)</TableHead>
              <TableHead>Created</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {requests.rows.map((r) => {
              const stateBadge = STATE_BADGE[r.state];
              const prioBadge = PRIORITY_BADGE[r.priority];
              return (
                <TableRow key={r.id} className="erp-table-row cursor-pointer" tabIndex={0}
                  onClick={() => hasPermission('edit_maintenance_requests') && setEditing(r)}
                  onKeyDown={(e) => e.key === 'Enter' && hasPermission('edit_maintenance_requests') && setEditing(r)}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell>{r.equipment_name ?? '—'}</TableCell>
                  <TableCell>{TYPE_LABELS[r.request_type]}</TableCell>
                  <TableCell><Badge variant={prioBadge.variant}>{prioBadge.label}</Badge></TableCell>
                  <TableCell><Badge variant={stateBadge.variant}>{stateBadge.label}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{r.scheduled_date?.slice(0, 10) ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.duration_hours ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.created_at.slice(0, 10)}</TableCell>
                  <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                    {r.state === 'draft' && hasPermission('edit_maintenance_requests') && (
                      <Button size="sm" variant="ghost" onClick={() => handleStateChange(r.id, 'waiting')}>Submit</Button>
                    )}
                    {r.state === 'waiting' && hasPermission('edit_maintenance_requests') && (
                      <Button size="sm" variant="ghost" onClick={() => handleStateChange(r.id, 'in_progress')}>Start</Button>
                    )}
                    {r.state === 'in_progress' && hasPermission('edit_maintenance_requests') && (
                      <Button size="sm" variant="ghost" onClick={() => handleStateChange(r.id, 'done')}>Complete</Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!requests.rows.length && (
              <TableRow>
                <TableCell colSpan={9} className="py-12 text-center text-sm text-muted-foreground">
                  {requests.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <Wrench className="h-8 w-8 opacity-40" />
                      No maintenance requests found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={requests.hasNextPage} isFetchingNextPage={requests.isFetchingNextPage}
        fetchNextPage={requests.fetchNextPage} loaded={requests.rows.length} total={requests.total} noun="requests" />

      {/* Create Dialog */}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New maintenance request</DialogTitle>
            <DialogDescription>Log a new maintenance work order.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="mr-equip">Equipment ID</Label>
              <Input id="mr-equip" required value={form.equipment_id ?? ''} onChange={(e) => setForm((f) => ({ ...f, equipment_id: e.target.value }))} placeholder="Equipment UUID" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="mr-type">Type</Label>
                <Select value={form.request_type ?? 'corrective'} onValueChange={(v) => setForm((f) => ({ ...f, request_type: v as MaintenanceRequest['request_type'] }))}>
                  <SelectTrigger id="mr-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(TYPE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="mr-prio">Priority</Label>
                <Select value={form.priority ?? 'medium'} onValueChange={(v) => setForm((f) => ({ ...f, priority: v as MaintenanceRequest['priority'] }))}>
                  <SelectTrigger id="mr-prio"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(PRIORITY_BADGE).map(([k, { label }]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="mr-sched">Scheduled Date</Label>
              <DateInput id="mr-sched" value={form.scheduled_date ?? ''} onChange={(e) => setForm((f) => ({ ...f, scheduled_date: e.target.value || undefined }))} />
            </div>
            <div>
              <Label htmlFor="mr-desc">Description</Label>
              <Textarea id="mr-desc" value={form.description ?? ''} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value || undefined }))} placeholder="What needs to be done?" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMut.isPending || !form.equipment_id}>
              {createMut.isPending ? 'Creating...' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Maintenance Request: {editing?.name}</DialogTitle>
          </DialogHeader>
          {editing && <MaintenanceEditForm request={editing} onDone={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MaintenanceEditForm({ request, onDone }: { request: MaintenanceRequest; onDone: () => void }) {
  const updateMut = useUpdateMaintenanceRequest();
  const [notes, setNotes] = useState(request.notes ?? '');
  const [cost, setCost] = useState(request.cost ?? '');
  const [duration, setDuration] = useState(request.duration_hours ?? '');

  const save = async () => {
    try {
      await updateMut.mutateAsync({
        id: request.id,
        notes: notes || undefined,
        cost: cost ? Number(cost) : undefined,
        duration_hours: duration ? Number(duration) : undefined,
      });
      toast.success('Request updated');
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div><span className="text-muted-foreground">Equipment:</span> {request.equipment_name ?? request.equipment_id}</div>
        <div><span className="text-muted-foreground">Type:</span> {TYPE_LABELS[request.request_type]}</div>
        <div><span className="text-muted-foreground">State:</span> <Badge variant={STATE_BADGE[request.state].variant}>{STATE_BADGE[request.state].label}</Badge></div>
        <div><span className="text-muted-foreground">Priority:</span> <Badge variant={PRIORITY_BADGE[request.priority].variant}>{PRIORITY_BADGE[request.priority].label}</Badge></div>
      </div>
      <div>
        <Label htmlFor="mr-edit-cost">Cost</Label>
        <Input id="mr-edit-cost" type="number" min={0} step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="mr-edit-dur">Duration (hours)</Label>
        <Input id="mr-edit-dur" type="number" min={0} step="0.5" value={duration} onChange={(e) => setDuration(e.target.value)} />
      </div>
      <div>
        <Label htmlFor="mr-edit-notes">Notes</Label>
        <Textarea id="mr-edit-notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>Cancel</Button>
        <Button onClick={save} disabled={updateMut.isPending}>{updateMut.isPending ? 'Saving...' : 'Save'}</Button>
      </DialogFooter>
    </div>
  );
}
