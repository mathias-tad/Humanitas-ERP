import { Fragment, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, BadgeCheck, Ban, Check, FilePlus2, SearchCheck, Heading, Info, Loader2, Plus, Printer, ReceiptText, RefreshCw, RotateCcw, Save, Send, Share2, StickyNote, Trash2, Undo2, Wallet, X } from 'lucide-react';
import { MorQr } from '@/components/invoicing/MorQr';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { CustomerField } from '@/components/invoicing/CustomerField';
import { TimelinePanel } from '@/components/platform/TimelinePanel';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useSlot } from '@/lib/moduleSlots';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { TRANSACTION_TYPES, TRANSACTION_TYPE_LABELS } from '@/hooks/useInvoicing';
import { money } from '@/lib/printFormat';
import { SendToCustomerDialog } from '@/components/invoicing/SendToCustomerDialog';
import {
  CANCEL_REASONS, PAYMENT_MODES, PAYMENT_MODE_LABELS, PAYMENT_STATE_LABELS, creditAmountWithVat, discountPercentOf, dueText, invoiceActions, newPriceCredit, spreadAmount, invoiceTitle, paymentTone, toInvoiceLineInputs,
  useCancelPayment, useCreditNote, useCustomerStoreCredit, useDebitNote, useDeleteInvoice, useInvoice, useInvoiceAction, useInvoicingSettings, useRegisterPayment, useSaveInvoice, useSendPaymentEinvoice, useVerifyAtMor, type MorVerifyResult,
  type CreditLineRequest, type InvoiceAction, type InvoiceDetail, type InvoiceLine, type InvoicePayment, type TransactionType,
} from '@/hooks/useInvoicing';
import { EimsBadge, InvoiceStateBadge } from './InvoicesPage';
import { DateInput } from '@/components/ui/date-input';

type FormLine = Partial<InvoiceLine> & { key: string };
let seq = 0;
const newKey = () => `il${++seq}`;
const dateOnly = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');
const todayIso = () => new Date().toISOString().slice(0, 10);

interface Header {
  customer_id: string | null;
  customer_label: string | null;
  transaction_type: TransactionType;
  invoice_date: string;
  payment_terms_days: string;
  due_date: string;
  payment_mode: string;
  customer_reference: string;
  notes: string;
  terms: string;
}

const emptyHeader = (): Header => ({
  customer_id: null, customer_label: null, transaction_type: 'B2C', invoice_date: todayIso(), payment_terms_days: '', due_date: '',
  payment_mode: 'CASH', customer_reference: '', notes: '', terms: '',
});

function headerOf(i: InvoiceDetail): Header {
  return {
    customer_id: i.customer_id, customer_label: i.customer_name, transaction_type: i.transaction_type, invoice_date: dateOnly(i.invoice_date),
    payment_terms_days: String(i.payment_terms_days ?? ''), due_date: dateOnly(i.due_date), payment_mode: i.payment_mode ?? 'CASH',
    customer_reference: i.customer_reference ?? '', notes: i.notes ?? '', terms: i.terms ?? '',
  };
}

/**
 * An invoice or credit note (Odoo Invoicing form, and more): status bar Draft -> Posted, the buyer
 * as MoR will see it, lines with the product's MoR snapshot, the MoR totals (B2G VAT withheld and
 * the amount due, the 3% income withholding shown only), Post, Register payment, Credit note,
 * Reset to draft and Cancel, the payments and credit notes, and the e-invoice status and IRN.
 * Taxes are computed by the calculation service when the draft is saved.
 */
export default function InvoicePage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const invoice = useInvoice(isNew ? undefined : id);
  const save = useSaveInvoice();
  const act = useInvoiceAction();
  const del = useDeleteInvoice();
  const pay = useRegisterPayment();
  const cancelPay = useCancelPayment();
  const credit = useCreditNote();
  const debit = useDebitNote();
  const sendPay = useSendPaymentEinvoice();
  const verify = useVerifyAtMor();
  const [verified, setVerified] = useState<MorVerifyResult | null>(null);

  const [header, setHeader] = useState<Header>(emptyHeader);
  const [lines, setLines] = useState<FormLine[]>([]);
  const [dirty, setDirty] = useState(false);
  const [morError, setMorError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [creditOpen, setCreditOpen] = useState(false);
  const [debitOpen, setDebitOpen] = useState(false);
  const [paymentToCancel, setPaymentToCancel] = useState<InvoicePayment | null>(null);
  // Send to customer (email / SMS / link): the invoice itself or one of its receipts.
  const [sharing, setSharing] = useState<{ kind: 'invoice' | 'payment'; id: string; label: string } | null>(null);
  const canSendCustomer = hasPermission('send_invoices_to_customers');
  const [morCancelOpen, setMorCancelOpen] = useState(false);
  const [morReason, setMorReason] = useState('2');
  const [morRemark, setMorRemark] = useState('');
  const openPrint = (path: string) => window.open(`${path}?auto=1`, '_blank', 'noopener');

  useEffect(() => {
    if (!invoice.data) return;
    setHeader(headerOf(invoice.data));
    setLines(invoice.data.lines.map((l) => ({ ...l, key: newKey() })));
    setDirty(false);
  }, [invoice.data]);

  const inv = invoice.data;
  const journalSlots = useSlot('invoicing.journal_entry', inv && inv.state === 'posted' ? { sourceModel: 'invoice', sourceId: inv.id } : undefined);
  const paymentJournalSlots = useSlot('invoicing.journal_entry');
  const state = inv?.state ?? 'draft';
  const isCredit = inv?.document_type === 'CRE';
  const isDebit = inv?.document_type === 'DEB';
  // Invoicing setting: line discounts typed as a fixed amount (the percent shown) or as a percent.
  const discountByAmount = useInvoicingSettings().data?.discount_entry === 'amount';
  const editable = isNew ? hasPermission('create_invoices') : state === 'draft' && hasPermission('edit_invoices');
  const linesEditable = editable && !isCredit;
  const currency = inv?.currency ?? 'ETB';
  const actions = inv ? invoiceActions(inv, hasPermission) : [];
  const busy = save.isPending || act.isPending;

  const change = (patch: Partial<Header>) => { setHeader((h) => ({ ...h, ...patch })); setDirty(true); };
  const patchLine = (key: string, patch: Partial<FormLine>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); setDirty(true); };
  const addLine = (display_type: FormLine['display_type'] = null) => {
    setLines((ls) => [...ls, { key: newKey(), display_type, product_id: null, name: '', quantity: display_type ? 0 : 1, unit_price: '', discount_percent: 0, tax_code: null }]);
    setDirty(true);
  };
  const removeLine = (key: string) => { setLines((ls) => ls.filter((l) => l.key !== key)); setDirty(true); };

  const doSave = async () => {
    if (!header.customer_id) { toast.error('Choose a customer'); return null; }
    const input = {
      ...(!isCredit ? { customer_id: header.customer_id, lines: toInvoiceLineInputs(lines) } : {}),
      transaction_type: header.transaction_type, invoice_date: header.invoice_date || undefined,
      ...(header.payment_terms_days !== '' ? { payment_terms_days: Number(header.payment_terms_days) } : {}),
      ...(header.due_date && !isNew ? { due_date: header.due_date } : {}),
      payment_mode: header.payment_mode, customer_reference: header.customer_reference, notes: header.notes, terms: header.terms,
    };
    try {
      const saved = await save.mutateAsync({ id: isNew ? undefined : id, input });
      toast.success(isNew ? 'Draft invoice created' : 'Saved');
      setDirty(false);
      if (isNew) navigate(`/invoicing/invoices/${saved.id}`, { replace: true });
      return saved;
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  };

  const run = async (action: InvoiceAction, body?: Record<string, unknown>) => {
    if (!inv) return;
    if (dirty && editable) {
      const saved = await doSave();
      if (!saved) return;
    }
    setMorError(null);
    try {
      const res = await act.mutateAsync({ id: inv.id, action, body });
      const done: Record<InvoiceAction, string> = {
        post: res.eims_status === 'registered' ? `${invoiceTitle(res)} posted and registered with MoR` : res.eims_status === 'ready' ? `${invoiceTitle(res)} posted (ready to send to MoR)` : (res.eims_status === 'failed' || res.eims_status === 'refused') ? `${invoiceTitle(res)} posted; MoR refused it (see the message)` : res.eims_status === 'queued' ? `${invoiceTitle(res)} posted; MoR did not answer, so it waits in the WORM queue` : `${invoiceTitle(res)} posted`,
        draft: 'Back to draft', cancel: 'Cancelled',
        'einvoice/send': res.eims_status === 'registered' ? 'Registered with MoR' : (res.eims_status === 'failed' || res.eims_status === 'refused') ? 'MoR refused it (see the message)' : 'MoR did not answer; it waits in the WORM queue',
        'einvoice/retry': res.eims_status === 'registered' ? 'Registered with MoR' : (res.eims_status === 'failed' || res.eims_status === 'refused') ? 'MoR refused it again (see the message)' : 'MoR still did not answer; it stays in the WORM queue',
        'einvoice/cancel': res.pending_cancel_request ? `Sent for approval as ${res.pending_cancel_request.number}: a second person approves the cancellation` : 'Cancelled at MoR',
      };
      if (res.eims_status === 'failed' || res.eims_status === 'refused') toast.error(done[action]); else if (res.eims_status === 'queued') toast.warning(done[action]); else toast.success(done[action]);
    } catch (e) {
      const msg = errorMessage(e);
      // MoR's refusal (its code and detail) or a fault on our side: kept on screen until the next try.
      if ((action === 'post' || action === 'einvoice/send' || action === 'einvoice/retry') && /^(MoR |E-invoicing |The document could not|The MoR |Not sent to MoR)/.test(msg)) setMorError(msg);
      toast.error(msg);
    }
  };

  useShortcuts([
    ...(editable ? [{ keys: 'mod+s', allowInInputs: true, description: 'Save', group: 'Invoice', run: () => { void doSave(); } }] : []),
    ...(actions.includes('post') ? [{ keys: 'p', description: 'Post', group: 'Invoice', run: () => { void run('post'); } }] : []),
    ...(actions.includes('pay') ? [{ keys: 'r', description: 'Register payment', group: 'Invoice', run: () => setPayOpen(true) }] : []),
  ]);

  if (!isNew && invoice.isLoading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!isNew && invoice.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(invoice.error)}</div>;

  const open = inv?.state === 'posted' && (inv.payment_state === 'not_paid' || inv.payment_state === 'partial');
  const title = isNew ? 'New invoice' : inv ? invoiceTitle(inv) : '';

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to the list" title="Back to the list">
            <Link to={isCredit ? '/invoicing/credit-notes' : isDebit ? '/invoicing/debit-notes' : '/invoicing/invoices'}><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">{title}</h1>
            <p className="text-xs text-muted-foreground">
              {isNew ? 'Pick the customer, then add products' : `${inv?.document_label} · ${inv?.customer_name}${inv?.origin ? ` · ${inv.origin}` : ''}`}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 text-xs">
          {(['draft', 'posted'] as const).map((s, i) => {
            const reached = state !== 'cancel' && (['draft', 'posted'] as const).indexOf(state as 'draft' | 'posted') >= i;
            return <span key={s} className={`rounded-full border px-3 py-1 ${reached ? 'border-primary bg-primary/10 font-medium text-primary' : 'text-muted-foreground'}`}>{s === 'draft' ? 'Draft' : 'Posted'}</span>;
          })}
          {state === 'cancel' && <InvoiceStateBadge state="cancel" />}
          {inv?.state === 'posted' && <Badge variant="outline" className={paymentTone(inv.payment_state, inv.days_overdue)}>{PAYMENT_STATE_LABELS[inv.payment_state]}</Badge>}
          {inv && <EimsBadge status={inv.eims_status} irn={inv.irn} />}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {editable && (
          <Button onClick={() => { void doSave(); }} disabled={busy || (!dirty && !isNew)} title={shortcutHint('Save', 'mod+s')}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
          </Button>
        )}
        {actions.includes('post') && <Button onClick={() => run('post')} disabled={busy} title={shortcutHint('Post', 'p')}><Check className="mr-1 h-4 w-4" /> Post</Button>}
        {actions.includes('pay') && <Button onClick={() => setPayOpen(true)} disabled={busy} title={shortcutHint('Register payment', 'r')}><Wallet className="mr-1 h-4 w-4" /> {isCredit ? 'Refund' : 'Register payment'}</Button>}
        {actions.includes('credit') && <Button variant="outline" onClick={() => setCreditOpen(true)} disabled={busy}><ReceiptText className="mr-1 h-4 w-4" /> Credit note</Button>}
        {actions.includes('debit') && <Button variant="outline" onClick={() => setDebitOpen(true)} disabled={busy}><FilePlus2 className="mr-1 h-4 w-4" /> Debit note</Button>}
        {inv && state === 'posted' && !isCredit && hasPermission('view_returns') && (
          <Button asChild variant="outline">
            <Link to={`/sales/returns?invoice_id=${inv.id}&customer_id=${inv.customer_id}`}><RotateCcw className="mr-1 h-4 w-4" /> Returns</Link>
          </Button>
        )}
        {actions.includes('draft') && <Button variant="outline" onClick={() => run('draft')} disabled={busy}><Undo2 className="mr-1 h-4 w-4" /> Reset to draft</Button>}
        {actions.includes('cancel') && <Button variant="outline" onClick={() => setCancelOpen(true)} disabled={busy}><X className="mr-1 h-4 w-4" /> Cancel</Button>}
        {actions.includes('print') && inv && <Button variant="outline" onClick={() => openPrint(`/invoicing/invoices/${inv.id}/print`)}><Printer className="mr-1 h-4 w-4" /> Print</Button>}
        {inv && inv.state !== 'draft' && canSendCustomer && (
          <Button variant="outline" onClick={() => setSharing({ kind: 'invoice', id: inv.id, label: `${(inv.document_label ?? 'invoice').toLowerCase()} ${inv.name ?? ''}`.trim() })}>
            <Share2 className="mr-1 h-4 w-4" /> Send to customer
          </Button>
        )}
        {actions.includes('send') && <Button onClick={() => run('einvoice/send')} disabled={busy}><Send className="mr-1 h-4 w-4" /> Send to MoR</Button>}
        {actions.includes('retry') && <Button variant="outline" onClick={() => run('einvoice/retry')} disabled={busy}><RefreshCw className="mr-1 h-4 w-4" /> Send to MoR again</Button>}
        {actions.includes('cancel_mor') && <Button variant="outline" onClick={() => setMorCancelOpen(true)} disabled={busy}><Ban className="mr-1 h-4 w-4" /> Cancel at MoR</Button>}
        {actions.includes('delete') && (
          <Button variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)} disabled={busy}><Trash2 className="mr-1 h-4 w-4" /> Delete</Button>
        )}
      </div>

      {inv?.totals_stale && (
        <div className="flex items-center gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning-foreground">
          <AlertTriangle className="h-4 w-4" /> The tax calculator was not reachable, so the taxes and totals are pending. They update by themselves; the invoice cannot be posted until then.
        </div>
      )}
      {inv?.pending_cancel_request && (
        <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning-foreground">
          <Ban className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Cancellation at MoR waiting for approval ({inv.pending_cancel_request.number}). It stays registered until a second person approves it in{' '}
            <Link to="/settings/e-invoicing?tab=cancellations" className="underline">E-invoicing → Cancellations</Link>.
          </span>
        </div>
      )}
      {morError && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span><b>Not posted.</b> {morError} Nothing was sent to the WORM queue; fix it and post again.</span>
        </div>
      )}
      {inv && inv.state === 'posted' && inv.eims_status === 'not_required' && !inv.irn && inv.einvoicing_subscribed && !inv.einvoicing_active && (
        <div className="flex items-start gap-2 rounded-md border px-3 py-2 text-sm text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <b>Not sent to MoR:</b> e-invoicing is not switched on for this company.
            {hasPermission('view_einvoicing') && <> <Link className="text-primary hover:underline" to="/settings/e-invoicing">Open E-invoicing settings</Link> (lock onboarding, then switch it on).</>}
          </span>
        </div>
      )}
      {inv?.eims_error_message && inv.eims_status === 'queued' && (
        <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span><b>In the WORM queue</b> (MoR did not answer). {inv.eims_error_message}</span>
        </div>
      )}
      {inv?.eims_error_message && (inv.eims_status === 'failed' || inv.eims_status === 'refused') && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> <span><b>Not registered with MoR.</b> {inv.eims_error_message}</span>
        </div>
      )}
      {(isCredit || isDebit) && inv?.reason && <p className="text-sm">Reason: <span className="font-medium">{inv.reason}</span>{inv.reversed_invoice_name && <> · {isDebit ? 'charges more on' : 'corrects'} <Link className="text-primary hover:underline" to={`/invoicing/invoices/${inv.reversed_invoice_id}`}>{inv.reversed_invoice_name}</Link></>}</p>}
      {state === 'cancel' && inv?.cancel_reason && <p className="text-sm text-muted-foreground">Cancelled: {inv.cancel_reason}</p>}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="inv-customer">Customer</Label>
              <CustomerField id="inv-customer" value={header.customer_id} valueLabel={header.customer_label} transactionType={header.transaction_type}
                disabled={!editable || isCredit || isDebit || !!inv?.source_id}
                onChange={(cid, rec) => change({ customer_id: cid, customer_label: rec ? (rec.name ?? null) : null,
                  ...(rec ? { transaction_type: (rec.tin ? 'B2B' : 'B2C') as TransactionType } : {}) })}
                // A saved draft takes the customer's new details at once (posting takes them again).
                onUpdated={() => { if (!isNew && editable && !isCredit) void doSave(); }} />
              {inv && (
                <p className="text-xs text-muted-foreground">
                  {[inv.customer_tin && `TIN ${inv.customer_tin}`, inv.customer_vat_number && `VAT ${inv.customer_vat_number}`, inv.customer_city].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Transaction type</Label>
              <Select value={header.transaction_type} onValueChange={(v) => change({ transaction_type: v as TransactionType })} disabled={!editable || isCredit || isDebit}>
                <SelectTrigger aria-label="Transaction type"><SelectValue /></SelectTrigger>
                <SelectContent>{TRANSACTION_TYPES.map((t) => <SelectItem key={t} value={t}>{TRANSACTION_TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-date">{isCredit ? 'Credit note date' : isDebit ? 'Debit note date' : 'Invoice date'}</Label>
              <DateInput id="inv-date" value={header.invoice_date} disabled={!editable} onChange={(e) => change({ invoice_date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-terms-days">Payment terms (days)</Label>
              <Input id="inv-terms-days" type="number" min={0} max={365} value={header.payment_terms_days} disabled={!editable || isCredit}
                onChange={(e) => change({ payment_terms_days: e.target.value, due_date: '' })} placeholder="From the customer" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-due">Due date</Label>
              <DateInput id="inv-due" value={header.due_date} disabled={!editable || isCredit || isNew} onChange={(e) => change({ due_date: e.target.value })} />
              {inv && open && <p className={`text-xs ${inv.days_overdue > 0 ? 'text-destructive' : 'text-muted-foreground'}`}>{dueText(inv.due_date, todayIso(), true)}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Payment mode</Label>
              <Select value={header.payment_mode} onValueChange={(v) => change({ payment_mode: v })} disabled={!editable}>
                <SelectTrigger aria-label="Payment mode"><SelectValue /></SelectTrigger>
                <SelectContent>{PAYMENT_MODES.map((m) => <SelectItem key={m} value={m}>{PAYMENT_MODE_LABELS[m]}</SelectItem>)}</SelectContent>
              </Select>
              {inv && <p className="text-xs text-muted-foreground">MoR payment term: {inv.payment_term === 'CREDIT' ? 'Credit' : 'Immediate'}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-ref">Customer reference</Label>
              <Input id="inv-ref" value={header.customer_reference} maxLength={100} disabled={!editable} placeholder="Their PO number"
                onChange={(e) => change({ customer_reference: e.target.value })} />
            </div>
            {inv?.salesperson_name && <div className="space-y-1.5"><Label>Salesperson</Label><Input value={inv.salesperson_name} disabled /></div>}
          </div>

          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="w-[30%]">Product</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-24 text-right">Quantity</TableHead>
                  <TableHead className="w-28 text-right">Unit price</TableHead>
                  <TableHead className={`${discountByAmount ? 'w-28' : 'w-20'} text-right`}>{discountByAmount ? 'Discount' : 'Disc. %'}</TableHead>
                  <TableHead className="w-20">Tax</TableHead>
                  <TableHead className="w-28 text-right">Subtotal</TableHead>
                  {linesEditable && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="py-8 text-center text-sm text-muted-foreground">No lines yet. Add a product to bill it.</TableCell></TableRow>
                )}
                {lines.map((l) => (l.display_type ? (
                  <TableRow key={l.key} className={`erp-table-row${l.display_type === 'section' ? ' bg-muted/40' : ''}`}>
                    <TableCell colSpan={7}>
                      {linesEditable
                        ? <Input value={l.name ?? ''} onChange={(e) => patchLine(l.key, { name: e.target.value })} aria-label={l.display_type === 'section' ? 'Section title' : 'Note'}
                            placeholder={l.display_type === 'section' ? 'Section title' : 'Note for the customer'} className={l.display_type === 'section' ? 'font-semibold' : 'italic'} />
                        : <span className={l.display_type === 'section' ? 'font-semibold' : 'italic text-muted-foreground'}>{l.name}</span>}
                    </TableCell>
                    {linesEditable && <TableCell><Button variant="ghost" size="icon-sm" aria-label="Remove this line" title="Remove this line" onClick={() => removeLine(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
                  </TableRow>
                ) : (
                  <TableRow key={l.key} className="erp-table-row">
                    <TableCell>
                      {linesEditable && !l.source_line_id
                        ? <EntityPicker type="product" value={l.product_id ?? null} valueLabel={l.product_name ?? null} placeholder="Product…"
                            onChange={(pid, rec) => patchLine(l.key, { product_id: pid, product_name: rec ? ((rec as { name?: string }).name ?? null) : null, name: '', unit_price: '' })} />
                        : <span className="font-medium">{l.product_name}</span>}
                      {l.unit_code && <span className="block text-xs text-muted-foreground">MoR unit {l.unit_code}</span>}
                    </TableCell>
                    <TableCell>
                      {linesEditable ? <Input value={l.name ?? ''} onChange={(e) => patchLine(l.key, { name: e.target.value })} aria-label="Description" placeholder="Product's invoice description" /> : l.name}
                    </TableCell>
                    <TableCell className="text-right">
                      {linesEditable ? <Input type="number" min={0} step="any" className="text-right" value={String(l.quantity ?? '')} aria-label="Quantity"
                        onChange={(e) => patchLine(l.key, { quantity: e.target.value })} /> : Number(l.quantity).toLocaleString()}
                      {l.uom_name && <span className="block text-xs text-muted-foreground">{l.uom_name}</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {linesEditable
                        ? <Input type="number" min={0} step="0.01" className="text-right" value={String(l.unit_price ?? '')} aria-label="Unit price" placeholder="Sales price"
                            onChange={(e) => patchLine(l.key, { unit_price: e.target.value })} />
                        : <span className="tabular-nums">{money(l.unit_price)}</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {linesEditable && discountByAmount ? (
                        <>
                          <Input type="number" min={0} step="0.01" className="text-right" value={String(l.discount_fixed ?? '')} aria-label="Discount amount" placeholder="0.00"
                            onChange={(e) => patchLine(l.key, { discount_fixed: e.target.value, discount_percent: 0 })} />
                          {discountPercentOf(l) > 0 && <div className="mt-0.5 text-xs text-muted-foreground">= {discountPercentOf(l)}%</div>}
                        </>
                      ) : linesEditable ? (
                        <>
                          <Input type="number" min={0} max={100} step="any" className="text-right" value={String(Number(l.discount_fixed || 0) > 0 ? discountPercentOf(l) : (l.discount_percent ?? 0))} aria-label="Discount %"
                            onChange={(e) => patchLine(l.key, { discount_percent: e.target.value, discount_fixed: null })} />
                          {Number(l.discount_percent || 0) > 0 && Number(l.quantity) * Number(l.unit_price) > 0 && !(Number(l.discount_fixed || 0) > 0) && (
                            <div className="mt-0.5 text-xs text-muted-foreground">= {money(Number(l.quantity) * Number(l.unit_price) * Number(l.discount_percent) / 100)}</div>
                          )}
                        </>
                      ) : Number(l.discount_fixed || 0) > 0
                        ? <span className="tabular-nums">{money(l.discount_fixed)}<span className="block text-xs text-muted-foreground">{discountPercentOf(l)}%</span></span>
                        : Number(l.discount_percent ?? 0) ? `${Number(l.discount_percent)}%` : ''}
                    </TableCell>
                    <TableCell><span className="text-xs">{l.tax_code ?? ''}</span></TableCell>
                    <TableCell className="text-right tabular-nums">{l.pre_tax_value !== undefined && !dirty ? money(l.pre_tax_value) : ''}</TableCell>
                    {linesEditable && <TableCell><Button variant="ghost" size="icon-sm" aria-label="Remove this line" title="Remove this line" onClick={() => removeLine(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
                  </TableRow>
                )))}
              </TableBody>
            </Table>
            {linesEditable && (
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
                {inv && <TabsTrigger value="history">History</TabsTrigger>}
              </TabsList>
              <TabsContent value="notes" className="pt-2">
                <Textarea rows={4} value={header.notes} disabled={!editable} placeholder="Internal notes" onChange={(e) => change({ notes: e.target.value })} />
              </TabsContent>
              <TabsContent value="terms" className="pt-2">
                <Textarea rows={4} value={header.terms} disabled={!editable} placeholder="Printed on the invoice" onChange={(e) => change({ terms: e.target.value })} />
              </TabsContent>
              {inv && <TabsContent value="history" className="pt-2"><TimelinePanel path={`/invoicing/invoices/${inv.id}/timeline`} /></TabsContent>}
            </Tabs>

            <div className="w-full space-y-1 rounded-lg border p-4 text-sm md:w-80">
              {(!inv || dirty) && <p className="text-muted-foreground">{inv ? 'Save to update the taxes and totals.' : 'Totals appear when you save the draft.'}</p>}
              {inv && !dirty && (
                <>
                  <Row label="Total before discount" value={money(inv.amount_total_lines)} />
                  {Number(inv.amount_discount) > 0 && <Row label="Discount" value={`− ${money(inv.amount_discount)}`} />}
                  {Number(inv.amount_excise) > 0 && <Row label="Excise" value={money(inv.amount_excise)} />}
                  <Row label="Untaxed amount" value={money(inv.amount_untaxed)} />
                  <Row label="Taxes" value={money(inv.amount_tax)} />
                  <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{money(inv.amount_total, currency)}</span></div>
                  {currency !== 'ETB' && Number(inv.exchange_rate) > 0 && (
                    <div className="text-xs text-muted-foreground tabular-nums">
                      1 {currency} = {Number(inv.exchange_rate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })} ETB
                      {' · '}ETB {(Number(inv.amount_total) * Number(inv.exchange_rate)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                  )}
                  {Number(inv.amount_vat_withheld) > 0 && <Row label="VAT withheld by the government buyer" value={`− ${money(inv.amount_vat_withheld)}`} />}
                  {Number(inv.amount_income_withholding) > 0 && (
                    <p className="pt-1 text-xs text-muted-foreground">3% income withholding the buyer may keep: {money(inv.amount_income_withholding)} (shown only, not deducted)</p>
                  )}
                  {inv.state === 'posted' && (
                    <>
                      {Number(inv.amount_paid) > 0 && <Row label={isCredit ? 'Refunded' : 'Paid'} value={`− ${money(inv.amount_paid)}`} />}
                      {Number(inv.amount_credited) > 0 && <Row label={isCredit ? 'Applied to the invoice' : 'Credited'} value={`− ${money(inv.amount_credited)}`} />}
                      <Row label={isCredit ? 'Owed to the customer' : 'Amount due'} value={money(inv.amount_residual, currency)} strong />
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {inv && (inv.irn || inv.eims_status !== 'not_required') && (
            <div className="space-y-1 rounded-lg border p-4 text-xs">
              <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold"><BadgeCheck className="h-4 w-4" /> E-invoice</h2>
              <EimsBadge status={inv.eims_status} irn={inv.irn} />
              {inv.irn && <div className="flex justify-center py-2"><MorQr value={inv.eims_signed_qr} fallback={inv.irn} size={120} /></div>}
              {inv.irn && <p className="break-all">IRN <span className="font-mono text-foreground">{inv.irn}</span></p>}
              {inv.invoice_counter !== null && <p className="text-muted-foreground">Invoice counter {inv.invoice_counter}{inv.eims_document_number ? ` · MoR document no. ${inv.eims_document_number}` : ''}</p>}
              {inv.eims_status === 'queued' && <p className="text-warning-foreground">MoR did not answer: waiting in the WORM queue, sent again automatically. No IRN until MoR gives one.</p>}
              {inv.eims_cancel_reason_code && <p className="text-muted-foreground">Cancelled at MoR: {CANCEL_REASONS[inv.eims_cancel_reason_code]}{inv.eims_cancel_remark ? ` — ${inv.eims_cancel_remark}` : ''}</p>}
              {inv.eims_ack_date && <p className="text-muted-foreground">Registered {new Date(inv.eims_ack_date).toLocaleString()}</p>}
              {inv.related_irn && <p className="break-all text-muted-foreground">Corrects IRN <span className="font-mono">{inv.related_irn}</span></p>}
              {inv.irn && hasPermission('verify_einvoices') && (
                <Button variant="outline" size="sm" className="mt-1" disabled={verify.isPending}
                  title="Ask MoR what it holds for this IRN and compare it with this document"
                  onClick={() => verify.mutateAsync(inv.id).then(setVerified).catch((e) => toast.error(errorMessage(e)))}>
                  {verify.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <SearchCheck className="mr-1 h-3.5 w-3.5" />} Verify with MoR
                </Button>
              )}
            </div>
          )}
          {inv && inv.state === 'posted' && (
            <div className="space-y-2 rounded-lg border p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><Wallet className="h-4 w-4" /> {isCredit ? 'Refunds' : 'Payments'}</h2>
              {inv.payments.length === 0 && <p className="text-xs text-muted-foreground">Nothing received yet.</p>}
              <ul className="space-y-2">
                {inv.payments.map((p) => (
                  <li key={p.id} className={`text-sm ${p.state === 'cancelled' ? 'text-muted-foreground line-through' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{p.name}</span>
                      <span className="tabular-nums">{money(p.amount)}{Number(p.discount_amount ?? 0) > 0 ? ` + ${money(Number(p.discount_amount))} early-payment discount` : ''}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="min-w-0 break-words">{new Date(`${dateOnly(p.payment_date)}T00:00:00`).toLocaleDateString()} · {PAYMENT_MODE_LABELS[p.payment_mode] ?? p.payment_mode}{p.transaction_number ? ` · ${p.transaction_number}` : ''}</span>
                      <span className="flex shrink-0 items-center">
                      {p.state === 'posted' && !!inv.irn && (p.eims_status === 'ready' || p.eims_status === 'refused' || p.eims_status === 'failed') && p.payment_mode !== 'Store Credit' && hasPermission('send_einvoices') && (
                        <Button variant="ghost" size="icon-sm" disabled={sendPay.isPending}
                          aria-label={`Send receipt ${p.name} to MoR`} title={`Send receipt ${p.name} to MoR`}
                          onClick={() => sendPay.mutateAsync(p.id).then(() => toast.success(`Receipt ${p.name} sent to MoR`)).catch((e) => toast.error(errorMessage(e)))}>
                          <Send className="h-3 w-3" />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon-sm" aria-label={`Print receipt ${p.name}`} title={`Print receipt ${p.name}`} onClick={() => openPrint(`/invoicing/payments/${p.id}/print`)}><Printer className="h-3 w-3" /></Button>
                      {p.state === 'posted' && canSendCustomer && (
                        <Button variant="ghost" size="icon-sm" aria-label={`Send receipt ${p.name} to the customer`} title={`Send receipt ${p.name} to the customer`}
                          onClick={() => setSharing({ kind: 'payment', id: p.id, label: `receipt ${p.name}` })}><Share2 className="h-3 w-3" /></Button>
                      )}
                      {p.state === 'posted' && !p.rrn && hasPermission('cancel_invoice_payments') && (
                        <Button variant="ghost" size="icon-sm" aria-label={`Cancel payment ${p.name}`} title={`Cancel payment ${p.name}`} onClick={() => setPaymentToCancel(p)}><Ban className="h-3 w-3" /></Button>
                      )}
                      </span>
                    </div>
                    {/* MoR's RRN is 64 characters: on its own line, wrapped, so the buttons stay in the card. */}
                    {p.rrn && <p className="text-xs text-muted-foreground"><span className="font-medium">RRN</span> <span className="break-all font-mono">{p.rrn}</span></p>}
                    {inv.currency !== 'ETB' && p.payment_exchange_rate && p.state !== 'cancelled' && (() => {
                      const payRate = parseFloat(p.payment_exchange_rate);
                      const invRate = parseFloat(inv.exchange_rate);
                      const amt = parseFloat(p.amount);
                      const diff = (payRate - invRate) * amt;
                      const etbAmount = (payRate * amt).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                      return (
                        <p className="text-xs text-muted-foreground">
                          Rate {payRate.toFixed(2)} ETB/{inv.currency} · ETB {etbAmount}
                          {Math.abs(diff) >= 0.01 && (
                            <span className={diff > 0 ? 'text-success-foreground' : 'text-destructive'}> · FX {diff > 0 ? 'gain' : 'loss'} ETB {Math.abs(diff).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          )}
                        </p>
                      );
                    })()}
                    {p.state === 'cancelled' && p.cancel_reason && <p className="text-xs">Cancelled: {p.cancel_reason}</p>}
                    {p.eims_status === 'ready' && <p className="text-xs text-primary">Receipt ready to send to MoR</p>}
                    {p.eims_status === 'pending' && <p className="text-xs text-warning-foreground">Receipt waiting for MoR</p>}
                    {(p.eims_status === 'failed' || p.eims_status === 'refused') && <p className="text-xs text-destructive">MoR refused the receipt{p.eims_error_message ? `: ${p.eims_error_message}` : ''}</p>}
                    {p.state === 'posted' && paymentJournalSlots.map((s) => (
                      <div key={s.id} className="pt-0.5"><s.Component sourceModel="invoice_payment" sourceId={p.id} compact /></div>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {inv && inv.credit_notes.length > 0 && (
            <div className="space-y-2 rounded-lg border p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold"><ReceiptText className="h-4 w-4" /> {inv.credit_notes.some((c) => c.document_type === 'DEB') ? (inv.credit_notes.some((c) => c.document_type === 'CRE') ? 'Credit and debit notes' : 'Debit notes') : 'Credit notes'}</h2>
              <ul className="space-y-1">
                {inv.credit_notes.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                    <Link className="font-medium text-primary hover:underline" to={`/invoicing/invoices/${c.id}`}>{invoiceTitle(c)}</Link>
                    <span className="flex items-center gap-1"><InvoiceStateBadge state={c.state} /><span className="tabular-nums">{money(c.amount_total)}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {inv?.source_model === 'sale_order' && inv.source_id && (
            <div className="rounded-lg border p-4 text-xs text-muted-foreground">
              From sales order <Link className="text-primary hover:underline" to={`/sales/orders/${inv.source_id}`}>{inv.origin}</Link>
            </div>
          )}
          {inv && inv.state === 'posted' && journalSlots.map((s) => (
            <s.Component key={s.id} sourceModel="invoice" sourceId={inv.id} />
          ))}
        </div>
      </div>

      {sharing && (
        <SendToCustomerDialog kind={sharing.kind} id={sharing.id} label={sharing.label} open={!!sharing} canSend={canSendCustomer}
          onOpenChange={(o) => { if (!o) setSharing(null); }} />
      )}
      {inv && (
        <PaymentDialog open={payOpen} onOpenChange={setPayOpen} invoice={inv} pending={pay.isPending}
          onSubmit={(input) => pay.mutateAsync({ id: inv.id, input }).then(() => { toast.success('Payment registered'); setPayOpen(false); }).catch((e) => toast.error(errorMessage(e)))} />
      )}
      {inv && (
        <CreditNoteDialog open={creditOpen} onOpenChange={setCreditOpen} invoice={inv} pending={credit.isPending}
          onSubmit={(reason, ls) => credit.mutateAsync({ id: inv.id, reason, lines: ls })
            .then((note) => { toast.success('Draft credit note created; check it and post it'); setCreditOpen(false); navigate(`/invoicing/invoices/${note.id}`); })
            .catch((e) => toast.error(errorMessage(e)))} />
      )}

      {inv && (
        <DebitNoteDialog open={debitOpen} onOpenChange={setDebitOpen} invoice={inv} pending={debit.isPending}
          onSubmit={(reason, copyLines) => debit.mutateAsync({ id: inv.id, reason, copy_lines: copyLines })
            .then((note) => { toast.success('Draft debit note created: type the extra on each line, remove the rest, then post it'); setDebitOpen(false); navigate(`/invoicing/invoices/${note.id}`); })
            .catch((e) => toast.error(errorMessage(e)))} />
      )}

      <Dialog open={!!verified} onOpenChange={(v) => !v && setVerified(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>What MoR holds for {inv ? invoiceTitle(inv) : 'this document'}</DialogTitle></DialogHeader>
          {verified && <MorVerifyView result={verified} />}
          <DialogFooter><Button onClick={() => setVerified(null)}>Close</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!paymentToCancel} onOpenChange={(v) => !v && setPaymentToCancel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel payment {paymentToCancel?.name}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The amount goes back on what the customer owes. The payment stays in the list as cancelled.</p>
          <Label htmlFor="pay-cancel-reason">Reason</Label>
          <Input id="pay-cancel-reason" value={cancelReason} maxLength={500} onChange={(e) => setCancelReason(e.target.value)} placeholder="Bounced cheque" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentToCancel(null)}>Keep it</Button>
            <Button variant="destructive" disabled={cancelPay.isPending} onClick={() => {
              if (!paymentToCancel) return;
              cancelPay.mutateAsync({ paymentId: paymentToCancel.id, reason: cancelReason.trim() || undefined })
                .then(() => { toast.success('Payment cancelled'); setPaymentToCancel(null); setCancelReason(''); }).catch((e) => toast.error(errorMessage(e)));
            }}>Cancel the payment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={morCancelOpen} onOpenChange={setMorCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel {title} at MoR?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">MoR marks the IRN as cancelled and the invoice is cancelled here; it keeps its number. This cannot be undone. To correct an amount instead, issue a credit note.</p>
          <Label>MoR reason</Label>
          <Select value={morReason} onValueChange={setMorReason}>
            <SelectTrigger aria-label="MoR cancellation reason"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(CANCEL_REASONS).map(([k, v]) => <SelectItem key={k} value={k}>{k} · {v}</SelectItem>)}</SelectContent>
          </Select>
          <Label htmlFor="mor-remark">Remark{morReason === '4' ? ' (required)' : ' (optional)'}</Label>
          <Input id="mor-remark" value={morRemark} maxLength={200} onChange={(e) => setMorRemark(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setMorCancelOpen(false)}>Keep it</Button>
            <Button variant="destructive" disabled={busy || (morReason === '4' && !morRemark.trim())} onClick={() => {
              setMorCancelOpen(false);
              void run('einvoice/cancel', { reason_code: Number(morReason), ...(morRemark.trim() ? { remark: morRemark.trim() } : {}) });
            }}>Cancel at MoR</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel {title}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{state === 'posted' ? 'It keeps its number and stays in the list as cancelled.' : 'The draft stays in the list as cancelled.'}</p>
          <Label htmlFor="inv-cancel-reason">Reason (optional)</Label>
          <Input id="inv-cancel-reason" value={cancelReason} maxLength={500} onChange={(e) => setCancelReason(e.target.value)} placeholder="Wrong customer" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => { setCancelOpen(false); void run('cancel', cancelReason.trim() ? { reason: cancelReason.trim() } : {}); }}>Cancel it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete this draft?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The draft and its lines are removed. This cannot be undone.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => {
              if (!inv) return;
              del.mutateAsync(inv.id).then(() => { toast.success('Deleted'); navigate('/invoicing/invoices'); }).catch((e) => toast.error(errorMessage(e)));
            }}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between ${strong ? 'font-semibold' : ''}`}><span className="text-muted-foreground">{label}</span><span className="tabular-nums">{value}</span></div>;
}

/** Register payment (MoR sales receipt): the amount defaults to what is due; never more. */
export function PaymentDialog({ open, onOpenChange, invoice, pending, onSubmit }: {
  open: boolean; onOpenChange: (v: boolean) => void; invoice: InvoiceDetail; pending: boolean;
  onSubmit: (input: { amount: number; payment_date: string; payment_mode: string; transaction_number?: string; cheque_number?: string; bank_name?: string; collector_name?: string; memo?: string; discount_amount?: number }) => void;
}) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso());
  const [mode, setMode] = useState(invoice.payment_mode || 'CASH');
  const [reference, setReference] = useState('');
  const [bank, setBank] = useState('');
  const [collector, setCollector] = useState('');
  const [memo, setMemo] = useState('');
  const [takeDiscount, setTakeDiscount] = useState(false);
  useEffect(() => {
    if (!open) return;
    setTakeDiscount(false);
    setAmount(String(Number(invoice.amount_residual).toFixed(2)));
    setDate(todayIso());
    setMode(invoice.payment_mode || 'CASH');
    setReference(''); setBank(''); setCollector(''); setMemo('');
  }, [open, invoice.amount_residual, invoice.payment_mode]);
  const early = invoice.early_discount ?? null;
  const canDiscount = !!early && date <= early.until && mode !== 'Store Credit' && invoice.document_type !== 'CRE';
  const discount = canDiscount && takeDiscount ? early!.amount : 0;
  const due = Number(invoice.amount_residual) - discount;
  const value = Number(amount);
  const toggleDiscount = (on: boolean) => {
    setTakeDiscount(on);
    setAmount(String((Number(invoice.amount_residual) - (on && early ? early.amount : 0)).toFixed(2)));
  };
  const storeCredit = useCustomerStoreCredit(invoice.customer_id, open);
  const creditAvail = Number(storeCredit.data?.balance ?? 0);
  const problem = !(value > 0)
    ? 'Enter an amount'
    : discount > 0 && Math.abs(value - due) > 0.001
      ? `With the discount, pay the rest: ${money(due)}`
      : value > due + 1e-9
      ? `At most ${money(due)} is due`
      : mode === 'Store Credit' && invoice.document_type !== 'CRE' && value > creditAvail + 1e-9
        ? `Only ${money(creditAvail)} store credit available`
        : null;
  const cheque = mode === 'CHEQUE' || mode === 'CPO';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>{invoice.document_type === 'CRE' ? 'Refund' : 'Register payment'} · {invoiceTitle(invoice)}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pay-amount">Amount ({invoice.currency})</Label>
            <Input id="pay-amount" type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <p className="text-xs text-muted-foreground">Due: {money(due)}{value > 0 && value < due ? ` · ${money(due - value)} will remain (partial)` : value === due ? ' · paid in full' : ''}</p>
          </div>
          {canDiscount && (
            <label className="flex items-start gap-2 rounded-md border bg-muted/40 p-2 text-sm sm:col-span-2">
              <Checkbox checked={takeDiscount} onCheckedChange={(v) => toggleDiscount(v === true)} aria-label="Take the early-payment discount" />
              <span>
                Early-payment discount: {money(early!.amount, invoice.currency)} ({early!.percent}%) when the rest is paid by {early!.until}.
                <span className="block text-xs text-muted-foreground">Booked as Cash discount granted; the invoice and its VAT stay as they are.</span>
              </span>
            </label>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="pay-date">Date</Label>
            <DateInput id="pay-date" value={date} min={dateOnly(invoice.invoice_date)} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Payment mode</Label>
            <Select value={mode} onValueChange={setMode}>
              <SelectTrigger aria-label="Payment mode"><SelectValue /></SelectTrigger>
              <SelectContent>{PAYMENT_MODES.map((m) => <SelectItem key={m} value={m}>{PAYMENT_MODE_LABELS[m]}</SelectItem>)}</SelectContent>
            </Select>
            {creditAvail > 0 && (
              <p className="text-xs text-emerald-700">Store credit available: {money(creditAvail, invoice.currency)}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pay-ref">{cheque ? `${mode === 'CPO' ? 'CPO' : 'Cheque'} number` : mode === 'CASH' ? 'Receipt reference' : 'Transaction number'}</Label>
            <Input id="pay-ref" value={reference} maxLength={cheque ? 50 : 100} onChange={(e) => setReference(e.target.value)} placeholder={mode === 'CASH' ? 'Optional' : 'FT26112900123'} />
          </div>
          {mode !== 'CASH' && (
            <div className="space-y-1.5">
              <Label htmlFor="pay-bank">Bank</Label>
              <Input id="pay-bank" value={bank} maxLength={100} onChange={(e) => setBank(e.target.value)} placeholder="Commercial Bank of Ethiopia" />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="pay-collector">Collected by</Label>
            <Input id="pay-collector" value={collector} maxLength={100} onChange={(e) => setCollector(e.target.value)} placeholder="Optional" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="pay-memo">Memo</Label>
            <Input id="pay-memo" value={memo} maxLength={255} onChange={(e) => setMemo(e.target.value)} placeholder="Optional" />
          </div>
        </div>
        {problem && amount !== '' && <p className="text-xs text-destructive">{problem}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!!problem || pending} onClick={() => onSubmit({
            amount: Math.round(value * 100) / 100, payment_date: date, payment_mode: mode, ...(discount > 0 ? { discount_amount: discount } : {}),
            ...(reference.trim() ? (cheque ? { cheque_number: reference.trim() } : { transaction_number: reference.trim() }) : {}),
            ...(bank.trim() ? { bank_name: bank.trim() } : {}), ...(collector.trim() ? { collector_name: collector.trim() } : {}), ...(memo.trim() ? { memo: memo.trim() } : {}),
          })}>
            {pending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Wallet className="mr-1 h-4 w-4" />} {invoice.document_type === 'CRE' ? 'Refund' : 'Register'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A note needs the IRN of its invoice: with e-invoicing on, an invoice MoR does not know yet is sent first. */
/** A number shown as money; other text as it is (a TIN, a document type). */
const asMoney = (v: string) => (/^-?\d+(\.\d+)?$/.test(v) && v.includes('.') ? money(Number(v)) : v);

/** MoR's answer to Verify: registered or not, its record, and where it differs from ours. */
export function MorVerifyView({ result }: { result: MorVerifyResult }) {
  if (!result.registered) {
    return <p className="flex items-start gap-2 text-sm text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> MoR answered: {result.message}</p>;
  }
  const rows: [string, string | null][] = [
    ['Document', [result.document_type, result.document_number].filter(Boolean).join(' ') || null],
    ['Date at MoR', result.document_date],
    ['Transaction type', result.transaction_type],
    ['Buyer TIN', result.buyer_tin],
    ['Total', result.total !== null ? money(result.total) : null],
    ['VAT', result.tax !== null ? money(result.tax) : null],
  ];
  return (
    <div className="space-y-3 text-sm">
      <p className={`flex items-center gap-2 font-medium ${result.differences.length ? 'text-warning-foreground' : 'text-success-foreground'}`}>
        {result.differences.length ? <AlertTriangle className="h-4 w-4" /> : <BadgeCheck className="h-4 w-4" />}
        {result.differences.length ? 'Registered, but MoR differs from this document' : 'Registered with MoR and matching this document'}
      </p>
      <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1">
        {rows.filter(([, v]) => v).map(([k, v]) => (<Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd className="tabular-nums">{v}</dd></Fragment>))}
      </dl>
      {result.differences.length > 0 && (
        <Table>
          <TableHeader><TableRow><TableHead>Field</TableHead><TableHead>Here</TableHead><TableHead>At MoR</TableHead></TableRow></TableHeader>
          <TableBody>
            {result.differences.map((d) => (
              <TableRow key={d.field}><TableCell>{d.field}</TableCell><TableCell className="tabular-nums">{asMoney(d.ours)}</TableCell><TableCell className="tabular-nums text-destructive">{asMoney(d.mor)}</TableCell></TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function NotRegisteredWarning({ invoice }: { invoice: InvoiceDetail }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning-surface px-3 py-2 text-sm text-warning-foreground">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{invoiceTitle(invoice)} is not registered with MoR yet. Send it to MoR first: the note needs its IRN to be posted.</span>
    </div>
  );
}

/**
 * Debit note: charges more on a posted invoice at any payment stage (price too low, extra charges).
 * It starts as a draft (empty, or from the invoice's lines) to edit, then is posted, paid and, with
 * e-invoicing, registered with MoR as DEB against this invoice.
 */
function DebitNoteDialog({ open, onOpenChange, invoice, pending, onSubmit }: {
  open: boolean; onOpenChange: (v: boolean) => void; invoice: InvoiceDetail; pending: boolean;
  onSubmit: (reason: string, copyLines: boolean) => void;
}) {
  const [reason, setReason] = useState('');
  const [copyLines, setCopyLines] = useState(false);
  useEffect(() => {
    if (!open) return;
    setReason('');
    setCopyLines(false);
  }, [open, invoice.id]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Debit note for {invoiceTitle(invoice)}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">
          A debit note charges only the extra (a price that was too low: the difference per unit; transport or extra work: its price). It is a new amount to collect with its own payments,
          whether this invoice is paid or not{invoice.irn ? '; with e-invoicing it is registered with MoR against this invoice' : ''}.
        </p>
        {invoice.einvoicing_active && !invoice.irn && <NotRegisteredWarning invoice={invoice} />}
        <div className="space-y-1.5">
          <Label htmlFor="dn-reason">Reason</Label>
          <Input id="dn-reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Price corrected" />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={copyLines} onChange={(e) => setCopyLines(e.target.checked)} /> List this invoice's products at price 0 (type only the extra, remove the rest)
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!reason.trim() || pending} onClick={() => onSubmit(reason.trim(), copyLines)}>
            {pending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <FilePlus2 className="mr-1 h-4 w-4" />} Create debit note
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Credit note: the reason (sent to MoR) and what to give back: everything still creditable; line by
 * line (units back, a total amount, or the price it should have been); or one amount spread over
 * all lines by their value. Amounts are before VAT; each line's own VAT is added.
 */
type CreditHow = 'all' | 'lines' | 'spread';
type LineMode = 'quantity' | 'amount' | 'price';

function CreditNoteDialog({ open, onOpenChange, invoice, pending, onSubmit }: {
  open: boolean; onOpenChange: (v: boolean) => void; invoice: InvoiceDetail; pending: boolean;
  onSubmit: (reason: string, lines?: CreditLineRequest[]) => void;
}) {
  const products = invoice.lines.filter((l) => !l.display_type && l.id);
  const currency = invoice.currency;
  const [reason, setReason] = useState('');
  const [how, setHow] = useState<CreditHow>('all');
  const [qty, setQty] = useState<Record<string, string>>({});
  const [mode, setMode] = useState<Record<string, LineMode>>({});
  const [amount, setAmount] = useState<Record<string, string>>({});
  const [price, setPrice] = useState<Record<string, string>>({});
  const [spreadTotal, setSpreadTotal] = useState('');
  useEffect(() => {
    if (!open) return;
    setReason('');
    setHow('all');
    setQty(Object.fromEntries(products.map((l) => [l.id as string, String(Number(l.quantity))])));
    setMode({});
    setAmount({});
    setPrice({});
    setSpreadTotal('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, invoice.id]);

  const spread = spreadAmount(products.map((l) => ({ id: l.id as string, value: Number(l.pre_tax_value ?? 0) })), Number(spreadTotal || 0));
  const lineAmount = (l: InvoiceLine): number | null => {
    const id = l.id as string;
    if (mode[id] === 'amount') { const a = Number(amount[id] || 0); return a > 0 ? a : null; }
    if (mode[id] === 'price') return price[id] === undefined || price[id] === '' ? null : newPriceCredit(l, Number(price[id]));
    return null;
  };
  const requested = (): CreditLineRequest[] => {
    if (how === 'spread') return [...spread.entries()].filter(([, a]) => a > 0).map(([line_id, a]) => ({ line_id, amount: a }));
    return products.flatMap((l): CreditLineRequest[] => {
      const id = l.id as string;
      if (mode[id] === 'amount' || mode[id] === 'price') { const a = lineAmount(l); return a ? [{ line_id: id, amount: a }] : []; }
      const q = Number(qty[id] || 0);
      return q > 0 ? [{ line_id: id, quantity: q }] : [];
    });
  };
  const withVat = (lines: CreditLineRequest[]) => lines.reduce((sum, r) => {
    const l = products.find((p) => p.id === r.line_id);
    if (!l) return sum;
    const before = 'amount' in r ? r.amount : Number(l.pre_tax_value ?? 0) * r.quantity / Math.max(Number(l.quantity) || 1, 1e-9);
    return sum + creditAmountWithVat(l, before);
  }, 0);
  const chosen = how === 'all' ? [] : requested();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader><DialogTitle>Credit note for {invoiceTitle(invoice)}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">
          Posting the credit note takes it off what the customer owes{invoice.irn ? '; with e-invoicing it is registered with MoR against this invoice' : ''}.
          Only the products you credit are on it. Amounts are before VAT; each product's VAT is added.
        </p>
        {invoice.einvoicing_active && !invoice.irn && <NotRegisteredWarning invoice={invoice} />}
        <div className="space-y-1.5">
          <Label htmlFor="cn-reason">Reason</Label>
          <Input id="cn-reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Goods returned damaged" />
        </div>
        <div className="space-y-1.5">
          <Label>What to credit</Label>
          <Select value={how} onValueChange={(v) => setHow(v as CreditHow)}>
            <SelectTrigger aria-label="What to credit"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Everything still to credit on this invoice</SelectItem>
              <SelectItem value="lines">Line by line (units, an amount or a new price)</SelectItem>
              <SelectItem value="spread">One amount spread over all lines</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {how === 'lines' && (
          <Table>
            <TableHeader className="erp-table-header"><TableRow><TableHead>Product</TableHead><TableHead className="w-32 text-right">Invoiced</TableHead><TableHead className="w-36">Credit by</TableHead><TableHead className="w-48 text-right">To credit</TableHead></TableRow></TableHeader>
            <TableBody>
              {products.map((l) => {
                const id = l.id as string;
                const label = l.product_name ?? l.name;
                const m: LineMode = mode[id] ?? 'quantity';
                const a = lineAmount(l);
                const q = Number(l.quantity);
                return (
                  <TableRow key={id} className="erp-table-row">
                    <TableCell>{label}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {q.toLocaleString()} × {money(l.unit_price)}
                      <div className="text-xs text-muted-foreground">{money(l.pre_tax_value ?? 0)} before VAT</div>
                    </TableCell>
                    <TableCell>
                      <Select value={m} onValueChange={(v) => setMode((x) => ({ ...x, [id]: v as LineMode }))}>
                        <SelectTrigger aria-label={`Credit ${label} by`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="quantity">Quantity</SelectItem>
                          <SelectItem value="price">New price</SelectItem>
                          <SelectItem value="amount">Amount</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-right">
                      {m === 'quantity' && (
                        <Input type="number" min={0} step="any" className="text-right" aria-label={`Units to credit for ${label}`} placeholder="Units back"
                          value={qty[id] ?? ''} onChange={(e) => setQty((x) => ({ ...x, [id]: e.target.value }))} />
                      )}
                      {m === 'price' && (
                        <>
                          <Input type="number" min={0} step="0.01" className="text-right" aria-label={`Price ${label} should have been`} placeholder="Correct unit price"
                            value={price[id] ?? ''} onChange={(e) => setPrice((x) => ({ ...x, [id]: e.target.value }))} />
                          {price[id] !== undefined && price[id] !== '' && (a
                            ? <div className="mt-1 text-xs text-muted-foreground">({money(l.unit_price)} − {money(Number(price[id]))}) × {q.toLocaleString()} = {money(a, currency)} · {money(creditAmountWithVat(l, a), currency)} with VAT</div>
                            : <div className="mt-1 text-xs text-destructive">The new price must be below {money(l.unit_price)}</div>)}
                        </>
                      )}
                      {m === 'amount' && (
                        <>
                          <Input type="number" min={0} step="0.01" className="text-right" aria-label={`Total before VAT to give back on ${label}`} placeholder="Total, all units"
                            value={amount[id] ?? ''} onChange={(e) => setAmount((x) => ({ ...x, [id]: e.target.value }))} />
                          {a && <div className="mt-1 text-xs text-muted-foreground">{q > 0 ? `= ${money(a / q)} per unit × ${q.toLocaleString()} · ` : ''}{money(creditAmountWithVat(l, a), currency)} with VAT</div>}
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        {how === 'spread' && (
          <div className="space-y-2">
            <div className="space-y-1.5">
              <Label htmlFor="cn-spread">Amount to give back on the whole invoice (before VAT)</Label>
              <Input id="cn-spread" type="number" min={0} step="0.01" value={spreadTotal} onChange={(e) => setSpreadTotal(e.target.value)} placeholder="500.00" />
            </div>
            {spread.size > 0 && (
              <Table>
                <TableHeader className="erp-table-header"><TableRow><TableHead>Product</TableHead><TableHead className="w-36 text-right">Share</TableHead><TableHead className="w-36 text-right">With VAT</TableHead></TableRow></TableHeader>
                <TableBody>
                  {products.filter((l) => spread.has(l.id as string)).map((l) => {
                    const share = spread.get(l.id as string) as number;
                    return (
                      <TableRow key={l.id} className="erp-table-row">
                        <TableCell>{l.product_name ?? l.name}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(share, currency)}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(creditAmountWithVat(l, share), currency)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            <p className="text-xs text-muted-foreground">Split by each product's value before VAT, so every product keeps its own VAT.</p>
          </div>
        )}

        {how !== 'all' && chosen.length > 0 && (
          <p className="text-right text-sm">Credit note total: <span className="font-semibold tabular-nums">{money(withVat(chosen), currency)}</span> with VAT</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={!reason.trim() || pending || (how !== 'all' && chosen.length === 0)} onClick={() => onSubmit(reason.trim(), how === 'all' ? undefined : chosen)}>
            {pending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ReceiptText className="mr-1 h-4 w-4" />} Create credit note
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
