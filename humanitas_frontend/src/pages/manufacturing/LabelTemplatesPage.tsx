import { useEffect, useRef, useState } from 'react';
import { Check, FileText, Plus, Search, Trash2 } from 'lucide-react';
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
import {
  useLabelTemplates,
  useCreateLabelTemplate,
  useUpdateLabelTemplate,
  useDeleteLabelTemplate,
  type LabelTemplate,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

type LabelType = LabelTemplate['label_type'];

const TYPE_BADGE: Record<LabelType, { label: string; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'destructive-surface' }> = {
  product: { label: 'Product', variant: 'info-surface' },
  batch: { label: 'Batch', variant: 'secondary' },
  shipping: { label: 'Shipping', variant: 'warning-surface' },
  warning: { label: 'Warning', variant: 'destructive-surface' },
};

export default function LabelTemplatesPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>(ALL);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LabelTemplate | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [deleting, setDeleting] = useState<LabelTemplate | null>(null);
  const createMut = useCreateLabelTemplate();
  const updateMut = useUpdateLabelTemplate();
  const deleteMut = useDeleteLabelTemplate();

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    label_type: typeFilter !== ALL ? typeFilter : undefined,
  };
  const templates = useLabelTemplates(filters);

  useShortcuts([
    { keys: '/', description: 'Search label templates', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_mfg_label_templates')
      ? [{ keys: 'n', description: 'New label template', group: 'Manufacturing', run: () => { setForm({}); setEditing(null); setDialogOpen(true); } }]
      : []),
  ]);

  const openEdit = (tpl: LabelTemplate) => {
    setEditing(tpl);
    setForm({
      name: tpl.name,
      label_type: tpl.label_type,
      content_en: tpl.content_en ?? '',
      content_am: tpl.content_am ?? '',
      includes_expiry: tpl.includes_expiry,
      includes_batch: tpl.includes_batch,
      includes_origin: tpl.includes_origin,
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name) return;
    try {
      if (editing) {
        await updateMut.mutateAsync({ id: editing.id, ...form } as Parameters<typeof updateMut.mutateAsync>[0]);
        toast.success('Label template updated');
      } else {
        await createMut.mutateAsync(form as Parameters<typeof createMut.mutateAsync>[0]);
        toast.success('Label template created');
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
      toast.success('Label template deleted');
      setDeleting(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Label Templates"
        description="Manage bilingual (English/Amharic) label templates for products, batches and shipping."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Label Templates' }]}
        actions={
          hasPermission('create_mfg_label_templates') ? (
            <Button onClick={() => { setForm({}); setEditing(null); setDialogOpen(true); }} title={shortcutHint('New label template', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New template
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search label templates" aria-label="Search label templates"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-36" aria-label="Type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All types</SelectItem>
            <SelectItem value="product">Product</SelectItem>
            <SelectItem value="batch">Batch</SelectItem>
            <SelectItem value="shipping">Shipping</SelectItem>
            <SelectItem value="warning">Warning</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Has Amharic</TableHead>
              <TableHead>Expiry</TableHead>
              <TableHead>Batch</TableHead>
              <TableHead>Origin</TableHead>
              <TableHead>Active</TableHead>
              <TableHead>Created</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {templates.rows.map((t) => {
              const badge = TYPE_BADGE[t.label_type];
              return (
                <TableRow key={t.id} className="erp-table-row cursor-pointer" onClick={() => hasPermission('edit_mfg_label_templates') && openEdit(t)}>
                  <TableCell className="font-medium">{t.name}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell>{t.content_am ? <Check className="h-4 w-4 text-success-foreground" /> : '—'}</TableCell>
                  <TableCell>{t.includes_expiry ? <Check className="h-4 w-4 text-success-foreground" /> : '—'}</TableCell>
                  <TableCell>{t.includes_batch ? <Check className="h-4 w-4 text-success-foreground" /> : '—'}</TableCell>
                  <TableCell>{t.includes_origin ? <Check className="h-4 w-4 text-success-foreground" /> : '—'}</TableCell>
                  <TableCell><Badge variant={t.active ? 'success-surface' : 'secondary'}>{t.active ? 'Active' : 'Inactive'}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{t.created_at.slice(0, 10)}</TableCell>
                  <TableCell className="text-right">
                    {hasPermission('delete_mfg_label_templates') && (
                      <Button size="icon-sm" variant="ghost" aria-label="Delete label template" onClick={(e) => { e.stopPropagation(); setDeleting(t); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!templates.rows.length && (
              <TableRow>
                <TableCell colSpan={9} className="py-12 text-center text-sm text-muted-foreground">
                  {templates.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <FileText className="h-8 w-8 opacity-40" />
                      No label templates found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={templates.hasNextPage} isFetchingNextPage={templates.isFetchingNextPage}
        fetchNextPage={templates.fetchNextPage} loaded={templates.rows.length} total={templates.total} noun="templates" />

      {/* Create / Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) { setDialogOpen(false); setEditing(null); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit label template' : 'New label template'}</DialogTitle>
            <DialogDescription>Define bilingual label content for products and batches.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="tpl-name">Name</Label>
              <Input id="tpl-name" placeholder="Template name" value={(form.name as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
            {!editing && (
              <div>
                <Label htmlFor="tpl-type">Label Type</Label>
                <Select value={(form.label_type as string) ?? 'product'} onValueChange={(v) => setForm((f) => ({ ...f, label_type: v }))}>
                  <SelectTrigger id="tpl-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="product">Product</SelectItem>
                    <SelectItem value="batch">Batch</SelectItem>
                    <SelectItem value="shipping">Shipping</SelectItem>
                    <SelectItem value="warning">Warning</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label htmlFor="tpl-en">Content (English)</Label>
              <Textarea id="tpl-en" rows={3} placeholder="English label content" value={(form.content_en as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, content_en: e.target.value }))} />
            </div>
            <div>
              <Label htmlFor="tpl-am">Content (Amharic)</Label>
              <Textarea id="tpl-am" rows={3} placeholder="Amharic label content" value={(form.content_am as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, content_am: e.target.value }))} />
            </div>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!form.includes_expiry}
                  onChange={(e) => setForm((f) => ({ ...f, includes_expiry: e.target.checked }))} />
                Includes Expiry
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!form.includes_batch}
                  onChange={(e) => setForm((f) => ({ ...f, includes_batch: e.target.checked }))} />
                Includes Batch
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={!!form.includes_origin}
                  onChange={(e) => setForm((f) => ({ ...f, includes_origin: e.target.checked }))} />
                Includes Origin
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDialogOpen(false); setEditing(null); }}>Cancel</Button>
            <Button onClick={handleSave} disabled={(createMut.isPending || updateMut.isPending) || !form.name}>
              {(createMut.isPending || updateMut.isPending) ? 'Saving...' : editing ? 'Update' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!deleting} onOpenChange={() => setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete label template</DialogTitle>
            <DialogDescription>Are you sure you want to delete "{deleting?.name}"? This action cannot be undone.</DialogDescription>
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
