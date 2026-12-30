import { useEffect, useRef, useState } from 'react';
import { Beaker, Plus, Search, Trash2 } from 'lucide-react';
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
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useProcessRecipes,
  useProcessRecipe,
  useCreateProcessRecipe,
  useUpdateProcessRecipe,
  useDeleteProcessRecipe,
  useAddRecipeParameter,
  useDeleteRecipeParameter,
  type ProcessRecipe,
  type RecipeParameter,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const STATE_BADGE: Record<ProcessRecipe['state'], { label: string; variant: 'secondary' | 'success-surface' | 'warning-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  active: { label: 'Active', variant: 'success-surface' },
  obsolete: { label: 'Obsolete', variant: 'warning-surface' },
};

export default function ProcessRecipesPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [editing, setEditing] = useState<ProcessRecipe | 'new' | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: Record<string, string | number | boolean | null | undefined> = {
    search: term || undefined,
    state: stateFilter !== ALL ? stateFilter : undefined,
  };
  const recipes = useProcessRecipes(filters);

  useShortcuts([
    { keys: '/', description: 'Search recipes', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_process_recipes')
      ? [{ keys: 'n', description: 'New recipe', group: 'Manufacturing', run: () => setEditing('new') }]
      : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Process Recipes"
        description="Define process parameters and settings for each BoM and work center."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Process Recipes' }]}
        actions={
          hasPermission('create_process_recipes') ? (
            <Button onClick={() => setEditing('new')} title={shortcutHint('New recipe', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New recipe
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search recipes" aria-label="Search recipes"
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
              <TableHead>Name</TableHead>
              <TableHead>BoM</TableHead>
              <TableHead>Work Center</TableHead>
              <TableHead>State</TableHead>
              <TableHead className="text-right">Version</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recipes.rows.map((r) => (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" tabIndex={0}
                onClick={() => setDetailId(r.id)}
                onKeyDown={(e) => e.key === 'Enter' && setDetailId(r.id)}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell className="text-xs">{r.bom_name ?? r.bom_id.slice(0, 8)}</TableCell>
                <TableCell className="text-xs">{r.work_center_name ?? r.work_center_id?.slice(0, 8) ?? '—'}</TableCell>
                <TableCell><Badge variant={STATE_BADGE[r.state].variant}>{STATE_BADGE[r.state].label}</Badge></TableCell>
                <TableCell className="text-right tabular-nums font-mono">v{r.version}</TableCell>
                <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{r.created_at.slice(0, 10)}</TableCell>
              </TableRow>
            ))}
            {!recipes.rows.length && (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                  {recipes.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <Beaker className="h-8 w-8 opacity-40" />
                      No process recipes found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={recipes.hasNextPage} isFetchingNextPage={recipes.isFetchingNextPage}
        fetchNextPage={recipes.fetchNextPage} loaded={recipes.rows.length} total={recipes.total} noun="recipes" />

      {/* Create / Edit Dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing === 'new' ? 'New process recipe' : 'Edit recipe'}</DialogTitle>
            <DialogDescription>{editing === 'new' ? 'Define a new process recipe.' : 'Update recipe details.'}</DialogDescription>
          </DialogHeader>
          {editing && (
            <RecipeForm
              initial={editing === 'new' ? undefined : editing}
              onDone={() => setEditing(null)}
              onCancel={() => setEditing(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Detail Dialog */}
      {detailId && (
        <RecipeDetailDialog
          id={detailId}
          onClose={() => setDetailId(null)}
          onEdit={(r) => { setDetailId(null); setEditing(r); }}
        />
      )}
    </div>
  );
}

function RecipeForm({ initial, onDone, onCancel }: { initial?: ProcessRecipe; onDone: () => void; onCancel: () => void }) {
  const create = useCreateProcessRecipe();
  const update = useUpdateProcessRecipe();
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    bom_id: initial?.bom_id ?? '',
    work_center_id: initial?.work_center_id ?? '',
    description: initial?.description ?? '',
    notes: initial?.notes ?? '',
    company_id: null as string | null,
    branch_id: null as string | null,
  });
  const saving = create.isPending || update.isPending;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = {
      name: form.name.trim(),
      bom_id: form.bom_id,
      work_center_id: form.work_center_id || undefined,
      description: form.description || undefined,
      notes: form.notes || undefined,
    };
    try {
      if (initial) {
        await update.mutateAsync({ id: initial.id, ...body });
        toast.success('Recipe updated');
      } else {
        await create.mutateAsync(body);
        toast.success('Recipe created');
      }
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="pr-name">Name</Label>
        <Input id="pr-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="pr-bom">BoM ID</Label>
          <Input id="pr-bom" required value={form.bom_id} onChange={(e) => setForm((f) => ({ ...f, bom_id: e.target.value }))} placeholder="BoM UUID" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pr-wc">Work Center ID</Label>
          <Input id="pr-wc" value={form.work_center_id} onChange={(e) => setForm((f) => ({ ...f, work_center_id: e.target.value }))} placeholder="Optional" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pr-desc">Description</Label>
        <Textarea id="pr-desc" rows={3} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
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

function RecipeDetailDialog({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (r: ProcessRecipe) => void }) {
  const { hasPermission } = useAuth();
  const { data: recipe } = useProcessRecipe(id);
  const deleteMut = useDeleteProcessRecipe();
  const addParam = useAddRecipeParameter();
  const deleteParam = useDeleteRecipeParameter();
  const [addingParam, setAddingParam] = useState(false);
  const [paramForm, setParamForm] = useState({
    param_name: '',
    param_type: 'number' as RecipeParameter['param_type'],
    target_value: '',
    min_value: '',
    max_value: '',
    unit: '',
  });

  if (!recipe) return null;

  const handleDelete = async () => {
    if (!confirm('Delete this recipe?')) return;
    try {
      await deleteMut.mutateAsync(id);
      toast.success('Recipe deleted');
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleAddParam = async () => {
    if (!paramForm.param_name) return;
    try {
      await addParam.mutateAsync({
        recipe_id: id,
        param_name: paramForm.param_name,
        param_type: paramForm.param_type,
        target_value: paramForm.target_value || undefined,
        min_value: paramForm.min_value ? Number(paramForm.min_value) : undefined,
        max_value: paramForm.max_value ? Number(paramForm.max_value) : undefined,
        unit: paramForm.unit || undefined,
      });
      toast.success('Parameter added');
      setAddingParam(false);
      setParamForm({ param_name: '', param_type: 'number', target_value: '', min_value: '', max_value: '', unit: '' });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const handleDeleteParam = async (paramId: string) => {
    try {
      await deleteParam.mutateAsync(paramId);
      toast.success('Parameter removed');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Beaker className="h-5 w-5" />
            {recipe.name}
            <Badge variant={STATE_BADGE[recipe.state].variant} className="ml-2">{STATE_BADGE[recipe.state].label}</Badge>
          </DialogTitle>
        </DialogHeader>

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div><span className="text-muted-foreground">BoM:</span> {recipe.bom_name ?? recipe.bom_id.slice(0, 8)}</div>
          <div><span className="text-muted-foreground">Work Center:</span> {recipe.work_center_name ?? recipe.work_center_id?.slice(0, 8) ?? '—'}</div>
          <div><span className="text-muted-foreground">Version:</span> v{recipe.version}</div>
          {recipe.description && <div className="sm:col-span-2"><span className="text-muted-foreground">Description:</span> {recipe.description}</div>}
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">Parameters</h4>
            {hasPermission('edit_process_recipes') && (
              <Button size="sm" variant="outline" onClick={() => setAddingParam(true)} aria-label="Add parameter">
                <Plus className="mr-1 h-3 w-3" /> Add
              </Button>
            )}
          </div>
          {recipe.parameters && recipe.parameters.length > 0 ? (
            <Table className="mt-2">
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead>Min</TableHead>
                  <TableHead>Max</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {recipe.parameters.map((p: RecipeParameter) => (
                  <TableRow key={p.id} className="erp-table-row">
                    <TableCell className="font-medium">{p.param_name}</TableCell>
                    <TableCell><Badge variant="secondary">{p.param_type}</Badge></TableCell>
                    <TableCell className="tabular-nums">{p.target_value ?? '—'}</TableCell>
                    <TableCell className="tabular-nums">{p.min_value ?? '—'}</TableCell>
                    <TableCell className="tabular-nums">{p.max_value ?? '—'}</TableCell>
                    <TableCell>{p.unit ?? '—'}</TableCell>
                    <TableCell className="text-right">
                      {hasPermission('edit_process_recipes') && (
                        <Button size="sm" variant="ghost" onClick={() => handleDeleteParam(p.id)} aria-label="Delete parameter">
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">No parameters defined.</p>
          )}
        </div>

        {addingParam && (
          <div className="mt-2 space-y-3 rounded border p-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="rp-name">Name</Label>
                <Input id="rp-name" value={paramForm.param_name} onChange={(e) => setParamForm((f) => ({ ...f, param_name: e.target.value }))} />
              </div>
              <div>
                <Label htmlFor="rp-type">Type</Label>
                <Select value={paramForm.param_type} onValueChange={(v) => setParamForm((f) => ({ ...f, param_type: v as RecipeParameter['param_type'] }))}>
                  <SelectTrigger id="rp-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="number">Number</SelectItem>
                    <SelectItem value="text">Text</SelectItem>
                    <SelectItem value="boolean">Boolean</SelectItem>
                    <SelectItem value="range">Range</SelectItem>
                    <SelectItem value="select">Select</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="rp-unit">Unit</Label>
                <Input id="rp-unit" value={paramForm.unit} onChange={(e) => setParamForm((f) => ({ ...f, unit: e.target.value }))} placeholder="°C, rpm, etc." />
              </div>
              <div>
                <Label htmlFor="rp-target">Target</Label>
                <Input id="rp-target" value={paramForm.target_value} onChange={(e) => setParamForm((f) => ({ ...f, target_value: e.target.value }))} />
              </div>
              <div>
                <Label htmlFor="rp-min">Min</Label>
                <Input id="rp-min" value={paramForm.min_value} onChange={(e) => setParamForm((f) => ({ ...f, min_value: e.target.value }))} />
              </div>
              <div>
                <Label htmlFor="rp-max">Max</Label>
                <Input id="rp-max" value={paramForm.max_value} onChange={(e) => setParamForm((f) => ({ ...f, max_value: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={handleAddParam} disabled={addParam.isPending}>Add</Button>
              <Button size="sm" variant="outline" onClick={() => setAddingParam(false)}>Cancel</Button>
            </div>
          </div>
        )}

        <DialogFooter className="mt-4">
          {hasPermission('edit_process_recipes') && (
            <Button variant="outline" onClick={() => onEdit(recipe)}>Edit</Button>
          )}
          {hasPermission('delete_process_recipes') && (
            <Button variant="destructive" onClick={handleDelete} disabled={deleteMut.isPending}>
              {deleteMut.isPending ? 'Deleting...' : 'Delete'}
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
