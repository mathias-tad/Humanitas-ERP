import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Download, FileText, History, Loader2, Mail, Plus, Send, Settings2, Trash2 } from 'lucide-react';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { formatEtb } from '@/hooks/useAccounting';
import {
  AGE_KEYS, FOLLOWUP_ACTIONS, downloadAgedCsv, useAgedBalances, useFollowupHistory, useFollowupLevels, useFollowupMutations, useFollowups,
  type FollowupAction, type FollowupLevel, type FollowupRow, type PartnerKind,
} from '@/hooks/useReceivables';
import { todayIso } from '@/lib/dualCalendar';
import { errorMessage } from '@/lib/errors';

type Tab = PartnerKind | 'followup';
const money = (v: number | null | undefined) => formatEtb(v ?? 0, false);
const ACTION_LABEL: Record<FollowupAction, string> = Object.fromEntries(FOLLOWUP_ACTIONS.map((a) => [a.value, a.label])) as Record<FollowupAction, string>;

/**
 * Receivables and payables (/accounting/receivables): what customers owe and what is owed to
 * vendors as of a date, aged by due date and set against the ledger; each partner opens its
 * statement. Follow-up lists the overdue customers with the level reached, the last reminder and
 * whether one is due, and sends or logs reminders (never automatically).
 */
export default function ReceivablesPage() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => (['receivable', 'payable', 'followup'].includes(params.get('tab') ?? '') ? params.get('tab') as Tab : 'receivable'));
  const change = (t: string) => { setTab(t as Tab); setParams({ tab: t }, { replace: true }); };
  return (
    <div className="space-y-4 p-3 sm:p-6">
      <PageHeader
        title="Receivables & Payables"
        description="What customers owe and what you owe vendors, by age, against the ledger; statements; payment follow-up of overdue customers."
      />
      <Tabs value={tab} onValueChange={change}>
        <TabsList className="w-full max-w-full justify-start overflow-x-auto [scrollbar-width:thin] [&>button]:shrink-0 sm:w-auto">
          <TabsTrigger value="receivable">Customers owe</TabsTrigger>
          <TabsTrigger value="payable">You owe vendors</TabsTrigger>
          <TabsTrigger value="followup">Follow-up</TabsTrigger>
        </TabsList>
        <TabsContent value="receivable"><AgedPanel kind="receivable" active={tab === 'receivable'} /></TabsContent>
        <TabsContent value="payable"><AgedPanel kind="payable" active={tab === 'payable'} /></TabsContent>
        <TabsContent value="followup"><FollowupPanel active={tab === 'followup'} /></TabsContent>
      </Tabs>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'bad' | 'warn' }) {
  return (
    <Card className="gap-0 py-0">
      <CardContent className="p-3">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`text-lg font-semibold tabular-nums ${tone === 'bad' ? 'text-destructive' : tone === 'warn' ? 'text-warning-foreground' : ''}`}>{value}</div>
      </CardContent>
    </Card>
  );
}

function AgedPanel({ kind, active }: { kind: PartnerKind; active: boolean }) {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [asOf, setAsOf] = useState(todayIso);
  const q = useAgedBalances({ kind, as_of: asOf }, active);
  const r = q.data;
  const hasCredits = !!r?.rows.some((x) => Number(x.credits) !== 0);
  const mismatched = r?.ledger_difference != null && Math.abs(Number(r.ledger_difference)) >= 0.01;
  const open = (partnerId: string | null) => partnerId && navigate(`/accounting/statements/${partnerId}?kind=${kind}&to=${asOf}`);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Label className="text-xs text-muted-foreground">As of</Label>
        <DateInput value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} className="w-auto min-w-[15rem] h-9 text-xs" aria-label="As of" />
        {hasPermission('export_accounting_reports') && (
          <Button variant="outline" size="sm" onClick={() => downloadAgedCsv({ kind, as_of: asOf }).catch((e) => toast.error(errorMessage(e)))}>
            <Download className="mr-1 h-4 w-4" /> Export CSV
          </Button>
        )}
      </div>
      {q.isLoading && <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
      {q.isError && <p className="text-sm text-destructive">{errorMessage(q.error)}</p>}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Stat label={kind === 'payable' ? 'You owe' : 'Customers owe'} value={money(r.totals.total)} />
            <Stat label="Overdue" value={money(r.totals.overdue)} tone={Number(r.totals.overdue) > 0 ? 'warn' : undefined} />
            <Stat label="Over 90 days" value={money(r.totals.d90_plus)} tone={Number(r.totals.d90_plus) > 0 ? 'bad' : undefined} />
            <Stat label="In the ledger" value={r.ledger_total == null ? 'No accounting yet' : money(r.ledger_total)} tone={mismatched ? 'warn' : undefined} />
          </div>
          {mismatched && (
            <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-surface p-3 text-xs">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" />
              <div>
                The open documents and the {kind === 'payable' ? 'payable' : 'receivable'} accounts of the ledger differ by <strong>{money(r.ledger_difference)}</strong>.
                Documents not yet posted to the books, opening balances or manual entries explain most differences; the partners concerned show it in the Difference column.
              </div>
            </div>
          )}
          <Card className="gap-0 py-0">
            <CardContent className="p-0">
              <Table persistKey={`aged-${kind}`}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{kind === 'payable' ? 'Vendor' : 'Customer'}</TableHead>
                    {r.buckets.map((b) => <TableHead key={b.key} className="text-right">{b.label}</TableHead>)}
                    <TableHead className="text-right" defaultHidden={!hasCredits}>Credits</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right" defaultHidden>Documents</TableHead>
                    <TableHead className="text-right" defaultHidden>Oldest days overdue</TableHead>
                    <TableHead className="text-right" defaultHidden>Ledger</TableHead>
                    <TableHead className="text-right" defaultHidden={!mismatched}>Difference</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.rows.length === 0 && (
                    <TableRow><TableCell colSpan={12} className="py-8 text-center text-muted-foreground">Nothing open on {r.as_of}</TableCell></TableRow>
                  )}
                  {r.rows.map((x) => (
                    <TableRow key={x.partner_id ?? 'none'} className={x.partner_id ? 'cursor-pointer' : ''} onClick={() => open(x.partner_id)}>
                      <TableCell className="font-medium">
                        {x.partner_id ? <Link to={`/accounting/statements/${x.partner_id}?kind=${kind}&to=${asOf}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{x.partner_name}</Link> : x.partner_name}
                      </TableCell>
                      {AGE_KEYS.map((k) => (
                        <TableCell key={k} className={`text-right tabular-nums ${k === 'd90_plus' && Number(x[k]) > 0 ? 'text-destructive' : ''}`}>{Number(x[k]) ? money(x[k]) : ''}</TableCell>
                      ))}
                      <TableCell className="text-right tabular-nums">{Number(x.credits) ? money(x.credits) : ''}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{money(x.total)}</TableCell>
                      <TableCell className="text-right tabular-nums">{x.documents}</TableCell>
                      <TableCell className="text-right tabular-nums">{x.oldest_days > 0 ? x.oldest_days : ''}</TableCell>
                      <TableCell className="text-right tabular-nums">{x.ledger_balance == null ? '' : money(x.ledger_balance)}</TableCell>
                      <TableCell className={`text-right tabular-nums ${x.difference && Math.abs(Number(x.difference)) >= 0.01 ? 'text-warning-foreground' : ''}`}>
                        {x.difference && Math.abs(Number(x.difference)) >= 0.01 ? money(x.difference) : ''}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                {r.rows.length > 0 && (
                  <TableFooter>
                    <TableRow>
                      <TableCell className="font-semibold">Total</TableCell>
                      {AGE_KEYS.map((k) => <TableCell key={k} className="text-right tabular-nums">{money(r.totals[k])}</TableCell>)}
                      <TableCell className="text-right tabular-nums">{money(r.totals.credits)}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{money(r.totals.total)}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.totals.documents}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.totals.oldest_days || ''}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.ledger_total == null ? '' : money(r.ledger_total)}</TableCell>
                      <TableCell className="text-right tabular-nums">{mismatched ? money(r.ledger_difference) : ''}</TableCell>
                    </TableRow>
                  </TableFooter>
                )}
              </Table>
            </CardContent>
          </Card>
          {r.ledger_only.length > 0 && (
            <div className="text-xs text-muted-foreground">
              <div className="mb-1 font-medium text-foreground">In the ledger without an open document</div>
              <ul className="space-y-0.5">
                {r.ledger_only.map((l) => (
                  <li key={l.partner_id ?? 'none'} className="flex justify-between gap-4 sm:max-w-md">
                    <span>{l.partner_name}</span><span className="tabular-nums">{money(l.balance)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function FollowupPanel({ active }: { active: boolean }) {
  const { hasPermission } = useAuth();
  const canAct = hasPermission('manage_payment_followups');
  const [onlyDue, setOnlyDue] = useState(false);
  const q = useFollowups({ only_due: onlyDue }, active);
  const [acting, setActing] = useState<FollowupRow | null>(null);
  const [historyOf, setHistoryOf] = useState<FollowupRow | null>(null);
  const [levelsOpen, setLevelsOpen] = useState(false);
  const r = q.data;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={onlyDue} onCheckedChange={(v) => setOnlyDue(v === true)} aria-label="Only customers due for a follow-up" />
          Only customers due for a follow-up
        </label>
        <Button variant="outline" size="sm" onClick={() => setLevelsOpen(true)}>
          <Settings2 className="mr-1 h-4 w-4" /> Follow-up levels
        </Button>
      </div>
      {q.isLoading && <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>}
      {q.isError && <p className="text-sm text-destructive">{errorMessage(q.error)}</p>}
      {r && (
        <>
          <div className="grid grid-cols-3 gap-2 sm:max-w-xl">
            <Stat label="Customers overdue" value={String(r.totals.customers)} />
            <Stat label="Due for a follow-up" value={String(r.totals.due)} tone={r.totals.due ? 'warn' : undefined} />
            <Stat label="Overdue" value={money(r.totals.overdue)} tone={Number(r.totals.overdue) > 0 ? 'bad' : undefined} />
          </div>
          <Card className="gap-0 py-0">
            <CardContent className="p-0">
              <Table persistKey="payment-followup">
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead>
                    <TableHead className="text-right">Overdue</TableHead>
                    <TableHead className="text-right">Oldest days overdue</TableHead>
                    <TableHead>Level reached</TableHead>
                    <TableHead>Last follow-up</TableHead>
                    <TableHead defaultHidden>Email</TableHead>
                    <TableHead defaultHidden>Phone</TableHead>
                    <TableHead className="text-right" columnLabel="Actions"><span className="sr-only">Actions</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.data.length === 0 && (
                    <TableRow><TableCell colSpan={8} className="py-8 text-center text-muted-foreground">{onlyDue ? 'No customer is due for a follow-up' : 'No customer has an overdue invoice'}</TableCell></TableRow>
                  )}
                  {r.data.map((f) => (
                    <TableRow key={f.partner_id}>
                      <TableCell className="font-medium">
                        <Link to={`/accounting/statements/${f.partner_id}?kind=receivable`} className="hover:underline">{f.partner_name}</Link>
                        <div className="text-[11px] text-muted-foreground">{f.overdue_documents} overdue invoice(s) · owes {money(f.total)}</div>
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-destructive">{money(f.overdue)}</TableCell>
                      <TableCell className="text-right tabular-nums">{f.oldest_days}</TableCell>
                      <TableCell>
                        {f.level ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={f.due ? 'default' : 'secondary'}>{f.level.name}</Badge>
                            {f.due && <span className="text-[11px] text-warning-foreground">due: {ACTION_LABEL[f.level.action].toLowerCase()}</span>}
                          </div>
                        ) : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-xs">
                        {f.last ? (
                          <span className={f.last.status === 'failed' ? 'text-destructive' : ''}>
                            {f.last.date} · {ACTION_LABEL[f.last.action]}{f.last.status === 'failed' ? ' (not sent)' : ''}{f.last.level_name ? ` · ${f.last.level_name}` : ''}
                          </span>
                        ) : <span className="text-muted-foreground">Never</span>}
                      </TableCell>
                      <TableCell className="text-xs">{f.email ?? ''}</TableCell>
                      <TableCell className="text-xs">{f.phone ?? ''}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-8 w-8" title="Follow-up history" aria-label={`Follow-up history of ${f.partner_name}`} onClick={() => setHistoryOf(f)}>
                            <History className="h-4 w-4" />
                          </Button>
                          {canAct && (
                            <Button size="sm" variant={f.due ? 'default' : 'outline'} onClick={() => setActing(f)}>
                              <Send className="mr-1 h-3.5 w-3.5" /> Follow up
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}
      {acting && <FollowupDialog row={acting} onClose={() => setActing(null)} />}
      {historyOf && <HistoryDialog row={historyOf} onClose={() => setHistoryOf(null)} />}
      {levelsOpen && <LevelsDialog canEdit={canAct} onClose={() => setLevelsOpen(false)} />}
    </div>
  );
}

function FollowupDialog({ row, onClose }: { row: FollowupRow; onClose: () => void }) {
  const m = useFollowupMutations();
  const navigate = useNavigate();
  const [action, setAction] = useState<FollowupAction>(row.level?.action ?? 'email');
  const [to, setTo] = useState(row.email ?? '');
  const [message, setMessage] = useState(row.reminder_text);
  const [note, setNote] = useState('');
  const busy = m.act.isPending;
  const submit = async () => {
    try {
      const saved = await m.act.mutateAsync({
        partnerId: row.partner_id, action, level_id: row.level?.id ?? null,
        note: note.trim() || undefined, send_to: action === 'email' ? to.trim() : undefined, message: action === 'email' ? message : undefined,
      });
      if (action === 'email') {
        if (saved.status === 'sent') toast.success(`Reminder sent to ${saved.sent_to}`);
        else toast.error(`Not sent: ${saved.error ?? 'the email could not be sent'}. It is logged as not sent.`);
      } else if (action === 'letter') {
        toast.success('Letter logged: print it now');
        navigate(`/accounting/statements/${row.partner_id}?kind=receivable&letter=${encodeURIComponent(message)}&auto=1`);
      } else toast.success('Follow-up logged');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Follow up {row.partner_name}</DialogTitle>
          <DialogDescription>
            {money(row.overdue)} overdue, the oldest invoice {row.oldest_days} days{row.level ? ` · level: ${row.level.name}` : ''}.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-1.5">
            <Label>Action</Label>
            <Select value={action} onValueChange={(v) => setAction(v as FollowupAction)}>
              <SelectTrigger aria-label="Action"><SelectValue /></SelectTrigger>
              <SelectContent>{FOLLOWUP_ACTIONS.map((a) => <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {action === 'email' && (
            <div className="grid gap-1.5">
              <Label htmlFor="fu-to">Send to</Label>
              <Input id="fu-to" type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="customer@example.com" />
            </div>
          )}
          {(action === 'email' || action === 'letter') && (
            <div className="grid gap-1.5">
              <Label htmlFor="fu-msg">{action === 'email' ? 'Message (the overdue invoices are listed below it)' : 'Letter text (printed above the statement)'}</Label>
              <Textarea id="fu-msg" rows={5} value={message} onChange={(e) => setMessage(e.target.value)} />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="fu-note">{action === 'call' || action === 'note' ? 'What was said or done' : 'Note (optional)'}</Label>
            <Textarea id="fu-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={action === 'call' ? 'Promised to pay on Friday' : ''} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy || (action === 'email' && !to.trim()) || ((action === 'call' || action === 'note') && !note.trim())}>
            {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : action === 'email' ? <Mail className="mr-1 h-4 w-4" /> : action === 'letter' ? <FileText className="mr-1 h-4 w-4" /> : null}
            {action === 'email' ? 'Send reminder' : action === 'letter' ? 'Log and print letter' : 'Log it'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function HistoryDialog({ row, onClose }: { row: FollowupRow; onClose: () => void }) {
  const q = useFollowupHistory(row.partner_id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Follow-ups of {row.partner_name}</DialogTitle>
          <DialogDescription>Every reminder, letter, call and note, newest first.</DialogDescription>
        </DialogHeader>
        {q.isLoading && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />}
        {q.data && q.data.length === 0 && <p className="text-sm text-muted-foreground">No follow-up yet.</p>}
        <ul className="max-h-96 space-y-2 overflow-y-auto">
          {q.data?.map((h) => (
            <li key={h.id} className="rounded-md border p-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{ACTION_LABEL[h.action]}{h.level_name ? ` · ${h.level_name}` : ''}</span>
                <span className="text-xs text-muted-foreground">{new Date(h.created_at).toLocaleString()}{h.created_by_name ? ` · ${h.created_by_name}` : ''}</span>
              </div>
              {h.action === 'email' && (
                <div className={`text-xs ${h.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {h.status === 'sent' ? `Sent to ${h.sent_to}` : `Not sent to ${h.sent_to ?? '—'}: ${h.error ?? ''}`}
                </div>
              )}
              {h.note && <div className="text-xs">{h.note}</div>}
              <div className="text-xs text-muted-foreground">{money(h.overdue_amount)} overdue, oldest {h.oldest_days} days</div>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

function LevelsDialog({ canEdit, onClose }: { canEdit: boolean; onClose: () => void }) {
  const q = useFollowupLevels();
  const m = useFollowupMutations();
  const [levels, setLevels] = useState<FollowupLevel[]>([]);
  useEffect(() => { if (q.data) setLevels(q.data.levels.map((l) => ({ ...l }))); }, [q.data]);
  const sorted = useMemo(() => levels, [levels]);
  const update = (i: number, patch: Partial<FollowupLevel>) => setLevels((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const save = async () => {
    try {
      await m.saveLevels.mutateAsync([...levels].sort((a, b) => a.days_overdue - b.days_overdue));
      toast.success('Follow-up levels saved');
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Follow-up levels</DialogTitle>
          <DialogDescription>
            From how many days past the due date of the oldest unpaid invoice each level applies, what to do, and the reminder text.
            {q.data && !q.data.saved && ' These are the suggested levels until you save your own.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {sorted.map((l, i) => (
            <div key={i} className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="grid min-w-[10rem] flex-1 gap-1">
                  <Label className="text-xs">Name</Label>
                  <Input value={l.name} disabled={!canEdit} onChange={(e) => update(i, { name: e.target.value })} aria-label={`Level ${i + 1} name`} />
                </div>
                <div className="grid w-28 gap-1">
                  <Label className="text-xs">Days overdue</Label>
                  <Input type="number" min={0} value={l.days_overdue} disabled={!canEdit} onChange={(e) => update(i, { days_overdue: Number(e.target.value) })} aria-label={`Level ${i + 1} days overdue`} />
                </div>
                <div className="grid w-40 gap-1">
                  <Label className="text-xs">Action</Label>
                  <Select value={l.action} disabled={!canEdit} onValueChange={(v) => update(i, { action: v as FollowupAction })}>
                    <SelectTrigger aria-label={`Level ${i + 1} action`}><SelectValue /></SelectTrigger>
                    <SelectContent>{FOLLOWUP_ACTIONS.map((a) => <SelectItem key={a.value} value={a.value}>{a.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                {canEdit && (
                  <Button variant="ghost" size="icon" className="h-9 w-9" title="Remove this level" aria-label={`Remove level ${l.name}`} onClick={() => setLevels((ls) => ls.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
              <Textarea rows={2} value={l.message} disabled={!canEdit} onChange={(e) => update(i, { message: e.target.value })} aria-label={`Level ${i + 1} text`} placeholder="Reminder text" />
            </div>
          ))}
          {canEdit && levels.length < 10 && (
            <Button variant="outline" size="sm" onClick={() => setLevels((ls) => [...ls, { name: 'New level', days_overdue: (ls.at(-1)?.days_overdue ?? 0) + 15, action: 'email', message: '' }])}>
              <Plus className="mr-1 h-4 w-4" /> Add a level
            </Button>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{canEdit ? 'Cancel' : 'Close'}</Button>
          {canEdit && <Button onClick={save} disabled={m.saveLevels.isPending}>{m.saveLevels.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Save levels</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
