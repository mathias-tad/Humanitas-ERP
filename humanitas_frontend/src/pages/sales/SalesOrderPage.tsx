import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Banknote, Check, ClipboardCopy, Copy, CreditCard, ExternalLink, FileText, Heading, ListPlus, Loader2, Lock, LockOpen, Package, Plus, Printer, Receipt, RotateCcw, Save, Send, Share2, StickyNote, Trash2, Undo2, X } from 'lucide-react';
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
import { EntityPicker } from '@/components/platform/EntityPicker';
import { CustomerField } from '@/components/invoicing/CustomerField';
import { TimelinePanel } from '@/components/platform/TimelinePanel';
import { OrderCommissionSplitsCard } from '@/components/sales/OrderCommissionSplitsCard';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { useSlot } from '@/lib/moduleSlots';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { OrderStateBadge } from './SalesOrdersPage';
import {
  INVOICE_POLICY_LABELS, ORDER_STATE_LABELS, PROGRESS_LABELS, TRANSACTION_TYPES, TRANSACTION_TYPE_LABELS, deliveredText, isQuotation, money, orderActions, orderProgress,
  previewOrder, toLineInputs, useDeleteOrder, useOrder, useOrderAction, useOrderDeliveries, useOrderPaymentSummary, useSaveOrder,
  fetchQuotationTemplate, marginText, optionAmount, toOptionInputs, useQuotationTemplates, useCreateDownPayment,
  useGeneratePortalLink, usePortalTokens,
  type InvoicePolicy, type OrderAction, type OrderDetail, type OrderLine, type OrderMargin, type OrderOption, type OrderState, type OrderTotals,
  type QuotationTemplate, type SmartButtons, type TransactionType,
} from '@/hooks/useSales';
import { DateInput } from '@/components/ui/date-input';

type FormLine = Partial<OrderLine> & { key: string; price_typed?: boolean };
let seq = 0;
const newKey = () => `l${++seq}`;
const fromDetail = (lines: OrderLine[]): FormLine[] => lines.map((l) => ({ ...l, key: newKey(), price_typed: l.price_source === 'manual' }));
type FormOption = Partial<OrderOption> & { key: string; price_typed?: boolean };
const fromOptions = (options: OrderOption[] | undefined): FormOption[] =>
  (options ?? []).map((o) => ({ ...o, key: newKey(), price_typed: o.price_source === 'manual' }));
const dateOnly = (v: string | null | undefined) => (v ? String(v).slice(0, 10) : '');

function LineStockSlot(props: { productId: string | null; quantity: number; productType: string | null; counted: boolean }) {
  const slots = useSlot('sales.order.line.stock', props);
  if (!slots.length) return null;
  return (
    <>
      {slots.map(({ id, Component }) => (
        <Component key={id} {...props} />
      ))}
    </>
  );
}

interface Header {
  customer_id: string | null;
  customer_label: string | null;
  transaction_type: TransactionType;
  price_list_id: string | null;
  validity_date: string;
  commitment_date: string;
  customer_reference: string;
  payment_terms_days: string;
  invoice_policy: InvoicePolicy | '';
  notes: string;
  terms: string;
}

const emptyHeader: Header = {
  customer_id: null, customer_label: null, transaction_type: 'B2C', price_list_id: null, validity_date: '', commitment_date: '',
  customer_reference: '', payment_terms_days: '', invoice_policy: '', notes: '', terms: '',
};

function headerOf(o: OrderDetail): Header {
  return {
    customer_id: o.customer_id, customer_label: o.customer_name, transaction_type: o.transaction_type, price_list_id: o.price_list_id,
    validity_date: dateOnly(o.validity_date), commitment_date: dateOnly(o.commitment_date), customer_reference: o.customer_reference ?? '',
    payment_terms_days: String(o.payment_terms_days ?? ''), invoice_policy: o.invoice_policy ?? 'order', notes: o.notes ?? '', terms: o.terms ?? '',
  };
}

/**
 * A quotation / sales order (Odoo Sales order form, and more): status bar, customer and terms,
 * lines with products, sections and notes, list prices and live MoR taxes from the calculation
 * service, then Mark as sent, Confirm (credit check), Cancel, Lock and Duplicate. Modules built on
 * Sales add panels beside the lines (the Delivery panel when the company has Inventory).
 */
export default function SalesOrderPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const order = useOrder(isNew ? undefined : id);
  const save = useSaveOrder();
  const act = useOrderAction();
  const del = useDeleteOrder();
  const lists = useQuery({ queryKey: ['price-lists', 'active'], queryFn: () => api.get<{ id: string; name: string; currency: string }[]>('/price-lists') });

  const [header, setHeader] = useState<Header>(emptyHeader);
  const [lines, setLines] = useState<FormLine[]>([]);
  const [options, setOptions] = useState<FormOption[]>([]);
  const [templateId, setTemplateId] = useState<string>('');
  const [margin, setMargin] = useState<OrderMargin | null>(null);
  const [dirty, setDirty] = useState(false);
  const [totals, setTotals] = useState<OrderTotals | null>(null);
  const [stale, setStale] = useState(false);
  const [pricing, setPricing] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [overrideOpen, setOverrideOpen] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [dpOpen, setDpOpen] = useState(false);
  const [dpType, setDpType] = useState<'fixed' | 'percentage'>('percentage');
  const [dpValue, setDpValue] = useState('');
  const createDp = useCreateDownPayment();
  const [portalOpen, setPortalOpen] = useState(false);
  const [portalDays, setPortalDays] = useState('30');
  const generatePortal = useGeneratePortalLink();
  const portalTokens = usePortalTokens(isNew ? undefined : id);

  // Load the saved order into the form (again after every save or action).
  useEffect(() => {
    if (!order.data) return;
    setHeader(headerOf(order.data));
    setLines(fromDetail(order.data.lines));
    setOptions(fromOptions(order.data.options));
    setMargin(order.data.margin ?? null);
    setStale(order.data.totals_stale);
    setTotals(null);
    setDirty(false);
  }, [order.data]);

  const o = order.data;
  const state: OrderState = o?.state ?? 'draft';
  const editable = isNew ? hasPermission('create_sales_orders') : isQuotation(state) && hasPermission('edit_sales_orders');
  const showMargins = hasPermission('view_sales_margins');
  const templates = useQuotationTemplates();
  const notesEditable = isNew || ((state === 'draft' || state === 'sent' || state === 'sale') && hasPermission('edit_sales_orders'));
  const currency = o?.currency ?? lists.data?.find((l) => l.id === header.price_list_id)?.currency ?? 'ETB';
  const panels = useSlot('sales.order.panels', o ? { orderId: o.id, state: o.state } : undefined);
  // Progress (featureslist §4): the delivery steps come from the Sales <-> Inventory bridge when the
  // company has Inventory, the invoiced and paid steps from the order's invoices.
  const confirmed = state === 'sale' || state === 'done';
  const withStock = panels.some((p) => p.id === 'sale_stock.deliveries');
  const deliveries = useOrderDeliveries(o?.id ?? '', !!o && confirmed && withStock);
  const payment = useOrderPaymentSummary(o?.id, !!o && confirmed && o.invoice_status === 'invoiced' && hasPermission('view_invoices'));
  const progress = orderProgress(
    { state, delivery_status: withStock ? o?.delivery_status : 'none', invoice_status: o?.invoice_status },
    deliveries.data?.deliveries ?? null, payment.data ?? null,
  );

  // Live prices and taxes while a quotation is edited (nothing is saved).
  const previewKey = useMemo(() => JSON.stringify({ c: header.customer_id, p: header.price_list_id, t: header.transaction_type, l: toLineInputs(lines) }), [header.customer_id, header.price_list_id, header.transaction_type, lines]);
  const lastPreview = useRef('');
  useEffect(() => {
    if (!editable || !dirty || previewKey === lastPreview.current) return;
    const input = toLineInputs(lines);
    if (!input.some((l) => !l.display_type)) { setTotals(null); return; }
    const t = setTimeout(() => {
      lastPreview.current = previewKey;
      setPricing(true);
      previewOrder({ customer_id: header.customer_id ?? undefined, price_list_id: header.price_list_id ?? undefined, transaction_type: header.transaction_type, lines: input })
        .then((r) => {
          setStale(r.totals_stale);
          setTotals(r.totals);
          setMargin(r.margin ?? null);
          if (!header.price_list_id) setHeader((h) => ({ ...h, price_list_id: r.price_list_id }));
          // Fill the list price and the figures into the product lines (typed prices stay as typed).
          setLines((cur) => {
            let i = 0;
            return cur.map((l) => {
              if (l.display_type || !l.product_id || !(Number(l.quantity) > 0)) return l;
              const p = r.lines.filter((x) => !x.display_type)[i++];
              if (!p) return l;
              return { ...l, unit_price: l.price_typed ? l.unit_price : p.unit_price, tax_code: p.tax_code, pre_tax_value: p.pre_tax_value,
                tax_amount: p.tax_amount, total: p.total, name: l.name || p.name, margin: p.margin };
            });
          });
        })
        .catch((e) => toast.error(errorMessage(e)))
        .finally(() => setPricing(false));
    }, 400);
    return () => clearTimeout(t);
  }, [previewKey, editable, dirty, header.customer_id, header.price_list_id, header.transaction_type, lines]);

  const change = (patch: Partial<Header>) => { setHeader((h) => ({ ...h, ...patch })); setDirty(true); };
  const patchLine = (key: string, patch: Partial<FormLine>) => { setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l))); setDirty(true); };
  const addLine = (display_type: FormLine['display_type'] = null) => {
    setLines((ls) => [...ls, { key: newKey(), display_type, product_id: null, name: '', quantity: display_type ? 0 : 1, unit_price: '', discount_percent: 0, tax_code: null }]);
    setDirty(true);
  };
  const removeLine = (key: string) => { setLines((ls) => ls.filter((l) => l.key !== key)); setDirty(true); };
  const patchOption = (key: string, patch: Partial<FormOption>) => { setOptions((os) => os.map((o) => (o.key === key ? { ...o, ...patch } : o))); setDirty(true); };
  const addOption = () => {
    setOptions((os) => [...os, { key: newKey(), product_id: null, name: '', quantity: 1, discount_percent: 0, unit_price: '' }]);
    setDirty(true);
  };
  const removeOption = (key: string) => { setOptions((os) => os.filter((o) => o.key !== key)); setDirty(true); };
  /** The customer takes an optional product: it becomes a line (and counts in the totals once priced). */
  const takeOption = (key: string) => {
    const o = options.find((x) => x.key === key);
    if (!o || !o.product_id) return;
    setLines((ls) => [...ls, { key: newKey(), display_type: null, product_id: o.product_id ?? null, product_name: o.product_name ?? null, name: o.name ?? '',
      quantity: o.quantity ?? 1, unit_price: o.price_typed ? o.unit_price : '', price_typed: !!o.price_typed, discount_percent: o.discount_percent ?? 0, tax_code: null }]);
    setOptions((os) => os.filter((x) => x.key !== key));
    setDirty(true);
  };
  /** A template fills the new quotation: its lines, optional products, validity, notes and terms. */
  const applyTemplate = async (tid: string) => {
    setTemplateId(tid);
    if (!tid) return;
    try {
      const tpl: QuotationTemplate = await fetchQuotationTemplate(tid);
      const products = tpl.lines.filter((l) => !l.is_optional);
      setLines(products.map((l) => ({ key: newKey(), display_type: l.display_type, product_id: l.product_id, product_name: l.product_name ?? null,
        name: l.name ?? '', quantity: l.display_type ? 0 : l.quantity, unit_price: '', discount_percent: l.discount_percent ?? 0, tax_code: null })));
      setOptions(tpl.lines.filter((l) => l.is_optional).map((l) => ({ key: newKey(), product_id: l.product_id, product_name: l.product_name ?? null,
        name: l.name ?? '', quantity: l.quantity, discount_percent: l.discount_percent ?? 0, unit_price: '' })));
      const validity = tpl.validity_days != null
        ? new Date(Date.now() + tpl.validity_days * 86_400_000).toISOString().slice(0, 10) : null;
      setHeader((h) => ({ ...h, notes: tpl.notes ?? h.notes, terms: tpl.terms ?? h.terms, ...(validity ? { validity_date: validity } : {}) }));
      setDirty(true);
      toast.success(`Filled from ${tpl.name}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const doSave = async () => {
    if (!header.customer_id) { toast.error('Choose a customer'); return null; }
    const input = {
      ...(isNew || isQuotation(state) ? {
        customer_id: header.customer_id, transaction_type: header.transaction_type, ...(header.price_list_id ? { price_list_id: header.price_list_id } : {}),
        ...(header.validity_date ? { validity_date: header.validity_date } : {}),
        ...(header.payment_terms_days !== '' ? { payment_terms_days: Number(header.payment_terms_days) } : {}),
        lines: toLineInputs(lines),
        options: toOptionInputs(options),
        ...(isNew && templateId ? { template_id: templateId } : {}),
      } : {}),
      ...(header.commitment_date ? { commitment_date: header.commitment_date } : {}),
      ...(header.invoice_policy ? { invoice_policy: header.invoice_policy } : {}),
      customer_reference: header.customer_reference, notes: header.notes, terms: header.terms,
    };
    try {
      const saved = await save.mutateAsync({ id: isNew ? undefined : id, input });
      toast.success(isNew ? `Quotation ${saved.name} created` : 'Saved');
      setDirty(false);
      lastPreview.current = '';
      if (isNew) navigate(`/sales/orders/${saved.id}`, { replace: true });
      return saved;
    } catch (e) {
      toast.error(errorMessage(e));
      return null;
    }
  };

  const run = async (action: OrderAction, body?: Record<string, unknown>) => {
    if (!o) return;
    if (dirty && editable && action !== 'duplicate') {
      const saved = await doSave();
      if (!saved) return;
    }
    try {
      const res = await act.mutateAsync({ id: o.id, action, body });
      setWarnings(res.warnings ?? []);
      const done: Record<OrderAction, string> = { send: 'Marked as sent', confirm: `${res.name} is now a sales order`, cancel: 'Cancelled',
        draft: 'Back to quotation', lock: 'Locked', unlock: 'Unlocked', duplicate: `Copied to ${res.name}` };
      toast.success(done[action]);
      if (action === 'duplicate') navigate(`/sales/orders/${res.id}`);
    } catch (e) {
      const msg = errorMessage(e);
      if (action === 'confirm' && /Override credit limit/.test(msg)) setOverrideOpen(msg);
      else toast.error(msg);
    }
  };

  useShortcuts([
    ...(editable || notesEditable ? [{ keys: 'mod+s', allowInInputs: true, description: 'Save', group: 'Sales order', run: () => { void doSave(); } }] : []),
    ...(o && isQuotation(state) && hasPermission('confirm_sales_orders') ? [{ keys: 'c', description: 'Confirm', group: 'Sales order', run: () => { void run('confirm'); } }] : []),
  ]);

  if (!isNew && order.isLoading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  if (!isNew && order.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(order.error)}</div>;

  const actions = o ? orderActions(state, hasPermission) : [];
  const shown = totals ?? (o && !dirty ? {
    total_amount: o.amount_total_lines, total_discount: o.amount_discount, total_excise: o.amount_excise, untaxed_amount: o.amount_untaxed,
    tax_amount: o.amount_tax, grand_total: o.amount_total, vat_withheld: o.amount_vat_withheld, income_withholding: o.amount_income_withholding,
    amount_due: String(Number(o.amount_total) - Number(o.amount_vat_withheld)), vat: o.amount_tax, turnover_tax: '0',
  } as OrderTotals : null);
  const busy = save.isPending || act.isPending;

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to the list">
            <Link to={state === 'sale' || state === 'done' ? '/sales/orders' : '/sales/quotations'}><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">
              {isNew ? 'New quotation' : o?.name}
              {o && (o.revision ?? 0) > 0 && <Badge variant="outline" className="ml-2 align-middle text-xs">Rev. {o.revision}</Badge>}
            </h1>
            <p className="text-xs text-muted-foreground">{isNew ? 'Pick the customer, then add products' : `${o?.customer_name} · ${ORDER_STATE_LABELS[state]}`}</p>
          </div>
        </div>
        {/* Progress: Quotation -> Sales order -> Picking -> Packed -> Shipped -> Invoiced -> Paid; Locked and Cancelled as badges. */}
        <div className="flex flex-wrap items-center gap-1 text-xs" aria-label="Order progress">
          {progress.steps.map((s) => {
            const reached = progress.done.includes(s);
            const current = progress.current === s;
            const label = s === 'quotation' && state === 'sent' ? ORDER_STATE_LABELS.sent : PROGRESS_LABELS[s];
            return (
              <span key={s} aria-current={current ? 'step' : undefined}
                className={`rounded-full border px-3 py-1 ${current ? 'border-primary bg-primary text-primary-foreground font-medium' : reached ? 'border-primary bg-primary/10 font-medium text-primary' : 'text-muted-foreground'}`}>
                {label}
              </span>
            );
          })}
          {(state === 'done' || state === 'cancel') && <OrderStateBadge state={state} />}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(editable || (notesEditable && !isNew)) && (
          <Button onClick={() => { void doSave(); }} disabled={busy || (!dirty && !isNew)} title={shortcutHint('Save', 'mod+s')}>
            {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
          </Button>
        )}
        {actions.includes('confirm') && <Button onClick={() => run('confirm')} disabled={busy} title={shortcutHint('Confirm', 'c')}><Check className="mr-1 h-4 w-4" /> Confirm</Button>}
        {(actions.includes('send') || actions.includes('resend')) && (
          <Button variant="outline" onClick={() => run('send')} disabled={busy}><Send className="mr-1 h-4 w-4" /> {actions.includes('send') ? 'Mark as sent' : 'Mark as sent again'}</Button>
        )}
        {actions.includes('lock') && <Button variant="outline" onClick={() => run('lock')} disabled={busy}><Lock className="mr-1 h-4 w-4" /> Lock</Button>}
        {actions.includes('unlock') && <Button variant="outline" onClick={() => run('unlock')} disabled={busy}><LockOpen className="mr-1 h-4 w-4" /> Unlock</Button>}
        {actions.includes('draft') && <Button variant="outline" onClick={() => run('draft')} disabled={busy}><Undo2 className="mr-1 h-4 w-4" /> Set to quotation</Button>}
        {actions.includes('cancel') && <Button variant="outline" onClick={() => setCancelOpen(true)} disabled={busy}><X className="mr-1 h-4 w-4" /> Cancel</Button>}
        {actions.includes('duplicate') && <Button variant="ghost" onClick={() => run('duplicate')} disabled={busy}><Copy className="mr-1 h-4 w-4" /> Duplicate</Button>}
        {!isNew && o && (
          <Button variant="outline" onClick={() => window.open(`/sales/orders/${o.id}/print?auto=1`, '_blank', 'noopener,noreferrer')} disabled={busy || dirty}
            title={dirty ? 'Save your changes first: the printout shows the saved order' : 'Print or save as PDF'}>
            <Printer className="mr-1 h-4 w-4" /> Print
          </Button>
        )}
        {!isNew && o && confirmed && hasPermission('view_returns') && (
          <Button asChild variant="outline">
            <Link to={`/sales/returns?sale_order_id=${o.id}&customer_id=${o.customer_id}`}><RotateCcw className="mr-1 h-4 w-4" /> Returns</Link>
          </Button>
        )}
        {o && confirmed && hasPermission('create_invoices') && (
          <Button variant="outline" onClick={() => { setDpOpen(true); setDpType('percentage'); setDpValue(''); }} disabled={busy}>
            <Banknote className="mr-1 h-4 w-4" /> Down payment
          </Button>
        )}
        {o && isQuotation(state) && hasPermission('generate_portal_link') && (
          <Button variant="outline" onClick={() => { setPortalOpen(true); setPortalDays('30'); }} disabled={busy}>
            <Share2 className="mr-1 h-4 w-4" /> Portal link
          </Button>
        )}
        {o && (state === 'draft' || state === 'cancel') && !o.confirmed_at && hasPermission('delete_sales_orders') && (
          <Button variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)} disabled={busy}><Trash2 className="mr-1 h-4 w-4" /> Delete</Button>
        )}
      </div>

      {o && confirmed && o.smart_buttons && <SmartButtonsBar buttons={o.smart_buttons} orderId={o.id} customerId={o.customer_id} currency={currency} />}

      {stale && (
        <div className="flex items-center gap-2 rounded-md border border-warning bg-warning-surface px-3 py-2 text-sm text-warning-foreground">
          <AlertTriangle className="h-4 w-4" /> The tax calculator was not reachable, so the taxes and totals are pending. They update by themselves; the quotation cannot be sent or confirmed until then.
        </div>
      )}
      {warnings.map((w) => (
        <div key={w} className="flex items-center gap-2 rounded-md border border-warning bg-warning-surface px-3 py-2 text-sm text-warning-foreground"><AlertTriangle className="h-4 w-4" /> {w}</div>
      ))}
      {state === 'cancel' && o?.cancel_reason && <p className="text-sm text-muted-foreground">Cancelled: {o.cancel_reason}</p>}
      {o?.overdue && state !== 'cancel' && (
        <div className={`flex items-center gap-2 rounded-md border px-3 py-2 text-sm ${o.overdue.check === 'block' ? 'border-destructive/40 bg-destructive/5 text-destructive' : 'border-warning/30 bg-warning/10 text-warning-foreground'}`}>
          <AlertTriangle className="h-4 w-4" />
          {o.customer_name} has {o.overdue.count} overdue invoice{o.overdue.count === 1 ? '' : 's'} ({money(String(o.overdue.amount), currency)} due, the oldest {o.overdue.days} day{o.overdue.days === 1 ? '' : 's'} overdue).
          {o.overdue.check === 'block' && ' Their goods cannot ship until they are paid.'}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="so-customer">Customer</Label>
              <CustomerField id="so-customer" value={header.customer_id} valueLabel={header.customer_label} transactionType={header.transaction_type}
                disabled={!editable}
                onChange={(cid, rec) => change({ customer_id: cid, customer_label: rec ? (rec.name ?? null) : null, price_list_id: null,
                  ...(rec && rec.tin ? { transaction_type: 'B2B' as TransactionType } : rec ? { transaction_type: 'B2C' as TransactionType } : {}) })}
                // A saved quotation takes the customer's new details at once.
                onUpdated={() => { if (!isNew && editable) void doSave(); }} />
              {o?.customer_tin && <p className="text-xs text-muted-foreground">TIN {o.customer_tin}{o.credit_limit ? ` · credit limit ${money(o.credit_limit, currency)}` : ''}</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Transaction type</Label>
              <Select value={header.transaction_type} onValueChange={(v) => change({ transaction_type: v as TransactionType })} disabled={!editable}>
                <SelectTrigger aria-label="Transaction type"><SelectValue /></SelectTrigger>
                <SelectContent>{TRANSACTION_TYPES.map((t) => <SelectItem key={t} value={t}>{TRANSACTION_TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Price list</Label>
              <Select value={header.price_list_id ?? ''} onValueChange={(v) => change({ price_list_id: v })} disabled={!editable}>
                <SelectTrigger aria-label="Price list"><SelectValue placeholder="The customer's price list" /></SelectTrigger>
                <SelectContent>{(lists.data ?? []).map((l) => <SelectItem key={l.id} value={l.id}>{l.name} ({l.currency})</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="so-ref">Customer reference</Label>
              <Input id="so-ref" value={header.customer_reference} maxLength={100} disabled={!notesEditable} placeholder="Their PO number"
                onChange={(e) => change({ customer_reference: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="so-expiry">{state === 'sale' || state === 'done' ? 'Order date' : 'Expiry'}</Label>
              {state === 'sale' || state === 'done'
                ? <Input id="so-expiry" value={o?.confirmed_at ? new Date(o.confirmed_at).toLocaleString() : ''} disabled />
                : <DateInput id="so-expiry" value={header.validity_date} disabled={!editable} onChange={(e) => change({ validity_date: e.target.value })} />}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="so-delivery">Delivery date</Label>
              <DateInput id="so-delivery" value={header.commitment_date} disabled={!notesEditable} onChange={(e) => change({ commitment_date: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="so-terms-days">Payment terms (days)</Label>
              <Input id="so-terms-days" type="number" min={0} max={365} value={header.payment_terms_days} disabled={!editable}
                onChange={(e) => change({ payment_terms_days: e.target.value })} placeholder="From the customer" />
            </div>
            <div className="space-y-1.5">
              <Label>Invoicing policy</Label>
              <Select value={header.invoice_policy || undefined} onValueChange={(v) => change({ invoice_policy: v as InvoicePolicy })} disabled={!notesEditable}>
                <SelectTrigger aria-label="Invoicing policy"><SelectValue placeholder="From Sales Settings" /></SelectTrigger>
                <SelectContent>{(Object.keys(INVOICE_POLICY_LABELS) as InvoicePolicy[]).map((k) => <SelectItem key={k} value={k}>{INVOICE_POLICY_LABELS[k]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {o?.salesperson_name && (
              <div className="space-y-1.5"><Label>Salesperson</Label><Input value={o.salesperson_name} disabled /></div>
            )}
          </div>

          {isNew && editable && (templates.data ?? []).length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
              <Label className="text-sm">Template</Label>
              <Select value={templateId || undefined} onValueChange={(v) => { void applyTemplate(v); }}>
                <SelectTrigger className="w-72" aria-label="Quotation template"><SelectValue placeholder="Start from a quotation template" /></SelectTrigger>
                <SelectContent>{(templates.data ?? []).map((tpl) => <SelectItem key={tpl.id} value={tpl.id}>{tpl.name}</SelectItem>)}</SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground">Replaces the lines below; prices come from the customer's price list.</span>
            </div>
          )}

          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="w-[30%]">Product</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-24 text-right">Quantity</TableHead>
                  <TableHead className="w-28 text-right">Unit price</TableHead>
                  <TableHead className="w-20 text-right">Disc. %</TableHead>
                  <TableHead className="w-20">Tax</TableHead>
                  <TableHead className="w-28 text-right">Subtotal</TableHead>
                  {showMargins && <TableHead className="w-20 text-right" title="Margin on the product's cost">Margin</TableHead>}
                  {editable && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.length === 0 && (
                  <TableRow><TableCell colSpan={showMargins ? 9 : 8} className="py-8 text-center text-sm text-muted-foreground">No lines yet. Add a product to price the quotation.</TableCell></TableRow>
                )}
                {lines.map((l) => (l.display_type ? (
                  <TableRow key={l.key} className={`erp-table-row${l.display_type === 'section' ? ' bg-muted/40' : ''}`}>
                    <TableCell colSpan={showMargins ? 8 : 7}>
                      {editable
                        ? <Input value={l.name ?? ''} onChange={(e) => patchLine(l.key, { name: e.target.value })} aria-label={l.display_type === 'section' ? 'Section title' : 'Note'}
                            placeholder={l.display_type === 'section' ? 'Section title' : 'Note for the customer'} className={l.display_type === 'section' ? 'font-semibold' : 'italic'} />
                        : <span className={l.display_type === 'section' ? 'font-semibold' : 'italic text-muted-foreground'}>{l.name}</span>}
                    </TableCell>
                    {editable && <TableCell><Button variant="ghost" size="icon-sm" aria-label="Remove this line" onClick={() => removeLine(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
                  </TableRow>
                ) : (
                  <TableRow key={l.key} className="erp-table-row">
                    <TableCell>
                      {editable
                        ? <EntityPicker type="product" value={l.product_id ?? null} valueLabel={l.product_name ?? null} placeholder="Product…"
                            onChange={(pid, rec) => patchLine(l.key, { product_id: pid, product_name: rec ? ((rec as { name?: string }).name ?? null) : null, name: '', price_typed: false, unit_price: '' })} />
                        : <span className="font-medium">{l.product_name}</span>}
                      {(state === 'sale' || state === 'done') && l.product_type !== 'service' && <span className="block text-xs text-muted-foreground">{deliveredText({ quantity: l.quantity ?? 0, qty_delivered: l.qty_delivered })}</span>}
                    </TableCell>
                    <TableCell>
                      {editable ? <Input value={l.name ?? ''} onChange={(e) => patchLine(l.key, { name: e.target.value })} aria-label="Description" placeholder="Product's sales description" /> : l.name}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <LineStockSlot productId={l.product_id ?? null} quantity={Number(l.quantity || 0)} productType={l.product_type ?? null} counted={state === 'sale' || state === 'done'} />
                        {editable ? <Input type="number" min={0} step="any" className="text-right" value={String(l.quantity ?? '')} aria-label="Quantity"
                          onChange={(e) => patchLine(l.key, { quantity: e.target.value })} /> : Number(l.quantity).toLocaleString()}
                      </div>
                      {l.uom_name && <span className="block text-xs text-muted-foreground">{l.uom_name}</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable && hasPermission('change_sales_prices')
                        ? <Input type="number" min={0} step="0.01" className="text-right" value={String(l.unit_price ?? '')} aria-label="Unit price" placeholder="List price"
                            onChange={(e) => patchLine(l.key, { unit_price: e.target.value, price_typed: e.target.value !== '' })} />
                        : <span className="tabular-nums">{l.unit_price === '' || l.unit_price === undefined ? '—' : money(l.unit_price)}</span>}
                      {l.price_source === 'manual' && !editable && <span className="block text-xs text-muted-foreground">Typed price</span>}
                    </TableCell>
                    <TableCell className="text-right">
                      {editable && hasPermission('change_sales_prices')
                        ? <Input type="number" min={0} max={100} step="any" className="text-right" value={String(l.discount_percent ?? 0)} aria-label="Discount %"
                            onChange={(e) => patchLine(l.key, { discount_percent: e.target.value })} />
                        : Number(l.discount_percent ?? 0) ? `${Number(l.discount_percent)}%` : ''}
                    </TableCell>
                    <TableCell><span className="text-xs">{l.tax_code ?? ''}</span></TableCell>
                    <TableCell className="text-right tabular-nums">{l.pre_tax_value !== undefined ? money(l.pre_tax_value) : pricing ? '…' : ''}</TableCell>
                    {showMargins && (
                      <TableCell className={`text-right text-xs tabular-nums ${l.margin && l.margin.margin < 0 ? 'text-destructive' : ''}`}
                        title={l.margin ? `Cost ${money(String(l.margin.cost))} · margin ${money(String(l.margin.margin))}` : 'The product has no cost'}>
                        {marginText(l.margin)}
                      </TableCell>
                    )}
                    {editable && <TableCell><Button variant="ghost" size="icon-sm" aria-label="Remove this line" onClick={() => removeLine(l.key)}><Trash2 className="h-4 w-4" /></Button></TableCell>}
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

          {(options.length > 0 || (editable && isQuotation(state))) && (
            <div className="rounded-lg border">
              <div className="flex items-center justify-between border-b px-4 py-2">
                <div>
                  <p className="text-sm font-medium">Optional products</p>
                  <p className="text-xs text-muted-foreground">Offered on the quotation, outside the total until the customer takes one.</p>
                </div>
                {editable && <Button variant="ghost" size="sm" onClick={addOption}><Plus className="mr-1 h-4 w-4" /> Add an optional product</Button>}
              </div>
              {options.length > 0 && (
                <Table>
                  <TableHeader className="erp-table-header">
                    <TableRow>
                      <TableHead className="w-[30%]">Product</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="w-24 text-right">Quantity</TableHead>
                      <TableHead className="w-28 text-right">Unit price</TableHead>
                      <TableHead className="w-20 text-right">Disc. %</TableHead>
                      <TableHead className="w-28 text-right">Amount</TableHead>
                      {editable && <TableHead className="w-40" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {options.map((op) => {
                      const amount = optionAmount({ quantity: op.quantity ?? 0, unit_price: op.unit_price, discount_percent: op.discount_percent });
                      return (
                        <TableRow key={op.key} className="erp-table-row">
                          <TableCell>
                            {editable
                              ? <EntityPicker type="product" value={op.product_id ?? null} valueLabel={op.product_name ?? null} placeholder="Product…"
                                  onChange={(pid, rec) => patchOption(op.key, { product_id: pid, product_name: rec ? ((rec as { name?: string }).name ?? null) : null, name: '', price_typed: false, unit_price: '' })} />
                              : <span className="font-medium">{op.product_name}</span>}
                          </TableCell>
                          <TableCell>
                            {editable ? <Input value={op.name ?? ''} onChange={(e) => patchOption(op.key, { name: e.target.value })} aria-label="Optional product description" placeholder="Product's sales description" /> : op.name}
                          </TableCell>
                          <TableCell className="text-right">
                            {editable ? <Input type="number" min={0} step="any" className="text-right" value={String(op.quantity ?? '')} aria-label="Optional product quantity"
                              onChange={(e) => patchOption(op.key, { quantity: e.target.value })} /> : Number(op.quantity).toLocaleString()}
                          </TableCell>
                          <TableCell className="text-right">
                            {editable && hasPermission('change_sales_prices')
                              ? <Input type="number" min={0} step="0.01" className="text-right" value={String(op.unit_price ?? '')} aria-label="Optional product unit price" placeholder="List price"
                                  onChange={(e) => patchOption(op.key, { unit_price: e.target.value, price_typed: e.target.value !== '' })} />
                              : <span className="tabular-nums">{op.unit_price === '' || op.unit_price === undefined ? 'List price' : money(op.unit_price)}</span>}
                          </TableCell>
                          <TableCell className="text-right">
                            {editable && hasPermission('change_sales_prices')
                              ? <Input type="number" min={0} max={100} step="any" className="text-right" value={String(op.discount_percent ?? 0)} aria-label="Optional product discount %"
                                  onChange={(e) => patchOption(op.key, { discount_percent: e.target.value })} />
                              : Number(op.discount_percent ?? 0) ? `${Number(op.discount_percent)}%` : ''}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{amount !== null ? money(String(amount)) : <span className="text-xs text-muted-foreground">After saving</span>}</TableCell>
                          {editable && (
                            <TableCell>
                              <div className="flex items-center justify-end gap-1">
                                <Button variant="outline" size="sm" disabled={!op.product_id} onClick={() => takeOption(op.key)} title="The customer takes it: move it into the lines">
                                  <ListPlus className="mr-1 h-4 w-4" /> Add to order
                                </Button>
                                <Button variant="ghost" size="icon-sm" aria-label="Remove this optional product" title="Remove this optional product" onClick={() => removeOption(op.key)}><Trash2 className="h-4 w-4" /></Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </div>
          )}

          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <Tabs defaultValue="notes" className="flex-1">
              <TabsList>
                <TabsTrigger value="notes">Notes</TabsTrigger>
                <TabsTrigger value="terms">Terms &amp; conditions</TabsTrigger>
                {o && <TabsTrigger value="history">History</TabsTrigger>}
                {o && <TabsTrigger value="commission">Commission split</TabsTrigger>}
              </TabsList>
              <TabsContent value="notes" className="pt-2">
                <Textarea rows={4} value={header.notes} disabled={!notesEditable} placeholder="Internal notes" onChange={(e) => change({ notes: e.target.value })} />
              </TabsContent>
              <TabsContent value="terms" className="pt-2">
                <Textarea rows={4} value={header.terms} disabled={!notesEditable} placeholder="Printed on the quotation" onChange={(e) => change({ terms: e.target.value })} />
              </TabsContent>
              {o && <TabsContent value="history" className="pt-2"><TimelinePanel path={`/sales/orders/${o.id}/timeline`} /></TabsContent>}
              {o && <TabsContent value="commission" className="pt-2"><OrderCommissionSplitsCard orderId={o.id} /></TabsContent>}
            </Tabs>

            <div className="w-full space-y-1 rounded-lg border p-4 text-sm md:w-80">
              {!shown && <p className="text-muted-foreground">{pricing ? 'Pricing…' : 'Totals appear when you add products.'}</p>}
              {shown && (
                <>
                  <Row label="Total before discount" value={money(shown.total_amount)} />
                  {Number(shown.total_discount) > 0 && <Row label="Discount" value={`− ${money(shown.total_discount)}`} />}
                  {Number(shown.total_excise) > 0 && <Row label="Excise" value={money(shown.total_excise)} />}
                  <Row label="Untaxed amount" value={money(shown.untaxed_amount)} />
                  <Row label="Taxes" value={money(shown.tax_amount)} />
                  <div className="flex justify-between border-t pt-2 text-base font-semibold"><span>Total</span><span className="tabular-nums">{money(shown.grand_total, currency)}</span></div>
                  {Number(shown.vat_withheld) > 0 && (
                    <>
                      <Row label="VAT withheld by the government buyer" value={`− ${money(shown.vat_withheld)}`} />
                      <Row label="Amount due" value={money(shown.amount_due, currency)} strong />
                    </>
                  )}
                  {Number(shown.income_withholding) > 0 && (
                    <p className="pt-1 text-xs text-muted-foreground">3% income withholding the buyer may keep: {money(shown.income_withholding)} (shown only, not deducted)</p>
                  )}
                  {showMargins && margin && (
                    <div className="mt-2 border-t pt-2 text-xs">
                      <Row label="Cost" value={money(String(margin.cost))} />
                      <Row label="Margin" value={`${money(String(margin.margin))} (${marginText(margin)})`} strong />
                      {margin.lines_without_cost > 0 && (
                        <p className="text-muted-foreground">{margin.lines_without_cost} line{margin.lines_without_cost === 1 ? ' has' : 's have'} no product cost and {margin.lines_without_cost === 1 ? 'is' : 'are'} left out.</p>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          {o && panels.map((p) => <p.Component key={p.id} orderId={o.id} state={o.state} />)}
          {o && !panels.some((p) => p.id === 'sale_stock.deliveries') && (state === 'sale' || state === 'done') && (
            <div className="rounded-lg border p-4 text-sm text-muted-foreground">Deliveries appear here when the company uses Inventory.</div>
          )}
          {o && (
            <div className="rounded-lg border p-4 text-xs text-muted-foreground">
              <p>Price list: <span className="text-foreground">{o.price_list_name ?? '—'}</span></p>
              {o.origin && <p>Source: <span className="text-foreground">{o.origin}</span></p>}
              {o.customer_phone && <p>Phone: <span className="text-foreground">{o.customer_phone}</span></p>}
              {o.customer_email && <p>Email: <span className="text-foreground">{o.customer_email}</span></p>}
              {isQuotation(state) && <Badge variant="outline" className="mt-2">Lines can change until it is confirmed</Badge>}
            </div>
          )}
        </div>
      </div>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel {o?.name}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Its open deliveries are cancelled too. You can set it back to quotation later.</p>
          <Label htmlFor="so-cancel-reason">Reason (optional)</Label>
          <Input id="so-cancel-reason" value={cancelReason} maxLength={500} onChange={(e) => setCancelReason(e.target.value)} placeholder="Customer changed their mind" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => { setCancelOpen(false); void run('cancel', cancelReason.trim() ? { reason: cancelReason.trim() } : {}); }}>Cancel the order</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!overrideOpen} onOpenChange={(v) => !v && setOverrideOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Over the credit limit</DialogTitle></DialogHeader>
          <p className="text-sm">{overrideOpen?.replace(/\s*Confirm with "Override credit limit" to go ahead\.?/, '')}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOverrideOpen(null)}>Don't confirm</Button>
            <Button onClick={() => { setOverrideOpen(null); void run('confirm', { override_credit_limit: true }); }}>Override credit limit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete {o?.name}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">The quotation and its lines are removed. This cannot be undone.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => {
              if (!o) return;
              del.mutateAsync(o.id).then(() => { toast.success('Deleted'); navigate('/sales/quotations'); }).catch((e) => toast.error(errorMessage(e)));
            }}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dpOpen} onOpenChange={setDpOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Register a down payment</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={dpType} onValueChange={(v) => setDpType(v as 'fixed' | 'percentage')}>
                <SelectTrigger aria-label="Down payment type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="percentage">Percentage of the order total</SelectItem>
                  <SelectItem value="fixed">Fixed amount</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dp-value">{dpType === 'percentage' ? 'Percentage (%)' : `Amount (${currency})`}</Label>
              <Input id="dp-value" type="number" min={0} max={dpType === 'percentage' ? 100 : undefined} step="0.01" value={dpValue}
                onChange={(e) => setDpValue(e.target.value)} placeholder={dpType === 'percentage' ? 'e.g. 30' : 'e.g. 5000'} />
            </div>
            {dpType === 'percentage' && o && dpValue && Number(dpValue) > 0 && (
              <p className="text-xs text-muted-foreground">
                ≈ {money(String(Math.round(Number(o.amount_total) * Number(dpValue) / 100 * 100) / 100), currency)} of {money(o.amount_total, currency)}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDpOpen(false)}>Cancel</Button>
            <Button disabled={!dpValue || Number(dpValue) <= 0 || createDp.isPending} onClick={() => {
              if (!o) return;
              createDp.mutateAsync({ orderId: o.id, dp_type: dpType, dp_value: Number(dpValue) })
                .then((res) => { toast.success(`Down payment invoice ${res.invoice_name} created`); setDpOpen(false); })
                .catch((e) => toast.error(errorMessage(e)));
            }}>
              {createDp.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Banknote className="mr-1 h-4 w-4" />}
              Create down payment invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={portalOpen} onOpenChange={setPortalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Generate customer portal link</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Create a secure link for the customer to view and accept this quotation online, with an optional digital signature.
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="portal-days">Link expires in (days)</Label>
              <Input id="portal-days" type="number" min={1} max={90} value={portalDays} onChange={(e) => setPortalDays(e.target.value)} />
            </div>
            {(portalTokens.data ?? []).length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Existing links</Label>
                <div className="max-h-32 overflow-y-auto space-y-1">
                  {(portalTokens.data ?? []).map((t) => (
                    <div key={t.id} className="flex items-center gap-2 text-xs rounded border px-2 py-1">
                      <span className={`${t.used_at ? 'text-success-foreground' : new Date(t.expires_at) < new Date() ? 'text-destructive' : 'text-muted-foreground'}`}>
                        {t.used_at ? `Accepted by ${t.signer_name}` : new Date(t.expires_at) < new Date() ? 'Expired' : `Expires ${new Date(t.expires_at).toLocaleDateString()}`}
                      </span>
                      {t.portal_url && !t.used_at && new Date(t.expires_at) > new Date() && (
                        <Button variant="ghost" size="icon-sm" aria-label="Copy portal link" onClick={() => {
                          void navigator.clipboard.writeText(t.portal_url!);
                          toast.success('Link copied');
                        }}><ClipboardCopy className="h-3 w-3" /></Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPortalOpen(false)}>Close</Button>
            <Button disabled={!portalDays || Number(portalDays) < 1 || generatePortal.isPending} onClick={() => {
              if (!o) return;
              generatePortal.mutateAsync({ orderId: o.id, expiry_days: Number(portalDays) })
                .then((t) => {
                  if (t.portal_url) void navigator.clipboard.writeText(t.portal_url);
                  toast.success(t.portal_url ? 'Portal link created and copied' : 'Portal link created');
                  setPortalOpen(false);
                })
                .catch((e) => toast.error(errorMessage(e)));
            }}>
              {generatePortal.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ExternalLink className="mr-1 h-4 w-4" />}
              Generate link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SmartButtonsBar({ buttons, orderId, customerId }: { buttons: SmartButtons; orderId: string; customerId: string; currency: string }) {
  const { hasPermission } = useAuth();
  const items: { icon: React.ReactNode; label: string; count: number; to: string; perm: string }[] = [
    { icon: <Package className="h-4 w-4" />, label: 'Deliveries', count: buttons.deliveries, to: `/inventory/transfers?sale_order_id=${orderId}`, perm: 'view_inventory_transfers' },
    { icon: <FileText className="h-4 w-4" />, label: 'Invoices', count: buttons.invoices, to: `/invoicing/invoices?sale_order_id=${orderId}`, perm: 'view_invoices' },
    { icon: <Receipt className="h-4 w-4" />, label: 'Credit notes', count: buttons.credit_notes, to: `/invoicing/credit-notes?sale_order_id=${orderId}`, perm: 'view_invoices' },
    { icon: <CreditCard className="h-4 w-4" />, label: 'Payments', count: buttons.payments, to: `/invoicing/payments?customer_id=${customerId}&sale_order_id=${orderId}`, perm: 'view_payments' },
    { icon: <Banknote className="h-4 w-4" />, label: 'Down payments', count: buttons.down_payments, to: `/invoicing/invoices?sale_order_id=${orderId}&is_downpayment=1`, perm: 'view_invoices' },
  ];
  const visible = items.filter((i) => i.count > 0 && hasPermission(i.perm));
  if (!visible.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {visible.map((i) => (
        <Link key={i.label} to={i.to} className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm hover:bg-muted transition-colors">
          {i.icon} <span className="font-medium">{i.count}</span> <span className="text-muted-foreground">{i.label}</span>
        </Link>
      ))}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className={`flex justify-between ${strong ? 'font-semibold' : ''}`}><span className="text-muted-foreground">{label}</span><span className="tabular-nums">{value}</span></div>;
}
