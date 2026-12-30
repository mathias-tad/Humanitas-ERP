import { useEffect, useRef, useState } from 'react';
import { Plus, Search, AlertTriangle } from 'lucide-react';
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
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { EntityPicker } from '@/components/platform/EntityPicker';
import {
  useNonConformances,
  useCreateNonConformance,
  useUpdateNonConformance,
  type NonConformance,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

type NcState = NonConformance['state'];
type NcSeverity = NonConformance['severity'];

const STATE_BADGE: Record<NcState, { label: string; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  open: { label: 'Open', variant: 'info-surface' },
  investigating: { label: 'Investigating', variant: 'warning-surface' },
  resolved: { label: 'Resolved', variant: 'success-surface' },
  closed: { label: 'Closed', variant: 'secondary' },
  cancelled: { label: 'Cancelled', variant: 'destructive-surface' },
};

const SEVERITY_BADGE: Record<NcSeverity, { label: string; variant: 'destructive-surface' | 'warning-surface' | 'secondary' }> = {
  critical: { label: 'Critical', variant: 'destructive-surface' },
  major: { label: 'Major', variant: 'warning-surface' },
  minor: { label: 'Minor', variant: 'secondary' },
};

const NC_TYPES = ['internal', 'supplier', 'customer'] as const;

export default function NonConformancesPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [sevFilter, setSevFilter] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<NonConformance | null>(null);
  const [form, setForm] = useState<Partial<NonConformance>>({});
  const [editForm, setEditForm] = useState<Partial<NonConformance>>({});
  const createMut = useCreateNonConformance();
  const updateMut = useUpdateNonConformance();

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    state: stateFilter !== ALL ? stateFilter : undefined,
    severity: sevFilter !== ALL ? sevFilter : undefined,
  };
  const list = useNonConformances(filters);

  useShortcuts([
    { keys: '/', description: 'Search non-conformances', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_non_conformances')
      ? [{ keys: 'n', description: 'New non-conformance', group: 'Manufacturing', run: () => setCreating(true) }]
      : []),
  ]);

  const handleCreate = async () => {
    if (!form.nc_type || !form.severity || !form.description) return;
    try {
      await createMut.mutateAsync(form);
      toast.success('Non-conformance created');
      setCreating(false);
      setForm({});
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const openEdit = (nc: NonConformance) => {
    setEditing(nc);
    setEditForm({
      state: nc.state,
      disposition: nc.disposition ?? '',
      root_cause: nc.root_cause ?? '',
      corrective_action: nc.corrective_action ?? '',
    });
  };

  const handleUpdate = async () => {
    if (!editing) return;
    try {
      await updateMut.mutateAsync({ id: editing.id, ...editForm });
      toast.success('Non-conformance updated');
      setEditing(null);
      setEditForm({});
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Non-Conformances"
        description="Track and resolve production non-conformances."
        breadcrumbs={[
          { label: 'Manufacturing', href: '/manufacturing' },
          { label: 'Quality', href: '/manufacturing/quality-advanced' },
          { label: 'Non-Conformances' },
        ]}
        actions={
          hasPermission('create_non_conformances') ? (
            <Button onClick={() => setCreating(true)} title={shortcutHint('New non-conformance', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New NC
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search non-conformances" aria-label="Search non-conformances"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={stateFilter} onValueChange={setStateFilter}>
          <SelectTrigger className="w-40" aria-label="State"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All states</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="investigating">Investigating</SelectItem>
            <SelectItem value="resolved">Resolved</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sevFilter} onValueChange={setSevFilter}>
          <SelectTrigger className="w-32" aria-label="Severity"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All severity</SelectItem>
            <SelectItem value="critical">Critical</SelectItem>
            <SelectItem value="major">Major</SelectItem>
            <SelectItem value="minor">Minor</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Severity</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>Created</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.rows.map((r) => {
              const badge = STATE_BADGE[r.state];
              const sev = SEVERITY_BADGE[r.severity];
              return (
                <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => hasPermission('edit_non_conformances') && openEdit(r)}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="capitalize">{r.nc_type}</TableCell>
                  <TableCell><Badge variant={sev.variant}>{sev.label}</Badge></TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell>{r.product_name ?? '—'}</TableCell>
                  <TableCell className="max-w-[200px] truncate">{r.description}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.created_at.slice(0, 10)}</TableCell>
                  <TableCell className="text-right">
                    {hasPermission('edit_non_conformances') && r.state !== 'closed' && r.state !== 'cancelled' && (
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
                      <AlertTriangle className="h-8 w-8 opacity-40" />
                      No non-conformances found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="non-conformances" />

      {/* Create dialog */}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New non-conformance</DialogTitle>
            <DialogDescription>Report a production quality non-conformance.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="nc-type">Type</Label>
              <Select value={form.nc_type ?? ''} onValueChange={(v) => setForm((f) => ({ ...f, nc_type: v as NonConformance['nc_type'] }))}>
                <SelectTrigger id="nc-type"><SelectValue placeholder="Select type" /></SelectTrigger>
                <SelectContent>
                  {NC_TYPES.map((t) => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="nc-severity">Severity</Label>
              <Select value={form.severity ?? ''} onValueChange={(v) => setForm((f) => ({ ...f, severity: v as NcSeverity }))}>
                <SelectTrigger id="nc-severity"><SelectValue placeholder="Select severity" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="minor">Minor</SelectItem>
                  <SelectItem value="major">Major</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="nc-product">Product (optional)</Label>
              <EntityPicker id="nc-product" type="product" value={form.product_id ?? null} placeholder="Choose a product…"
                onChange={(id) => setForm((f) => ({ ...f, product_id: id ?? undefined }))} />
            </div>
            <div>
              <Label htmlFor="nc-qty">Quantity affected</Label>
              <Input id="nc-qty" type="number" min={0} step="any" placeholder="0"
                value={form.quantity_affected ?? ''} onChange={(e) => setForm((f) => ({ ...f, quantity_affected: e.target.value }))} />
            </div>
            <div>
              <Label htmlFor="nc-desc">Description</Label>
              <Textarea id="nc-desc" placeholder="Describe the non-conformance…" value={form.description ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMut.isPending || !form.nc_type || !form.severity || !form.description}>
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
            <DialogDescription>Update the non-conformance investigation and resolution.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="nc-edit-state">State</Label>
              <Select value={editForm.state ?? ''} onValueChange={(v) => setEditForm((f) => ({ ...f, state: v as NcState }))}>
                <SelectTrigger id="nc-edit-state"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="open">Open</SelectItem>
                  <SelectItem value="investigating">Investigating</SelectItem>
                  <SelectItem value="resolved">Resolved</SelectItem>
                  <SelectItem value="closed">Closed</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="nc-edit-disposition">Disposition</Label>
              <Input id="nc-edit-disposition" placeholder="e.g. Rework, Scrap, Use-as-is" value={(editForm.disposition as string) ?? ''}
                onChange={(e) => setEditForm((f) => ({ ...f, disposition: e.target.value || null }))} />
            </div>
            <div>
              <Label htmlFor="nc-edit-root">Root cause</Label>
              <Textarea id="nc-edit-root" placeholder="Root cause analysis…" value={(editForm.root_cause as string) ?? ''}
                onChange={(e) => setEditForm((f) => ({ ...f, root_cause: e.target.value || null }))} />
            </div>
            <div>
              <Label htmlFor="nc-edit-action">Corrective action</Label>
              <Textarea id="nc-edit-action" placeholder="Corrective action taken…" value={(editForm.corrective_action as string) ?? ''}
                onChange={(e) => setEditForm((f) => ({ ...f, corrective_action: e.target.value || null }))} />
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
