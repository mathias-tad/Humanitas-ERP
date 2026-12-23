import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, Download, Loader2, Plus, Search, Wallet } from 'lucide-react';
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
  BILL_PAYMENT_LABELS, BILL_STATE_LABELS, billTitle, downloadBillsCsv, useBillCounts, useInfiniteBills,
  type BillPaymentState, type BillState, type BillTab,
} from '@/hooks/useVendorBills';

const STATE_STYLE: Record<BillState, string> = {
  draft: 'bg-muted-foreground/10 text-foreground border-border/20',
  posted: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20',
  cancel: 'bg-rose-500/10 text-rose-700 border-rose-500/20',
};

export function BillStateBadge({ state }: { state: BillState }) {
  return <Badge variant="outline" className={STATE_STYLE[state]}>{BILL_STATE_LABELS[state]}</Badge>;
}

export function billPaymentTone(s: BillPaymentState, overdue = 0): string {
  if (s === 'paid') return 'text-emerald-700';
  if (overdue > 0) return 'text-destructive';
  return s === 'partial' ? 'text-warning-foreground' : 'text-foreground';
}

const day = (v: string | null | undefined) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString() : '');

/**
 * Vendor bills (Odoo Accounting -> Vendors -> Bills): what the company owes its suppliers, with tabs
 * for bills to pay, overdue bills, drafts and bills posted with differences from their purchase order,
 * the payable and overdue amounts, search and CSV export.
 */
export default function VendorBillsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<BillTab>('to_pay');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = { tab, ...(debounced ? { search: debounced } : {}) };
  const list = useInfiniteBills(filters);
  const counts = useBillCounts();
  const create = () => navigate('/invoicing/bills/new');
  const exportCsv = () => downloadBillsCsv(filters).catch((e) => toast.error(errorMessage(e)));
  useShortcuts([
    ...(hasPermission('create_vendor_bills') ? [{ keys: 'n', description: 'New bill', group: 'Vendor bills', run: create }] : []),
    { keys: '/', description: 'Search bills', group: 'Vendor bills', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_vendor_bills') ? [{ keys: 'e', description: 'Export to CSV', group: 'Vendor bills', run: exportCsv }] : []),
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Vendor Bills"
        description="What suppliers charge. Posting numbers a bill; a bill made from a purchase order is checked against the order and its receipts."
        actions={(
          <div className="flex gap-2">
            <Button variant="outline" asChild><Link to="/invoicing/bills-to-pay"><Wallet className="mr-2 h-4 w-4" /> Bills to pay</Link></Button>
            {hasPermission('export_vendor_bills') && (
              <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}><Download className="mr-2 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_vendor_bills') && (
              <Button onClick={create} title={shortcutHint('New bill', 'n')}><Plus className="mr-2 h-4 w-4" /> New bill</Button>
            )}
          </div>
        )}
      />

      {counts.data && (
        <div className="grid gap-3 sm:grid-cols-3">
          <button type="button" className="rounded-lg border p-3 text-left hover:bg-muted/50" onClick={() => setTab('to_pay')}>
            <p className="text-xs text-muted-foreground">Payable</p>
            <p className="text-lg font-semibold tabular-nums">{money(counts.data.payable)}</p>
            <p className="text-xs text-muted-foreground">{counts.data.to_pay} bill{counts.data.to_pay === 1 ? '' : 's'} to pay</p>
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

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Number, vendor, bill reference or source" aria-label="Search bills"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Tabs value={tab} onValueChange={(v) => setTab(v as BillTab)}>
          <TabsList>
            <TabsTrigger value="to_pay">To pay{counts.data ? ` (${counts.data.to_pay})` : ''}</TabsTrigger>
            <TabsTrigger value="overdue">Overdue{counts.data ? ` (${counts.data.overdue})` : ''}</TabsTrigger>
            <TabsTrigger value="drafts">Drafts{counts.data ? ` (${counts.data.drafts})` : ''}</TabsTrigger>
            <TabsTrigger value="exception">Differences{counts.data?.exceptions ? ` (${counts.data.exceptions})` : ''}</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Bill date</TableHead>
              <TableHead>Due</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">To pay</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && (
              <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground"><Loader2 className="mx-auto h-5 w-5 animate-spin" /></TableCell></TableRow>
            )}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                  {debounced ? 'Nothing matches this search.' : tab === 'to_pay' ? 'Nothing to pay. Posted bills that are not fully paid show here.'
                    : tab === 'overdue' ? 'Nothing overdue.' : tab === 'drafts' ? 'No drafts. Create a bill, or bill a confirmed purchase order.'
                    : tab === 'exception' ? 'No bill was posted with differences from its purchase order.' : 'No vendor bills yet.'}
                </TableCell>
              </TableRow>
            )}
            {list.rows.map((r) => (
              <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/invoicing/bills/${r.id}`)}>
                <TableCell className="font-medium">
                  {billTitle(r)}
                  {r.vendor_reference && <span className="block text-xs text-muted-foreground">Ref. {r.vendor_reference}</span>}
                  {r.origin && <span className="block text-xs text-muted-foreground">{r.origin}</span>}
                </TableCell>
                <TableCell>{r.vendor_name}</TableCell>
                <TableCell>{day(r.bill_date)}</TableCell>
                <TableCell className={r.days_overdue > 0 ? 'text-destructive' : ''}>
                  {day(r.due_date)}
                  {r.days_overdue > 0 && <span className="block text-xs">{r.days_overdue} day{r.days_overdue === 1 ? '' : 's'} overdue</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{money(r.amount_total)} {r.currency}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{r.state === 'posted' ? money(r.amount_residual) : ''}</TableCell>
                <TableCell>
                  <div className="flex flex-wrap items-center gap-1">
                    <BillStateBadge state={r.state} />
                    {r.state === 'posted' && <Badge variant="outline" className={billPaymentTone(r.payment_state, r.days_overdue)}>{BILL_PAYMENT_LABELS[r.payment_state]}</Badge>}
                    {r.match_state === 'exception' && (
                      <Badge variant="outline" className="gap-1 text-warning-foreground" title="Posted with differences from its purchase order">
                        <AlertTriangle className="h-3 w-3" /> Differences
                      </Badge>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun="bills" />
    </div>
  );
}
