import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  BOM_TYPE_LABELS,
  useBom,
  useCreateBom,
  useUpdateBom,
  type BomInput,
  type BomType,
} from '@/hooks/useManufacturing';

interface LineRow {
  key: string;
  product_id: string | null;
  product_label: string | null;
  quantity: string;
  scrap_rate: string;
  line_type: 'component' | 'byproduct';
}

interface OperationRow {
  key: string;
  work_center_id: string | null;
  work_center_label: string | null;
  name: string;
  duration: string;
  duration_per_unit: string;
}

let seq = 0;
const key = () => `r${++seq}`;
const newLine = (line_type: LineRow['line_type'] = 'component'): LineRow =>
  ({ key: key(), product_id: null, product_label: null, quantity: '1', scrap_rate: '', line_type });
const newOperation = (): OperationRow =>
  ({ key: key(), work_center_id: null, work_center_label: null, name: '', duration: '0', duration_per_unit: '' });

/** New and edit form of a bill of materials: the components and the operations (routing). */
export default function BomFormPage() {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const isNew = !id;
  const navigate = useNavigate();
  const existing = useBom(id);
  const create = useCreateBom();
  const update = useUpdateBom();
  const [loaded, setLoaded] = useState(isNew);
  const [productId, setProductId] = useState<string | null>(params.get('product_id'));
  const [productLabel, setProductLabel] = useState<string | null>(null);
  const [reference, setReference] = useState('');
  const [bomType, setBomType] = useState<BomType>('normal');
  const [quantity, setQuantity] = useState('1');
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [companyId, setCompanyId] = useState<string | null | undefined>(undefined);
  const [branchId, setBranchId] = useState<string | null | undefined>(undefined);
  const [lines, setLines] = useState<LineRow[]>([newLine()]);
  const [operations, setOperations] = useState<OperationRow[]>([]);

  useEffect(() => {
    const b = existing.data;
    if (!b || loaded) return;
    setProductId(b.product_id);
    setProductLabel(b.product_name);
    setReference(b.reference ?? '');
    setBomType(b.bom_type);
    setQuantity(String(Number(b.quantity)));
    setActive(b.active);
    setNotes(b.notes ?? '');
    setLines((b.lines ?? []).map((l) => ({
      key: key(),
      product_id: l.product_id,
      product_label: l.product_name,
      quantity: String(Number(l.quantity)),
      scrap_rate: Number(l.scrap_rate) ? String(Number(l.scrap_rate)) : '',
      line_type: l.line_type,
    })));
    setOperations([...(b.operations ?? [])].sort((x, y) => x.sequence - y.sequence).map((o) => ({
      key: key(),
      work_center_id: o.work_center_id,
      work_center_label: o.work_center_name,
      name: o.name,
      duration: String(Number(o.duration)),
      duration_per_unit: Number(o.duration_per_unit) ? String(Number(o.duration_per_unit)) : '',
    })));
    setLoaded(true);
  }, [existing.data, loaded]);

  const saving = create.isPending || update.isPending;
  const setLine = (k: string, patch: Partial<LineRow>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));
  const setOp = (k: string, patch: Partial<OperationRow>) => setOperations((os) => os.map((o) => (o.key === k ? { ...o, ...patch } : o)));

  const save = async () => {
    if (isNew && !productId) { toast.error('Choose the product this bill of materials makes'); return; }
    const q = Number(quantity);
    if (!(q > 0)) { toast.error('Enter the quantity the bill of materials makes'); return; }
    const filled = lines.filter((l) => l.product_id);
    if (filled.some((l) => !(Number(l.quantity) > 0))) { toast.error('Every component needs a quantity'); return; }
    if (filled.some((l) => l.product_id === productId)) { toast.error('A product cannot be a component of itself'); return; }
    const filledOps = operations.filter((o) => o.work_center_id || o.name.trim());
    if (filledOps.some((o) => !o.work_center_id || !o.name.trim())) { toast.error('Every operation needs a name and a work center'); return; }
    const input: BomInput = {
      bom_type: bomType,
      quantity: q,
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      lines: filled.map((l, i) => ({
        product_id: l.product_id!,
        quantity: Number(l.quantity),
        line_type: l.line_type,
        sequence: i + 1,
        ...(l.scrap_rate !== '' ? { scrap_rate: Number(l.scrap_rate) } : {}),
      })),
      operations: filledOps.map((o, i) => ({
        work_center_id: o.work_center_id!,
        name: o.name.trim(),
        sequence: (i + 1) * 10,
        duration: Number(o.duration) || 0,
        ...(o.duration_per_unit !== '' ? { duration_per_unit: Number(o.duration_per_unit) } : {}),
      })),
    };
    try {
      if (isNew) {
        const created = await create.mutateAsync({
          ...input,
          product_id: productId!,
          ...(companyId !== undefined ? { company_id: companyId } : {}),
          ...(branchId !== undefined ? { branch_id: branchId } : {}),
        });
        toast.success('Bill of materials created');
        navigate(`/manufacturing/boms/${created.id}`, { replace: true });
      } else {
        await update.mutateAsync({ id, input: { ...input, active } });
        toast.success('Bill of materials saved');
        navigate(`/manufacturing/boms/${id}`);
      }
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  useShortcuts([{ keys: 'mod+s', allowInInputs: true, description: 'Save the bill of materials', group: 'Manufacturing', run: () => { void save(); } }]);

  if (!isNew && existing.isLoading) {
    return (
      <div className="flex items-center justify-center p-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }
  if (!isNew && !existing.data) {
    return <div className="p-6 text-center text-sm text-muted-foreground">Bill of materials not found.</div>;
  }

  const kit = bomType === 'kit' || bomType === 'phantom';

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title={isNew ? 'New bill of materials' : `Edit ${existing.data?.product_name ?? 'bill of materials'}`}
        breadcrumbs={[
          { label: 'Manufacturing', href: '/manufacturing' },
          { label: 'Bills of Materials', href: '/manufacturing/boms' },
          { label: isNew ? 'New' : existing.data?.product_name ?? '' },
        ]}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate(isNew ? '/manufacturing/boms' : `/manufacturing/boms/${id}`)}>Discard</Button>
            <Button onClick={() => { void save(); }} disabled={saving} title={shortcutHint('Save', 'mod+s')}>{saving ? 'Saving...' : 'Save'}</Button>
          </div>
        }
      />

      <div className="grid gap-6 rounded-lg border p-6 md:grid-cols-2">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="bom-product">Product</Label>
            <EntityPicker id="bom-product" type="product" value={productId} valueLabel={productLabel} disabled={!isNew}
              placeholder="The product this makes"
              onChange={(pid) => { setProductId(pid); setProductLabel(null); }} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="bom-qty">Quantity</Label>
              <Input id="bom-qty" type="number" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bom-ref">Reference</Label>
              <Input id="bom-ref" value={reference} maxLength={60} onChange={(e) => setReference(e.target.value)} />
            </div>
          </div>
          {isNew && (
            <CompanyBranchSelect companyId={companyId} onCompanyChange={setCompanyId}
              branchId={branchId} onBranchChange={setBranchId} showBranch idPrefix="bom" />
          )}
        </div>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="bom-type">BoM type</Label>
            <Select value={bomType} onValueChange={(v) => setBomType(v as BomType)}>
              <SelectTrigger id="bom-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(BOM_TYPE_LABELS) as BomType[]).map((t) => <SelectItem key={t} value={t}>{BOM_TYPE_LABELS[t]}</SelectItem>)}
              </SelectContent>
            </Select>
            {kit && <p className="text-xs text-muted-foreground">A kit is not manufactured: selling or moving it moves its components.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bom-notes">Notes</Label>
            <Textarea id="bom-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {!isNew && (
            <div className="flex items-center gap-2">
              <Switch id="bom-active" checked={active} onCheckedChange={(v: boolean) => setActive(v)} />
              <Label htmlFor="bom-active" className="font-normal">Active</Label>
            </div>
          )}
        </div>
      </div>

      <Tabs defaultValue="components">
        <TabsList>
          <TabsTrigger value="components">Components ({lines.filter((l) => l.product_id && l.line_type === 'component').length})</TabsTrigger>
          {!kit && <TabsTrigger value="operations">Operations ({operations.length})</TabsTrigger>}
          {!kit && <TabsTrigger value="byproducts">By-products ({lines.filter((l) => l.line_type === 'byproduct').length})</TabsTrigger>}
        </TabsList>

        {(['components', 'byproducts'] as const).map((tabKey) => {
          const type: LineRow['line_type'] = tabKey === 'components' ? 'component' : 'byproduct';
          const rows = lines.filter((l) => l.line_type === type);
          return (
            <TabsContent key={tabKey} value={tabKey} className="mt-4 space-y-2">
              <div className="rounded-lg border">
                <Table>
                  <TableHeader className="erp-table-header">
                    <TableRow>
                      <TableHead>{type === 'component' ? 'Component' : 'By-product'}</TableHead>
                      <TableHead className="w-32 text-right">Quantity</TableHead>
                      {type === 'component' && <TableHead className="w-28 text-right">Scrap %</TableHead>}
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((l, i) => (
                      <TableRow key={l.key}>
                        <TableCell className="min-w-64">
                          <EntityPicker id={`${tabKey}-product-${i}`} type="product" value={l.product_id} valueLabel={l.product_label}
                            placeholder="Choose a product" excludeIds={productId ? [productId] : undefined}
                            onChange={(pid) => setLine(l.key, { product_id: pid, product_label: null })} />
                        </TableCell>
                        <TableCell>
                          <Input aria-label="Quantity" className="text-right" type="number" min="0" step="any" value={l.quantity}
                            onChange={(e) => setLine(l.key, { quantity: e.target.value })} />
                        </TableCell>
                        {type === 'component' && (
                          <TableCell>
                            <Input aria-label="Scrap %" className="text-right" type="number" min="0" max="100" step="any" value={l.scrap_rate}
                              onChange={(e) => setLine(l.key, { scrap_rate: e.target.value })} />
                          </TableCell>
                        )}
                        <TableCell>
                          <Button variant="ghost" size="icon" aria-label="Remove line" title="Remove line"
                            onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {!rows.length && (
                      <TableRow>
                        <TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">
                          {type === 'component' ? 'No components yet.' : 'No by-products.'}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              <Button variant="outline" size="sm" onClick={() => setLines((ls) => [...ls, newLine(type)])}>
                <Plus className="mr-1 h-4 w-4" /> {type === 'component' ? 'Add a component' : 'Add a by-product'}
              </Button>
            </TabsContent>
          );
        })}

        <TabsContent value="operations" className="mt-4 space-y-2">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Operation</TableHead>
                  <TableHead>Work center</TableHead>
                  <TableHead className="w-36 text-right">Minutes per cycle</TableHead>
                  <TableHead className="w-36 text-right">Minutes per unit</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {operations.map((o, i) => (
                  <TableRow key={o.key}>
                    <TableCell>
                      <Input aria-label="Operation name" value={o.name} placeholder="e.g. Assembly" maxLength={200}
                        onChange={(e) => setOp(o.key, { name: e.target.value })} />
                    </TableCell>
                    <TableCell className="min-w-56">
                      <EntityPicker id={`op-wc-${i}`} type="work_center" value={o.work_center_id} valueLabel={o.work_center_label}
                        placeholder="Choose a work center"
                        onChange={(wid) => setOp(o.key, { work_center_id: wid, work_center_label: null })} />
                    </TableCell>
                    <TableCell>
                      <Input aria-label="Minutes per cycle" className="text-right" type="number" min="0" step="any" value={o.duration}
                        onChange={(e) => setOp(o.key, { duration: e.target.value })} />
                    </TableCell>
                    <TableCell>
                      <Input aria-label="Minutes per unit" className="text-right" type="number" min="0" step="any" value={o.duration_per_unit}
                        onChange={(e) => setOp(o.key, { duration_per_unit: e.target.value })} />
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" aria-label="Remove operation" title="Remove operation"
                        onClick={() => setOperations((os) => os.filter((x) => x.key !== o.key))}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!operations.length && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                      No operations: orders from this bill of materials have no work orders.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <Button variant="outline" size="sm" onClick={() => setOperations((os) => [...os, newOperation()])}>
            <Plus className="mr-1 h-4 w-4" /> Add an operation
          </Button>
        </TabsContent>
      </Tabs>
    </div>
  );
}
