import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Banknote, Check, FileCheck, FileMinus, FilePlus, Heading, Loader2, Plus, Save, StickyNote, Trash2, Undo2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DateInput } from '@/components/ui/date-input';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { TimelinePanel } from '@/components/platform/TimelinePanel';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useSlot } from '@/lib/moduleSlots';
import { money } from '@/lib/printFormat';
import { BillStateBadge, billPaymentTone } from './VendorBillsPage';
import {
  BILL_DOCUMENT_LABELS, BILL_PAYMENT_LABELS, BILL_PAYMENT_MODES, BILL_TAX_CODES, BILL_TAX_LABELS, MATCH_LABELS, billActions, billFormTotals, billLineAmounts, billTitle,
  defaultBillTax, useBill, useBillAction, useCancelBillPayment, useCreateVendorCreditNote, useCreateVendorDebitNote, useDeleteBill, useRegisterBillPayment, useSaveBill, useWithholdingRates,
  type BillDetail, type BillInput, type BillLine,
} from '@/hooks/useVendorBills';

type FormLine = Partial<BillLine> & { key: string; product_type?: string | null; tax_typed?: boolean };
let seq = 0;
const newKey = () => `b${++seq}`;
const dateOnly = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');
const today = () => new Date().toISOString().slice(0, 10);

interface Header {
  vendor_id: string | null;
  vendor_label: string | null;
  vendor_vat: string | null;
  vendor_reference: string;
  bill_date: string;
  payment_terms_days: string;
  due_date: string;
  amount_withholding: string;
  withholding_rate_id: string | null;
  withholding_mode: 'none' | 'rate' | 'manual';
  notes: string;
}

const emptyHeader = (): Header => ({
  vendor_id: null, vendor_label: null, vendor_vat: null, vendor_reference: '', bill_date: today(), payment_terms_days: '', due_date: '',
  amount_withholding: '0', withholding_rate_id: null, withholding_mode: 'none', notes: '',
});

function fromDetail(b: BillDetail): { header: Header; lines: FormLine[] } {
  const hasRate = !!b.withholding_rate_id;
  const hasManualAmount = !hasRate && Number(b.amount_withholding ?? 0) > 0;
  return {
    header: {
      vendor_id: b.vendor_id, vendor_label: b.vendor_name, vendor_vat: b.vendor_vat_number, vendor_reference: b.vendor_reference ?? '',
      bill_date: dateOnly(b.bill_date), payment_terms_days: String(b.payment_terms_days ?? ''), due_date: dateOnly(b.due_date),
      amount_withholding: String(Number(b.amount_withholding ?? 0)),
      withholding_rate_id: b.withholding_rate_id ?? null,
      withholding_mode: hasRate ? 'rate' : hasManualAmount ? 'manual' : 'none',
      notes: b.notes ?? '',
    },
    lines: b.lines.map((l) => ({ ...l, key: newKey(), tax_typed: true })),
  };
}

function toInput(h: Header, lines: FormLine[]): BillInput {
  const wht: { amount_withholding?: number; withholding_rate_id?: string | null } =
    h.withholding_mode === 'rate'
      ? { withholding_rate_id: h.withholding_rate_id }
      : h.withholding_mode === 'manual'
        ? { amount_withholding: Number(h.amount_withholding || 0), withholding_rate_id: null }
        : { amount_withholding: 0, withholding_rate_id: null };
  return {
    vendor_id: h.vendor_id ?? undefined,
    vendor_reference: h.vendor_reference,
    bill_date: h.bill_date || undefined,
    payment_terms_days: h.payment_terms_days === '' ? undefined : Number(h.payment_terms_days),
    due_date: h.due_date || undefined,
    ...wht,
    notes: h.notes,
    lines: lines
      .filter((l) => l.display_type ? String(l.name ?? '').trim() : (l.product_id || String(l.name ?? '').trim()))
      .map((l) => (l.display_type
        ? { id: l.id, display_type: l.display_type, name: String(l.name ?? '') }
        : {
          id: l.id, product_id: l.product_id ?? undefined, name: String(l.name ?? ''), quantity: Number(l.quantity ?? 0), unit_price: Number(l.unit_price ?? 0),
          discount_percent: Number(l.discount_percent ?? 0), tax_code: l.tax_code ?? undefined, source_line_id: l.source_line_id ?? undefined,
        })),
  };
}

/**
 * One vendor bill (Odoo Accounting -> Vendors -> Bills): the vendor, the vendor's invoice number,
 * lines with the tax the vendor charges, tax withheld, totals; Post (with the 3-way match when it
 * was made from a purchase order), Register payment, Reset to draft, Cancel; payments and history.
 */
export default function VendorBillPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const bill = useBill(isNew ? undefined : id);
  const save = useSaveBill();
  const act = useBillAction();
  const del = useDeleteBill();
  const [header, setHeader] = useState<Header>(emptyHeader);
  const [lines, setLines] = useState<FormLine[]>([]);
  const [dirty, setDirty] = useState(false);
  const [differences, setDifferences] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [paying, setPaying] = useState(false);
  const [noteDialog, setNoteDialog] = useState<'credit' | 'debit' | null>(null);
  const [noteReason, setNoteReason] = useState('');
  const [noteCopyLines, setNoteCopyLines] = useState(true);
  const creditNote = useCreateVendorCreditNote();
  const debitNote = useCreateVendorDebitNote();

  const canSeeRates = hasPermission('view_withholding_certificates');
  const ratesQuery = useWithholdingRates(canSeeRates);
  const rates = ratesQuery.data ?? [];

  const b = bill.data;
  useEffect(() => {
    if (b && !dirty) {
      const f = fromDetail(b);
      setHeader(f.header);
      setLines(f.lines);
    }
  }, [b, dirty]);

  const state = b?.state ?? 'draft';
  const editable = isNew ? hasPermission('create_vendor_bills') : state === 'draft' && hasPermission('edit_vendor_bills');
  const totals = useMemo(() => billFormTotals(lines.map((l) => ({
    display_type: l.display_type ?? null, quantity: l.quantity ?? 0, unit_price: l.unit_price ?? 0, discount_percent: l.discount_percent ?? 0, tax_code: l.tax_code ?? null,
  })), header.amount_withholding), [lines, header.amount_withholding]);
  const panels = useSlot('invoicing.bill.panels', b ? { billId: b.id, state: b.state, sourceModel: b.source_model ?? null } : undefined);
  const journalSlots = useSlot('invoicing.journal_entry', b && b.state === 'posted' ? { sourceModel: 'vendor_bill', sourceId: b.id } : undefined);
  const actions = b ? billActions(b, hasPermission) : [];
  const currency = b?.currency ?? 'ETB';

  const change = (patch: Partial<Header>) => { setHeader((h) => ({ ...h, ...patch })); setDirty(true); };
  const patchLine = (key: string, patch: Partial<FormLine>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); setDirty(true); };
  const addLine = (display: 'section' | 'note' | null) => {
    setLines((ls) => [...ls, display ? { key: newKey(), display_type: display, name: '' }
      : { key: newKey(), display_type: null, product_id: null, name: '', quantity: 1, unit_price: '', discount_percent: 0, tax_code: defaultBillTax(header.vendor_vat, null) }]);
    setDirty(true);
  };
  const removeLine = (key: string) => { setLines((ls) => ls.filter((l) => l.key !== key)); setDirty(true); };

  const doSave = async (): Promise<BillDetail | null> => {
    if (!header.vendor_id) { toast.error('Choose the vendor'); return null; }
    try {
      const saved = await save.mutateAsync({ id: isNew ? undefined : id, input: toInput(header, lines) });
      setDirty(false);
      if (isNew) navigate(`/invoicing/bills/${saved.id}`, { replace: true });
      else toast.success('Saved');
      return saved;
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  };

  const post = async (accept = false) => {
    if (!b) return;
    if (dirty && !(await doSave())) return;
    try {
      const res = await act.mutateAsync({ id: b.id, action: 'post', body: accept ? { accept_differences: true } : {} });
      setDifferences(null);
      toast.success(`${res.name} posted${res.match_state === 'exception' ? ' with accepted differences' : ''}`);
    } catch (e) {
      const msg = errorMessage(e);
      if (/differs from its purchase order/.test(msg) && hasPermission('post_vendor_bills')) setDifferences(msg);
      else toast.error(msg);
    }
  };
  const run = async (action: 'draft' | 'set-draft' | 'cancel', body?: Record<string, unknown>) => {
    if (!b) return;
    try {
      await act.mutateAsync({ id: b.id, action, body });
      toast.success(action === 'cancel' ? 'Cancelled' : 'Back to draft');
      setCancelling(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const remove = async () => {
    if (!b) return;
    try {
      await del.mutateAsync(b.id);
      toast.success('Draft deleted');
      navigate('/invoicing/bills');
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  if (!isNew && bill.isLoading) return <div className="p-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin" /></div>;
  if (!isNew && bill.error) return <div className="p-6 text-destructive">{errorMessage(bill.error)}</div>;
  const busy = save.isPending || act.isPending || del.isPending;

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label="Back to the bills" title="Back to the bills">
          <Link to="/invoicing/bills"><ArrowLeft className="h-4 w-4" /></Link>
        </Button>
        <h1 className="text-2xl font-semibold">{b ? billTitle(b) : 'New vendor bill'}</h1>
        {b && <BillStateBadge state={b.state} />}
        {b && b.document_type && b.document_type !== 'BILL' && <Badge variant="outline">{BILL_DOCUMENT_LABELS[b.document_type]}</Badge>}
        {b?.state === 'posted' && <Badge variant="outline" className={billPaymentTone(b.payment_state, b.days_overdue)}>{BILL_PAYMENT_LABELS[b.payment_state]}</Badge>}
        {b && b.match_state !== 'no_order' && (
          <Badge variant="outline" className={b.match_state === 'exception' ? 'gap-1 text-warning-foreground' : 'text-emerald-700'}>
            {b.match_state === 'exception' && <AlertTriangle className="h-3 w-3" />} {MATCH_LABELS[b.match_state]}
          </Badge>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {editable && (dirty || isNew) && (
            <Button onClick={() => void doSave()} disabled={busy}>{save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save</Button>
          )}
          {actions.includes('post') && <Button onClick={() => void post()} disabled={busy}><Check className="mr-2 h-4 w-4" /> Post</Button>}
          {actions.includes('pay') && <Button onClick={() => setPaying(true)} disabled={busy}><Banknote className="mr-2 h-4 w-4" /> Register payment</Button>}
          {!isNew && b?.state === 'posted' && b?.vendor_tin && hasPermission('create_withholding_certificates') && (
            <Button variant="outline" onClick={() => navigate(`/invoicing/withholding-certificates/new?bill_id=${b.id}`)}
              title={`Create a ${b.withholding_rate?.rate ?? 3}% income withholding certificate for MoR`}>
              <FileCheck className="mr-2 h-4 w-4" /> Withholding Certificate
            </Button>
          )}
          {actions.includes('credit_note') && <Button variant="outline" onClick={() => { setNoteReason(''); setNoteDialog('credit'); }} disabled={busy}><FileMinus className="mr-2 h-4 w-4" /> Credit note</Button>}
          {actions.includes('debit_note') && <Button variant="outline" onClick={() => { setNoteReason(''); setNoteCopyLines(true); setNoteDialog('debit'); }} disabled={busy}><FilePlus className="mr-2 h-4 w-4" /> Debit note</Button>}
          {actions.includes('draft') && <Button variant="outline" onClick={() => void run('draft')} disabled={busy}><Undo2 className="mr-2 h-4 w-4" /> Reset to draft</Button>}
          {actions.includes('set_draft') && <Button variant="outline" onClick={() => void run('set-draft')} disabled={busy}><Undo2 className="mr-2 h-4 w-4" /> Back to draft</Button>}
          {actions.includes('cancel') && <Button variant="outline" onClick={() => setCancelling(true)} disabled={busy}><X className="mr-2 h-4 w-4" /> Cancel bill</Button>}
          {actions.includes('delete') && <Button variant="ghost" onClick={() => void remove()} disabled={busy}><Trash2 className="mr-2 h-4 w-4" /> Delete</Button>}
        </div>
      </div>

      {b?.reversed_bill_id && b.reversed_bill_name && (
        <p className="text-sm text-muted-foreground">Reversal of <Link to={`/invoicing/bills/${b.reversed_bill_id}`} className="text-primary hover:underline">{b.reversed_bill_name}</Link>{b.reason ? ` — ${b.reason}` : ''}</p>
      )}
      {b?.linked_notes && b.linked_notes.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Linked notes:</span>
          {b.linked_notes.map((n) => (
            <Link key={n.id} to={`/invoicing/bills/${n.id}`} className="text-primary hover:underline">
              {n.name} ({BILL_DOCUMENT_LABELS[n.document_type]}{n.state === 'posted' ? `, ${money(Number(n.amount_total), b.currency)}` : `, ${n.state}`})
            </Link>
          ))}
        </div>
      )}
      {b?.state === 'cancel' && b.cancel_reason && <p className="text-sm text-destructive">Cancelled: {b.cancel_reason}</p>}
      {b?.match_state === 'exception' && b.match_note && (
        <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">
          <p className="font-medium">Posted with differences from {b.origin ?? 'the purchase order'}:</p>
          <ul className="ml-5 list-disc">{b.match_note.split('\n').map((d) => <li key={d}>{d}</li>)}</ul>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="bill-vendor">Vendor</Label>
              <EntityPicker id="bill-vendor" type="vendor" value={header.vendor_id} valueLabel={header.vendor_label} disabled={!editable || !!b?.source_id} placeholder="Vendor…"
                onChange={(vid, rec) => {
                  const r = rec as { name?: string; vat_number?: string | null; payment_terms_days?: number | null } | undefined;
                  change({ vendor_id: vid, vendor_label: r?.name ?? null, vendor_vat: r?.vat_number ?? null,
                    ...(r?.payment_terms_days != null && header.payment_terms_days === '' ? { payment_terms_days: String(r.payment_terms_days) } : {}) });
                  setLines((ls) => ls.map((l) => (l.display_type || l.tax_typed ? l : { ...l, tax_code: defaultBillTax(r?.vat_number, l.product_type) })));
                }} />
              {b?.origin && <p className="text-xs text-muted-foreground">From {
                b.source_model === 'purchase_order' && b.source_id
                  ? <Link className="text-primary hover:underline" to={`/purchasing/orders/${b.source_id}`}>{b.origin}</Link>
                  : b.source_model === 'consignment'
                    ? <span className="text-foreground">{b.origin}</span>
                    : b.origin
              }</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bill-ref">Bill reference</Label>
              <Input id="bill-ref" value={header.vendor_reference} disabled={!editable} placeholder="The vendor's invoice number" onChange={(e) => change({ vendor_reference: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bill-date">Bill date</Label>
              <DateInput id="bill-date" value={header.bill_date} disabled={!editable} onChange={(e) => change({ bill_date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bill-terms">Payment terms (days)</Label>
              <Input id="bill-terms" type="number" min={0} max={365} value={header.payment_terms_days} disabled={!editable}
                onChange={(e) => change({ payment_terms_days: e.target.value, due_date: '' })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bill-due">Due date</Label>
              <DateInput id="bill-due" value={header.due_date} disabled={!editable} onChange={(e) => change({ due_date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bill-wht">Tax withheld</Label>
              {canSeeRates ? (
                <Select
                  value={header.withholding_mode === 'rate' ? (header.withholding_rate_id ?? '') : header.withholding_mode === 'manual' ? '__manual__' : '__none__'}
                  disabled={!editable}
                  onValueChange={(v) => {
                    if (v === '__none__') change({ withholding_mode: 'none', withholding_rate_id: null, amount_withholding: '0' });
                    else if (v === '__manual__') change({ withholding_mode: 'manual', withholding_rate_id: null });
                    else change({ withholding_mode: 'rate', withholding_rate_id: v, amount_withholding: '' });
                  }}>
                  <SelectTrigger id="bill-wht" aria-label="Withholding rate"><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">None</SelectItem>
                    {rates.map((r) => <SelectItem key={r.id} value={r.id}>{r.name} ({r.rate}%)</SelectItem>)}
                    <SelectItem value="__manual__">Set amount by hand</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <Input id="bill-wht" type="number" min={0} step="0.01" value={header.amount_withholding} disabled={!editable}
                  onChange={(e) => change({ amount_withholding: e.target.value, withholding_mode: Number(e.target.value) > 0 ? 'manual' : 'none' })} />
              )}
              {header.withholding_mode === 'manual' && canSeeRates && (
                <Input type="number" min={0} step="0.01" value={header.amount_withholding} disabled={!editable} aria-label="Manual withholding amount"
                  onChange={(e) => change({ amount_withholding: e.target.value })} />
              )}
              {header.withholding_mode === 'rate' && Number(header.amount_withholding || 0) > 0 && (
                <p className="text-xs text-muted-foreground">Computed: {money(header.amount_withholding)}</p>
              )}
              {header.withholding_mode === 'none' && <p className="text-xs text-muted-foreground">Withholding kept from the payment and paid to the tax office.</p>}
            </div>
          </div>

          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="w-[24%]">Product</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-24 text-right">Quantity</TableHead>
                  <TableHead className="w-28 text-right">Unit price</TableHead>
                  <TableHead className="w-20 text-right">Disc. %</TableHead>
                  <TableHead className="w-36">Tax</TableHead>
                  <TableHead className="w-28 text-right">Subtotal</TableHead>
                  {editable && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.length === 0 && (
                  <TableRow><TableCell colSpan={editable ? 8 : 7} className="py-8 text-center text-sm text-muted-foreground">No lines yet. Add what the vendor charges.</TableCell></TableRow>
                )}
                {lines.map((l) => (l.display_type ? (
                  <TableRow key={l.key} className={`erp-table-row${l.display_type === 'section' ? ' bg-muted/40' : ''}`}>
                    <TableCell colSpan={7}>
                      {editable
                        ? <Input value={l.name ?? ''} aria-label={l.display_type === 'section' ? 'Section title' : 'Note'} onChange={(e) => patchLine(l.key, { name: e.target.value })}
                            className={l.display_type === 'section' ? 'font-semibold' : 'italic'} />
                        : <span className={l.display_type === 'section' ? 'font-semibold' : 'italic text-muted-foreground'}>{l.name}</span>}
                    </TableCell>
                    {editable && <TableCell><Button variant="ghost" size="icon-sm" aria-label="Remove this line" title="Remove this line" onClick={() => removeLine(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
                  </TableRow>
                ) : (
                  <TableRow key={l.key} className="erp-table-row">
                    <TableCell>
                      {editable && !l.source_line_id
                        ? <EntityPicker type="product" value={l.product_id ?? null} valueLabel={l.product_name ?? null} placeholder="Product…"
                            onChange={(pid, rec) => {
                              const r = rec as { name?: string; product_type?: string; cost_price?: number | string } | undefined;
                              patchLine(l.key, { product_id: pid, product_name: r?.name ?? null, product_type: r?.product_type ?? null, name: r?.name ?? '',
                                unit_price: l.unit_price === '' || l.unit_price === undefined ? Number(r?.cost_price ?? 0) : l.unit_price,
                                tax_code: l.tax_typed ? l.tax_code : defaultBillTax(header.vendor_vat, r?.product_type) });
                            }} />
                        : <span className="font-medium">{l.product_name ?? ''}</span>}
                      {l.source_line_id && <span className="block text-xs text-muted-foreground">From the purchase order</span>}
                    </TableCell>
                    <TableCell>{editable ? <Input value={l.name ?? ''} aria-label="Description" onChange={(e) => patchLine(l.key, { name: e.target.value })} /> : l.name}</TableCell>
                    <TableCell className="text-right">
                      {editable
                        ? <Input type="number" min={0} step="any" className="text-right" aria-label="Quantity" value={String(l.quantity ?? '')} onChange={(e) => patchLine(l.key, { quantity: e.target.value })} />
                        : Number(l.quantity).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable
                        ? <Input type="number" min={0} step="0.01" className="text-right" aria-label="Unit price" value={String(l.unit_price ?? '')} onChange={(e) => patchLine(l.key, { unit_price: e.target.value })} />
                        : <span className="tabular-nums">{money(l.unit_price)}</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable
                        ? <Input type="number" min={0} max={100} step="any" className="text-right" aria-label="Discount %" value={String(l.discount_percent ?? 0)} onChange={(e) => patchLine(l.key, { discount_percent: e.target.value })} />
                        : Number(l.discount_percent ?? 0) ? `${Number(l.discount_percent)}%` : ''}
                    </TableCell>
                    <TableCell>
                      {editable
                        ? (
                          <Select value={l.tax_code ?? undefined} onValueChange={(v) => patchLine(l.key, { tax_code: v, tax_typed: true })}>
                            <SelectTrigger aria-label="Tax" className="h-8"><SelectValue placeholder="Tax" /></SelectTrigger>
                            <SelectContent>{BILL_TAX_CODES.map((c) => <SelectItem key={c} value={c}>{BILL_TAX_LABELS[c]}</SelectItem>)}</SelectContent>
                          </Select>
                        )
                        : <span className="text-xs">{l.tax_code ? BILL_TAX_LABELS[l.tax_code] : ''}</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(billLineAmounts(l.quantity, l.unit_price, l.discount_percent, l.tax_code).pre_tax_value)}</TableCell>
                    {editable && <TableCell><Button variant="ghost" size="icon-sm" aria-label="Remove this line" title="Remove this line" onClick={() => removeLine(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
                  </TableRow>
                )))}
              </TableBody>
            </Table>
            {editable && (
              <div className="flex flex-wrap gap-2 border-t p-2">
                <Button variant="ghost" size="sm" onClick={() => addLine(null)}><Plus className="mr-1 h-4 w-4" /> Add a line</Button>
                <Button variant="ghost" size="sm" onClick={() => addLine('section')}><Heading className="mr-1 h-4 w-4" /> Add a section</Button>
                <Button variant="ghost" size="sm" onClick={() => addLine('note')}><StickyNote className="mr-1 h-4 w-4" /> Add a note</Button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <Tabs defaultValue="notes" className="flex-1">
              <TabsList>
                <TabsTrigger value="notes">Notes</TabsTrigger>
                {b && <TabsTrigger value="history">History</TabsTrigger>}
              </TabsList>
              <TabsContent value="notes" className="pt-2">
                <Textarea rows={4} value={header.notes} disabled={!editable} placeholder="Internal notes" onChange={(e) => change({ notes: e.target.value })} />
              </TabsContent>
              {b && <TabsContent value="history" className="pt-2"><TimelinePanel path={`/invoicing/bills/${b.id}/timeline`} /></TabsContent>}
            </Tabs>
            <div className="w-full space-y-1 rounded-lg border p-4 text-sm md:w-80">
              <TotalRow label="Untaxed amount" value={money(totals.untaxed)} />
              <TotalRow label="Tax" value={money(totals.tax)} />
              <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{money(totals.total, currency)}</span></div>
              {currency !== 'ETB' && Number(b?.exchange_rate) > 0 && (
                <div className="text-xs text-muted-foreground tabular-nums">
                  1 {currency} = {Number(b!.exchange_rate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })} ETB
                  {' · '}ETB {(Number(totals.total) * Number(b!.exchange_rate)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              )}
              {Number(header.amount_withholding || 0) > 0 && <TotalRow label="Tax withheld" value={`− ${money(header.amount_withholding)}`} />}
              <TotalRow label="To pay the vendor" value={money(totals.due)} />
              {b?.state === 'posted' && (
                <>
                  <TotalRow label="Paid" value={money(b.amount_paid)} />
                  <div className="flex justify-between font-semibold"><span>Still to pay</span><span className="tabular-nums">{money(b.amount_residual, currency)}</span></div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {b && panels.map((p) => <p.Component key={p.id} billId={b.id} state={b.state} sourceModel={b.source_model ?? null} />)}
          {b && b.state === 'posted' && journalSlots.map((s) => <s.Component key={s.id} sourceModel="vendor_bill" sourceId={b.id} />)}
          {b && b.payments.length > 0 && <PaymentsPanel bill={b} />}
          {b && (
            <div className="rounded-lg border p-4 text-xs text-muted-foreground">
              {b.vendor_tin && <p>Vendor TIN: <span className="text-foreground">{b.vendor_tin}</span></p>}
              <p>{b.vendor_vat_number ? `VAT ${b.vendor_vat_number}` : 'Vendor not VAT-registered'}</p>
            </div>
          )}
        </div>
      </div>

      <Dialog open={!!differences} onOpenChange={(v) => { if (!v) setDifferences(null); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>The bill differs from its purchase order</DialogTitle></DialogHeader>
          <p className="text-sm">{differences}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDifferences(null)}>Fix the bill</Button>
            <Button onClick={() => void post(true)} disabled={act.isPending}>{act.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Post anyway</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelling} onOpenChange={setCancelling}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Cancel this bill?</DialogTitle></DialogHeader>
          <Label htmlFor="bill-cancel">Reason (optional)</Label>
          <Textarea id="bill-cancel" rows={3} maxLength={500} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelling(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => void run('cancel', { reason: cancelReason })} disabled={act.isPending}>Cancel the bill</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {b && paying && <PaymentDialog bill={b} onClose={() => setPaying(false)} />}

      <Dialog open={noteDialog !== null} onOpenChange={(o) => !o && setNoteDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{noteDialog === 'credit' ? 'Create vendor credit note' : 'Create vendor debit note'}</DialogTitle></DialogHeader>
          <Label htmlFor="note-reason">Reason</Label>
          <Textarea id="note-reason" rows={3} maxLength={500} value={noteReason} onChange={(e) => setNoteReason(e.target.value)} placeholder={noteDialog === 'credit' ? 'Return of goods, price correction…' : 'Additional charges…'} />
          {noteDialog === 'debit' && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={noteCopyLines} onChange={(e) => setNoteCopyLines(e.target.checked)} className="rounded border" />
              Copy lines from the bill
            </label>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setNoteDialog(null)}>Cancel</Button>
            <Button disabled={!noteReason.trim() || creditNote.isPending || debitNote.isPending} onClick={async () => {
              try {
                const result = noteDialog === 'credit'
                  ? await creditNote.mutateAsync({ billId: id!, reason: noteReason })
                  : await debitNote.mutateAsync({ billId: id!, reason: noteReason, copy_lines: noteCopyLines });
                setNoteDialog(null);
                toast.success(`${noteDialog === 'credit' ? 'Credit' : 'Debit'} note created`);
                navigate(`/invoicing/bills/${result.id}`);
              } catch (e) { toast.error(errorMessage(e)); }
            }}>{(creditNote.isPending || debitNote.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Create {noteDialog === 'credit' ? 'credit' : 'debit'} note</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between"><span className="text-muted-foreground">{label}</span><span className="tabular-nums">{value}</span></div>;
}

function PaymentDialog({ bill, onClose }: { bill: BillDetail; onClose: () => void }) {
  const pay = useRegisterBillPayment();
  const [amount, setAmount] = useState(String(Number(bill.amount_residual)));
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState<string>('Local Bank Transfer');
  const [reference, setReference] = useState('');
  const [bank, setBank] = useState('');
  const submit = async () => {
    try {
      const res = await pay.mutateAsync({ id: bill.id, input: { amount: Number(amount), payment_date: date, payment_mode: mode, reference: reference || undefined, bank_name: bank || undefined } });
      toast.success('Payment registered');
      const warning = (res as { warning?: string } | null | undefined)?.warning;
      if (warning) toast.warning(warning);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Pay {billTitle(bill)}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="space-y-1.5"><Label htmlFor="pay-amount">Amount ({bill.currency})</Label>
            <Input id="pay-amount" type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <p className="text-xs text-muted-foreground">Still to pay: {money(bill.amount_residual, bill.currency)}</p></div>
          <div className="space-y-1.5"><Label htmlFor="pay-date">Payment date</Label><DateInput id="pay-date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>Paid by</Label>
            <Select value={mode} onValueChange={setMode}>
              <SelectTrigger aria-label="Payment method"><SelectValue /></SelectTrigger>
              <SelectContent>{BILL_PAYMENT_MODES.map((m) => <SelectItem key={m} value={m}>{m === 'CASH' ? 'Cash' : m === 'CHEQUE' ? 'Cheque' : m}</SelectItem>)}</SelectContent>
            </Select></div>
          <div className="space-y-1.5"><Label htmlFor="pay-ref">Transfer or cheque number</Label><Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="pay-bank">Bank</Label><Input id="pay-bank" value={bank} onChange={(e) => setBank(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void submit()} disabled={pay.isPending || !(Number(amount) > 0)}>{pay.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Register</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentsPanel({ bill }: { bill: BillDetail }) {
  const { hasPermission } = useAuth();
  const cancel = useCancelBillPayment();
  const paymentJournalSlots = useSlot('invoicing.journal_entry');
  const undo = async (paymentId: string, name: string) => {
    try {
      await cancel.mutateAsync({ id: paymentId });
      toast.success(`${name} cancelled`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <div className="space-y-2 rounded-lg border p-4 text-sm">
      <h3 className="font-semibold">Payments</h3>
      {bill.payments.map((p) => (
        <div key={p.id} className="flex items-center justify-between gap-2">
          <div className={p.state === 'cancel' ? 'text-muted-foreground line-through' : ''}>
            <p className="font-medium">{p.name}</p>
            <p className="text-xs text-muted-foreground">{new Date(`${String(p.payment_date).slice(0, 10)}T00:00:00`).toLocaleDateString()} · {p.payment_mode}{p.reference ? ` · ${p.reference}` : ''}</p>
            {p.state === 'posted' && paymentJournalSlots.map((s) => (
              <div key={s.id} className="pt-0.5"><s.Component sourceModel="vendor_bill_payment" sourceId={p.id} compact /></div>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <span className="tabular-nums">{money(p.amount)}</span>
            {p.state === 'posted' && hasPermission('cancel_bill_payments') && (
              <Button variant="ghost" size="icon-sm" aria-label={`Cancel payment ${p.name}`} title={`Cancel payment ${p.name}`} disabled={cancel.isPending} onClick={() => void undo(p.id, p.name)}>
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
