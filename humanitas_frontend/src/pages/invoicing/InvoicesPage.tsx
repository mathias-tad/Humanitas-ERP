import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, Download, Loader2, Plus, Search, Send } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { money } from '@/lib/printFormat';
import {
  DOCUMENT_LABELS, EIMS_LABELS, INVOICE_STATE_LABELS, PAYMENT_STATE_LABELS, downloadInvoicesCsv, dueText, invoiceTitle, paymentTone,
  useInfiniteInvoices, useInvoiceCounts, useSendEinvoiceBulk,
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
  const sendableRows = list.rows.filter((r) => r.state === 'posted' && (r.eims_status === 'ready' || r.eims_status === 'refused'));
  const toggleRow = (id: string) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleAll = () => {
    const ids = sendableRows.map((r) => r.id);
    setSelected((prev) => (ids.length > 0 && ids.every((id) => prev.includes(id)) ? [] : ids));
  };
  const runBulkSend = () => {
    if (!selected.length) return;
    bulkSend.mutateAsync(selected).then((res) => {
      if (res.stopped_on) {
        toast.error(`Sent ${res.sent} to MoR; stopped on ${res.stopped_on}${res.detail ? `: ${res.detail}` : ''}`);
      } else {
        toast.success(`Sent ${res.sent} document${res.sent === 1 ? '' : 's'} to MoR`);
      }
      setSelected([]);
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
            {canSend && selected.length > 0 && (
              <Button variant="default" onClick={runBulkSend} disabled={bulkSend.isPending}>
                {bulkSend.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} Send to MoR ({selected.length})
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
              {canSend && (
                <TableHead className="w-9">
                  <input type="checkbox" aria-label="Select all documents waiting for MoR"
                    checked={sendableRows.length > 0 && sendableRows.every((r) => selected.includes(r.id))}
                    disabled={sendableRows.length === 0}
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
              <TableRow><TableCell colSpan={canSend ? 8 : 7} className="py-10 text-center text-muted-foreground"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></TableCell></TableRow>
            )}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={canSend ? 8 : 7} className="py-12 text-center text-muted-foreground">
                  {debounced ? 'Nothing matches this search.' : tab === 'to_pay' ? 'Nothing to be paid. Posted invoices that are not fully paid show here.'
                    : tab === 'overdue' ? 'Nothing overdue.' : tab === 'drafts' ? 'No drafts. Create an invoice, or invoice a confirmed sales order.'
                    : tab === 'waiting_mor' ? 'No posted documents waiting to be sent to MoR.' : 'No invoices yet.'}
                </TableCell>
              </TableRow>
            )}
            {list.rows.map((r) => {
              const sendable = r.state === 'posted' && (r.eims_status === 'ready' || r.eims_status === 'refused');
              return (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/invoicing/invoices/${r.id}`)}>
                {canSend && (
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    {sendable && (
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
    </div>
  );
}
