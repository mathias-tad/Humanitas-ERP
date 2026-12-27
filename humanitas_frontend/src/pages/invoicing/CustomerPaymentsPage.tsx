import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Ban, Loader2, Plus, Printer, Search, Send } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { LoadMore } from '@/components/platform/InfiniteList';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { money } from '@/lib/printFormat';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  PAYMENT_MODE_LABELS, invoiceTitle, paymentSendable, useCancelPayment, useInfiniteInvoices, useInfinitePayments, useInvoice, useRegisterPayment,
  useSendPaymentEinvoice, type CustomerPaymentRow, type EimsStatus, type PaymentFilters, type PaymentTab,
} from '@/hooks/useInvoicing';
import { PaymentDialog } from './InvoicePage';
import { EimsBadge } from './InvoicesPage';

const ALL = '__all__';
const day = (v: string) => new Date(`${v.slice(0, 10)}T00:00:00`).toLocaleDateString();
const reference = (p: CustomerPaymentRow) => [p.transaction_number, p.cheque_number && `Cheque ${p.cheque_number}`, p.bank_name].filter(Boolean).join(' · ');

/**
 * Customer payments (/invoicing/payments; Odoo Accounting -> Customers -> Payments): every receipt
 * with its invoice and customer, what was received, search by number, invoice, customer,
 * transaction or cheque number and RRN, filters by method, customer and dates, and per receipt
 * print, send to MoR and cancel.
 */
export default function CustomerPaymentsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<PaymentTab>('posted');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [mode, setMode] = useState(ALL);
  const [customer, setCustomer] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [toCancel, setToCancel] = useState<CustomerPaymentRow | null>(null);
  const [reason, setReason] = useState('');
  const [registering, setRegistering] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: PaymentFilters = {
    tab,
    ...(debounced ? { search: debounced } : {}),
    ...(mode !== ALL ? { payment_mode: mode } : {}),
    ...(customer ? { customer_id: customer } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };
  const list = useInfinitePayments(filters);
  const cancel = useCancelPayment();
  const send = useSendPaymentEinvoice();
  const morOn = list.einvoicingSubscribed;
  const canSend = morOn && hasPermission('send_einvoices');
  const canCancel = hasPermission('cancel_invoice_payments');
  const openPrint = (id: string) => window.open(`/invoicing/payments/${id}/print?auto=1`, '_blank', 'noopener');
  const filtered = !!(debounced || mode !== ALL || customer || from || to);
  useShortcuts([{ keys: '/', description: 'Search payments', group: 'Invoicing', run: () => searchRef.current?.focus() }]);

  const sendOne = (p: CustomerPaymentRow) =>
    send.mutateAsync(p.id).then(() => toast.success(`Receipt ${p.name} sent to MoR`)).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="space-y-4 p-3 sm:p-6">
      <PageHeader
        title="Customer payments"
        description="Every payment received from customers, with the invoice it pays. A payment is cancelled, never edited or deleted."
        actions={hasPermission('register_invoice_payments') ? (
          <Button onClick={() => setRegistering(true)}><Plus className="mr-2 h-4 w-4" /> Register payment</Button>
        ) : undefined}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">{filtered ? 'Received (these filters)' : 'Received'}</p>
          <p className="text-lg font-semibold tabular-nums">{tab === 'cancelled' ? money(0) : money(list.received)}</p>
          <p className="text-xs text-muted-foreground">{list.total} payment{list.total === 1 ? '' : 's'}</p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-xs text-muted-foreground">This month</p>
          <p className="text-lg font-semibold tabular-nums">{money(list.counts?.received_this_month ?? 0)}</p>
          <p className="text-xs text-muted-foreground">received since the 1st</p>
        </div>
        {morOn ? (
          <button type="button" className="rounded-lg border p-3 text-left hover:bg-muted/50" onClick={() => setTab('mor')}>
            <p className="text-xs text-muted-foreground">Not sent to MoR</p>
            <p className={`text-lg font-semibold tabular-nums ${(list.counts?.mor_not_sent ?? 0) > 0 ? 'text-warning-foreground' : ''}`}>{list.counts?.mor_not_sent ?? 0}</p>
            <p className="text-xs text-muted-foreground">receipts waiting, refused or failed</p>
          </button>
        ) : (
          <div className="rounded-lg border p-3">
            <p className="text-xs text-muted-foreground">Cancelled</p>
            <p className="text-lg font-semibold tabular-nums">{list.counts?.cancelled ?? 0}</p>
            <p className="text-xs text-muted-foreground">kept in the list, not counted</p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Number, invoice, customer, transaction or RRN" aria-label="Search payments"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={mode} onValueChange={setMode}>
          <SelectTrigger className="w-[11rem]" aria-label="Payment method"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All methods</SelectItem>
            {Object.entries(PAYMENT_MODE_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="w-[14rem]"><EntityPicker type="customer" value={customer} onChange={(id) => setCustomer(id)} placeholder="Customer…" allowClear /></div>
        <DateInput value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 w-auto min-w-[12rem]" aria-label="From" />
        <DateInput value={to} onChange={(e) => setTo(e.target.value)} className="h-9 w-auto min-w-[12rem]" aria-label="To" />
        <Tabs value={tab} onValueChange={(v) => setTab(v as PaymentTab)}>
          <TabsList>
            <TabsTrigger value="posted">Received{list.counts ? ` (${list.counts.posted})` : ''}</TabsTrigger>
            {morOn && <TabsTrigger value="mor">Not sent to MoR{list.counts?.mor_not_sent ? ` (${list.counts.mor_not_sent})` : ''}</TabsTrigger>}
            <TabsTrigger value="cancelled">Cancelled{list.counts ? ` (${list.counts.cancelled})` : ''}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {list.isError && <p className="text-sm text-destructive">{errorMessage(list.error)}</p>}
      <div className="rounded-lg border">
        <Table persistKey="customer-payments">
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Invoice</TableHead>
              <TableHead>Method</TableHead>
              <TableHead>Reference</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead>Status</TableHead>
              <TableHead defaultHidden>Memo</TableHead>
              <TableHead className="w-28" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && (
              <TableRow><TableCell colSpan={10} className="py-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" /></TableCell></TableRow>
            )}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10} className="py-12 text-center text-muted-foreground">
                  {filtered ? 'Nothing matches these filters.' : tab === 'cancelled' ? 'No cancelled payments.'
                    : tab === 'mor' ? 'Every receipt that needs MoR has been sent.' : 'No payments yet. Register one from a posted invoice.'}
                </TableCell>
              </TableRow>
            )}
            {list.rows.map((p) => (
              <TableRow key={p.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/invoicing/invoices/${p.invoice_id}`)}>
                <TableCell className={`font-medium ${p.state === 'cancelled' ? 'text-muted-foreground line-through' : ''}`}>{p.name}</TableCell>
                <TableCell className="tabular-nums">{day(p.payment_date)}</TableCell>
                <TableCell>{p.customer_name}</TableCell>
                <TableCell>
                  <Link to={`/invoicing/invoices/${p.invoice_id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{p.invoice_name ?? 'Draft'}</Link>
                </TableCell>
                <TableCell>{PAYMENT_MODE_LABELS[p.payment_mode] ?? p.payment_mode}</TableCell>
                <TableCell className="max-w-[14rem] truncate" title={reference(p)}>{reference(p)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{money(p.amount)} {p.currency}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1">
                    {p.state === 'cancelled'
                      ? <Badge variant="outline" className="text-muted-foreground" title={p.cancel_reason ?? undefined}>Cancelled</Badge>
                      : <Badge variant="outline">{p.coverage === 'FULL' ? 'Paid in full' : 'Partial'}</Badge>}
                    {morOn && <EimsBadge status={p.eims_status as EimsStatus} />}
                  </div>
                  {p.rrn && <span className="block max-w-[16rem] truncate font-mono text-xs text-muted-foreground" title={`RRN ${p.rrn}`}>RRN {p.rrn}</span>}
                  {p.eims_error_message && p.state === 'posted' && <span className="block max-w-[16rem] truncate text-xs text-destructive" title={p.eims_error_message}>{p.eims_error_message}</span>}
                </TableCell>
                <TableCell>{p.memo ?? ''}</TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end">
                    {canSend && paymentSendable(p) && (
                      <Button variant="ghost" size="icon-sm" disabled={send.isPending} aria-label={`Send receipt ${p.name} to MoR`} title={`Send receipt ${p.name} to MoR`} onClick={() => sendOne(p)}>
                        <Send className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon-sm" aria-label={`Print receipt ${p.name}`} title={`Print receipt ${p.name}`} onClick={() => openPrint(p.id)}>
                      <Printer className="h-3.5 w-3.5" />
                    </Button>
                    {canCancel && p.state === 'posted' && !p.rrn && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Cancel payment ${p.name}`} title={`Cancel payment ${p.name}`} onClick={() => { setReason(''); setToCancel(p); }}>
                        <Ban className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="payments" />

      {registering && <RegisterPaymentFlow onClose={() => setRegistering(false)} />}

      <Dialog open={!!toCancel} onOpenChange={(v) => !v && setToCancel(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel payment {toCancel?.name}?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            {money(toCancel?.amount ?? 0)} goes back on what {toCancel?.customer_name} owes on {toCancel?.invoice_name}. The payment stays in the list as cancelled.
          </p>
          <Label htmlFor="cp-cancel-reason">Reason</Label>
          <Input id="cp-cancel-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Bounced cheque" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setToCancel(null)}>Keep it</Button>
            <Button variant="destructive" disabled={cancel.isPending} onClick={() => {
              if (!toCancel) return;
              cancel.mutateAsync({ paymentId: toCancel.id, reason: reason.trim() || undefined })
                .then(() => { toast.success('Payment cancelled'); setToCancel(null); }).catch((e) => toast.error(errorMessage(e)));
            }}>Cancel the payment</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * Register a payment without opening the invoice first: choose the customer, then one of their
 * invoices still to be paid, then the usual payment dialog (amount, date, method, reference).
 */
function RegisterPaymentFlow({ onClose }: { onClose: () => void }) {
  const [customer, setCustomer] = useState<string | null>(null);
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const open = useInfiniteInvoices({ tab: 'to_pay', customer_id: customer ?? undefined });
  const invoice = useInvoice(invoiceId ?? undefined);
  const pay = useRegisterPayment();
  if (invoiceId && invoice.data) {
    return (
      <PaymentDialog open onOpenChange={(v) => { if (!v) onClose(); }} invoice={invoice.data} pending={pay.isPending}
        onSubmit={(input) => pay.mutateAsync({ id: invoice.data!.id, input })
          .then(() => { toast.success(`Payment registered on ${invoiceTitle(invoice.data!)}`); onClose(); })
          .catch((e) => toast.error(errorMessage(e)))} />
    );
  }
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader><DialogTitle>Register a payment</DialogTitle></DialogHeader>
        <Label>Customer</Label>
        <EntityPicker type="customer" value={customer} onChange={(id) => { setCustomer(id); setInvoiceId(null); }} placeholder="Who paid?" allowClear />
        {customer && (
          <div className="space-y-1">
            <Label>Invoice it pays</Label>
            {open.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            {!open.isLoading && open.rows.length === 0 && <p className="text-sm text-muted-foreground">This customer has no invoice still to be paid.</p>}
            <ul className="max-h-72 divide-y overflow-auto rounded-md border">
              {open.rows.map((r) => (
                <li key={r.id}>
                  <button type="button" className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted/50 disabled:opacity-60"
                    disabled={!!invoiceId} onClick={() => setInvoiceId(r.id)}>
                    <span>
                      <span className="font-medium">{invoiceTitle(r)}</span>
                      <span className="block text-xs text-muted-foreground">{day(r.invoice_date)}{r.days_overdue > 0 ? ` · ${r.days_overdue} days overdue` : ''}</span>
                    </span>
                    <span className="text-right tabular-nums">
                      {money(r.amount_residual)} {r.currency}
                      <span className="block text-xs text-muted-foreground">of {money(r.amount_total)}</span>
                    </span>
                    {invoiceId === r.id && <Loader2 className="h-4 w-4 animate-spin" />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {invoice.isError && <p className="text-sm text-destructive">{errorMessage(invoice.error)}</p>}
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
