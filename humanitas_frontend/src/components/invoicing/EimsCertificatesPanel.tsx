import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, FileDown, FileKey, History, KeyRound, Loader2, Mail, RotateCcw, ShieldCheck, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { errorMessage } from '@/lib/errors';
import {
  CERTIFICATE_STATUS_LABELS, INSA_REQUEST_LABELS, downloadCsr, downloadRequestForm, useActivateCertificate, useEimsCertificates,
  useGenerateCertificateRequest, useInstallCertificate, useSendToInsa,
  type EimsCertificate, type GenerateRequestBody, type InsaSendResult,
} from '@/hooks/useEimsCertificates';

const day = (v: string | null) => (v ? new Date(v).toLocaleDateString() : '—');

const STATUS_TONE: Record<EimsCertificate['status'], string> = {
  active: 'text-success-foreground', pending: 'text-warning-foreground', backup: 'text-primary', retired: 'text-muted-foreground',
};

/** Days left as words, coloured by how soon. */
export function ExpiryBadge({ days }: { days: number | null }) {
  if (days === null) return null;
  if (days < 0) return <Badge variant="outline" className="text-destructive"><AlertTriangle className="mr-1 h-3 w-3" /> Expired {-days} day{days === -1 ? '' : 's'} ago</Badge>;
  return <Badge variant="outline" className={days <= 30 ? 'text-warning-foreground' : 'text-success-foreground'}>{days} day{days === 1 ? '' : 's'} left</Badge>;
}

/**
 * E-invoicing settings -> Certificates (MoR certificate guideline, INSA ICA rules): generate the key
 * and request, check it, send it to INSA (or get the files), install what INSA sends, keep the one
 * before as a backup and switch back to it, and see when the one in use expires.
 */
export function EimsCertificatesPanel({ canManage }: { canManage: boolean }) {
  const overview = useEimsCertificates();
  const generate = useGenerateCertificateRequest();
  const send = useSendToInsa();
  const install = useInstallCertificate();
  const activate = useActivateCertificate();
  const [wizard, setWizard] = useState(false);
  const [form, setForm] = useState<GenerateRequestBody>({ request_type: 'new', contact_name: '', contact_email: '', contact_phone: '' });
  const [prepared, setPrepared] = useState<InsaSendResult | null>(null);
  const [installFor, setInstallFor] = useState<EimsCertificate | null>(null);
  const [pem, setPem] = useState('');
  const [switchTo, setSwitchTo] = useState<EimsCertificate | null>(null);

  const d = overview.data;
  useEffect(() => {
    if (!d) return;
    const r = d.request_details;
    setForm((f) => ({
      ...f, request_type: d.certificates.some((c) => c.status === 'active') ? 'renewal' : 'new',
      organization: r.organization ?? '', department: r.department ?? r.organization ?? '', contact_name: r.contact_name ?? '', contact_email: r.contact_email ?? '',
      contact_phone: r.contact_phone ?? '', contact_address: r.contact_address ?? '', software_supplier: r.software_supplier ?? '', insa_email: r.insa_email,
    }));
  }, [d]);

  if (overview.isError) return <p className="text-sm text-destructive">{errorMessage(overview.error)}</p>;
  if (!d) return <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;

  const active = d.certificates.find((c) => c.status === 'active') ?? null;
  const pending = d.certificates.find((c) => c.status === 'pending') ?? null;
  const history = d.certificates.filter((c) => c.status === 'backup' || c.status === 'retired');
  const set = (k: keyof GenerateRequestBody, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const senderOk = d.sender.configured && form.contact_email.trim().toLowerCase() === d.sender.address.toLowerCase();
  const fail = (e: unknown) => toast.error(errorMessage(e));

  const doSend = (c: EimsCertificate, type?: 'revocation') =>
    send.mutateAsync({ id: c.id, request_type: type }).then((r) => {
      if (r.sent) toast.success(`Sent to ${r.to} from ${r.from}`);
      else setPrepared(r);
    }).catch(fail);

  return (
    <div className="space-y-4">
      {/* The certificate in use */}
      <div className="rounded-lg border p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4" /> Certificate in use</h3>
            {active ? (
              <>
                <p className="text-sm">{active.certificate_subject}</p>
                <p className="text-xs text-muted-foreground">Issued by {active.certificate_issuer ?? '—'} · serial {active.certificate_serial ?? '—'}</p>
                <p className="text-xs text-muted-foreground">Valid {day(active.valid_from)} to {day(active.expires_at)} · RSA {active.key_bits ?? '—'} bits · SHA-256 fingerprint {active.fingerprint_sha256?.slice(0, 23) ?? '—'}…</p>
              </>
            ) : <p className="text-sm text-muted-foreground">No certificate yet. Generate a request, send it to INSA, then install the certificate INSA sends back.</p>}
          </div>
          {active && <ExpiryBadge days={active.days_left} />}
        </div>
        {active?.expired && (
          <p className="mt-3 rounded-md bg-destructive/10 p-2 text-sm text-destructive">
            <AlertTriangle className="mr-1 inline h-4 w-4" /> It expired on {day(active.expires_at)}: nothing can be sent to MoR until the renewed certificate is installed. Documents wait and are sent after.
          </p>
        )}
        {active && !active.expired && active.days_left !== null && active.days_left <= 30 && (
          <p className="mt-3 rounded-md bg-warning/10 p-2 text-sm text-warning-foreground">
            It expires in {active.days_left} days: generate a renewal request now. The current one keeps working until then and stays as a backup.
          </p>
        )}
        {canManage && (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => setWizard(true)}><KeyRound className="mr-1 h-4 w-4" /> {active ? 'Request a renewal' : 'Generate key and request'}</Button>
            {active && (
              <Button variant="outline" onClick={() => downloadRequestForm(active.id, 'revocation').catch(fail)}><FileDown className="mr-1 h-4 w-4" /> Revocation form (PDF)</Button>
            )}
            {active && (
              <Button variant="outline" disabled={send.isPending} onClick={() => doSend(active, 'revocation')}><Mail className="mr-1 h-4 w-4" /> Ask INSA to revoke</Button>
            )}
          </div>
        )}
      </div>

      {/* The request waiting for INSA */}
      {pending && (
        <div className="rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><FileKey className="h-4 w-4" /> {INSA_REQUEST_LABELS[pending.request_type]} · waiting for INSA</h3>
            <span className="text-xs text-muted-foreground">Generated {new Date(pending.created_at).toLocaleString()}</span>
          </div>
          <p className="mt-1 text-sm">CN={pending.subject_tin}, serialNumber={pending.subject_system}, O={pending.subject_org}, OU={pending.subject_unit}, C=ET · {pending.contact_email}</p>
          <PendingChecks certificate={pending} />
          {canManage && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => downloadCsr(pending.id).catch(fail)}><FileDown className="mr-1 h-4 w-4" /> CSR file</Button>
              <Button variant="outline" onClick={() => downloadRequestForm(pending.id).catch(fail)}><FileDown className="mr-1 h-4 w-4" /> Request form (PDF)</Button>
              <Button variant="outline" disabled={send.isPending} onClick={() => doSend(pending)}>
                {send.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Mail className="mr-1 h-4 w-4" />} Send to INSA
              </Button>
              <Button onClick={() => { setInstallFor(pending); setPem(''); }}><Upload className="mr-1 h-4 w-4" /> Install INSA's certificate</Button>
            </div>
          )}
          {!d.sender.matches_contact && (
            <p className="mt-2 text-xs text-warning-foreground">
              Mail goes out from {d.sender.address || '(not set up)'}, but INSA only answers mail from {pending.contact_email}. Send to INSA gives you the files and the text to send yourself.
            </p>
          )}
        </div>
      )}

      {/* History: backups can be used again */}
      <div className="rounded-lg border">
        <h3 className="flex items-center gap-2 p-3 text-sm font-semibold"><History className="h-4 w-4" /> Earlier certificates and requests</h3>
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow><TableHead>Status</TableHead><TableHead>Certificate</TableHead><TableHead>Valid until</TableHead><TableHead>Note</TableHead><TableHead className="w-12" /></TableRow>
          </TableHeader>
          <TableBody>
            {history.length === 0 && <TableRow><TableCell colSpan={5} className="py-6 text-center text-muted-foreground">Installing a new certificate keeps the previous one here as a backup.</TableCell></TableRow>}
            {history.map((c) => (
              <TableRow key={c.id} className="erp-table-row">
                <TableCell><Badge variant="outline" className={STATUS_TONE[c.status]}>{CERTIFICATE_STATUS_LABELS[c.status]}</Badge></TableCell>
                <TableCell className="text-xs">{c.certificate_serial ? `Serial ${c.certificate_serial}` : `${INSA_REQUEST_LABELS[c.request_type]} (no certificate installed)`}</TableCell>
                <TableCell className="text-xs">{day(c.expires_at)} {c.expires_at && <ExpiryBadge days={c.days_left} />}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{c.note}</TableCell>
                <TableCell>
                  {canManage && c.certificate_serial && !c.expired && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button size="icon" variant="ghost" aria-label="Use this certificate again" onClick={() => setSwitchTo(c)}><RotateCcw className="h-4 w-4" /></Button>
                      </TooltipTrigger>
                      <TooltipContent>Use this certificate again</TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {d.requests.length > 0 && (
        <div className="rounded-lg border">
          <h3 className="flex items-center gap-2 p-3 text-sm font-semibold"><Mail className="h-4 w-4" /> Requests to INSA</h3>
          <Table>
            <TableHeader className="erp-table-header"><TableRow><TableHead>When</TableHead><TableHead>Type</TableHead><TableHead>Result</TableHead><TableHead>To / from</TableHead></TableRow></TableHeader>
            <TableBody>
              {d.requests.map((r) => (
                <TableRow key={r.id} className="erp-table-row">
                  <TableCell className="whitespace-nowrap text-xs">{new Date(r.created_at).toLocaleString()}</TableCell>
                  <TableCell className="text-xs">{INSA_REQUEST_LABELS[r.request_type]}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={r.status === 'sent' ? 'text-success-foreground' : r.status === 'prepared' ? 'text-warning-foreground' : 'text-destructive'}>
                      {r.status === 'sent' ? 'Sent' : r.status === 'prepared' ? 'Files given to send by hand' : 'Failed'}
                    </Badge>
                    {r.error && <span className="block text-xs text-muted-foreground">{r.error}</span>}
                  </TableCell>
                  <TableCell className="text-xs">{r.sent_to}{r.sent_from ? <span className="block text-muted-foreground">from {r.sent_from}</span> : null}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Generate */}
      <Dialog open={wizard} onOpenChange={setWizard}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{form.request_type === 'renewal' ? 'Certificate renewal request' : 'New certificate request'}</DialogTitle>
            <DialogDescription>
              Makes an RSA 2048 key (stored encrypted, never shown or sent) and the request INSA signs: CN = TIN {d.request_details.tin ?? '—'},
              serialNumber = system {d.request_details.system_number ?? '—'}, C = ET. A request not yet installed is replaced.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Request type</Label>
              <Select value={form.request_type} onValueChange={(v) => set('request_type', v)}>
                <SelectTrigger aria-label="Request type"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="new">New Certificate</SelectItem><SelectItem value="renewal">Certificate Renewal</SelectItem></SelectContent>
              </Select>
            </div>
            <Field id="csr-org" label="Organization (O)" value={form.organization ?? ''} onChange={(v) => set('organization', v)} />
            <Field id="csr-ou" label="Department (OU)" value={form.department ?? ''} onChange={(v) => set('department', v)} />
            <Field id="csr-name" label="Contact person" value={form.contact_name} onChange={(v) => set('contact_name', v)} />
            <Field id="csr-email" label="Contact email (INSA answers only this address)" type="email" value={form.contact_email} onChange={(v) => set('contact_email', v)} />
            <Field id="csr-phone" label="Telephone" value={form.contact_phone} onChange={(v) => set('contact_phone', v)} />
            <Field id="csr-address" label="Address" value={form.contact_address ?? ''} onChange={(v) => set('contact_address', v)} />
            <Field id="csr-supplier" label="Software supplier" value={form.software_supplier ?? ''} onChange={(v) => set('software_supplier', v)} />
            <Field id="csr-insa" label="INSA address" type="email" value={form.insa_email ?? ''} onChange={(v) => set('insa_email', v)} />
          </div>
          <p className={`text-xs ${senderOk ? 'text-success-foreground' : 'text-warning-foreground'}`}>
            {senderOk
              ? `Mail goes out from ${d.sender.address}: the request can be sent to INSA from here.`
              : `Mail goes out from ${d.sender.address || '(not set up)'}, not from the contact email: you will get the CSR, the PDF form and the email text to send yourself.`}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWizard(false)}>Cancel</Button>
            <Button disabled={generate.isPending || !form.contact_email.trim() || !form.contact_name.trim() || !form.contact_phone.trim()}
              onClick={() => generate.mutateAsync(form).then(() => { toast.success('Key and request generated; every check passed'); setWizard(false); }).catch(fail)}>
              {generate.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <KeyRound className="mr-1 h-4 w-4" />} Generate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Not sent: the files and text to send by hand */}
      <Dialog open={!!prepared} onOpenChange={(o) => !o && setPrepared(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Send this to INSA yourself</DialogTitle>
            <DialogDescription>{prepared?.reason}</DialogDescription>
          </DialogHeader>
          {prepared && (
            <div className="space-y-2 text-sm">
              <p>From <b>{pending?.contact_email ?? active?.contact_email}</b> to <b>{prepared.to}</b>. Attach both files separately (not zipped); send once.</p>
              <div className="flex flex-wrap gap-2">
                {pending && prepared.attachments.some((a) => a.endsWith('.csr')) && (
                  <Button size="sm" variant="outline" onClick={() => downloadCsr(pending.id).catch(fail)}><FileDown className="mr-1 h-4 w-4" /> {prepared.attachments.find((a) => a.endsWith('.csr'))}</Button>
                )}
                <Button size="sm" variant="outline" onClick={() => downloadRequestForm(prepared.request.certificate_id, prepared.request.request_type).catch(fail)}>
                  <FileDown className="mr-1 h-4 w-4" /> {prepared.attachments.find((a) => a.endsWith('.pdf'))}
                </Button>
              </div>
              <Label htmlFor="insa-subject">Subject</Label>
              <Input id="insa-subject" readOnly value={prepared.subject} />
              <Label htmlFor="insa-text">Message</Label>
              <Textarea id="insa-text" readOnly rows={10} className="font-mono text-xs" value={prepared.text} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => prepared && navigator.clipboard?.writeText(`${prepared.subject}\n\n${prepared.text}`).then(() => toast.success('Copied'))}>
              <Copy className="mr-1 h-4 w-4" /> Copy subject and message
            </Button>
            <Button onClick={() => setPrepared(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Install */}
      <Dialog open={!!installFor} onOpenChange={(o) => !o && setInstallFor(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Install the certificate INSA sent</DialogTitle>
            <DialogDescription>
              Choose the .pem/.crt file or paste it. Every certificate in it is read: the company's must be issued by INSA, belong to this request's key,
              carry TIN {installFor?.subject_tin} and system {installFor?.subject_system}, and be valid. The current certificate is kept as a backup.
            </DialogDescription>
          </DialogHeader>
          <Input type="file" accept=".pem,.crt,.cer,.txt" aria-label="Certificate file"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(setPem); }} />
          <Textarea rows={8} className="font-mono text-xs" placeholder="-----BEGIN CERTIFICATE-----" aria-label="Certificate (PEM)" value={pem} onChange={(e) => setPem(e.target.value)} />
          {/PRIVATE KEY/.test(pem) && <p className="text-xs text-destructive">This file contains a private key: never share it. Only the certificate is needed.</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setInstallFor(null)}>Cancel</Button>
            <Button disabled={!pem.includes('BEGIN CERTIFICATE') || /PRIVATE KEY/.test(pem) || install.isPending}
              onClick={() => installFor && install.mutateAsync({ id: installFor.id, certificate_pem: pem }).then((r) => {
                toast.success(`Installed and in use until ${day(r.expires_at)}`); setInstallFor(null);
              }).catch(fail)}>
              {install.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />} Check and install
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Switch back */}
      <Dialog open={!!switchTo} onOpenChange={(o) => !o && setSwitchTo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Use certificate {switchTo?.certificate_serial} again?</DialogTitle>
            <DialogDescription>It is checked again first. The certificate in use now becomes the backup. Valid until {day(switchTo?.expires_at ?? null)}.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSwitchTo(null)}>Cancel</Button>
            <Button disabled={activate.isPending} onClick={() => switchTo && activate.mutateAsync(switchTo.id).then(() => { toast.success('Switched'); setSwitchTo(null); }).catch(fail)}>
              <RotateCcw className="mr-1 h-4 w-4" /> Use it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PendingChecks({ certificate }: { certificate: EimsCertificate }) {
  const checks = certificate.checks;
  const items = [
    'RSA 2048-bit key, stored encrypted (never in any file that leaves)',
    'The request is signed by its key (SHA-256)',
    `CN = ${certificate.subject_tin} (TIN), serialNumber = ${certificate.subject_system} (system number), C = ET`,
    `Contact email ${certificate.contact_email} is in the request`,
  ];
  return (
    <ul className="mt-2 space-y-1 text-xs">
      {checks && checks.length > 0
        ? checks.map((c) => <li key={c} className="flex items-center gap-1 text-destructive"><AlertTriangle className="h-3 w-3" /> {c}</li>)
        : items.map((c) => <li key={c} className="flex items-center gap-1 text-success-foreground"><CheckCircle2 className="h-3 w-3" /> {c}</li>)}
    </ul>
  );
}

function Field({ id, label, value, onChange, type = 'text' }: { id: string; label: string; value: string; onChange: (v: string) => void; type?: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
