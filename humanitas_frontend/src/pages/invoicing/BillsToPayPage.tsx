import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarClock, Layers, Loader2, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { formatEtb } from '@/hooks/useAccounting';
import { BILL_PAYMENT_MODES } from '@/hooks/useVendorBills';
import {
  DUE_GROUPS, DUE_GROUP_LABELS, allocateOldestFirst, batchFormProblem, sumAmounts, useBillsToPay, useCreateBatch,
  type BillToPay, type DueGroup,
} from '@/hooks/useVendorPayments';
import { todayIso } from '@/lib/dualCalendar';
import { errorMessage } from '@/lib/errors';
import { ALL_OPTION, fromAllOption, toAllOption } from '@/lib/selectAll';

const money = (v: number | string | null | undefined) => formatEtb(v ?? 0, false);

/** "12 days late", "due today", "in 3 days" */
export function dueText(days: number | null): string {
  if (days == null) return 'No due date';
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} late`;
  if (days === 0) return 'Due today';
  return `In ${days} day${days === 1 ? '' : 's'}`;
}

const GROUP_TONE: Record<DueGroup, string> = {
  overdue: 'text-destructive',
  this_week: 'text-warning-foreground',
  next_week: '',
  later: 'text-muted-foreground',
  no_due_date: 'text-muted-foreground',
};

/**
 * Bills to pay (/invoicing/bills-to-pay; Odoo Accounting -> Vendors -> Bills to pay): every posted
 * bill still owing money, by when it falls due, with the cash going out week by week. Tick bills
 * and pay them together in one batch, each in full or in part.
 */
export default function BillsToPayPage() {
  const { hasPermission } = useAuth();
  const canPay = hasPermission('register_bill_payments');
  const [dueBy, setDueBy] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [paying, setPaying] = useState(false);
  const q = useBillsToPay({ due_by: dueBy || undefined, vendor_id: vendorId || undefined, search: search.trim() || undefined });
  const r = q.data;
  const rows = useMemo(() => r?.data ?? [], [r]);

  // Keep only selections that are still on the list (paid meanwhile, filtered out).
  useEffect(() => {
    setSelected((s) => {
      const ids = new Set(rows.map((x) => x.id));
      const next = new Set([...s].filter((id) => ids.has(id)));
      return next.size === s.size ? s : next;
    });
  }, [rows]);

  const chosen = rows.filter((x) => selected.has(x.id));
  const allChosen = rows.length > 0 && chosen.length === rows.length;
  const toggle = (id: string, on: boolean) => setSelected((s) => {
    const n = new Set(s);
    if (on) n.add(id); else n.delete(id);
    return n;
  });
  const maxWeek = Math.max(1, ...(r?.forecast ?? []).map((w) => w.amount));

  return (
    <div className="space-y-4 p-3 sm:p-6">
      <PageHeader
        title="Bills to pay"
        description="Posted vendor bills still owing money, by due date, with the cash going out week by week. Tick bills to pay them together."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/invoicing/payment-batches"><Layers className="mr-1 h-4 w-4" /> Payment batches</Link>
          </Button>
        }
      />

      {q.isLoading && <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
      {q.isError && <p className="text-sm text-destructive">{errorMessage(q.error)}</p>}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="To pay" value={money(r.total)} sub={`${Object.values(r.totals).reduce((s, t) => s + t.bills, 0)} bills`} />
            {DUE_GROUPS.map((g) => (
              <Stat key={g} label={DUE_GROUP_LABELS[g]} value={money(r.totals[g].amount)} sub={`${r.totals[g].bills} bills`} tone={g === 'overdue' && r.totals[g].amount > 0 ? 'bad' : undefined} />
            ))}
          </div>

          <Card className="gap-0 py-0">
            <CardContent className="space-y-1.5 p-3">
              <div className="flex items-center gap-2 text-sm font-medium"><CalendarClock className="h-4 w-4 text-muted-foreground" /> Cash going out</div>
              <p className="text-xs text-muted-foreground">What the open bills will take, by the week they fall due (Monday to Sunday).</p>
              <div className="space-y-1" role="list" aria-label="Cash going out by week">
                {r.forecast.map((w) => (
                  <div key={w.label} role="listitem" className="grid grid-cols-[9.5rem_1fr_8rem] items-center gap-2 text-xs">
                    <span className={w.label === 'Overdue' && w.amount > 0 ? 'text-destructive' : 'text-muted-foreground'}>{w.label}</span>
                    <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                      <div className={`h-full rounded-full ${w.label === 'Overdue' ? 'bg-destructive' : 'bg-primary'}`} style={{ width: `${(w.amount / maxWeek) * 100}%` }} />
                    </div>
                    <span className="text-right tabular-nums">{w.amount ? money(w.amount) : '-'}{w.bills ? <span className="text-muted-foreground"> · {w.bills}</span> : null}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground" htmlFor="due-by">Due by</Label>
              <DateInput id="due-by" value={dueBy} onChange={(e) => setDueBy(e.target.value)} className="h-9 w-auto min-w-[15rem] text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Vendor</Label>
              <Select value={toAllOption(vendorId)} onValueChange={(v) => setVendorId(fromAllOption(v))}>
                <SelectTrigger className="h-9 w-[14rem] text-xs" aria-label="Vendor"><SelectValue placeholder="All vendors" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_OPTION}>All vendors</SelectItem>
                  {r.vendors.map((v) => <SelectItem key={v.vendor_id} value={v.vendor_id}>{v.vendor_name} ({money(v.amount)})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search bill, vendor or vendor invoice" className="h-9 w-[16rem] text-xs" aria-label="Search" />
          </div>

          <Card className="gap-0 py-0">
            <CardContent className="p-0">
              <Table persistKey="bills-to-pay">
                <TableHeader>
                  <TableRow>
                    {canPay && (
                      <TableHead className="w-8">
                        <Checkbox
                          checked={allChosen ? true : chosen.length ? 'indeterminate' : false}
                          onCheckedChange={(v) => setSelected(v === true ? new Set(rows.map((x) => x.id)) : new Set())}
                          aria-label="Choose every bill"
                        />
                      </TableHead>
                    )}
                    <TableHead>Bill</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead defaultHidden>Vendor invoice</TableHead>
                    <TableHead defaultHidden>Bill date</TableHead>
                    <TableHead>Due</TableHead>
                    <TableHead className="text-right" defaultHidden>Total</TableHead>
                    <TableHead className="text-right" defaultHidden>Withheld</TableHead>
                    <TableHead className="text-right" defaultHidden>Paid</TableHead>
                    <TableHead className="text-right">Still due</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length === 0 && (
                    <TableRow><TableCell colSpan={10} className="py-8 text-center text-muted-foreground">No bills to pay{dueBy ? ` by ${dueBy}` : ''}.</TableCell></TableRow>
                  )}
                  {rows.map((x) => (
                    <TableRow key={x.id} data-state={selected.has(x.id) ? 'selected' : undefined}>
                      {canPay && (
                        <TableCell>
                          <Checkbox checked={selected.has(x.id)} onCheckedChange={(v) => toggle(x.id, v === true)} aria-label={`Choose ${x.name}`} />
                        </TableCell>
                      )}
                      <TableCell className="font-medium">
                        <Link to={`/invoicing/bills/${x.id}`} className="hover:underline">{x.name}</Link>
                        {x.payment_state === 'partial' && <Badge variant="outline" className="ml-2 text-[10px]">Partly paid</Badge>}
                      </TableCell>
                      <TableCell>{x.vendor_name}</TableCell>
                      <TableCell>{x.vendor_reference ?? ''}</TableCell>
                      <TableCell className="tabular-nums">{x.bill_date}</TableCell>
                      <TableCell>
                        <div className="tabular-nums">{x.due_date ?? ''}</div>
                        <div className={`text-xs ${GROUP_TONE[x.group]}`}>{dueText(x.days_to_due)}</div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{money(x.amount_total)}</TableCell>
                      <TableCell className="text-right tabular-nums">{Number(x.amount_withholding) ? money(x.amount_withholding) : ''}</TableCell>
                      <TableCell className="text-right tabular-nums">{Number(x.amount_paid) ? money(x.amount_paid) : ''}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{money(x.amount_residual)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                {rows.length > 0 && (
                  <TableFooter>
                    <TableRow>
                      {canPay && <TableCell />}
                      <TableCell className="font-semibold">{rows.length} bills</TableCell>
                      <TableCell /><TableCell /><TableCell /><TableCell />
                      <TableCell className="text-right tabular-nums">{money(sumAmounts(rows.map((x) => x.amount_total)))}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(sumAmounts(rows.map((x) => x.amount_withholding)))}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(sumAmounts(rows.map((x) => x.amount_paid)))}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{money(sumAmounts(rows.map((x) => x.amount_residual)))}</TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </CardContent>
          </Card>

          {canPay && chosen.length > 0 && (
            <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card p-3 shadow-md">
              <span className="text-sm">
                <strong>{chosen.length}</strong> bill{chosen.length === 1 ? '' : 's'} chosen · {money(sumAmounts(chosen.map((x) => x.amount_residual)))} still due
              </span>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>Clear</Button>
                <Button size="sm" onClick={() => setPaying(true)}><Wallet className="mr-1 h-4 w-4" /> Pay {chosen.length === 1 ? 'bill' : `${chosen.length} bills`}</Button>
              </div>
            </div>
          )}
        </>
      )}

      {paying && <PayDialog bills={chosen} onClose={() => setPaying(false)} onPaid={() => setSelected(new Set())} />}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'bad' }) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="p-3">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`text-lg font-semibold tabular-nums ${tone === 'bad' ? 'text-destructive' : ''}`}>{value}</div>
        {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
      </CardContent>
    </Card>
  );
}

type VendorBank = { bank_name: string; account_number: string };

/** Pays the chosen bills in one batch: one date, one way, a reference; each bill in full or in part. */
function PayDialog({ bills, onClose, onPaid }: { bills: BillToPay[]; onClose: () => void; onPaid: () => void }) {
  const navigate = useNavigate();
  const create = useCreateBatch();
  const [date, setDate] = useState(todayIso);
  const [mode, setMode] = useState<string>(() => bills.find((b) => b.last_payment_mode)?.last_payment_mode ?? 'Local Bank Transfer');
  const [reference, setReference] = useState('');
  const [memo, setMemo] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(bills.map((b) => [b.id, Number(b.amount_residual).toFixed(2)])));
  const [spread, setSpread] = useState('');
  const vendors = useMemo(() => {
    const m = new Map<string, { vendor_id: string; vendor_name: string; bills: BillToPay[] }>();
    for (const b of bills) {
      const v = m.get(b.vendor_id) ?? { vendor_id: b.vendor_id, vendor_name: b.vendor_name, bills: [] };
      v.bills.push(b);
      m.set(b.vendor_id, v);
    }
    return [...m.values()];
  }, [bills]);
  const [banks, setBanks] = useState<Record<string, VendorBank>>(() => Object.fromEntries(vendors.map((v) => {
    const known = v.bills.find((b) => b.last_bank_name || b.last_account_number);
    return [v.vendor_id, { bank_name: known?.last_bank_name ?? '', account_number: known?.last_account_number ?? '' }];
  })));
  const needsBank = !['CASH', 'Telebirr', 'M-Pesa'].includes(mode);

  const total = sumAmounts(bills.map((b) => amounts[b.id] || 0));
  const fullTotal = sumAmounts(bills.map((b) => b.amount_residual));

  // A bill set to 0 is left out of the batch.
  const zeroOnly = bills.every((b) => !(Number(amounts[b.id]) > 0));
  const lineProblem = zeroOnly ? 'Enter an amount for at least one bill' : batchFormProblem(
    bills.filter((b) => Number(amounts[b.id]) > 0 || amounts[b.id] === '').map((b) => ({ amount: amounts[b.id] ?? '', open: b.amount_residual, name: b.name })),
  );

  const applySpread = () => {
    const a = allocateOldestFirst(bills, spread);
    setAmounts(Object.fromEntries(bills.map((b) => [b.id, a[b.id] ? a[b.id].toFixed(2) : '0.00'])));
  };

  const submit = async () => {
    if (lineProblem) return;
    const paid = bills.filter((b) => Number(amounts[b.id]) > 0);
    try {
      const batch = await create.mutateAsync({
        payment_date: date, payment_mode: mode, reference: reference.trim() || undefined, memo: memo.trim() || undefined,
        lines: paid.map((b) => ({
          bill_id: b.id, amount: Number(amounts[b.id]),
          ...(needsBank ? { bank_name: banks[b.vendor_id]?.bank_name.trim() || undefined, account_number: banks[b.vendor_id]?.account_number.trim() || undefined } : {}),
        })),
      });
      toast.success(`${batch.name}: ${paid.length} bill${paid.length === 1 ? '' : 's'} paid`);
      for (const w of batch.warnings ?? []) toast.warning(w);
      onPaid();
      onClose();
      navigate(`/invoicing/payment-batches/${batch.id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Pay {bills.length === 1 ? bills[0].name : `${bills.length} bills`}</DialogTitle>
          <DialogDescription>
            One payment per bill, all on the same date and in one batch: if one cannot be paid, none is. Lower an amount to pay a bill in part; 0 leaves it out.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="pay-date">Payment date</Label>
            <DateInput id="pay-date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
          <div className="space-y-1">
            <Label>Paid by</Label>
            <Select value={mode} onValueChange={setMode}>
              <SelectTrigger aria-label="Paid by"><SelectValue /></SelectTrigger>
              <SelectContent>{BILL_PAYMENT_MODES.map((m) => <SelectItem key={m} value={m}>{m === 'CASH' ? 'Cash' : m === 'CHEQUE' ? 'Cheque' : m}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="pay-ref">Reference</Label>
            <Input id="pay-ref" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Transfer or cheque number" maxLength={100} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pay-memo">Memo</Label>
            <Input id="pay-memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="Optional" maxLength={200} />
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-2">
          <div className="space-y-1">
            <Label htmlFor="pay-spread" className="text-xs">Pay an amount, oldest due first</Label>
            <Input id="pay-spread" inputMode="decimal" value={spread} onChange={(e) => setSpread(e.target.value)} className="h-8 w-40" placeholder={fullTotal.toFixed(2)} />
          </div>
          <Button size="sm" variant="outline" onClick={applySpread} disabled={!(Number(spread) > 0)}>Spread</Button>
          <Button size="sm" variant="ghost" onClick={() => setAmounts(Object.fromEntries(bills.map((b) => [b.id, Number(b.amount_residual).toFixed(2)])))}>Pay all in full</Button>
        </div>

        <div className="space-y-3">
          {vendors.map((v) => (
            <div key={v.vendor_id} className="rounded-md border">
              <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-3 py-2">
                <span className="text-sm font-medium">{v.vendor_name}</span>
                {needsBank && (
                  <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
                    <Input
                      value={banks[v.vendor_id]?.bank_name ?? ''}
                      onChange={(e) => setBanks((b) => ({ ...b, [v.vendor_id]: { ...b[v.vendor_id], bank_name: e.target.value } }))}
                      placeholder="Vendor's bank" aria-label={`${v.vendor_name} bank`} className="h-8 min-w-0 flex-1 text-xs sm:w-40 sm:flex-none" maxLength={100}
                    />
                    <Input
                      value={banks[v.vendor_id]?.account_number ?? ''}
                      onChange={(e) => setBanks((b) => ({ ...b, [v.vendor_id]: { ...b[v.vendor_id], account_number: e.target.value } }))}
                      placeholder="Account number" aria-label={`${v.vendor_name} account number`} className="h-8 min-w-0 flex-1 text-xs sm:w-40 sm:flex-none" maxLength={50}
                    />
                  </div>
                )}
              </div>
              <div className="divide-y">
                {v.bills.map((b) => (
                  <div key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                    <div className="min-w-0 flex-1 text-sm">
                      {b.name}
                      <div className="text-xs text-muted-foreground">{b.due_date ? `due ${b.due_date}` : 'no due date'} · still due {money(b.amount_residual)}</div>
                    </div>
                    <Input
                      inputMode="decimal" value={amounts[b.id] ?? ''} aria-label={`Amount for ${b.name}`}
                      onChange={(e) => setAmounts((a) => ({ ...a, [b.id]: e.target.value }))}
                      className="h-8 w-36 shrink-0 text-right tabular-nums"
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Total of the batch</span>
          <span className="text-base font-semibold tabular-nums">{formatEtb(total)}</span>
        </div>
        {lineProblem && <p className="text-xs text-destructive">{lineProblem}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Back</Button>
          <Button onClick={submit} disabled={!!lineProblem || create.isPending || !date}>
            {create.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Pay {formatEtb(total)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
