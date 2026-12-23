import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, Ban, Loader2, Receipt } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { LoadMore } from '@/components/platform/InfiniteList';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { formatEtb } from '@/hooks/useAccounting';
import {
  cashMoveFormProblem, useCashAccounts, useCashMoveMutations, useInfiniteCashMoves, vatIncluded,
  type CashMove, type CashMoveKind,
} from '@/hooks/useCashMoves';
import { todayIso } from '@/lib/dualCalendar';
import { errorMessage } from '@/lib/errors';
import { ALL_OPTION, fromAllOption, toAllOption } from '@/lib/selectAll';

const money = (v: number | string | null | undefined) => formatEtb(v ?? 0, false);
type View = 'all' | CashMoveKind;

/**
 * Cash & transfers (/accounting/cash; featureslist §5 Treasury): what each bank, cash and mobile
 * money account holds; moving money between them (a cash deposit, a petty cash top-up); petty cash
 * expenses with their receipt and input VAT. Each posts a journal entry; cancelling reverses it.
 */
export default function CashTransfersPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('manage_cash_transfers');
  const canCancel = hasPermission('cancel_cash_transfers');
  const [view, setView] = useState<View>('all');
  const [accountId, setAccountId] = useState('');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<CashMoveKind | null>(null);
  const [cancelling, setCancelling] = useState<CashMove | null>(null);
  const accounts = useCashAccounts();
  const list = useInfiniteCashMoves({ kind: view === 'all' ? undefined : view, account_id: accountId || undefined, search: search.trim() || undefined });
  const a = accounts.data;

  return (
    <div className="space-y-4 p-3 sm:p-6">
      <PageHeader
        title="Cash & transfers"
        description="What each bank, cash and mobile money account holds; transfers between them; petty cash expenses."
        actions={canCreate ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setForm('transfer')} disabled={!a}><ArrowLeftRight className="mr-1 h-4 w-4" /> Transfer</Button>
            <Button size="sm" onClick={() => setForm('expense')} disabled={!a}><Receipt className="mr-1 h-4 w-4" /> Petty cash expense</Button>
          </div>
        ) : undefined}
      />

      {accounts.isError && <p className="text-sm text-destructive">{errorMessage(accounts.error)}</p>}
      {a && (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-5">
          {a.money.map((m) => (
            <Card key={m.id} className={`gap-0 py-0 ${accountId === m.id ? 'ring-2 ring-primary' : ''}`}>
              <button className="w-full p-3 text-left" onClick={() => setAccountId(accountId === m.id ? '' : m.id)} title={`Show the moves of ${m.code} ${m.name}`}>
                <div className="truncate text-xs text-muted-foreground">{m.code} {m.name}</div>
                <div className={`text-lg font-semibold tabular-nums ${m.balance < 0 ? 'text-destructive' : ''}`}>{money(m.balance)}</div>
                <div className="text-xs text-muted-foreground">{m.journal_code ? `${m.journal_code} journal` : 'Account'} · on {a.as_of}</div>
              </button>
            </Card>
          ))}
          <Card className="gap-0 py-0">
            <CardContent className="p-3">
              <div className="text-xs text-muted-foreground">All money accounts</div>
              <div className="text-lg font-semibold tabular-nums">{money(a.total)}</div>
              <div className="text-xs text-muted-foreground">from posted entries</div>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <TabsList>
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="transfer">Transfers</TabsTrigger>
            <TabsTrigger value="expense">Petty cash expenses</TabsTrigger>
          </TabsList>
        </Tabs>
        {a && (
          <Select value={toAllOption(accountId)} onValueChange={(v) => setAccountId(fromAllOption(v))}>
            <SelectTrigger className="h-9 w-[14rem] text-xs" aria-label="Account"><SelectValue placeholder="All accounts" /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>All accounts</SelectItem>
              {a.money.map((m) => <SelectItem key={m.id} value={m.id}>{m.code} {m.name}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search number, payee, receipt or memo" className="h-9 w-[16rem] text-xs" aria-label="Search" />
      </div>

      {list.isError && <p className="text-sm text-destructive">{errorMessage(list.error)}</p>}
      <Card className="gap-0 py-0">
        <CardContent className="p-0">
          <Table persistKey="cash-moves">
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Payee</TableHead>
                <TableHead>Receipt / reference</TableHead>
                <TableHead className="text-right" defaultHidden>VAT</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead defaultHidden>Memo</TableHead>
                <TableHead>Status</TableHead>
                {canCancel && <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isLoading && <TableRow><TableCell colSpan={12} className="py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" /></TableCell></TableRow>}
              {!list.isLoading && list.rows.length === 0 && (
                <TableRow><TableCell colSpan={12} className="py-8 text-center text-muted-foreground">No transfers or petty cash expenses yet.</TableCell></TableRow>
              )}
              {list.rows.map((m) => (
                <TableRow key={m.id} className={m.state === 'cancelled' ? 'text-muted-foreground' : ''}>
                  <TableCell className="font-medium tabular-nums">
                    {m.entry_id ? <Link to={`/accounting/entries/${m.entry_id}`} className="hover:underline">{m.name}</Link> : m.name}
                  </TableCell>
                  <TableCell className="tabular-nums">{m.move_date}</TableCell>
                  <TableCell>{m.kind === 'transfer' ? 'Transfer' : 'Expense'}</TableCell>
                  <TableCell>{m.from_code} {m.from_name}</TableCell>
                  <TableCell>{m.to_code} {m.to_name}</TableCell>
                  <TableCell>{m.payee ?? m.partner_name ?? ''}</TableCell>
                  <TableCell>{m.reference ?? ''}</TableCell>
                  <TableCell className="text-right tabular-nums">{m.tax_amount ? money(m.tax_amount) : ''}</TableCell>
                  <TableCell className={`text-right font-semibold tabular-nums ${m.state === 'cancelled' ? 'line-through' : ''}`}>{money(m.amount)}</TableCell>
                  <TableCell>{m.memo ?? ''}</TableCell>
                  <TableCell>
                    {m.state === 'cancelled'
                      ? <Badge variant="outline" title={m.cancel_reason ?? undefined}>Cancelled{m.reversal_name ? ` by ${m.reversal_name}` : ''}</Badge>
                      : <Badge variant="outline" className="text-success-foreground">Posted</Badge>}
                  </TableCell>
                  {canCancel && (
                    <TableCell>
                      {m.state === 'posted' && (
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setCancelling(m)} title={`Cancel ${m.name}`} aria-label={`Cancel ${m.name}`}>
                          <Ban className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="moves" />

      {form && a && <MoveDialog kind={form} accounts={a} onClose={() => setForm(null)} />}
      {cancelling && <CancelDialog move={cancelling} onClose={() => setCancelling(null)} />}
    </div>
  );
}

function MoveDialog({ kind, accounts, onClose }: { kind: CashMoveKind; accounts: NonNullable<ReturnType<typeof useCashAccounts>['data']>; onClose: () => void }) {
  const { create } = useCashMoveMutations();
  const cashFirst = accounts.money.find((m) => m.journal_code === 'CSH') ?? accounts.money[0];
  const bankFirst = accounts.money.find((m) => m.journal_code === 'BNK') ?? accounts.money[0];
  const [date, setDate] = useState(todayIso);
  const [from, setFrom] = useState(kind === 'transfer' ? bankFirst?.id ?? '' : cashFirst?.id ?? '');
  const [to, setTo] = useState(kind === 'transfer' ? (cashFirst?.id !== bankFirst?.id ? cashFirst?.id ?? '' : '') : '');
  const [amount, setAmount] = useState('');
  const [withVat, setWithVat] = useState(false);
  const [tax, setTax] = useState('');
  const [payee, setPayee] = useState('');
  const [reference, setReference] = useState('');
  const [memo, setMemo] = useState('');
  const taxValue = kind === 'expense' && withVat ? tax : '';
  const problem = cashMoveFormProblem({ kind, from, to, amount, tax: taxValue, date });
  const fromAccount = accounts.money.find((m) => m.id === from);
  const after = fromAccount && Number(amount) > 0 ? fromAccount.balance - Number(amount) : null;

  const submit = async () => {
    if (problem) return;
    try {
      const saved = await create.mutateAsync({
        kind, date, from_account_id: from, to_account_id: to, amount: Number(amount),
        ...(kind === 'expense' && withVat && Number(tax) > 0 ? { tax_amount: Number(tax) } : {}),
        payee: payee.trim() || undefined, reference: reference.trim() || undefined, memo: memo.trim() || undefined,
      });
      toast.success(`${saved.name} posted`);
      if (saved.warning) toast.warning(saved.warning);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{kind === 'transfer' ? 'Transfer money' : 'Petty cash expense'}</DialogTitle>
          <DialogDescription>
            {kind === 'transfer'
              ? 'Moves money between two of your bank, cash or mobile money accounts: a cash deposit, a withdrawal, a petty cash top-up.'
              : 'A cost paid from a cash account. Keep the receipt; its number goes in Receipt. VAT on a receipt with the supplier\'s TIN is claimed back.'}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="cm-date">Date</Label>
            <DateInput id="cm-date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cm-amount">{kind === 'expense' ? 'Amount paid (with VAT)' : 'Amount'}</Label>
            <Input id="cm-amount" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); if (withVat) setTax(vatIncluded(e.target.value || 0).toFixed(2)); }} className="text-right tabular-nums" />
          </div>
          <div className="space-y-1">
            <Label>{kind === 'transfer' ? 'From' : 'Paid from'}</Label>
            <Select value={from} onValueChange={setFrom}>
              <SelectTrigger aria-label="From account"><SelectValue placeholder="Choose an account" /></SelectTrigger>
              <SelectContent>{accounts.money.map((m) => <SelectItem key={m.id} value={m.id}>{m.code} {m.name} ({money(m.balance)})</SelectItem>)}</SelectContent>
            </Select>
            {after != null && after < 0 && <p className="text-xs text-warning-foreground">This leaves {money(after)} in it.</p>}
          </div>
          <div className="space-y-1">
            <Label>{kind === 'transfer' ? 'To' : 'Expense account'}</Label>
            <Select value={to} onValueChange={setTo}>
              <SelectTrigger aria-label={kind === 'transfer' ? 'To account' : 'Expense account'}><SelectValue placeholder="Choose an account" /></SelectTrigger>
              <SelectContent>
                {kind === 'transfer'
                  ? accounts.money.filter((m) => m.id !== from).map((m) => <SelectItem key={m.id} value={m.id}>{m.code} {m.name}</SelectItem>)
                  : accounts.expense.map((e) => <SelectItem key={e.id} value={e.id}>{e.code} {e.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {kind === 'expense' && (
            <div className="space-y-1 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={withVat} onChange={(e) => { setWithVat(e.target.checked); setTax(e.target.checked ? vatIncluded(amount || 0).toFixed(2) : ''); }} className="rounded" />
                The receipt shows VAT (15% included)
              </label>
              {withVat && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="cm-tax" className="text-xs">VAT in it</Label>
                  <Input id="cm-tax" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} className="h-8 w-32 text-right tabular-nums" />
                  {Number(amount) > 0 && <span className="text-xs text-muted-foreground">cost {money(Number(amount) - (Number(tax) || 0))}</span>}
                </div>
              )}
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="cm-payee">{kind === 'expense' ? 'Paid to' : 'Carried by'}</Label>
            <Input id="cm-payee" value={payee} onChange={(e) => setPayee(e.target.value)} maxLength={200} placeholder="Optional" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cm-ref">{kind === 'expense' ? 'Receipt number' : 'Slip or cheque number'}</Label>
            <Input id="cm-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} placeholder="Optional" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="cm-memo">Description</Label>
            <Input id="cm-memo" value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={500} placeholder={kind === 'expense' ? 'e.g. Fuel for the delivery van' : 'e.g. Petty cash top-up'} />
          </div>
        </div>
        {problem && amount && <p className="text-xs text-destructive">{problem}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Back</Button>
          <Button onClick={submit} disabled={!!problem || create.isPending}>
            {create.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Post {Number(amount) > 0 ? formatEtb(Number(amount)) : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({ move, onClose }: { move: CashMove; onClose: () => void }) {
  const { cancel } = useCashMoveMutations();
  const [reason, setReason] = useState('');
  const submit = async () => {
    try {
      const r = await cancel.mutateAsync({ id: move.id, reason: reason.trim() || undefined });
      toast.success(`${move.name} cancelled by ${r.reversal_name ?? 'a reversal'}`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel {move.name}?</DialogTitle>
          <DialogDescription>
            Its entry is reversed today (or on the first open day after a locked period), so {money(move.amount)} goes back to {move.from_code} {move.from_name}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1">
          <Label htmlFor="cm-cancel-reason">Reason</Label>
          <Textarea id="cm-cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Keep it</Button>
          <Button variant="destructive" onClick={submit} disabled={cancel.isPending}>{cancel.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Cancel it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
