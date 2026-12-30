import { useEffect, useRef, useState } from 'react';
import { Plus, Search, ShieldCheck } from 'lucide-react';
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
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  useCapaRecords,
  useCreateCapa,
  useUpdateCapa,
  type CapaRecord,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

type CapaState = CapaRecord['state'];
type CapaType = CapaRecord['capa_type'];
type CapaPriority = CapaRecord['priority'];

const STATE_BADGE: Record<CapaState, { label: string; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  open: { label: 'Open', variant: 'info-surface' },
  in_progress: { label: 'In Progress', variant: 'warning-surface' },
  verification: { label: 'Verification', variant: 'info-surface' },
  closed: { label: 'Closed', variant: 'success-surface' },
  cancelled: { label: 'Cancelled', variant: 'destructive-surface' },
};

const PRIORITY_BADGE: Record<CapaPriority, { label: string; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'destructive-surface' }> = {
  low: { label: 'Low', variant: 'secondary' },
  medium: { label: 'Medium', variant: 'info-surface' },
  high: { label: 'High', variant: 'warning-surface' },
  critical: { label: 'Critical', variant: 'destructive-surface' },
};

export default function CapaPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [typeFilter, setTypeFilter] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<CapaRecord | null>(null);
  const [form, setForm] = useState<Partial<CapaRecord>>({});
  const [editForm, setEditForm] = useState<Partial<CapaRecord>>({});
  const createMut = useCreateCapa();
  const updateMut = useUpdateCapa();

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    state: stateFilter !== ALL ? stateFilter : undefined,
    capa_type: typeFilter !== ALL ? typeFilter : undefined,
  };
  const list = useCapaRecords(filters);

  useShortcuts([
    { keys: '/', description: 'Search CAPA records', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_capa')
      ? [{ keys: 'n', description: 'New CAPA', group: 'Manufacturing', run: () => setCreating(true) }]
      : []),
  ]);

  const handleCreate = async () => {
    if (!form.capa_type || !form.description) return;
    try {
      await createMut.mutateAsync(form);
      toast.success('CAPA record created');
      setCreating(false);
      setForm({});
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const openEdit = (capa: CapaRecord) => {
    setEditing(capa);
    setEditForm({
      state: capa.state,
      priority: capa.priority,
      action_plan: capa.action_plan ?? '',
      verification_notes: capa.verification_notes ?? '',
      due_date: capa.due_date ?? '',
    });
  };

  const handleUpdate = async () => {
    if (!editing) return;
    try {
      await updateMut.mutateAsync({ id: editing.id, ...editForm });
      toast.success('CAPA updated');
      setEditing(null);
      setEditForm({});
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="CAPA"
        description="Corrective and Preventive Actions tracking."
        breadcrumbs={[
          { label: 'Manufacturing', href: '/manufacturing' },
          { label: 'Quality', href: '/manufacturing/quality-advanced' },
          { label: 'CAPA' },
        ]}
        actions={
          hasPermission('create_capa') ? (
            <Button onClick={() => setCreating(true)} title={shortcutHint('New CAPA', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New CAPA
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search CAPA records" aria-label="Search CAPA records"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={stateFilter} onValueChange={setStateFilter}>
          <SelectTrigger className="w-40" aria-label="State"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All states</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="verification">Verification</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-36" aria-label="Type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All types</SelectItem>
            <SelectItem value="corrective">Corrective</SelectItem>
            <SelectItem value="preventive">Preventive</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>State</TableHead>
              <TableHead>NC Ref</TableHead>
              <TableHead>Due Date</TableHead>
              <TableHead>Created</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((r) => {
              const badge = STATE_BADGE[r.state];
              const prio = PRIORITY_BADGE[r.priority];
              return (
                <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => hasPermission('edit_capa') && openEdit(r)}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="capitalize">{r.capa_type}</TableCell>
                  <TableCell><Badge variant={prio.variant}>{prio.label}</Badge></TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell>{r.nc_name ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.due_date?.slice(0, 10) ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.created_at.slice(0, 10)}</TableCell>
                  <TableCell className="text-right">
                    {hasPermission('edit_capa') && r.state !== 'closed' && r.state !== 'cancelled' && (
                      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); openEdit(r); }} aria-label="Edit">Edit</Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!list.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {list.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <ShieldCheck className="h-8 w-8 opacity-40" />
                      No CAPA records found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="CAPA records" />

      {/* Create dialog */}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New CAPA</DialogTitle>
            <DialogDescription>Create a corrective or preventive action record.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="capa-type">Type</Label>
              <Select value={form.capa_type ?? ''} onValueChange={(v) => setForm((f) => ({ ...f, capa_type: v as CapaType }))}>
                <SelectTrigger id="capa-type"><SelectValue placeholder="Select type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="corrective">Corrective</SelectItem>
                  <SelectItem value="preventive">Preventive</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="capa-priority">Priority</Label>
              <Select value={form.priority ?? 'medium'} onValueChange={(v) => setForm((f) => ({ ...f, priority: v as CapaPriority }))}>
                <SelectTrigger id="capa-priority"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="capa-desc">Description</Label>
              <Textarea id="capa-desc" placeholder="Describe the issue and planned action…" value={form.description ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            </div>
            <div>
              <Label htmlFor="capa-nc">Related NC (optional)</Label>
              <Input id="capa-nc" placeholder="Non-conformance ID" value={form.nc_id ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, nc_id: e.target.value || null }))} />
            </div>
            <div>
              <Label htmlFor="capa-due">Due date</Label>
              <DateInput id="capa-due" value={form.due_date ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value || null }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMut.isPending || !form.capa_type || !form.description}>
              {createMut.isPending ? 'Creating...' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={!!editing} onOpenChange={(open) => { if (!open) setEditing(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {editing?.name}</DialogTitle>
            <DialogDescription>Update the CAPA status, action plan and verification.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="capa-edit-state">State</Label>
              <Select value={editForm.state ?? ''} onValueChange={(v) => setEditForm((f) => ({ ...f, state: v as CapaState }))}>
                <SelectTrigger id="capa-edit-state"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="in_progress">In Progress</SelectItem>
                  <SelectItem value="verification">Verification</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="capa-edit-priority">Priority</Label>
              <Select value={editForm.priority ?? ''} onValueChange={(v) => setEditForm((f) => ({ ...f, priority: v as CapaPriority }))}>
                <SelectTrigger id="capa-edit-priority"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="capa-edit-plan">Action plan</Label>
              <Textarea id="capa-edit-plan" placeholder="Describe the action plan…" value={(editForm.action_plan as string) ?? ''}
                onChange={(e) => setEditForm((f) => ({ ...f, action_plan: e.target.value || null }))} />
            </div>
            <div>
              <Label htmlFor="capa-edit-verify">Verification notes</Label>
              <Textarea id="capa-edit-verify" placeholder="Verification notes…" value={(editForm.verification_notes as string) ?? ''}
                onChange={(e) => setEditForm((f) => ({ ...f, verification_notes: e.target.value || null }))} />
            </div>
            <div>
              <Label htmlFor="capa-edit-due">Due date</Label>
              <DateInput id="capa-edit-due" value={(editForm.due_date as string) ?? ''}
                onChange={(e) => setEditForm((f) => ({ ...f, due_date: e.target.value || null }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={handleUpdate} disabled={updateMut.isPending}>
              {updateMut.isPending ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
