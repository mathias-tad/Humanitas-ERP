import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Heading, Loader2, Plus, Save, StickyNote, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  toTemplateInput, useDeleteQuotationTemplate, useQuotationTemplate, useSaveQuotationTemplate, type TemplateLine,
} from '@/hooks/useSales';

type FormLine = TemplateLine & { key: string };
let seq = 0;
const newKey = () => `t${++seq}`;

interface Form {
  name: string;
  validity_days: string;
  notes: string;
  terms: string;
  is_active: boolean;
}
const emptyForm: Form = { name: '', validity_days: '', notes: '', terms: '', is_active: true };

/** One quotation template: its products, sections and notes, then its optional products, validity, notes and terms. */
export default function QuotationTemplatePage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const editable = hasPermission('manage_quotation_templates');
  const tpl = useQuotationTemplate(isNew ? undefined : id);
  const save = useSaveQuotationTemplate();
  const del = useDeleteQuotationTemplate();
  const [form, setForm] = useState<Form>(emptyForm);
  const [lines, setLines] = useState<FormLine[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (!tpl.data) return;
    setForm({ name: tpl.data.name, validity_days: tpl.data.validity_days == null ? '' : String(tpl.data.validity_days), notes: tpl.data.notes ?? '',
      terms: tpl.data.terms ?? '', is_active: tpl.data.is_active });
    setLines(tpl.data.lines.map((l) => ({ ...l, key: newKey() })));
  }, [tpl.data]);

  const main = lines.filter((l) => !l.is_optional);
  const optional = lines.filter((l) => l.is_optional);
  const patch = (key: string, p: Partial<FormLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const add = (kind: 'product' | 'section' | 'note' | 'option') => setLines((ls) => [...ls, {
    key: newKey(), display_type: kind === 'section' || kind === 'note' ? kind : null, is_optional: kind === 'option', product_id: null, name: '', quantity: 1, discount_percent: 0,
  }]);
  const remove = (key: string) => setLines((ls) => ls.filter((l) => l.key !== key));

  const doSave = async () => {
    if (!form.name.trim()) { toast.error('Give the template a name'); return; }
    // Products, sections and notes first, then the optional products, each in the order shown.
    const input = toTemplateInput({ ...form, lines: [...main, ...optional] });
    try {
      const saved = await save.mutateAsync({ id: isNew ? undefined : id, input });
      toast.success(isNew ? `Template ${saved.name} created` : 'Saved');
      if (isNew) navigate(`/sales/templates/${saved.id}`, { replace: true });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  if (!isNew && tpl.isLoading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!isNew && tpl.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(tpl.error)}</div>;

  const lineRows = (rows: FormLine[], optionalRows: boolean) => rows.map((l) => (l.display_type ? (
    <TableRow key={l.key} className={`erp-table-row${l.display_type === 'section' ? ' bg-muted/40' : ''}`}>
      <TableCell colSpan={4}>
        {editable
          ? <Input value={l.name ?? ''} onChange={(e) => patch(l.key, { name: e.target.value })} aria-label={l.display_type === 'section' ? 'Section title' : 'Note'}
              placeholder={l.display_type === 'section' ? 'Section title' : 'Note for the customer'} className={l.display_type === 'section' ? 'font-semibold' : 'italic'} />
          : <span className={l.display_type === 'section' ? 'font-semibold' : 'italic text-muted-foreground'}>{l.name}</span>}
      </TableCell>
      {editable && <TableCell><Button variant="ghost" size="icon-sm" aria-label="Remove this line" title="Remove this line" onClick={() => remove(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
    </TableRow>
  ) : (
    <TableRow key={l.key} className="erp-table-row">
      <TableCell className="w-[32%]">
        {editable
          ? <EntityPicker type="product" value={l.product_id ?? null} valueLabel={l.product_name ?? null} placeholder="Product…"
              onChange={(pid, rec) => patch(l.key, { product_id: pid, product_name: rec ? ((rec as { name?: string }).name ?? null) : null })} />
          : <span className="font-medium">{l.product_name}</span>}
      </TableCell>
      <TableCell>
        {editable ? <Input value={l.name ?? ''} onChange={(e) => patch(l.key, { name: e.target.value })} aria-label={optionalRows ? 'Optional product description' : 'Description'} placeholder="Product's sales description" /> : l.name}
      </TableCell>
      <TableCell className="w-28 text-right">
        {editable ? <Input type="number" min={0} step="any" className="text-right" value={String(l.quantity ?? '')} aria-label="Quantity"
          onChange={(e) => patch(l.key, { quantity: e.target.value })} /> : Number(l.quantity).toLocaleString()}
      </TableCell>
      <TableCell className="w-24 text-right">
        {editable ? <Input type="number" min={0} max={100} step="any" className="text-right" value={String(l.discount_percent ?? 0)} aria-label="Discount %"
          onChange={(e) => patch(l.key, { discount_percent: e.target.value })} /> : Number(l.discount_percent ?? 0) ? `${Number(l.discount_percent)}%` : ''}
      </TableCell>
      {editable && <TableCell className="w-10"><Button variant="ghost" size="icon-sm" aria-label="Remove this line" title="Remove this line" onClick={() => remove(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
    </TableRow>
  )));

  const head = (
    <TableHeader className="erp-table-header">
      <TableRow>
        <TableHead>Product</TableHead>
        <TableHead>Description</TableHead>
        <TableHead className="text-right">Quantity</TableHead>
        <TableHead className="text-right">Disc. %</TableHead>
        {editable && <TableHead />}
      </TableRow>
    </TableHeader>
  );

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to the templates" title="Back to the templates">
            <Link to="/sales/templates"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">{isNew ? 'New quotation template' : form.name || 'Quotation template'}</h1>
            <p className="text-xs text-muted-foreground">Prices are not kept: quotations take them from the customer's price list.</p>
          </div>
        </div>
        {editable && (
          <div className="flex gap-2">
            <Button onClick={() => { void doSave(); }} disabled={save.isPending}>
              {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
            </Button>
            {!isNew && <Button variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)}><Trash2 className="mr-1 h-4 w-4" /> Delete</Button>}
          </div>
        )}
      </div>

      <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-3">
        <div className="space-y-1.5 md:col-span-2">
          <Label htmlFor="qt-name">Name</Label>
          <Input id="qt-name" value={form.name} maxLength={150} disabled={!editable} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Solar home kit" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="qt-validity">Quotations valid for (days)</Label>
          <Input id="qt-validity" type="number" min={0} max={365} value={form.validity_days} disabled={!editable} placeholder="From Sales Settings"
            onChange={(e) => setForm({ ...form, validity_days: e.target.value })} />
        </div>
        <div className="flex items-center gap-2">
          <Switch id="qt-active" checked={form.is_active} disabled={!editable} onCheckedChange={(v: boolean) => setForm({ ...form, is_active: v })} />
          <Label htmlFor="qt-active" className="font-normal">Active (offered on new quotations)</Label>
        </div>
      </div>

      <div className="rounded-lg border">
        <div className="border-b px-4 py-2 text-sm font-medium">Lines</div>
        <Table>
          {head}
          <TableBody>
            {main.length === 0 && <TableRow><TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">No lines yet.</TableCell></TableRow>}
            {lineRows(main, false)}
          </TableBody>
        </Table>
        {editable && (
          <div className="flex flex-wrap gap-2 border-t p-2">
            <Button variant="ghost" size="sm" onClick={() => add('product')}><Plus className="mr-1 h-4 w-4" /> Add a product</Button>
            <Button variant="ghost" size="sm" onClick={() => add('section')}><Heading className="mr-1 h-4 w-4" /> Add a section</Button>
            <Button variant="ghost" size="sm" onClick={() => add('note')}><StickyNote className="mr-1 h-4 w-4" /> Add a note</Button>
          </div>
        )}
      </div>

      <div className="rounded-lg border">
        <div className="border-b px-4 py-2">
          <p className="text-sm font-medium">Optional products</p>
          <p className="text-xs text-muted-foreground">Offered on the quotation, outside the total, until the customer takes them.</p>
        </div>
        <Table>
          {head}
          <TableBody>
            {optional.length === 0 && <TableRow><TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">No optional products.</TableCell></TableRow>}
            {lineRows(optional, true)}
          </TableBody>
        </Table>
        {editable && (
          <div className="border-t p-2"><Button variant="ghost" size="sm" onClick={() => add('option')}><Plus className="mr-1 h-4 w-4" /> Add an optional product</Button></div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="qt-notes">Notes</Label>
          <Textarea id="qt-notes" rows={4} value={form.notes} disabled={!editable} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Internal notes copied to the quotation" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="qt-terms">Terms and conditions</Label>
          <Textarea id="qt-terms" rows={4} value={form.terms} disabled={!editable} onChange={(e) => setForm({ ...form, terms: e.target.value })} placeholder="Printed on the quotation" />
        </div>
      </div>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {form.name}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">A template that quotations were made from is archived instead, so they keep the link.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => {
              if (!id) return;
              del.mutateAsync(id).then((r) => { toast.success(r.archived ? 'Archived' : 'Deleted'); navigate('/sales/templates'); }).catch((e) => toast.error(errorMessage(e)));
            }}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
