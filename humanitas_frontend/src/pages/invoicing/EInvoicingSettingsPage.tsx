import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BadgeCheck, KeyRound, Loader2, Lock, LockOpen, PlugZap, RefreshCw, Save, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EimsCancelRequestsPanel } from '@/components/invoicing/EimsCancelRequestsPanel';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { EimsCertificatesPanel } from '@/components/invoicing/EimsCertificatesPanel';
import { EimsCodesPanel } from '@/components/invoicing/EimsCodesPanel';
import { EimsSystemsPanel } from '@/components/invoicing/EimsSystemsPanel';
import { EimsBranchesPanel } from '@/components/invoicing/EimsBranchesPanel';
import { EimsExportsPanel } from '@/components/invoicing/EimsExportsPanel';
import { PemFileInput } from '@/components/invoicing/PemFileInput';
import { errorCode, errorMessage } from '@/lib/errors';
import { CredentialCodeDialog } from '@/components/invoicing/CredentialCodeDialog';
import { money } from '@/lib/printFormat';
import {
  EIMS_LABELS, invoiceTitle, useEimsAction, useEimsAudit, useEimsQueue, useEimsSettings, useSaveEimsSettings, type EimsSettings,
} from '@/hooks/useInvoicing';

type Form = Record<string, string | boolean | number | null>;

const SELLER: [keyof EimsSettings, string, string?][] = [
  ['seller_tin', "Seller's TIN (10 digits)", 'የሻጭ የግብር ከፋይ መለያ ቁጥር'], ['seller_legal_name', 'Legal name', 'ሕጋዊ ስም'], ['seller_trade_name', 'Trade name'],
  ['seller_sub_tin', 'Sub-TIN', 'ንዑስ/ቁ'], ['seller_vat_number', 'VAT registration number', 'ተ.እ.ታ ቁጥር'], ['seller_vat_registered_on', 'Date of VAT registration'],
  ['seller_region', 'MoR region code (13 = Addis Ababa)'], ['seller_city', 'City / town', 'ከተማ'], ['seller_zone', 'Zone', 'ዞን'],
  ['seller_subcity', 'Sub-city', 'ክ/ከተማ'], ['seller_wereda', 'Woreda', 'ወረዳ'], ['seller_kebele', 'Kebele', 'ቀበሌ'], ['seller_house_number', 'House number', 'የቤ./ቁ'],
  ['seller_phone', 'Phone', 'ስልክ'], ['seller_email', 'Email', 'ኢሜይል'], ['system_number', 'Source system number (from MoR)'], ['tax_center', 'Tax center'],
];

/**
 * E-invoicing with MoR (featureslist §39): onboarding of the seller (locked afterwards), the
 * connection (sandbox or production, credentials, INSA certificate and key, test), the queue of
 * documents waiting for or refused by MoR, and the exchange log.
 */
export default function EInvoicingSettingsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_einvoicing');
  const settings = useEimsSettings();
  const save = useSaveEimsSettings();
  const act = useEimsAction();
  const queue = useEimsQueue(hasPermission('view_einvoicing'));
  const audit = useEimsAudit(undefined, hasPermission('view_einvoicing_audit'));
  const [form, setForm] = useState<Form>({});
  // A change to saved credentials waits here until the one-time code is entered.
  const [pending, setPending] = useState<{ body: Form; message: string } | null>(null);
  const saveWithCode = (body: Form) =>
    save.mutateAsync(body)
      .then(() => { setPending(null); toast.success('Saved'); })
      .catch((e) => {
        if (errorCode(e) === 'verification_required') setPending({ body, message: errorMessage(e) });
        else toast.error(errorMessage(e));
      });
  const [secrets, setSecrets] = useState<Form>({});
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    if (!settings.data) return;
    const f: Form = {};
    for (const [k] of SELLER) f[k] = (settings.data[k] as string | null) ?? '';
    Object.assign(f, {
      seller_vat_registered_on: settings.data.seller_vat_registered_on ? String(settings.data.seller_vat_registered_on).slice(0, 10) : '',
      tax_account: settings.data.tax_account, seller_is_government: settings.data.seller_is_government, business_size: settings.data.business_size ?? '',
      system_type: settings.data.system_type, environment: settings.data.environment, base_url: settings.data.base_url, sandbox_url: settings.data.sandbox_url ?? '',
      api_timeout_seconds: settings.data.api_timeout_seconds,
      fx_max_deviation_pct: settings.data.fx_max_deviation_pct ?? 2,
      retention_years: settings.data.retention_years ?? 10,
      auto_send_pos: !!settings.data.auto_send_pos,
      cancel_approval: !!settings.data.cancel_approval,
    });
    setForm(f);
    setSecrets({});
  }, [settings.data]);

  if (settings.isError) return <div className="p-6 text-sm text-destructive">{errorMessage(settings.error)}</div>;
  if (!settings.data) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  const s = settings.data;
  const locked = s.onboarding_state === 'locked';
  const set = (k: string, v: string | boolean | number | null) => setForm((f) => ({ ...f, [k]: v }));

  const submit = (part: 'seller' | 'connection') => {
    const body: Form = {};
    if (part === 'seller') {
      for (const [k] of SELLER) body[k] = form[k] === '' ? null : form[k];
      Object.assign(body, { seller_vat_registered_on: form.seller_vat_registered_on || null, tax_account: form.tax_account, seller_is_government: form.seller_is_government,
        business_size: form.business_size || null, system_type: form.system_type });
    } else {
      Object.assign(body, { environment: form.environment, base_url: form.base_url, sandbox_url: form.sandbox_url || null, api_timeout_seconds: Number(form.api_timeout_seconds), fx_max_deviation_pct: Number(form.fx_max_deviation_pct), retention_years: Number(form.retention_years), auto_send_pos: !!form.auto_send_pos, cancel_approval: !!form.cancel_approval });
      for (const [k, v] of Object.entries(secrets)) if (v !== '' && v !== null) body[k] = v;
    }
    void saveWithCode(body);
  };

  return (
    <div className="max-w-5xl space-y-4 p-6">
      <PageHeader title="E-invoicing (MoR)" description="Registers every invoice, credit note and receipt with the Ethiopian Ministry of Revenues. For the company selected at the top." />

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className={locked ? 'text-emerald-700' : 'text-warning-foreground'}>{locked ? <><Lock className="mr-1 h-3 w-3" /> Onboarding locked</> : 'Onboarding open'}</Badge>
        <Badge variant="outline" className={s.enabled ? 'text-emerald-700' : 'text-muted-foreground'}>{s.enabled ? <><BadgeCheck className="mr-1 h-3 w-3" /> E-invoicing on</> : 'E-invoicing off'}</Badge>
        <Badge variant="outline">{s.environment === 'production' ? 'Production' : 'Sandbox'}</Badge>
        {s.certificate_expired && <Badge variant="outline" className="text-destructive"><AlertTriangle className="mr-1 h-3 w-3" /> Certificate expired: sending to MoR is stopped</Badge>}
        {s.certificate_expiring && !s.certificate_expired && <Badge variant="outline" className="text-destructive"><AlertTriangle className="mr-1 h-3 w-3" /> Certificate expires in {s.certificate_days_left} days</Badge>}
        {s.last_test_at && <Badge variant="outline" className={s.last_test_ok ? 'text-emerald-700' : 'text-destructive'} title={s.last_test_message ?? ''}>Last test: {s.last_test_ok ? 'signed in' : 'failed'}</Badge>}
        {canManage && locked && (
          <div className="ml-auto flex items-center gap-2">
            <Label htmlFor="eims-enabled">E-invoicing</Label>
            <Switch id="eims-enabled" checked={s.enabled} disabled={save.isPending}
              onCheckedChange={(v) => save.mutateAsync({ enabled: v }).then(() => toast.success(v ? 'E-invoicing is on: posted documents are ready to send to MoR' : 'E-invoicing is off')).catch((e) => toast.error(errorMessage(e)))} />
          </div>
        )}
      </div>

      <Tabs value={params.get('tab') ?? (locked ? 'queue' : 'seller')} onValueChange={(v) => setParams((p) => { p.set('tab', v); return p; }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="seller">Seller identity</TabsTrigger>
          <TabsTrigger value="connection">Connection</TabsTrigger>
          <TabsTrigger value="certificates">Certificates{s.certificate_expired ? ' (expired)' : s.certificate_expiring ? ' (expiring)' : ''}</TabsTrigger>
          <TabsTrigger value="queue">Queue{queue.data ? ` (${queue.data.counts.queued + queue.data.counts.failed})` : ''}</TabsTrigger>
          <TabsTrigger value="branches">Branches</TabsTrigger>
          <TabsTrigger value="systems">Source systems</TabsTrigger>
          <TabsTrigger value="codes">MoR codes</TabsTrigger>
          {(hasPermission('cancel_einvoices') || hasPermission('approve_einvoice_cancellations')) && <TabsTrigger value="cancellations">Cancellations</TabsTrigger>}
          {hasPermission('view_einvoicing_audit') && <TabsTrigger value="log">Exchange log</TabsTrigger>}
          {(hasPermission('export_einvoice_audit') || hasPermission('export_taxpayer_data')) && <TabsTrigger value="exports">Exports</TabsTrigger>}
        </TabsList>

        <TabsContent value="seller" className="space-y-4 pt-3">
          <div className="rounded-lg border p-4">
            <p className="mb-3 text-sm text-muted-foreground">
              Entered once, during onboarding, exactly as registered with MoR; it is printed on every invoice and sent with every document. After locking it can only change by re-opening onboarding (logged with the reason).
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              {SELLER.map(([k, label, am]) => (
                <div key={k} className="space-y-1">
                  <Label htmlFor={`eims-${k}`}>{label}{am && <span className="ml-1 text-xs text-muted-foreground">{am}</span>}</Label>
                  <Input id={`eims-${k}`} type={k === 'seller_vat_registered_on' ? 'date' : 'text'} value={String(form[k] ?? '')} disabled={!canManage || locked}
                    onChange={(e) => set(k, e.target.value)} />
                </div>
              ))}
              <div className="space-y-1">
                <Label>Tax account</Label>
                <Select value={String(form.tax_account ?? 'VAT')} onValueChange={(v) => set('tax_account', v)} disabled={!canManage || locked}>
                  <SelectTrigger aria-label="Tax account"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="VAT">VAT registered</SelectItem><SelectItem value="TOT">Turnover tax (TOT)</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Source system type</Label>
                <Select value={String(form.system_type ?? 'ERP')} onValueChange={(v) => set('system_type', v)} disabled={!canManage || locked}>
                  <SelectTrigger aria-label="Source system type"><SelectValue /></SelectTrigger>
                  <SelectContent>{['ERP', 'POS', 'SPOS', 'CRM'].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-3 rounded-md border p-3 md:col-span-2">
                <div>
                  <Label htmlFor="eims-gov">The seller is a government body</Label>
                  <p className="text-xs text-muted-foreground">Its documents are G2C, G2B or G2G (sales to businesses and consumers are zero-rated) instead of B2C, B2B or B2G.</p>
                </div>
                <Switch id="eims-gov" checked={!!form.seller_is_government} disabled={!canManage || locked} onCheckedChange={(v) => set('seller_is_government', v)} />
              </div>
            </div>
            {canManage && (
              <div className="mt-4 flex flex-wrap gap-2">
                {!locked && <Button onClick={() => submit('seller')} disabled={save.isPending}><Save className="mr-1 h-4 w-4" /> Save</Button>}
                {!locked && (
                  <Button variant="outline" disabled={act.isPending || s.missing_to_lock.length > 0} title={s.missing_to_lock.length ? `Missing: ${s.missing_to_lock.join(', ')}` : 'Lock the seller identity'}
                    onClick={() => act.mutateAsync({ action: 'lock' }).then(() => toast.success('Onboarding locked; you can switch e-invoicing on')).catch((e) => toast.error(errorMessage(e)))}>
                    <Lock className="mr-1 h-4 w-4" /> Lock onboarding
                  </Button>
                )}
                {locked && <Button variant="outline" onClick={() => setReopenOpen(true)}><LockOpen className="mr-1 h-4 w-4" /> Re-open onboarding</Button>}
              </div>
            )}
            {!locked && s.missing_to_lock.length > 0 && <p className="mt-2 text-xs text-warning-foreground">Before locking: {s.missing_to_lock.join(', ')}</p>}
          </div>
        </TabsContent>

        <TabsContent value="connection" className="space-y-4 pt-3">
          <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label>Environment</Label>
              <Select value={String(form.environment ?? 'sandbox')} onValueChange={(v) => set('environment', v)} disabled={!canManage}>
                <SelectTrigger aria-label="Environment"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="sandbox">Sandbox (testing)</SelectItem><SelectItem value="production">Production</SelectItem></SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Now sending to {s.active_url ?? '—'}</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="eims-timeout">Wait for MoR (seconds)</Label>
              <Input id="eims-timeout" type="number" min={3} max={120} value={String(form.api_timeout_seconds ?? 15)} disabled={!canManage} onChange={(e) => set('api_timeout_seconds', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="eims-fx">Exchange rate may differ by at most (%)</Label>
              <Input id="eims-fx" type="number" min={0.1} max={20} step={0.1} value={String(form.fx_max_deviation_pct ?? 2)} disabled={!canManage} onChange={(e) => set('fx_max_deviation_pct', e.target.value)} />
              <p className="text-xs text-muted-foreground">A foreign-currency document whose rate is further than this from the rate recorded for its date (Accounting -&gt; Currencies) is held back, since MoR would refuse it (7030).</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="eims-retention">Keep registered documents (years)</Label>
              <Input id="eims-retention" type="number" min={5} max={30} value={String(form.retention_years ?? 10)} disabled={!canManage} onChange={(e) => set('retention_years', e.target.value)} />
              <p className="text-xs text-muted-foreground">At least 5. Registered documents and the MoR exchange log are never deleted; this is the period stated in auditor exports.</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="eims-base">Production address</Label>
              <Input id="eims-base" value={String(form.base_url ?? '')} disabled={!canManage} onChange={(e) => set('base_url', e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="eims-sandbox">Sandbox address</Label>
              <Input id="eims-sandbox" value={String(form.sandbox_url ?? '')} disabled={!canManage} placeholder="Given by MoR for testing" onChange={(e) => set('sandbox_url', e.target.value)} />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border p-3 md:col-span-2">
              <div>
                <Label htmlFor="eims-auto-send-pos">Send Point of Sale receipts and invoices to MoR automatically</Label>
                <p className="text-xs text-muted-foreground">When off, POS orders wait like regular invoices until a user clicks Send to MoR. Turn on only for live Point of Sale checkouts.</p>
              </div>
              <Switch id="eims-auto-send-pos" checked={!!form.auto_send_pos} disabled={!canManage} onCheckedChange={(v) => set('auto_send_pos', v)} />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-md border p-3 md:col-span-2">
              <div>
                <Label htmlFor="eims-cancel-approval">Cancellations at MoR need approval</Label>
                <p className="text-xs text-muted-foreground">A second person (with "Approve cancellations at MoR") approves every cancellation in the Cancellations tab before it goes to MoR.</p>
              </div>
              <Switch id="eims-cancel-approval" checked={!!form.cancel_approval} disabled={!canManage} onCheckedChange={(v) => set('cancel_approval', v)} />
            </div>
            <div className="md:col-span-2">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4" /> MoR credentials</h3>
              <p className="mb-2 text-xs text-muted-foreground">Stored encrypted and never shown again. Leave a field empty to keep the saved value.</p>
              <div className="grid gap-3 md:grid-cols-3">
                {([['client_id', 'Client id', s.has_client_id], ['client_secret', 'Client secret', s.has_client_secret], ['api_key', 'API key', s.has_api_key]] as const).map(([k, label, has]) => (
                  <div key={k} className="space-y-1">
                    <Label htmlFor={`eims-${k}`}>{label} {has && <Badge variant="outline" className="ml-1 text-emerald-700">set</Badge>}</Label>
                    <Input id={`eims-${k}`} type="password" autoComplete="new-password" value={String(secrets[k] ?? '')} disabled={!canManage}
                      placeholder={has ? '•••••••• (saved)' : ''} onChange={(e) => setSecrets((x) => ({ ...x, [k]: e.target.value }))} />
                  </div>
                ))}
              </div>
            </div>
            <div className="md:col-span-2">
              <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4" /> INSA certificate and private key</h3>
              <p className="mb-2 text-xs text-muted-foreground">
                Needed for production (https): the sign-in is signed with this key. The key is checked to belong to the certificate and stored encrypted.
                Easier: generate the key and request in the Certificates tab. A certificate entered here is checked the same way and the one before is kept as a backup.
                {s.has_certificate && s.certificate_expires_at && ` Current certificate: ${s.certificate_subject ?? ''}, valid until ${new Date(s.certificate_expires_at).toLocaleDateString()}.`}
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="eims-cert">Certificate (PEM) {s.has_certificate && <Badge variant="outline" className="ml-1 text-emerald-700">set</Badge>}</Label>
                  <Textarea id="eims-cert" rows={5} className="font-mono text-xs" disabled={!canManage} placeholder="-----BEGIN CERTIFICATE-----" value={String(secrets.certificate_pem ?? '')}
                    onChange={(e) => setSecrets((x) => ({ ...x, certificate_pem: e.target.value }))} />
                  <PemFileInput kind="certificate" disabled={!canManage} onText={(t) => setSecrets((x) => ({ ...x, certificate_pem: t }))} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="eims-key">Private key (PEM) {s.has_private_key && <Badge variant="outline" className="ml-1 text-emerald-700">set</Badge>}</Label>
                  <Textarea id="eims-key" rows={5} className="font-mono text-xs" disabled={!canManage} placeholder="-----BEGIN PRIVATE KEY-----" value={String(secrets.private_key_pem ?? '')}
                    onChange={(e) => setSecrets((x) => ({ ...x, private_key_pem: e.target.value }))} />
                  <PemFileInput kind="private-key" disabled={!canManage} onText={(t) => setSecrets((x) => ({ ...x, private_key_pem: t }))} />
                  <Input type="password" autoComplete="new-password" placeholder="Key passphrase (if any)" aria-label="Key passphrase" disabled={!canManage} value={String(secrets.key_passphrase ?? '')}
                    onChange={(e) => setSecrets((x) => ({ ...x, key_passphrase: e.target.value }))} />
                </div>
              </div>
            </div>
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => submit('connection')} disabled={save.isPending}><Save className="mr-1 h-4 w-4" /> Save</Button>
              <Button variant="outline" disabled={act.isPending}
                onClick={() => act.mutateAsync({ action: 'test' }).then((r) => (r.ok ? toast.success(r.message ?? 'Signed in') : toast.error(r.message ?? 'Sign-in failed'))).catch((e) => toast.error(errorMessage(e)))}>
                {act.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <PlugZap className="mr-1 h-4 w-4" />} Test connection
              </Button>
            </div>
          )}
        </TabsContent>

        <TabsContent value="certificates" className="pt-3">
          <EimsCertificatesPanel canManage={canManage} />
        </TabsContent>

        <TabsContent value="queue" className="space-y-3 pt-3">
          {queue.data && (
            <>
              <div className="grid gap-3 sm:grid-cols-4">
                <Stat label="Registered" value={queue.data.counts.registered} />
                <Stat label="In WORM queue (MoR did not answer)" value={queue.data.counts.queued} tone={queue.data.counts.queued ? 'text-warning-foreground' : ''} />
                <Stat label="Refused" value={queue.data.counts.failed} tone={queue.data.counts.failed ? 'text-destructive' : ''} />
                <Stat label="Last invoice counter" value={queue.data.chain?.invoice_counter ?? 0} hint={queue.data.chain?.last_irn ? `Last IRN ${queue.data.chain.last_irn.slice(0, 18)}…` : undefined} />
              </div>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader className="erp-table-header"><TableRow><TableHead>Document</TableHead><TableHead>Customer</TableHead><TableHead className="text-right">Total</TableHead><TableHead>Status</TableHead><TableHead>MoR's answer / next try</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {queue.data.waiting.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">Nothing is waiting: every posted document is registered.</TableCell></TableRow>}
                    {queue.data.waiting.map((w) => (
                      <TableRow key={w.id} className="erp-table-row">
                        <TableCell><Link className="font-medium text-primary hover:underline" to={`/invoicing/invoices/${w.id}`}>{invoiceTitle(w)}</Link></TableCell>
                        <TableCell>{w.customer_name}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(w.amount_total)}</TableCell>
                        <TableCell><Badge variant="outline" className={(w.eims_status === 'failed' || w.eims_status === 'refused') ? 'text-destructive' : 'text-warning-foreground'}>{EIMS_LABELS[w.eims_status]}</Badge></TableCell>
                        <TableCell className="text-xs">
                          {w.eims_error_message}
                          {w.next_attempt_at && w.outbox_status === 'pending' && <span className="block text-muted-foreground">Try {(w.attempts ?? 0) + 1} at {new Date(w.next_attempt_at).toLocaleTimeString()}</span>}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Button variant="ghost" size="sm" onClick={() => { void queue.refetch(); }}><RefreshCw className="mr-1 h-4 w-4" /> Refresh</Button>
            </>
          )}
        </TabsContent>

        <TabsContent value="branches" className="pt-3">

          <EimsBranchesPanel />

        </TabsContent>


        <TabsContent value="systems" className="pt-3">
          <EimsSystemsPanel />
        </TabsContent>

        <TabsContent value="codes" className="pt-3">
          <EimsCodesPanel />
        </TabsContent>

        <TabsContent value="cancellations" className="pt-3">
          <EimsCancelRequestsPanel />
        </TabsContent>
        <TabsContent value="exports" className="pt-3">
          <EimsExportsPanel retentionYears={Number(s.retention_years ?? 10)} />
        </TabsContent>
        <TabsContent value="log" className="space-y-2 pt-3">
          <p className="text-xs text-muted-foreground">The latest exchanges. <Link className="text-primary hover:underline" to="/accounting/e-invoicing-log">Open the e-invoicing log</Link> to search them and see the exact payloads sent and received.</p>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header"><TableRow><TableHead>When</TableHead><TableHead>What</TableHead><TableHead>Result</TableHead><TableHead>Message</TableHead><TableHead className="text-right">Time</TableHead></TableRow></TableHeader>
              <TableBody>
                {(audit.data ?? []).length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No exchange with MoR yet.</TableCell></TableRow>}
                {(audit.data ?? []).map((a) => (
                  <TableRow key={a.id} className="erp-table-row">
                    <TableCell className="whitespace-nowrap text-xs">{new Date(a.created_at).toLocaleString()}</TableCell>
                    <TableCell className="text-xs">{a.action}{a.endpoint ? <span className="block text-muted-foreground">{a.endpoint}</span> : null}</TableCell>
                    <TableCell><Badge variant="outline" className={a.success ? 'text-success-foreground' : 'text-destructive'}>{a.success ? 'OK' : a.mor_code ?? (a.http_status ? `HTTP ${a.http_status}` : 'Failed')}</Badge></TableCell>
                    <TableCell className="text-xs">{a.message}</TableCell>
                    <TableCell className="text-right text-xs tabular-nums">{a.duration_ms !== null ? `${a.duration_ms} ms` : ''}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      <CredentialCodeDialog open={!!pending} message={pending?.message} busy={save.isPending}
        onClose={() => setPending(null)}
        onConfirm={(code) => pending && void saveWithCode({ ...pending.body, verification_code: code })} />
      <Dialog open={reopenOpen} onOpenChange={setReopenOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Re-open onboarding?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">E-invoicing is switched off until onboarding is locked again; new invoices are not sent to MoR meanwhile. The reason is kept in the exchange log.</p>
          <Label htmlFor="eims-reason">Reason</Label>
          <Input id="eims-reason" value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} placeholder="New VAT registration number" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setReopenOpen(false)}>Keep it locked</Button>
            <Button variant="destructive" disabled={!reason.trim() || act.isPending}
              onClick={() => act.mutateAsync({ action: 'reopen', body: { reason: reason.trim() } }).then(() => { toast.success('Onboarding re-opened'); setReopenOpen(false); setReason(''); }).catch((e) => toast.error(errorMessage(e)))}>
              Re-open
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, tone, hint }: { label: string; value: number; tone?: string; hint?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-semibold tabular-nums ${tone ?? ''}`}>{value}</p>
      {hint && <p className="truncate text-xs text-muted-foreground" title={hint}>{hint}</p>}
    </div>
  );
}
