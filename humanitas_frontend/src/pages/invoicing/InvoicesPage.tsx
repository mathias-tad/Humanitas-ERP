import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, Ban, Download, Loader2, Plus, Search, Send } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { money } from '@/lib/printFormat';
import {
  DOCUMENT_LABELS, EIMS_LABELS, INVOICE_STATE_LABELS, CANCEL_REASONS, PAYMENT_STATE_LABELS, bulkSendMessage, downloadInvoicesCsv, dueText, invoiceTitle,
  morCancellable, paymentTone, useCancelAtMorBulk, useInfiniteInvoices, useInvoiceCounts, useSendEinvoiceBulk,
  type EimsStatus, type InvoiceFilters, type InvoiceRow, type InvoiceState,
} from '@/hooks/useInvoicing';

type Tab = NonNullable<InvoiceFilters['tab']>;

const STATE_STYLE: Record<InvoiceState, string> = {
  draft: 'bg-muted-foreground/10 text-foreground border-border/20',
  posted: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20',
  cancel: 'bg-rose-500/10 text-rose-700 border-rose-500/20',
};

export function InvoiceStateBadge({ state }: { state: InvoiceState }) {
  return <Badge variant="outline" className={STATE_STYLE[state]}>{INVOICE_STATE_LABELS[state]}</Badge>;
}

/** The e-invoice status: registered (IRN), waiting, refused. Nothing when the company has no e-invoicing. */
export function EimsBadge({ status, irn }: { status: EimsStatus; irn?: string | null }) {
  if (status === 'not_required') return null;
  const tone = status === 'registered' ? 'text-emerald-700' : (status === 'failed' || status === 'refused') ? 'text-destructive' : status === 'cancelled' ? 'text-muted-foreground' : status === 'ready' ? 'text-primary border-primary/30' : 'text-warning-foreground';
  return (
    <Badge variant="outline" className={`gap-1 ${tone}`} title={irn ? `IRN ${irn}` : undefined}>
      {status === 'registered' && <BadgeCheck className="h-3 w-3" />} {EIMS_LABELS[status]}
    </Badge>
  );
}

const day = (v: string | null | undefined) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString() : '');
const todayIso = () => new Date().toISOString().slice(0, 10);
const isOpen = (r: InvoiceRow) => r.state === 'posted' && (r.payment_state === 'not_paid' || r.payment_state === 'partial');

/**
 * Customer invoices and credit notes (Odoo Invoicing -> Customers -> Invoices, and more): tabs for
 * drafts, what is still to be paid and what is overdue, the receivable and overdue amounts, search
 * by number, customer, source or IRN, the e-invoice status of each document and CSV export.
 */
export default function InvoicesPage({ tab: initialTab = 'to_pay' }: { tab?: Tab }) {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setTab(initialTab); setSelected([]); }, [initialTab]);
  useEffect(() => { setSelected([]); }, [tab]);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters: InvoiceFilters = { tab, ...(debounced ? { search: debounced } : {}) };
  const list = useInfiniteInvoices(filters);
  const counts = useInvoiceCounts();
  const bulkSend = useSendEinvoiceBulk();
  const today = todayIso();
  // MoR sending (the tab, the banner, bulk send) only with the E-invoicing module.
  const morOn = counts.data?.einvoicing_subscribed === true;
  const canSend = morOn && hasPermission('send_einvoices');
  const canCancelMor = morOn && hasPermission('cancel_einvoices');
  // Rows to tick: waiting for MoR (to send) and registered without payments or credit notes (to cancel at MoR).
  const sendable = (r: InvoiceRow) => r.state === 'posted' && (r.eims_status === 'ready' || r.eims_status === 'refused');
  const selectable = (r: InvoiceRow) => (canSend && sendable(r)) || (canCancelMor && morCancellable(r));
  const canSelect = canSend || canCancelMor;
  const selectableRows = list.rows.filter(selectable);
  const toSend = list.rows.filter((r) => selected.includes(r.id) && sendable(r)).map((r) => r.id);
  const toCancel = list.rows.filter((r) => selected.includes(r.id) && morCancellable(r)).map((r) => r.id);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('2');
  const [cancelRemark, setCancelRemark] = useState('');
  const bulkCancel = useCancelAtMorBulk();
  const toggleRow = (id: string) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleAll = () => {
    const ids = selectableRows.map((r) => r.id);
    setSelected((prev) => (ids.length > 0 && ids.every((id) => prev.includes(id)) ? [] : ids));
  };
  const runBulkSend = () => {
    if (!toSend.length) return;
    bulkSend.mutateAsync(toSend).then((res) => {
      const m = bulkSendMessage(res);
      if (m.ok) toast.success(m.text); else toast.error(m.text);
      setSelected([]);
    }).catch((e) => toast.error(errorMessage(e)));
  };
  const runBulkCancel = () => {
    bulkCancel.mutateAsync({ ids: toCancel, reason_code: Number(cancelReason), remark: cancelRemark.trim() || undefined }).then((res) => {
      if (res.requested) toast.success(`Sent for approval as ${res.requested.number}: a second person approves the cancellation (Settings -> E-invoicing -> Cancellations)`, { duration: 9000 });
      if (res.cancelled.length) toast.success(`Cancelled at MoR: ${res.cancelled.join(', ')}`);
      if (res.failed.length) toast.error(`Not cancelled: ${res.failed.map((f) => `${f.name} (${f.message})`).join('; ')}`, { duration: 12000 });
      setCancelOpen(false); setCancelRemark(''); setSelected([]);
    }).catch((e) => toast.error(errorMessage(e)));
  };

  const create = () => navigate('/invoicing/invoices/new');
  const exportCsv = () => downloadInvoicesCsv(filters).catch((e) => toast.error(errorMessage(e)));
  useShortcuts([
    ...(hasPermission('create_invoices') ? [{ keys: 'n', description: 'New invoice', group: 'Invoicing', run: create }] : []),
    { keys: '/', description: 'Search invoices', group: 'Invoicing', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_invoices') ? [{ keys: 'e', description: 'Export to CSV', group: 'Invoicing', run: exportCsv }] : []),
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title={tab === 'credit_notes' ? 'Credit Notes' : tab === 'debit_notes' ? 'Debit Notes' : 'Invoices'}
        description={morOn ? 'Customer invoices and credit notes. Posting numbers them; with e-invoicing they are registered with MoR and cannot change afterwards.' : 'Customer invoices and credit notes. Posting numbers them; a posted invoice is corrected with a credit note.'}
        actions={(
          <div className="flex gap-2">
            {canSend && toSend.length > 0 && (
              <Button variant="default" onClick={runBulkSend} disabled={bulkSend.isPending}>
                {bulkSend.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} Send to MoR ({toSend.length})
              </Button>
            )}
            {canCancelMor && toCancel.length > 0 && (
              <Button variant="outline" className="text-destructive" onClick={() => setCancelOpen(true)}>
                <Ban className="mr-2 h-4 w-4" /> Cancel at MoR ({toCancel.length})
              </Button>
            )}
            {hasPermission('export_invoices') && (
              <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}><Download className="mr-2 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_invoices') && (
              <Button onClick={create} title={shortcutHint('New invoice', 'n')}><Plus className="mr-2 h-4 w-4" /> New invoice</Button>
            )}
          </div>
        )}
      />

      {counts.data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <button type="button" className="rounded-lg border p-3 text-left hover:bg-muted/50" onClick={() => setTab('to_pay')}>
            <p className="text-xs text-muted-foreground">Receivable</p>
            <p className="text-lg font-semibold tabular-nums">{money(counts.data.receivable)}</p>
            <p className="text-xs text-muted-foreground">{counts.data.to_pay} invoice{counts.data.to_pay === 1 ? '' : 's'} to be paid</p>
          </button>
          <button type="button" className="rounded-lg border p-3 text-left hover:bg-muted/50" onClick={() => setTab('overdue')}>
            <p className="text-xs text-muted-foreground">Overdue</p>
            <p className={`text-lg font-semibold tabular-nums ${Number(counts.data.overdue_amount) > 0 ? 'text-destructive' : ''}`}>{money(counts.data.overdue_amount)}</p>
            <p className="text-xs text-muted-foreground">{counts.data.overdue} past their due date</p>
          </button>
          <button type="button" className="rounded-lg border p-3 text-left hover:bg-muted/50" onClick={() => setTab('drafts')}>
            <p className="text-xs text-muted-foreground">Drafts</p>
            <p className="text-lg font-semibold tabular-nums">{counts.data.drafts}</p>
            <p className="text-xs text-muted-foreground">waiting to be posted</p>
          </button>
        </div>
      )}

      {morOn && (counts.data?.waiting_mor ?? 0) > 0 && tab !== 'waiting_mor' && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2.5 text-sm">
          <span>
            <b>{counts.data?.waiting_mor}</b> document{counts.data?.waiting_mor === 1 ? ' is' : 's are'} posted but not sent to MoR.
          </span>
          <Button variant="outline" size="sm" onClick={() => setTab('waiting_mor')}>Review &amp; send</Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Number, customer, source or IRN" aria-label="Search invoices"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList>
            <TabsTrigger value="to_pay">To pay{counts.data ? ` (${counts.data.to_pay})` : ''}</TabsTrigger>
            <TabsTrigger value="overdue">Overdue{counts.data ? ` (${counts.data.overdue})` : ''}</TabsTrigger>
            <TabsTrigger value="paid">Paid</TabsTrigger>
            <TabsTrigger value="drafts">Drafts{counts.data ? ` (${counts.data.drafts})` : ''}</TabsTrigger>
            {morOn && <TabsTrigger value="waiting_mor">Waiting for MoR{counts.data?.waiting_mor ? ` (${counts.data.waiting_mor})` : ''}</TabsTrigger>}
            <TabsTrigger value="credit_notes">Credit notes</TabsTrigger>
            <TabsTrigger value="debit_notes">Debit notes</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              {canSelect && (
                <TableHead className="w-9">
                  <input type="checkbox" aria-label="Select all documents to send to or cancel at MoR"
                    checked={selectableRows.length > 0 && selectableRows.every((r) => selected.includes(r.id))}
                    disabled={selectableRows.length === 0}
                    onChange={toggleAll} />
                </TableHead>
              )}
              <TableHead>Number</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Amount due</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && (
              <TableRow><TableCell colSpan={canSelect ? 8 : 7} className="py-10 text-center text-muted-foreground"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></TableCell></TableRow>
            )}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={canSelect ? 8 : 7} className="py-12 text-center text-muted-foreground">
                  {debounced ? 'Nothing matches this search.' : tab === 'to_pay' ? 'Nothing to be paid. Posted invoices that are not fully paid show here.'
                    : tab === 'overdue' ? 'Nothing overdue.' : tab === 'paid' ? 'No fully paid invoices yet.' : tab === 'drafts' ? 'No drafts. Create an invoice, or invoice a confirmed sales order.'
                    : tab === 'waiting_mor' ? 'No posted documents waiting to be sent to MoR.' : 'No invoices yet.'}
                </TableCell>
              </TableRow>
            )}
            {list.rows.map((r) => {
              return (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/invoicing/invoices/${r.id}`)}>
                {canSelect && (
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    {selectable(r) && (
                      <input type="checkbox" aria-label={`Select ${invoiceTitle(r)}`}
                        checked={selected.includes(r.id)} onChange={() => toggleRow(r.id)} />
                    )}
                  </TableCell>
                )}
                <TableCell className="font-medium">
                  {invoiceTitle(r)}
                  {r.document_type !== 'INV' && <span className="block text-xs text-muted-foreground">{DOCUMENT_LABELS[r.document_type]}</span>}
                  {r.origin && <span className="block text-xs text-muted-foreground">{r.origin}</span>}
                </TableCell>
                <TableCell>{day(r.invoice_date)}</TableCell>
                <TableCell>{r.customer_name}</TableCell>
                <TableCell className={r.days_overdue > 0 ? 'text-destructive' : ''}>
                  {day(r.due_date)}
                  {isOpen(r) && <span className="block text-xs">{dueText(r.due_date, today, true)}</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {r.totals_stale ? <span className="inline-flex items-center gap-1 text-warning-foreground" title="The tax calculator was not reachable; the totals update when it is back"><AlertTriangle className="h-3 w-3" /> Pending</span> : `${money(r.amount_total)} ${r.currency}`}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">{r.state === 'posted' ? money(r.amount_residual) : ''}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1">
                    <InvoiceStateBadge state={r.state} />
                    {r.state === 'posted' && (
                      <Badge variant="outline" className={paymentTone(r.payment_state, r.days_overdue)}>{PAYMENT_STATE_LABELS[r.payment_state]}</Badge>
                    )}
                    <EimsBadge status={r.eims_status} irn={r.irn} />
                  </div>
                </TableCell>
              </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun={tab === 'credit_notes' ? 'credit notes' : tab === 'debit_notes' ? 'debit notes' : 'invoices'} />

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancel {toCancel.length} document{toCancel.length === 1 ? '' : 's'} at MoR?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            MoR marks each IRN as cancelled and the document is cancelled here when MoR confirms it; it keeps its number. This cannot be undone.
            Documents with payments or credit notes are not cancelled (issue a credit note instead).
          </p>
          <Label>MoR reason</Label>
          <Select value={cancelReason} onValueChange={setCancelReason}>
            <SelectTrigger aria-label="MoR cancellation reason"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(CANCEL_REASONS).map(([k, v]) => <SelectItem key={k} value={k}>{k} · {v}</SelectItem>)}</SelectContent>
          </Select>
          <Label htmlFor="bulk-mor-remark">Remark{cancelReason === '4' ? '' : ' (optional)'}</Label>
          <Input id="bulk-mor-remark" value={cancelRemark} maxLength={200} onChange={(e) => setCancelRemark(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Keep them</Button>
            <Button variant="destructive" disabled={bulkCancel.isPending || (cancelReason === '4' && !cancelRemark.trim())} onClick={runBulkCancel}>
              {bulkCancel.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Cancel at MoR
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
