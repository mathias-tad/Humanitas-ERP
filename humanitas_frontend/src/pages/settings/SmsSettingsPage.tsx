import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, MessageSquare, Save, Send } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { ALL_OPTION, fromAllOption, toAllOption } from '@/lib/selectAll';
import { useSaveSmsSettings, useSmsLog, useSmsSettings, useTestSms, type SaveSms, type SmsProvider } from '@/hooks/useCustomerMessages';

const SENDER_LABEL: Record<SmsProvider, string> = {
  afromessage: 'Sender name (as approved by AfroMessage)', geezsms: 'Short code id', twilio: 'From number or messaging service (MG…)', http: 'Sender ({sender})',
};
const TOKEN_HELP: Record<SmsProvider, string> = {
  afromessage: 'AfroMessage dashboard -> Developer -> API token.',
  geezsms: 'GeezSMS dashboard -> API -> token.',
  twilio: 'Twilio console -> Account -> Auth token.',
  http: 'Sent in the header below (Authorization: Bearer <token>, or the header you name).',
};
const STATUS_TONE = { sent: 'text-success-foreground', failed: 'text-destructive', skipped: 'text-muted-foreground' } as const;

/**
 * Settings -> SMS: the gateway every module texts through (customer invoices and receipts, POS,
 * payment reminders). The token is write-only; the test SMS proves the setup before it is switched on.
 */
export default function SmsSettingsPage() {
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('edit_general_settings');
  const q = useSmsSettings();
  const save = useSaveSmsSettings();
  const test = useTestSms();
  const [form, setForm] = useState<SaveSms>({});
  const [token, setToken] = useState('');
  const [testTo, setTestTo] = useState('');
  const [logFilter, setLogFilter] = useState<{ status?: string; page: number }>({ page: 1 });
  const log = useSmsLog(logFilter);
  const s = q.data;

  useEffect(() => {
    if (!s) return;
    setForm({ enabled: s.enabled, provider: s.provider, sender: s.sender, identifier: s.identifier, account_sid: s.account_sid, api_url: s.api_url,
      http_method: s.http_method, auth_header: s.auth_header, body_template: s.body_template, callback_url: s.callback_url, daily_limit: s.daily_limit });
  }, [s]);

  if (q.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(q.error)}</div>;
  if (!s) return <div className="flex justify-center p-12"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const provider = (form.provider ?? s.provider) as SmsProvider;
  const set = <K extends keyof SaveSms>(k: K, v: SaveSms[K]) => setForm((f) => ({ ...f, [k]: v }));
  const onSave = (patch: SaveSms = {}) => {
    const body: SaveSms = { ...form, ...patch, ...(token.trim() ? { token: token.trim() } : {}) };
    save.mutateAsync(body).then((r) => { setToken(''); toast.success(r.enabled ? 'SMS is on' : 'Saved'); }).catch((e) => toast.error(errorMessage(e)));
  };

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="SMS" description="One SMS gateway for the whole system: customer invoices and receipts, POS sales and payment reminders." />

      <div className="flex flex-wrap items-center gap-2 text-sm">
        {s.ready
          ? <Badge variant="outline" className="text-success-foreground"><CheckCircle2 className="mr-1 h-3 w-3" /> On, through {s.provider_label}</Badge>
          : <Badge variant="outline" className="text-warning-foreground"><AlertTriangle className="mr-1 h-3 w-3" /> {s.enabled ? s.problem : 'Off'}</Badge>}
        <span className="text-muted-foreground">{s.sent_today} of {s.daily_limit} sent today</span>
        {!s.encryption_available && <span className="text-destructive">The server has no encryption key (SMS_ENCRYPTION_KEY or ENCRYPTION_SECRET): the token cannot be saved.</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-3 rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><MessageSquare className="h-4 w-4" /> Gateway</h3>
            <div className="flex items-center gap-2">
              <Label htmlFor="sms-on" className="text-sm">SMS on</Label>
              <Switch id="sms-on" disabled={!canEdit} checked={!!form.enabled} onCheckedChange={(v) => set('enabled', v)} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Provider</Label>
              <Select value={provider} onValueChange={(v) => set('provider', v as SmsProvider)} disabled={!canEdit}>
                <SelectTrigger aria-label="Provider"><SelectValue /></SelectTrigger>
                <SelectContent>{s.providers.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sms-token">API token {s.has_token && provider === s.provider && <Badge variant="outline" className="ml-1">set</Badge>}</Label>
              <Input id="sms-token" type="password" autoComplete="new-password" disabled={!canEdit} placeholder={s.has_token && provider === s.provider ? 'Leave empty to keep the saved one' : 'Paste the token'}
                value={token} onChange={(e) => setToken(e.target.value)} />
              <p className="text-xs text-muted-foreground">{TOKEN_HELP[provider]} Stored encrypted; never shown again.</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="sms-sender">{SENDER_LABEL[provider]}</Label>
              <Input id="sms-sender" disabled={!canEdit} value={form.sender ?? ''} onChange={(e) => set('sender', e.target.value)} />
            </div>
            {provider === 'afromessage' && (
              <div className="space-y-1">
                <Label htmlFor="sms-identifier">Identifier id (optional)</Label>
                <Input id="sms-identifier" disabled={!canEdit} value={form.identifier ?? ''} onChange={(e) => set('identifier', e.target.value)} />
              </div>
            )}
            {provider === 'twilio' && (
              <div className="space-y-1">
                <Label htmlFor="sms-sid">Account SID</Label>
                <Input id="sms-sid" disabled={!canEdit} value={form.account_sid ?? ''} onChange={(e) => set('account_sid', e.target.value)} />
              </div>
            )}
            {provider === 'http' && (
              <>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="sms-url">Gateway URL (https)</Label>
                  <Input id="sms-url" disabled={!canEdit} placeholder="https://sms.example.et/send?to={to}&text={message}" value={form.api_url ?? ''} onChange={(e) => set('api_url', e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Method</Label>
                  <Select value={form.http_method ?? 'POST'} onValueChange={(v) => set('http_method', v as 'GET' | 'POST')} disabled={!canEdit}>
                    <SelectTrigger aria-label="Method"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="POST">POST</SelectItem><SelectItem value="GET">GET</SelectItem></SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="sms-header">Token header</Label>
                  <Input id="sms-header" disabled={!canEdit} placeholder="Authorization" value={form.auth_header ?? ''} onChange={(e) => set('auth_header', e.target.value)} />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="sms-body">JSON body (POST)</Label>
                  <Textarea id="sms-body" rows={3} className="font-mono text-xs" disabled={!canEdit} placeholder='{"to":"{to}","text":"{message}","from":"{sender}"}'
                    value={form.body_template ?? ''} onChange={(e) => set('body_template', e.target.value)} />
                </div>
              </>
            )}
            <div className="space-y-1">
              <Label htmlFor="sms-limit">Daily limit</Label>
              <Input id="sms-limit" type="number" min={1} disabled={!canEdit} value={form.daily_limit ?? 500} onChange={(e) => set('daily_limit', Number(e.target.value) || 1)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sms-callback">Delivery report URL (optional)</Label>
              <Input id="sms-callback" disabled={!canEdit} placeholder="https://" value={form.callback_url ?? ''} onChange={(e) => set('callback_url', e.target.value)} />
            </div>
          </div>
          {canEdit && (
            <div className="flex justify-end">
              <Button disabled={save.isPending} onClick={() => onSave()}>
                {save.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />} Save
              </Button>
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-lg border p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold"><Send className="h-4 w-4" /> Send test SMS</h3>
          <p className="text-xs text-muted-foreground">Save first, then send a test to your own phone. It works while SMS is off, so the setup is proved before customers get texts.</p>
          <Label htmlFor="sms-test-to">Mobile number</Label>
          <Input id="sms-test-to" placeholder="0911 234 567" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
          <Button className="w-full" variant="outline" disabled={!canEdit || !testTo.trim() || test.isPending}
            onClick={() => test.mutateAsync(testTo).then((r) => (r.status === 'sent' ? toast.success(`Sent to ${r.to}`) : toast.error(r.error ?? 'Not sent'))).catch((e) => toast.error(errorMessage(e)))}>
            {test.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />} Send test SMS
          </Button>
          {test.data && (
            <p className={`text-xs ${STATUS_TONE[test.data.status]}`}>
              {test.data.status === 'sent' ? `Sent to ${test.data.to}. Check the phone.` : test.data.error}
            </p>
          )}
        </div>
      </div>

      <div className="rounded-lg border">
        <div className="flex items-center justify-between p-3">
          <h3 className="text-sm font-semibold">Messages sent</h3>
          <Select value={toAllOption(logFilter.status)} onValueChange={(v) => setLogFilter({ status: fromAllOption(v) || undefined, page: 1 })}>
            <SelectTrigger className="w-36" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_OPTION}>Any status</SelectItem>
              <SelectItem value="sent">Sent</SelectItem><SelectItem value="failed">Failed</SelectItem><SelectItem value="skipped">Skipped</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow><TableHead>When</TableHead><TableHead>To</TableHead><TableHead>Message</TableHead><TableHead>For</TableHead><TableHead>Status</TableHead><TableHead className="text-right">SMS</TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {log.data?.data.length === 0 && <TableRow><TableCell colSpan={6} className="py-6 text-center text-muted-foreground">No SMS yet.</TableCell></TableRow>}
            {log.data?.data.map((m) => (
              <TableRow key={m.id} className="erp-table-row">
                <TableCell className="whitespace-nowrap text-xs">{new Date(m.created_at).toLocaleString()}</TableCell>
                <TableCell className="whitespace-nowrap text-xs">{m.to_phone}</TableCell>
                <TableCell className="max-w-md text-xs"><span className="line-clamp-2" title={m.body}>{m.body}</span></TableCell>
                <TableCell className="text-xs">{m.purpose === 'test' ? 'Test' : m.purpose === 'customer_message' ? 'Customer' : m.purpose}{m.user_name ? ` · ${m.user_name}` : ''}</TableCell>
                <TableCell className="text-xs">
                  <Badge variant="outline" className={STATUS_TONE[m.status]}>{m.status === 'sent' ? 'Sent' : m.status === 'failed' ? 'Failed' : 'Skipped'}</Badge>
                  {m.error && <span className="block text-muted-foreground">{m.error}</span>}
                </TableCell>
                <TableCell className="text-right text-xs tabular-nums">{m.segments}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
