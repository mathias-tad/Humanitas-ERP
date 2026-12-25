import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Loader2, Mail, MessageSquare, RotateCcw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  smsSegments, useCustomerMessageLog, useCustomerMessageSettings, useSaveCustomerMessageSettings, type CustomerEvent, type EventRow,
} from '@/hooks/useCustomerMessages';

const SAMPLE: Record<string, string> = {
  company: 'Example Trading', customer: 'Abebe Trading PLC', document: 'invoice', number: 'INV/2026/00012', amount: '1,150.00', currency: 'ETB',
  due: '2027-01-24', date: '2026-12-25', origin: 'INV/2026/00012', irn: '7d1c09a4b2e8', link: 'https://erp.example.et/d/acme/Xk3…',
};
const preview = (t: string) => t.replace(/\{([a-z_]+)\}/g, (all, k: string) => SAMPLE[k] ?? all);
const STATUS_TONE = { sent: 'text-success-foreground', failed: 'text-destructive', skipped: 'text-muted-foreground' } as const;

/**
 * Settings -> Customer messages: per event, email and/or SMS to the customer with the document's
 * public link, the SMS wording, automatic sending and how long links work; and every message sent.
 */
export default function CustomerMessagesPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('edit_invoicing_settings');
  const q = useCustomerMessageSettings();
  const save = useSaveCustomerMessageSettings();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [auto, setAuto] = useState(false);
  const [linkDays, setLinkDays] = useState<string>('365');
  const [page, setPage] = useState(1);
  const log = useCustomerMessageLog({ page });
  const s = q.data;

  useEffect(() => {
    if (!s) return;
    setEvents(s.events);
    setAuto(s.auto_send);
    setLinkDays(s.link_days === null ? '' : String(s.link_days));
  }, [s]);

  if (q.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(q.error)}</div>;
  if (!s) return <div className="flex justify-center p-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const change = (e: CustomerEvent, patch: Partial<EventRow>) => setEvents((xs) => xs.map((x) => (x.event === e ? { ...x, ...patch } : x)));
  const onSave = () => save.mutateAsync({
    auto_send: auto,
    link_days: linkDays.trim() ? Number(linkDays) : null,
    events: Object.fromEntries(events.map((e) => [e.event, { email: e.email, sms: e.sms, sms_text: e.sms_text }])),
  }).then(() => toast.success('Saved')).catch((err) => toast.error(errorMessage(err)));

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Customer messages" description="Email and SMS to customers with a link to view and print their invoice, note or receipt. A customer with both gets both." />

      <div className="flex flex-wrap gap-2 text-sm">
        <Badge variant="outline" className={s.email_ready ? 'text-success-foreground' : 'text-warning-foreground'}><Mail className="mr-1 h-3 w-3" /> Email {s.email_ready ? 'ready' : 'not set up'}</Badge>
        <Badge variant="outline" className={s.sms_ready ? 'text-success-foreground' : 'text-warning-foreground'}><MessageSquare className="mr-1 h-3 w-3" /> SMS {s.sms_ready ? 'ready' : 'off'}</Badge>
        {!s.sms_ready && <Link to="/settings/sms" className="text-primary hover:underline">Set up SMS</Link>}
      </div>

      <Tabs defaultValue="events">
        <TabsList><TabsTrigger value="events">Events</TabsTrigger><TabsTrigger value="log">Messages sent</TabsTrigger></TabsList>

        <TabsContent value="events" className="space-y-4 pt-3">
          <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
            <div className="flex items-start gap-3">
              <Switch id="cm-auto" checked={auto} disabled={!canEdit} onCheckedChange={setAuto} />
              <div>
                <Label htmlFor="cm-auto">Send automatically</Label>
                <p className="text-xs text-muted-foreground">
                  On: each event is sent once per channel on its own (documents once MoR registered them). Off: send from the document with Send to customer.
                  POS sales with a phone typed are always texted.
                </p>
                {s.auto_send && s.auto_send_since && <p className="text-xs text-muted-foreground">Since {new Date(s.auto_send_since).toLocaleString()}; earlier documents are not sent.</p>}
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cm-days">Links work for (days)</Label>
              <Input id="cm-days" type="number" min={1} max={3650} className="w-32" disabled={!canEdit} placeholder="Until withdrawn" value={linkDays} onChange={(e) => setLinkDays(e.target.value)} />
              <p className="text-xs text-muted-foreground">Empty: until withdrawn. A link can be withdrawn from the document at any time.</p>
            </div>
          </div>

          <div className="space-y-3">
            {events.map((e) => {
              const seg = smsSegments(preview(e.sms_text));
              return (
                <div key={e.event} className="rounded-lg border p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold">{e.label}</h3>
                      <p className="text-xs text-muted-foreground">{e.when}</p>
                    </div>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-2 text-sm"><Switch checked={e.email} disabled={!canEdit} onCheckedChange={(v) => change(e.event, { email: v })} aria-label={`${e.label} by email`} /> Email</label>
                      <label className="flex items-center gap-2 text-sm"><Switch checked={e.sms} disabled={!canEdit} onCheckedChange={(v) => change(e.event, { sms: v })} aria-label={`${e.label} by SMS`} /> SMS</label>
                    </div>
                  </div>
                  {e.sms && (
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <Label htmlFor={`cm-${e.event}`}>SMS text</Label>
                          {canEdit && e.sms_text !== e.default_sms_text && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button size="icon" variant="ghost" aria-label="Back to the default text" onClick={() => change(e.event, { sms_text: e.default_sms_text })}><RotateCcw className="h-4 w-4" /></Button>
                              </TooltipTrigger>
                              <TooltipContent>Back to the default text</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                        <Textarea id={`cm-${e.event}`} rows={3} disabled={!canEdit} value={e.sms_text} onChange={(ev) => change(e.event, { sms_text: ev.target.value })} />
                        <p className="text-xs text-muted-foreground">{s.placeholders.map((p) => `{${p}}`).join(' ')}</p>
                      </div>
                      <div className="space-y-1">
                        <Label>Preview</Label>
                        <div className="rounded-md bg-muted p-3 text-sm">{preview(e.sms_text)}</div>
                        <p className={`text-xs ${seg.segments > 2 ? 'text-warning-foreground' : 'text-muted-foreground'}`}>
                          {seg.length} characters · {seg.segments} SMS{seg.unicode ? ' (Amharic or symbols: 70 per SMS)' : ''}
                          {seg.segments > 2 && <><AlertTriangle className="ml-1 inline h-3 w-3" /> long: each SMS is charged</>}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {canEdit && (
            <div className="flex justify-end">
              <Button disabled={save.isPending} onClick={onSave}>{save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save</Button>
            </div>
          )}
        </TabsContent>

        <TabsContent value="log" className="pt-3">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow><TableHead>When</TableHead><TableHead>Event</TableHead><TableHead>Document</TableHead><TableHead>Customer</TableHead><TableHead>To</TableHead><TableHead>Status</TableHead><TableHead>By</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {log.data?.data.length === 0 && <TableRow><TableCell colSpan={7} className="py-6 text-center text-muted-foreground">No message sent yet.</TableCell></TableRow>}
                {log.data?.data.map((m) => (
                  <TableRow key={m.id} className="erp-table-row">
                    <TableCell className="whitespace-nowrap text-xs">{new Date(m.created_at).toLocaleString()}</TableCell>
                    <TableCell className="text-xs">{s.events.find((e) => e.event === m.event)?.label ?? m.event} · {m.channel === 'sms' ? 'SMS' : 'Email'}</TableCell>
                    <TableCell className="text-xs">{m.invoice_id ? <Link className="text-primary hover:underline" to={`/invoicing/invoices/${m.invoice_id}`}>{m.document_name}</Link> : m.document_name ?? '—'}</TableCell>
                    <TableCell className="text-xs">{m.customer_name}</TableCell>
                    <TableCell className="text-xs">{m.recipient}</TableCell>
                    <TableCell className="text-xs">
                      <Badge variant="outline" className={STATUS_TONE[m.status]}>{m.status === 'sent' ? 'Sent' : m.status === 'failed' ? 'Failed' : 'Skipped'}</Badge>
                      {m.error && <span className="block text-muted-foreground">{m.error}</span>}
                    </TableCell>
                    <TableCell className="text-xs">{m.trigger === 'auto' ? 'Automatic' : m.user_name ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {log.data && log.data.meta.total > log.data.meta.limit && (
            <div className="mt-2 flex justify-end gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <Button size="sm" variant="outline" disabled={page * log.data.meta.limit >= log.data.meta.total} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
