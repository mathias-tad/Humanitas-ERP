import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, Loader2, Plus, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DateInput } from '@/components/ui/date-input';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { TimelinePanel } from '@/components/platform/TimelinePanel';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  AGREEMENT_STATE_LABELS, AGREEMENT_TYPE_LABELS, PURCHASE_TAX_CODES, PURCHASE_TAX_LABELS,
  money, useAgreement, useAgreementAction, useDeleteAgreement, useSaveAgreement,
  type AgreementDetail, type AgreementLine, type AgreementLineInput, type AgreementState, type AgreementType, type PurchaseTaxCode,
} from '@/hooks/usePurchasing';

const STATE_VARIANT: Record<AgreementState, 'secondary' | 'success-surface' | 'outline' | 'destructive-surface'> = {
  draft: 'secondary', confirmed: 'success-surface', closed: 'outline', cancel: 'destructive-surface',
};

interface FormLine {
  key: string;
  product_id: string | null;
  product_label: string | null;
  name: string;
  quantity: string | number;
  ordered_qty: string | number;
  unit_price: string | number;
  uom_id: string | null;
  uom_label: string | null;
  tax_code: PurchaseTaxCode | null;
}

let seq = 0;
const newKey = () => `ag${++seq}`;
const dateOnly = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');

const blankLine = (): FormLine => ({
  key: newKey(), product_id: null, product_label: null, name: '', quantity: 1, ordered_qty: 0,
  unit_price: '', uom_id: null, uom_label: null, tax_code: null,
});

const fromDetail = (lines: AgreementLine[]): FormLine[] =>
  lines.map((l) => ({
    key: newKey(), product_id: l.product_id, product_label: l.product_name ?? null,
    name: l.name ?? '', quantity: l.quantity, ordered_qty: l.ordered_qty,
    unit_price: l.unit_price, uom_id: null, uom_label: l.uom_name ?? null, tax_code: l.tax_code,
  }));

interface Header {
  agreement_type: AgreementType;
  vendor_id: string | null;
  vendor_label: string | null;
  buyer_id: string | null;
  buyer_label: string | null;
  start_date: string;
  end_date: string;
  amount_limit: string;
  notes: string;
  terms: string;
  company_id: string | null;
  branch_id: string | null;
}

const emptyHeader: Header = {
  agreement_type: 'blanket', vendor_id: null, vendor_label: null, buyer_id: null, buyer_label: null,
  start_date: '', end_date: '', amount_limit: '', notes: '', terms: '', company_id: null, branch_id: null,
};

function headerOf(a: AgreementDetail): Header {
  return {
    agreement_type: a.agreement_type, vendor_id: a.vendor_id, vendor_label: a.vendor_name,
    buyer_id: a.buyer_id, buyer_label: a.buyer_name, start_date: dateOnly(a.start_date),
    end_date: dateOnly(a.end_date), amount_limit: a.amount_limit != null ? String(a.amount_limit) : '',
    notes: a.notes ?? '', terms: a.terms ?? '', company_id: a.company_id, branch_id: a.branch_id,
  };
}

export default function PurchaseAgreementPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const agreement = useAgreement(isNew ? undefined : id);
  const save = useSaveAgreement();
  const act = useAgreementAction();
  const del = useDeleteAgreement();

  const [header, setHeader] = useState<Header>(emptyHeader);
  const [lines, setLines] = useState<FormLine[]>([blankLine()]);
  const [dirty, setDirty] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [tab, setTab] = useState('lines');

  useEffect(() => {
    if (!agreement.data) return;
    setHeader(headerOf(agreement.data));
    setLines(fromDetail(agreement.data.lines));
    setDirty(false);
  }, [agreement.data]);

  const a = agreement.data;
  const state: AgreementState = a?.state ?? 'draft';
  const editable = isNew ? hasPermission('create_purchase_agreements') : state === 'draft' && hasPermission('edit_purchase_agreements');

  const change = (patch: Partial<Header>) => { setHeader((h) => ({ ...h, ...patch })); setDirty(true); };
  const patchLine = (key: string, patch: Partial<FormLine>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); setDirty(true); };

  const buildInput = () => {
    const lineInputs: AgreementLineInput[] = lines
      .filter((l) => l.product_id || String(l.name).trim())
      .map((l) => ({
        ...(l.product_id ? { product_id: l.product_id } : {}),
        name: String(l.name).trim(),
        quantity: Number(l.quantity) || 0,
        unit_price: Number(l.unit_price) || 0,
        ...(l.uom_id ? { uom_id: l.uom_id } : {}),
        ...(l.tax_code ? { tax_code: l.tax_code } : {}),
      }));
    return {
      agreement_type: header.agreement_type,
      ...(header.vendor_id ? { vendor_id: header.vendor_id } : {}),
      buyer_id: header.buyer_id ?? undefined,
      start_date: header.start_date || undefined,
      end_date: header.end_date || undefined,
      amount_limit: header.amount_limit ? Number(header.amount_limit) : undefined,
      notes: header.notes || undefined,
      terms: header.terms || undefined,
      lines: lineInputs,
    };
  };

  const doSave = async () => {
    try {
      const res = await save.mutateAsync({ id: isNew ? undefined : id, input: buildInput() });
      toast.success(isNew ? 'Agreement created' : 'Agreement saved');
      if (isNew) navigate(`/purchasing/agreements/${res.id}`, { replace: true });
      setDirty(false);
    } catch (e) { toast.error(errorMessage(e)); }
  };

  const doAction = async (action: 'confirm' | 'close' | 'cancel' | 'draft' | 'new-order', body?: Record<string, unknown>) => {
    try {
      await act.mutateAsync({ id: id!, action, body });
      const msg: Record<string, string> = { confirm: 'Agreement confirmed', close: 'Agreement closed', cancel: 'Agreement cancelled', draft: 'Reset to draft', 'new-order': 'Purchase order created' };
      toast.success(msg[action] ?? 'Action completed');
      if (action === 'cancel') setCancelOpen(false);
    } catch (e) { toast.error(errorMessage(e)); }
  };

  const doDelete = async () => {
    try {
      await del.mutateAsync(id!);
      toast.success('Agreement deleted');
      navigate('/purchasing/agreements', { replace: true });
    } catch (e) { toast.error(errorMessage(e)); }
  };

  useShortcuts([
    ...(editable && dirty ? [{ keys: 'ctrl+s', description: 'Save agreement', group: 'Purchase Agreements', run: doSave }] : []),
  ]);

  if (!isNew && agreement.isLoading) {
    return <div className="space-y-4 p-6"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div>;
  }

  const actions = a?.actions ?? [];
  const currency = 'ETB';

  return (
    <div className="space-y-4 p-6">
      <div className="flex items-center gap-3">
        <Link to="/purchasing/agreements" className="text-muted-foreground hover:text-foreground"><ArrowLeft className="h-5 w-5" /></Link>
        <h1 className="text-xl font-semibold">{isNew ? 'New Purchase Agreement' : a?.name ?? ''}</h1>
        {a && <Badge variant={STATE_VARIANT[state]}>{AGREEMENT_STATE_LABELS[state]}</Badge>}
        <div className="ml-auto flex gap-2">
          {editable && dirty && (
            <Button onClick={doSave} disabled={save.isPending} title={shortcutHint('Save', 'Ctrl+S')}>
              {save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save
            </Button>
          )}
          {!isNew && actions.includes('confirm') && hasPermission('confirm_purchase_agreements') && (
            <Button variant="default" onClick={() => doAction('confirm')} disabled={act.isPending}><Check className="mr-2 h-4 w-4" /> Confirm</Button>
          )}
          {!isNew && actions.includes('new_order') && hasPermission('create_purchase_orders') && (
            <Button variant="outline" onClick={() => doAction('new-order')} disabled={act.isPending}><Plus className="mr-2 h-4 w-4" /> Create order</Button>
          )}
          {!isNew && actions.includes('close') && hasPermission('edit_purchase_agreements') && (
            <Button variant="outline" onClick={() => doAction('close')} disabled={act.isPending}>Close</Button>
          )}
          {!isNew && actions.includes('set_draft') && hasPermission('edit_purchase_agreements') && (
            <Button variant="outline" onClick={() => doAction('draft')} disabled={act.isPending}>Set to Draft</Button>
          )}
          {!isNew && actions.includes('cancel') && hasPermission('cancel_purchase_agreements') && (
            <Button variant="destructive" onClick={() => setCancelOpen(true)}><X className="mr-2 h-4 w-4" /> Cancel</Button>
          )}
          {!isNew && state === 'draft' && hasPermission('delete_purchase_agreements') && (
            <Button variant="ghost" size="icon" aria-label="Delete agreement" onClick={() => setDeleteOpen(true)}><Trash2 className="h-4 w-4" /></Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div>
          <Label>Type</Label>
          {editable && isNew ? (
            <Select value={header.agreement_type} onValueChange={(v) => change({ agreement_type: v as AgreementType })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="blanket">Blanket Order</SelectItem>
                <SelectItem value="tender">Call for Tender</SelectItem>
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm">{AGREEMENT_TYPE_LABELS[header.agreement_type]}</p>
          )}
        </div>
        <div>
          <Label>Vendor</Label>
          {editable ? (
            <EntityPicker type="vendor" value={header.vendor_id} valueLabel={header.vendor_label}
              onChange={(vid, rec) => { const r = rec as { name?: string } | undefined; change({ vendor_id: vid, vendor_label: r?.name ?? null }); }} placeholder="Select vendor" />
          ) : (
            <p className="text-sm">{header.vendor_label ?? '—'}</p>
          )}
        </div>
        {header.buyer_label && (
          <div>
            <Label>Buyer</Label>
            <p className="text-sm">{header.buyer_label}</p>
          </div>
        )}
        <div>
          <Label>Start date</Label>
          {editable ? (
            <DateInput value={header.start_date} onChange={(e) => change({ start_date: e.target.value })} />
          ) : (
            <p className="text-sm">{header.start_date || '—'}</p>
          )}
        </div>
        <div>
          <Label>End date</Label>
          {editable ? (
            <DateInput value={header.end_date} onChange={(e) => change({ end_date: e.target.value })} />
          ) : (
            <p className="text-sm">{header.end_date || '—'}</p>
          )}
        </div>
        <div>
          <Label>Amount limit</Label>
          {editable ? (
            <Input type="number" min="0" step="0.01" value={header.amount_limit} onChange={(e) => change({ amount_limit: e.target.value })} placeholder="No limit" />
          ) : (
            <p className="text-sm">{header.amount_limit ? `${money(header.amount_limit)} ${currency}` : 'No limit'}</p>
          )}
        </div>
      </div>

      {isNew && (
        <CompanyBranchSelect
          companyId={header.company_id} branchId={header.branch_id}
          onCompanyChange={(id) => change({ company_id: id })} onBranchChange={(id) => change({ branch_id: id })}
        />
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="lines">Lines ({lines.length})</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
          {!isNew && <TabsTrigger value="timeline">Timeline</TabsTrigger>}
        </TabsList>

        <TabsContent value="lines">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="w-10">#</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Ordered</TableHead>
                  <TableHead className="text-right">Unit price</TableHead>
                  <TableHead>Tax</TableHead>
                  {editable && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l, i) => (
                  <TableRow key={l.key} className="erp-table-row">
                    <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                    <TableCell>
                      {editable ? (
                        <EntityPicker type="product" value={l.product_id} valueLabel={l.product_label}
                          onChange={(pid, rec) => { const lbl = (rec as { label?: string })?.label ?? ''; patchLine(l.key, { product_id: pid, product_label: lbl, name: lbl }); }} placeholder="Product" />
                      ) : (
                        <span>{l.product_label ?? '—'}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {editable ? (
                        <Input value={l.name} onChange={(e) => patchLine(l.key, { name: e.target.value })} className="h-8" />
                      ) : (
                        <span>{l.name}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable ? (
                        <Input type="number" min="0" step="0.01" value={l.quantity} onChange={(e) => patchLine(l.key, { quantity: e.target.value })} className="h-8 w-20 text-right" />
                      ) : (
                        <span className="tabular-nums">{Number(l.quantity).toLocaleString()}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{Number(l.ordered_qty).toLocaleString()}</TableCell>
                    <TableCell className="text-right">
                      {editable ? (
                        <Input type="number" min="0" step="0.01" value={l.unit_price} onChange={(e) => patchLine(l.key, { unit_price: e.target.value })} className="h-8 w-24 text-right" />
                      ) : (
                        <span className="tabular-nums">{money(l.unit_price)}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {editable ? (
                        <Select value={l.tax_code ?? 'none'} onValueChange={(v) => patchLine(l.key, { tax_code: (v === 'none' ? null : v) as PurchaseTaxCode | null })}>
                          <SelectTrigger className="h-8 w-28"><SelectValue placeholder="Tax" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">None</SelectItem>
                            {PURCHASE_TAX_CODES.map((c) => <SelectItem key={c} value={c}>{PURCHASE_TAX_LABELS[c]}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      ) : (
                        <span className="text-sm">{l.tax_code ? PURCHASE_TAX_LABELS[l.tax_code] : '—'}</span>
                      )}
                    </TableCell>
                    {editable && (
                      <TableCell>
                        <Button variant="ghost" size="icon-sm" aria-label="Remove line" onClick={() => { setLines((ls) => ls.filter((x) => x.key !== l.key)); setDirty(true); }}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {editable && (
            <Button variant="ghost" className="mt-2" onClick={() => { setLines((ls) => [...ls, blankLine()]); setDirty(true); }}>
              <Plus className="mr-2 h-4 w-4" /> Add line
            </Button>
          )}
        </TabsContent>

        <TabsContent value="notes">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Label>Notes</Label>
              <Textarea value={header.notes} onChange={(e) => change({ notes: e.target.value })} rows={4} readOnly={!editable} />
            </div>
            <div>
              <Label>Terms & conditions</Label>
              <Textarea value={header.terms} onChange={(e) => change({ terms: e.target.value })} rows={4} readOnly={!editable} />
            </div>
          </div>
        </TabsContent>

        {!isNew && (
          <TabsContent value="timeline">
            <TimelinePanel path={`/purchasing/agreements/${id}/timeline`} />
          </TabsContent>
        )}
      </Tabs>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel agreement</DialogTitle></DialogHeader>
          <Textarea placeholder="Reason for cancellation (optional)" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} rows={3} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Keep</Button>
            <Button variant="destructive" onClick={() => doAction('cancel', { reason: cancelReason })} disabled={act.isPending}>Cancel agreement</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete this agreement?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">This cannot be undone. Only draft agreements can be deleted.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Keep</Button>
            <Button variant="destructive" onClick={doDelete} disabled={del.isPending}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
