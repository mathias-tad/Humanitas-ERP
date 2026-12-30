import { useEffect, useRef, useState } from 'react';
import { Plus, Ruler, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  useLocalUnits,
  useCreateLocalUnit,
  useUpdateLocalUnit,
  useDeleteLocalUnit,
  type LocalUnit,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const CATEGORIES: LocalUnit['category'][] = ['weight', 'volume', 'length', 'area', 'count', 'time'];

export default function LocalUnitsPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [catFilter, setCatFilter] = useState<string>(ALL);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LocalUnit | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [deleting, setDeleting] = useState<LocalUnit | null>(null);
  const createMut = useCreateLocalUnit();
  const updateMut = useUpdateLocalUnit();
  const deleteMut = useDeleteLocalUnit();

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    category: catFilter !== ALL ? catFilter : undefined,
  };
  const units = useLocalUnits(filters);

  useShortcuts([
    { keys: '/', description: 'Search local units', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_local_units')
      ? [{ keys: 'n', description: 'New local unit', group: 'Manufacturing', run: () => { setForm({}); setEditing(null); setDialogOpen(true); } }]
      : []),
  ]);

  const openEdit = (u: LocalUnit) => {
    setEditing(u);
    setForm({
      local_name: u.local_name,
      local_name_am: u.local_name_am ?? '',
      international_code: u.international_code,
      conversion_factor: Number(u.conversion_factor),
      category: u.category,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.local_name || !form.international_code) return;
    try {
      if (editing) {
        await updateMut.mutateAsync({ id: editing.id, ...form } as Parameters<typeof updateMut.mutateAsync>[0]);
        toast.success('Local unit updated');
      } else {
        await createMut.mutateAsync(form as Parameters<typeof createMut.mutateAsync>[0]);
        toast.success('Local unit created');
      }
      setDialogOpen(false);
      setForm({});
      setEditing(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await deleteMut.mutateAsync(deleting.id);
      toast.success('Local unit deleted');
      setDeleting(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Local Units of Measure"
        description="Map Ethiopian local units to international standards with conversion factors."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Local Units' }]}
        actions={
          hasPermission('create_local_units') ? (
            <Button onClick={() => { setForm({}); setEditing(null); setDialogOpen(true); }} title={shortcutHint('New local unit', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New unit
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search local units" aria-label="Search local units"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger className="w-36" aria-label="Category"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All categories</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Local Name</TableHead>
              <TableHead>Amharic Name</TableHead>
              <TableHead>International Unit</TableHead>
              <TableHead>Category</TableHead>
              <TableHead className="text-right">Conversion Factor</TableHead>
              <TableHead>Active</TableHead>
              <TableHead>Created</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {units.rows.map((u) => (
              <TableRow key={u.id} className="erp-table-row cursor-pointer" onClick={() => hasPermission('edit_local_units') && openEdit(u)}>
                <TableCell className="font-medium">{u.local_name}</TableCell>
                <TableCell>{u.local_name_am ?? '—'}</TableCell>
                <TableCell>{u.international_code}</TableCell>
                <TableCell><Badge variant="secondary">{u.category}</Badge></TableCell>
                <TableCell className="text-right tabular-nums">{Number(u.conversion_factor).toLocaleString(undefined, { maximumFractionDigits: 6 })}</TableCell>
                <TableCell><Badge variant={u.active ? 'success-surface' : 'secondary'}>{u.active ? 'Active' : 'Inactive'}</Badge></TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{u.created_at.slice(0, 10)}</TableCell>
                <TableCell className="text-right">
                  {hasPermission('delete_local_units') && (
                    <Button size="icon-sm" variant="ghost" aria-label="Delete local unit" onClick={(e) => { e.stopPropagation(); setDeleting(u); }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!units.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {units.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <Ruler className="h-8 w-8 opacity-40" />
                      No local units found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={units.hasNextPage} isFetchingNextPage={units.isFetchingNextPage}
        fetchNextPage={units.fetchNextPage} loaded={units.rows.length} total={units.total} noun="units" />

      {/* Create / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) { setDialogOpen(false); setEditing(null); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit local unit' : 'New local unit'}</DialogTitle>
            <DialogDescription>Map local Ethiopian units to international standards.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="unit-name">Local Name</Label>
              <Input id="unit-name" placeholder="e.g. Kuntal" value={(form.local_name as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, local_name: e.target.value }))} />
            </div>
            <div>
              <Label htmlFor="unit-am">Local Name (Amharic)</Label>
              <Input id="unit-am" placeholder="e.g. ኩንታል" value={(form.local_name_am as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, local_name_am: e.target.value || undefined }))} />
            </div>
            <div>
              <Label htmlFor="unit-intl">International Unit Code</Label>
              <Input id="unit-intl" placeholder="e.g. kg" value={(form.international_code as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, international_code: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="unit-factor">Conversion Factor</Label>
                <Input id="unit-factor" type="number" min={0} step="any" placeholder="1.0"
                  value={(form.conversion_factor as number) ?? ''} onChange={(e) => setForm((f) => ({ ...f, conversion_factor: Number(e.target.value) }))} />
              </div>
              <div>
                <Label htmlFor="unit-cat">Category</Label>
                <Select value={(form.category as string) ?? 'weight'} onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}>
                  <SelectTrigger id="unit-cat"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDialogOpen(false); setEditing(null); }}>Cancel</Button>
            <Button onClick={handleSave} disabled={(createMut.isPending || updateMut.isPending) || !form.local_name || !form.international_code}>
              {(createMut.isPending || updateMut.isPending) ? 'Saving...' : editing ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!deleting} onOpenChange={() => setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete local unit</DialogTitle>
            <DialogDescription>Are you sure you want to delete "{deleting?.local_name}"? This action cannot be undone.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteMut.isPending}>
              {deleteMut.isPending ? 'Deleting...' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
