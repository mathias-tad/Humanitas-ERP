import { useEffect, useRef, useState } from 'react';
import { GitBranch, Plus, Search } from 'lucide-react';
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
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useBomVersions,
  useCreateBomVersion,
  useUpdateBomVersion,
  type BomVersion,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const STATE_BADGE: Record<BomVersion['state'], { label: string; variant: 'secondary' | 'success-surface' | 'warning-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  active: { label: 'Active', variant: 'success-surface' },
  obsolete: { label: 'Obsolete', variant: 'warning-surface' },
};

export default function BomVersionsPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [detailVersion, setDetailVersion] = useState<BomVersion | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: Record<string, string | number | boolean | null | undefined> = {
    search: term || undefined,
    state: stateFilter !== ALL ? stateFilter : undefined,
  };
  const versions = useBomVersions(filters);
  const createMut = useCreateBomVersion();
  const updateMut = useUpdateBomVersion();

  const [form, setForm] = useState({ bom_id: '', notes: '' });

  useShortcuts([
    { keys: '/', description: 'Search BoM versions', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_bom_versions')
      ? [{ keys: 'n', description: 'New version', group: 'Manufacturing', run: () => setCreating(true) }]
      : []),
  ]);

  const handleCreate = async () => {
    if (!form.bom_id) return;
    try {
      await createMut.mutateAsync({ bom_id: form.bom_id, notes: form.notes || undefined });
      toast.success('BoM version created');
      setCreating(false);
      setForm({ bom_id: '', notes: '' });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleStateChange = async (id: string, state: BomVersion['state']) => {
    try {
      await updateMut.mutateAsync({ id, state });
      toast.success(`Version ${state}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="BoM Versions"
        description="Immutable snapshots of Bills of Materials for change tracking."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'BoM Versions' }]}
        actions={
          hasPermission('create_bom_versions') ? (
            <Button onClick={() => setCreating(true)} title={shortcutHint('New version', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New version
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search versions" aria-label="Search BoM versions"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={stateFilter} onValueChange={setStateFilter}>
          <SelectTrigger className="w-36" aria-label="State"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All states</SelectItem>
            {Object.entries(STATE_BADGE).map(([k, { label }]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>BoM</TableHead>
              <TableHead className="text-right">Version</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Notes</TableHead>
              <TableHead>Created By</TableHead>
              <TableHead>Created</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {versions.rows.map((v) => (
              <TableRow key={v.id} className="erp-table-row cursor-pointer" tabIndex={0}
                onClick={() => setDetailVersion(v)}
                onKeyDown={(e) => e.key === 'Enter' && setDetailVersion(v)}>
                <TableCell className="font-medium">{v.bom_name ?? v.bom_id.slice(0, 8)}</TableCell>
                <TableCell className="text-right tabular-nums font-mono">v{v.version}</TableCell>
                <TableCell><Badge variant={STATE_BADGE[v.state].variant}>{STATE_BADGE[v.state].label}</Badge></TableCell>
                <TableCell className="max-w-[200px] truncate text-xs">{v.notes ?? '—'}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{v.created_by?.slice(0, 8) ?? '—'}</TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{v.created_at.slice(0, 10)}</TableCell>
                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  {v.state === 'draft' && hasPermission('edit_bom_versions') && (
                    <Button size="sm" variant="ghost" onClick={() => handleStateChange(v.id, 'active')}>Activate</Button>
                  )}
                  {v.state === 'active' && hasPermission('edit_bom_versions') && (
                    <Button size="sm" variant="ghost" onClick={() => handleStateChange(v.id, 'obsolete')}>Obsolete</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!versions.rows.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {versions.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <GitBranch className="h-8 w-8 opacity-40" />
                      No BoM versions found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={versions.hasNextPage} isFetchingNextPage={versions.isFetchingNextPage}
        fetchNextPage={versions.fetchNextPage} loaded={versions.rows.length} total={versions.total} noun="versions" />

      {/* Create Dialog */}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New BoM Version</DialogTitle>
            <DialogDescription>Snapshot the current BoM into an immutable version record.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="bv-bom">BoM ID</Label>
              <Input id="bv-bom" required value={form.bom_id} onChange={(e) => setForm((f) => ({ ...f, bom_id: e.target.value }))} placeholder="BoM UUID" />
            </div>
            <div>
              <Label htmlFor="bv-notes">Notes</Label>
              <Textarea id="bv-notes" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="What changed in this version?" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMut.isPending || !form.bom_id}>
              {createMut.isPending ? 'Creating...' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      <Dialog open={!!detailVersion} onOpenChange={(o) => !o && setDetailVersion(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>BoM Version v{detailVersion?.version}</DialogTitle>
          </DialogHeader>
          {detailVersion && (
            <div className="space-y-4">
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <div><span className="text-muted-foreground">BoM:</span> {detailVersion.bom_name ?? detailVersion.bom_id}</div>
                <div><span className="text-muted-foreground">State:</span> <Badge variant={STATE_BADGE[detailVersion.state].variant}>{STATE_BADGE[detailVersion.state].label}</Badge></div>
                <div><span className="text-muted-foreground">Effective From:</span> {detailVersion.effective_from?.slice(0, 10) ?? '—'}</div>
                <div><span className="text-muted-foreground">Effective To:</span> {detailVersion.effective_to?.slice(0, 10) ?? '—'}</div>
                {detailVersion.notes && <div className="sm:col-span-2"><span className="text-muted-foreground">Notes:</span> {detailVersion.notes}</div>}
              </div>
              <div>
                <h4 className="mb-2 text-sm font-medium">Snapshot Data</h4>
                <Textarea readOnly rows={10} className="font-mono text-xs" value={JSON.stringify(detailVersion.snapshot, null, 2)} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailVersion(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
