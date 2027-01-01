import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Check, CheckCheck, Copy, Heading, Loader2, Lock, LockOpen, Plus, Printer, Save, Send, ShieldQuestion, StickyNote, Trash2, Undo2, X } from 'lucide-react';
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
import { TimelinePanel } from '@/components/platform/TimelinePanel';
import { useAuth } from '@/context/AuthContext';
import { useERPModules } from '@/context/ModuleContext';
import { errorMessage } from '@/lib/errors';
import { useSlot } from '@/lib/moduleSlots';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { PurchaseStateBadge } from './PurchaseOrdersPage';
import { PurchaseAlternativesPanel } from './PurchaseAlternativesPanel';
import {
  PROGRESS_LABELS, PURCHASE_STATE_LABELS, PURCHASE_TAX_CODES, PURCHASE_TAX_LABELS, defaultPurchaseTax, fetchVendorQuote, isPurchaseConfirmed, isRfq, money,
  purchaseLineAmounts, purchaseProgress, purchaseTotals, receivedText, toPurchaseLineInputs, useDeletePurchaseOrder, usePurchaseAction, usePurchaseOrder,
  useSavePurchaseOrder, type PurchaseAction, type PurchaseDetail, type PurchaseLine, type PurchaseState, type PurchaseTaxCode,
} from '@/hooks/usePurchasing';

type FormLine = Partial<PurchaseLine> & { key: string; price_typed?: boolean; tax_typed?: boolean };
let seq = 0;
const newKey = () => `p${++seq}`;
const dateOnly = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');
const fromDetail = (lines: PurchaseLine[]): FormLine[] =>
  lines.map((l) => ({ ...l, key: newKey(), price_typed: l.price_source === 'manual', tax_typed: true, date_planned: dateOnly(l.date_planned) }));

interface Header {
  vendor_id: string | null;
  vendor_label: string | null;
  vendor_vat: string | null;
  vendor_reference: string;
  date_planned: string;
  warehouse_id: string | null;
  warehouse_label: string | null;
  payment_terms_days: string;
  notes: string;
  terms: string;
}

const emptyHeader: Header = {
  vendor_id: null, vendor_label: null, vendor_vat: null, vendor_reference: '', date_planned: '', warehouse_id: null, warehouse_label: null,
  payment_terms_days: '', notes: '', terms: '',
};

function headerOf(o: PurchaseDetail): Header {
  return {
    vendor_id: o.vendor_id, vendor_label: o.vendor_name, vendor_vat: o.vendor_vat_number, vendor_reference: o.vendor_reference ?? '',
    date_planned: dateOnly(o.date_planned), warehouse_id: o.warehouse_id, warehouse_label: o.warehouse_name ?? null,
    payment_terms_days: String(o.payment_terms_days ?? ''), notes: o.notes ?? '', terms: o.terms ?? '',
  };
}

/**
 * A request for quotation / purchase order (Odoo Purchase order form, and more): status bar with
 * the approval step when the amount needs it, vendor and reference, lines priced from the vendor
 * price list (quantity breaks and lead times) or the product's cost, Ethiopian VAT / turnover tax
 * per line, live totals, then Mark as sent, Confirm (or Request approval), Approve, Cancel, Lock,
 * Duplicate and Print. Modules built on Purchasing add panels beside the lines (Receipts with Inventory).
 */
export default function PurchaseOrderPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { isModuleSubscribed } = useERPModules();
  const order = usePurchaseOrder(isNew ? undefined : id);
  const save = useSavePurchaseOrder();
  const act = usePurchaseAction();
  const del = useDeletePurchaseOrder();

  const [header, setHeader] = useState<Header>(emptyHeader);
  const [lines, setLines] = useState<FormLine[]>([]);
  const [dirty, setDirty] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    if (!order.data) return;
    setHeader(headerOf(order.data));
    setLines(fromDetail(order.data.lines));
    setDirty(false);
  }, [order.data]);

  const o = order.data;
  const state: PurchaseState = o?.state ?? 'draft';
  const editable = isNew ? hasPermission('create_purchase_orders') : isRfq(state) && hasPermission('edit_purchase_orders');
  const notesEditable = isNew || (state !== 'done' && state !== 'cancel' && hasPermission('edit_purchase_orders'));
  const currency = o?.currency ?? 'ETB';
  const panels = useSlot('purchasing.order.panels', o ? { orderId: o.id, state: o.state } : undefined);
  const totals = useMemo(() => purchaseTotals(lines.map((l) => ({
    display_type: l.display_type ?? null, quantity: l.quantity ?? 0, unit_price: l.unit_price ?? 0, discount_percent: l.discount_percent ?? 0, tax_code: l.tax_code ?? null,
  }))), [lines]);
  const progress = purchaseProgress(state, o?.receipt_status, !!o?.needs_approval);

  const change = (patch: Partial<Header>) => { setHeader((h) => ({ ...h, ...patch })); setDirty(true); };
  const patchLine = (key: string, patch: Partial<FormLine>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); setDirty(true); };

  /** Price, description and date from the vendor price list for this quantity (a typed price stays as typed). */
  const requote = async (line: FormLine, vendorId = header.vendor_id, vendorVat = header.vendor_vat) => {
    if (!vendorId || !line.product_id || !(Number(line.quantity) > 0)) return;
    try {
      const q = await fetchVendorQuote(vendorId, line.product_id, Number(line.quantity));
      setLines((ls) => ls.map((l) => (l.key !== line.key ? l : {
        ...l,
        unit_price: l.price_typed ? l.unit_price : q.unit_price,
        price_source: l.price_typed ? 'manual' : q.source,
        name: l.name || q.vendor_product_name || l.name,
        vendor_product_code: q.vendor_product_code,
        date_planned: l.date_planned || q.date_planned || '',
        tax_code: l.tax_typed ? l.tax_code : defaultPurchaseTax(vendorVat, l.product_type),
      })));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const addLine = (display_type: FormLine['display_type'] = null) => {
    setLines((ls) => [...ls, { key: newKey(), display_type, product_id: null, name: '', quantity: display_type ? 0 : 1, unit_price: '', discount_percent: 0, tax_code: null }]);
    setDirty(true);
  };
  const removeLine = (key: string) => { setLines((ls) => ls.filter((l) => l.key !== key)); setDirty(true); };

  const doSave = async () => {
    if (!header.vendor_id) { toast.error('Choose a vendor'); return null; }
    const input = {
      ...(isNew || isRfq(state) ? {
        vendor_id: header.vendor_id,
        ...(header.payment_terms_days !== '' ? { payment_terms_days: Number(header.payment_terms_days) } : {}),
        lines: toPurchaseLineInputs(lines),
        ...(isModuleSubscribed('inventory') ? { warehouse_id: header.warehouse_id } : {}),
      } : {}),
      vendor_reference: header.vendor_reference,
      ...(header.date_planned ? { date_planned: header.date_planned } : {}),
      notes: header.notes, terms: header.terms,
    };
    try {
      const saved = await save.mutateAsync({ id: isNew ? undefined : id, input });
      toast.success(isNew ? `Request ${saved.name} created` : 'Saved');
      setDirty(false);
      if (isNew) navigate(`/purchasing/orders/${saved.id}`, { replace: true });
      return saved;
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  };

  const run = async (action: PurchaseAction, body?: Record<string, unknown>) => {
    if (!o) return;
    if (dirty && (editable || notesEditable) && action !== 'duplicate') {
      const saved = await doSave();
      if (!saved) return;
    }
    try {
      const res = await act.mutateAsync({ id: o.id, action, body });
      const done: Record<PurchaseAction, string> = {
        send: 'Marked as sent', confirm: res.state === 'to_approve' ? `${res.name} waits for approval` : `${res.name} is now a purchase order`,
        request_approval: `${res.name} waits for approval`, approve: `${res.name} approved and confirmed`, cancel: 'Cancelled',
        draft: 'Back to request', lock: 'Locked', unlock: 'Unlocked', duplicate: `Copied to ${res.name}`,
      };
      toast.success(done[action]);
      if (action === 'duplicate') navigate(`/purchasing/orders/${res.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  useShortcuts([
    ...(editable || notesEditable ? [{ keys: 'mod+s', allowInInputs: true, description: 'Save', group: 'Purchase order', run: () => { void doSave(); } }] : []),
    ...(o?.actions.includes('confirm') ? [{ keys: 'c', description: 'Confirm', group: 'Purchase order', run: () => { void run('confirm'); } }] : []),
  ]);

  if (!isNew && order.isLoading) return (
    <div className="space-y-4 p-6">
      <div className="flex items-center gap-3"><Skeleton className="h-8 w-8 rounded-lg" /><div><Skeleton className="h-5 w-48" /><Skeleton className="mt-1 h-3 w-32" /></div></div>
      <div className="flex gap-2"><Skeleton className="h-8 w-20" /><Skeleton className="h-8 w-28" /></div>
      <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => <div key={i} className="space-y-1.5"><Skeleton className="h-3 w-16" /><Skeleton className="h-8 w-full" /></div>)}
      </div>
      <div className="rounded-lg border"><Skeleton className="h-48 w-full" /></div>
    </div>
  );
  if (!isNew && order.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(order.error)}</div>;

  const actions = o?.actions ?? [];
  const busy = save.isPending || act.isPending;
  const confirmed = isPurchaseConfirmed(state);
  const colCount = editable ? 9 : 8;

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to the list" title="Back to the list">
            <Link to={confirmed ? '/purchasing/orders' : '/purchasing/rfqs'}><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">{isNew ? 'New request for quotation' : o?.name}</h1>
            <p className="text-xs text-muted-foreground">{isNew ? 'Pick the vendor, then add products' : `${o?.vendor_name} · ${PURCHASE_STATE_LABELS[state]}`}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs" aria-label="Order progress">
          {progress.steps.map((s) => {
            const reached = progress.done.includes(s);
            const current = progress.current === s;
            return (
              <span key={s} aria-current={current ? 'step' : undefined}
                className={`rounded-full border px-3 py-1 ${current ? 'border-primary bg-primary font-medium text-primary-foreground' : reached ? 'border-primary bg-primary/10 font-medium text-primary' : 'text-muted-foreground'}`}>
                {PROGRESS_LABELS[s]}
              </span>
            );
          })}
          {(state === 'done' || state === 'cancel') && <PurchaseStateBadge state={state} />}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(editable || (notesEditable && !isNew)) && (
          <Button onClick={() => { void doSave(); }} disabled={busy || (!dirty && !isNew)} title={shortcutHint('Save', 'mod+s')}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
          </Button>
        )}
        {actions.includes('confirm') && <Button onClick={() => run('confirm')} disabled={busy} title={shortcutHint('Confirm', 'c')}><Check className="mr-1 h-4 w-4" /> Confirm order</Button>}
        {actions.includes('request_approval') && (
          <Button onClick={() => run('request_approval')} disabled={busy} title="This amount needs a manager's approval"><ShieldQuestion className="mr-1 h-4 w-4" /> Request approval</Button>
        )}
        {actions.includes('approve') && <Button onClick={() => run('approve')} disabled={busy}><CheckCheck className="mr-1 h-4 w-4" /> Approve</Button>}
        {actions.includes('send') && (
          <Button variant="outline" onClick={() => run('send')} disabled={busy}><Send className="mr-1 h-4 w-4" /> {state === 'sent' ? 'Mark as sent again' : 'Mark as sent'}</Button>
        )}
        {actions.includes('lock') && <Button variant="outline" onClick={() => run('lock')} disabled={busy}><Lock className="mr-1 h-4 w-4" /> Lock</Button>}
        {actions.includes('unlock') && <Button variant="outline" onClick={() => run('unlock')} disabled={busy}><LockOpen className="mr-1 h-4 w-4" /> Unlock</Button>}
        {actions.includes('draft') && <Button variant="outline" onClick={() => run('draft')} disabled={busy}><Undo2 className="mr-1 h-4 w-4" /> Set to request</Button>}
        {actions.includes('cancel') && <Button variant="outline" onClick={() => setCancelOpen(true)} disabled={busy}><X className="mr-1 h-4 w-4" /> Cancel</Button>}
        {o && hasPermission('create_purchase_orders') && <Button variant="ghost" onClick={() => run('duplicate')} disabled={busy}><Copy className="mr-1 h-4 w-4" /> Duplicate</Button>}
        {o && (
          <Button variant="outline" onClick={() => window.open(`/purchasing/orders/${o.id}/print?auto=1`, '_blank', 'noopener,noreferrer')} disabled={busy || dirty}
            title={dirty ? 'Save your changes first: the printout shows the saved order' : 'Print or save as PDF'}>
            <Printer className="mr-1 h-4 w-4" /> Print
          </Button>
        )}
        {o && (state === 'draft' || state === 'cancel') && !o.confirmed_at && hasPermission('delete_purchase_orders') && (
          <Button variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)} disabled={busy}><Trash2 className="mr-1 h-4 w-4" /> Delete</Button>
        )}
      </div>

      {o?.needs_approval && isRfq(state) && (
        <div className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning-surface px-3 py-2 text-sm text-warning-foreground">
          <AlertTriangle className="h-4 w-4" /> This amount is at or above the approval limit in Purchasing Settings: {hasPermission('approve_purchase_orders') ? 'confirming it approves it.' : 'a manager approves it before it becomes an order.'}
        </div>
      )}
      {state === 'to_approve' && (
        <div className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning-surface px-3 py-2 text-sm text-warning-foreground">
          <ShieldQuestion className="h-4 w-4" /> Waiting for approval{hasPermission('approve_purchase_orders') ? '. Check the vendor and prices, then approve.' : ' by a manager.'}
        </div>
      )}
      {state === 'cancel' && o?.cancel_reason && <p className="text-sm text-muted-foreground">Cancelled: {o.cancel_reason}</p>}
      {o?.approved_at && <p className="text-xs text-muted-foreground">Approved {new Date(o.approved_at).toLocaleString()}{o.approved_by_name ? ` by ${o.approved_by_name}` : ''}</p>}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="po-vendor">Vendor</Label>
              <EntityPicker id="po-vendor" type="vendor" value={header.vendor_id} valueLabel={header.vendor_label} disabled={!editable} placeholder="Vendor…"
                onChange={(vid, rec) => {
                  const r = rec as { name?: string; vat_number?: string | null; payment_terms_days?: number | null } | undefined;
                  const vat = r?.vat_number ?? null;
                  change({ vendor_id: vid, vendor_label: r?.name ?? null, vendor_vat: vat,
                    ...(r?.payment_terms_days != null && header.payment_terms_days === '' ? { payment_terms_days: String(r.payment_terms_days) } : {}) });
                  // A new vendor has its own prices and tax: price the lines again (typed prices stay).
                  setLines((ls) => ls.map((l) => (l.tax_typed ? l : { ...l, tax_code: l.product_id ? defaultPurchaseTax(vat, l.product_type) : l.tax_code })));
                  lines.forEach((l) => { void requote(l, vid, vat); });
                }} />
              {o?.vendor_tin && <p className="text-xs text-muted-foreground">TIN {o.vendor_tin}{o.vendor_vat_number ? ` · VAT ${o.vendor_vat_number}` : ' · not VAT-registered'}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-ref">Vendor reference</Label>
              <Input id="po-ref" value={header.vendor_reference} maxLength={100} disabled={!notesEditable} placeholder="Their quotation or order number"
                onChange={(e) => change({ vendor_reference: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-date">{confirmed ? 'Expected arrival' : 'Expected arrival (all lines)'}</Label>
              <DateInput id="po-date" value={header.date_planned} disabled={!notesEditable} onChange={(e) => change({ date_planned: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-terms-days">Payment terms (days)</Label>
              <Input id="po-terms-days" type="number" min={0} max={365} value={header.payment_terms_days} disabled={!editable}
                onChange={(e) => change({ payment_terms_days: e.target.value })} placeholder="From the vendor" />
            </div>
            {isModuleSubscribed('inventory') && (
              <div className="space-y-1.5">
                <Label htmlFor="po-warehouse">Deliver to</Label>
                <EntityPicker id="po-warehouse" type="warehouse" value={header.warehouse_id} valueLabel={header.warehouse_label} disabled={!notesEditable || confirmed}
                  placeholder="The company's main warehouse" onChange={(wid, rec) => change({ warehouse_id: wid, warehouse_label: (rec as { name?: string } | undefined)?.name ?? null })} />
              </div>
            )}
            {confirmed && o?.confirmed_at && (
              <div className="space-y-1.5"><Label>Confirmed</Label><Input value={new Date(o.confirmed_at).toLocaleString()} disabled /></div>
            )}
            {o?.buyer_name && <div className="space-y-1.5"><Label>Buyer</Label><Input value={o.buyer_name} disabled /></div>}
          </div>

          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="w-[26%]">Product</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-24 text-right">Quantity</TableHead>
                  <TableHead className="w-28 text-right">Unit price</TableHead>
                  <TableHead className="w-20 text-right">Disc. %</TableHead>
                  <TableHead className="w-28">Tax</TableHead>
                  <TableHead className="w-32">Expected</TableHead>
                  <TableHead className="w-28 text-right">Subtotal</TableHead>
                  {editable && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.length === 0 && (
                  <TableRow><TableCell colSpan={colCount} className="py-8 text-center text-sm text-muted-foreground">No lines yet. Add the products you want prices for.</TableCell></TableRow>
                )}
                {lines.map((l) => (l.display_type ? (
                  <TableRow key={l.key} className={`erp-table-row ${l.display_type === 'section' ? 'bg-muted/40' : ''}`}>
                    <TableCell colSpan={8}>
                      {editable
                        ? <Input value={l.name ?? ''} onChange={(e) => patchLine(l.key, { name: e.target.value })} aria-label={l.display_type === 'section' ? 'Section title' : 'Note'}
                            placeholder={l.display_type === 'section' ? 'Section title' : 'Note for the vendor'} className={l.display_type === 'section' ? 'font-semibold' : 'italic'} />
                        : <span className={l.display_type === 'section' ? 'font-semibold' : 'italic text-muted-foreground'}>{l.name}</span>}
                    </TableCell>
                    {editable && <TableCell><Button variant="ghost" size="icon-sm" aria-label="Remove this line" title="Remove this line" onClick={() => removeLine(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
                  </TableRow>
                ) : (
                  <TableRow key={l.key} className="erp-table-row">
                    <TableCell>
                      {editable
                        ? <EntityPicker type="product" value={l.product_id ?? null} valueLabel={l.product_name ?? null} placeholder="Product…"
                            onChange={(pid, rec) => {
                              const r = rec as { name?: string; product_type?: string } | undefined;
                              const next: FormLine = { ...l, product_id: pid, product_name: r?.name ?? null, product_type: r?.product_type ?? null, name: '', price_typed: false, unit_price: '', date_planned: '' };
                              patchLine(l.key, next);
                              void requote(next);
                            }} />
                        : <span className="font-medium">{l.product_name}</span>}
                      {l.vendor_product_code && <span className="block text-xs text-muted-foreground">Vendor code {l.vendor_product_code}</span>}
                      {confirmed && l.product_type !== 'service' && <span className="block text-xs text-muted-foreground">{receivedText({ quantity: l.quantity ?? 0, qty_received: l.qty_received })}</span>}
                    </TableCell>
                    <TableCell>
                      {editable ? <Input value={l.name ?? ''} onChange={(e) => patchLine(l.key, { name: e.target.value })} aria-label="Description" placeholder="Vendor's product name" /> : l.name}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable
                        ? <Input type="number" min={0} step="any" className="text-right" value={String(l.quantity ?? '')} aria-label="Quantity"
                            onChange={(e) => patchLine(l.key, { quantity: e.target.value })} onBlur={() => { void requote(l); }} />
                        : Number(l.quantity).toLocaleString()}
                      {l.uom_name && <span className="block text-xs text-muted-foreground">{l.uom_name}</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable
                        ? <Input type="number" min={0} step="0.01" className="text-right" value={String(l.unit_price ?? '')} aria-label="Unit price" placeholder="Vendor price"
                            onChange={(e) => patchLine(l.key, { unit_price: e.target.value, price_typed: e.target.value !== '' })} />
                        : <span className="tabular-nums">{money(l.unit_price)}</span>}
                      {l.price_source && l.unit_price !== '' && (
                        <span className="block text-xs text-muted-foreground">{l.price_source === 'vendor' ? 'Vendor price' : l.price_source === 'cost' ? 'Product cost' : 'Typed price'}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable
                        ? <Input type="number" min={0} max={100} step="any" className="text-right" value={String(l.discount_percent ?? 0)} aria-label="Discount %"
                            onChange={(e) => patchLine(l.key, { discount_percent: e.target.value })} />
                        : Number(l.discount_percent ?? 0) ? `${Number(l.discount_percent)}%` : ''}
                    </TableCell>
                    <TableCell>
                      {editable
                        ? (
                          <Select value={l.tax_code ?? undefined} onValueChange={(v) => patchLine(l.key, { tax_code: v as PurchaseTaxCode, tax_typed: true })}>
                            <SelectTrigger aria-label="Tax" className="h-8"><SelectValue placeholder="Tax" /></SelectTrigger>
                            <SelectContent>{PURCHASE_TAX_CODES.map((c) => <SelectItem key={c} value={c}>{PURCHASE_TAX_LABELS[c]}</SelectItem>)}</SelectContent>
                          </Select>
                        )
                        : <span className="text-xs">{l.tax_code ? PURCHASE_TAX_LABELS[l.tax_code] : ''}</span>}
                    </TableCell>
                    <TableCell>
                      {editable
                        ? <DateInput value={dateOnly(l.date_planned)} aria-label="Expected date" onChange={(e) => patchLine(l.key, { date_planned: e.target.value })} />
                        : <span className="text-xs">{l.date_planned ? new Date(String(l.date_planned)).toLocaleDateString() : ''}</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {money(purchaseLineAmounts(l.quantity ?? 0, l.unit_price ?? 0, l.discount_percent ?? 0, l.tax_code).pre_tax_value)}
                    </TableCell>
                    {editable && <TableCell><Button variant="ghost" size="icon-sm" aria-label="Remove this line" title="Remove this line" onClick={() => removeLine(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
                  </TableRow>
                )))}
              </TableBody>
            </Table>
            {editable && (
              <div className="flex flex-wrap gap-2 border-t p-2">
                <Button variant="ghost" size="sm" onClick={() => addLine(null)}><Plus className="mr-1 h-4 w-4" /> Add a product</Button>
                <Button variant="ghost" size="sm" onClick={() => addLine('section')}><Heading className="mr-1 h-4 w-4" /> Add a section</Button>
                <Button variant="ghost" size="sm" onClick={() => addLine('note')}><StickyNote className="mr-1 h-4 w-4" /> Add a note</Button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <Tabs defaultValue="notes" className="flex-1">
              <TabsList>
                <TabsTrigger value="notes">Notes</TabsTrigger>
                <TabsTrigger value="terms">Terms &amp; conditions</TabsTrigger>
                {o && <TabsTrigger value="history">History</TabsTrigger>}
              </TabsList>
              <TabsContent value="notes" className="pt-2">
                <Textarea rows={4} value={header.notes} disabled={!notesEditable} placeholder="Internal notes" onChange={(e) => change({ notes: e.target.value })} />
              </TabsContent>
              <TabsContent value="terms" className="pt-2">
                <Textarea rows={4} value={header.terms} disabled={!notesEditable} placeholder="Printed on the request and the order" onChange={(e) => change({ terms: e.target.value })} />
              </TabsContent>
              {o && <TabsContent value="history" className="pt-2"><TimelinePanel path={`/purchasing/orders/${o.id}/timeline`} /></TabsContent>}
            </Tabs>

            <div className="w-full space-y-1 rounded-lg border p-4 text-sm md:w-80">
              <Row label="Untaxed amount" value={money(totals.untaxed)} />
              {totals.taxes.map((t) => <Row key={t.code} label={PURCHASE_TAX_LABELS[t.code as PurchaseTaxCode] ?? t.code} value={money(t.amount)} />)}
              {totals.taxes.length === 0 && <Row label="Taxes" value={money(0)} />}
              <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{money(totals.total, currency)}</span></div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {o && <PurchaseAlternativesPanel orderId={o.id} state={o.state} vendorId={o.vendor_id ?? null} />}
          {o && panels.map((p) => <p.Component key={p.id} orderId={o.id} state={o.state} />)}
          {o && confirmed && !panels.length && (
            <div className="rounded-lg border p-4 text-sm text-muted-foreground">Receipts appear here when the company uses Inventory.</div>
          )}
          {o && (
            <div className="rounded-lg border p-4 text-xs text-muted-foreground">
              {o.origin && <p>Source: {/from\s+S\d{5}/i.test(o.origin) ? (
                <Link to={`/sales/orders?search=${encodeURIComponent(o.origin.replace(/^.*?(S\d{5})/i, '$1'))}`} className="text-primary hover:underline">{o.origin}</Link>
              ) : <span className="text-foreground">{o.origin}</span>}</p>}
              {o.vendor_phone && <p>Phone: <span className="text-foreground">{o.vendor_phone}</span></p>}
              {o.vendor_email && <p>Email: <span className="text-foreground">{o.vendor_email}</span></p>}
              {o.warehouse_name && <p>Deliver to: <span className="text-foreground">{o.warehouse_name}</span></p>}
              {isRfq(state) && <Badge variant="outline" className="mt-2">Lines can change until it is confirmed</Badge>}
            </div>
          )}
        </div>
      </div>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel {o?.name}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Its open receipts are cancelled too. Goods already received stay in stock; you can set it back to a request later.</p>
          <Label htmlFor="po-cancel-reason">Reason (optional)</Label>
          <Input id="po-cancel-reason" value={cancelReason} maxLength={500} onChange={(e) => setCancelReason(e.target.value)} placeholder="Vendor cannot deliver" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => { setCancelOpen(false); void run('cancel', cancelReason.trim() ? { reason: cancelReason.trim() } : {}); }}>Cancel the order</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {o?.name}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The request and its lines are removed. This cannot be undone.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => {
              if (!o) return;
              del.mutateAsync(o.id).then(() => { toast.success('Deleted'); navigate('/purchasing/rfqs'); }).catch((e) => toast.error(errorMessage(e)));
            }}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between"><span className="text-muted-foreground">{label}</span><span className="tabular-nums">{value}</span></div>;
}
