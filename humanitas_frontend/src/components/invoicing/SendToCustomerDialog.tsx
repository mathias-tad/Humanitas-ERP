import { useEffect, useState } from 'react';
import { Ban, CheckCircle2, Copy, ExternalLink, Link2, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { errorMessage } from '@/lib/errors';
import { useRevokeLink, useSendToCustomer, useShareLink, useSharing, type DocKind } from '@/hooks/useCustomerMessages';

const STATUS_TONE: Record<string, string> = { sent: 'text-success-foreground', failed: 'text-destructive', skipped: 'text-muted-foreground' };

/**
 * Send to customer: email and/or SMS with the document's public link (both when the customer has
 * both), the link itself to copy, the links made so far (withdraw one) and what was sent.
 */
export function SendToCustomerDialog({ kind, id, label, open, onOpenChange, canSend }: {
  kind: DocKind; id: string; label: string; open: boolean; onOpenChange: (o: boolean) => void; canSend: boolean;
}) {
  const sharing = useSharing(kind, open ? id : null);
  const link = useShareLink(kind);
  const send = useSendToCustomer(kind);
  const revoke = useRevokeLink(kind);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [byEmail, setByEmail] = useState(true);
  const [bySms, setBySms] = useState(true);
  const d = sharing.data;

  useEffect(() => {
    if (!d) return;
    setEmail(d.recipients.email ?? '');
    setPhone(d.recipients.phone ?? '');
    setByEmail(!!d.recipients.email);
    setBySms(!!d.recipients.phone);
  }, [d]);

  const active = d?.links.find((l) => l.url);
  const copy = (url: string) => navigator.clipboard?.writeText(url).then(() => toast.success('Link copied'));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Send {label} to the customer</DialogTitle>
          <DialogDescription>The customer gets a link to view and print it without signing in.</DialogDescription>
        </DialogHeader>
        {sharing.isLoading && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />}
        {sharing.isError && <p className="text-sm text-destructive">{errorMessage(sharing.error)}</p>}
        {d && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={byEmail} onCheckedChange={(v) => setByEmail(!!v)} aria-label="By email" /> By email</label>
              <Input aria-label="Email address" type="email" disabled={!byEmail} placeholder="customer@example.et" value={email} onChange={(e) => setEmail(e.target.value)} />
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={bySms} onCheckedChange={(v) => setBySms(!!v)} aria-label="By SMS" /> By SMS</label>
              <Input aria-label="Mobile number" disabled={!bySms} placeholder="0911 234 567" value={phone} onChange={(e) => setPhone(e.target.value)} />
              {!d.recipients.email && !d.recipients.phone && <p className="text-xs text-muted-foreground">The customer has no email or mobile number: type one, or copy the link.</p>}
            </div>

            <div className="rounded-md border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1 text-sm font-medium"><Link2 className="h-4 w-4" /> Link</span>
                {canSend && !active && (
                  <Button size="sm" variant="outline" disabled={link.isPending} onClick={() => link.mutateAsync(id).then((l) => l.url && copy(l.url)).catch((e) => toast.error(errorMessage(e)))}>
                    {link.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Link2 className="mr-1 h-4 w-4" />} Make link
                  </Button>
                )}
              </div>
              {active?.url && (
                <div className="mt-2 flex items-center gap-1">
                  <Input readOnly aria-label="Link" className="font-mono text-xs" value={active.url} />
                  <Tooltip>
                    <TooltipTrigger asChild><Button size="icon" variant="ghost" aria-label="Copy link" onClick={() => copy(active.url!)}><Copy className="h-4 w-4" /></Button></TooltipTrigger>
                    <TooltipContent>Copy link</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild><Button size="icon" variant="ghost" aria-label="Open the customer's page" onClick={() => window.open(active.url!, '_blank', 'noopener')}><ExternalLink className="h-4 w-4" /></Button></TooltipTrigger>
                    <TooltipContent>Open the customer's page</TooltipContent>
                  </Tooltip>
                  {canSend && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button size="icon" variant="ghost" aria-label="Withdraw the link" onClick={() => revoke.mutateAsync(active.id).then(() => toast.success('Link withdrawn: it no longer opens')).catch((e) => toast.error(errorMessage(e)))}>
                          <Ban className="h-4 w-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Withdraw the link</TooltipContent>
                    </Tooltip>
                  )}
                </div>
              )}
              {active && <p className="mt-1 text-xs text-muted-foreground">Opened {active.views} time{active.views === 1 ? '' : 's'}{active.expires_at ? ` · works until ${new Date(active.expires_at).toLocaleDateString()}` : ''}</p>}
            </div>

            {d.messages.length > 0 && (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Sent before</p>
                <ul className="max-h-32 space-y-1 overflow-y-auto text-xs">
                  {d.messages.map((m) => (
                    <li key={m.id} className="flex items-center gap-2">
                      <Badge variant="outline" className={STATUS_TONE[m.status]}>{m.channel === 'sms' ? 'SMS' : 'Email'} · {m.status}</Badge>
                      <span>{m.recipient}</span>
                      <span className="text-muted-foreground">{new Date(m.created_at).toLocaleString()} · {m.trigger === 'auto' ? 'automatic' : m.user_name ?? ''}</span>
                      {m.error && <span className="text-muted-foreground">({m.error})</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {canSend && (
            <Button disabled={send.isPending || !d || (!byEmail && !bySms)}
              onClick={() => send.mutateAsync({ id, email: byEmail, sms: bySms, to_email: byEmail ? email.trim() : undefined, to_phone: bySms ? phone.trim() : undefined })
                .then((r) => {
                  for (const x of r.results) {
                    const what = x.channel === 'sms' ? 'SMS' : 'Email';
                    if (x.status === 'sent') toast.success(`${what} sent to ${x.recipient}`);
                    else toast.error(`${what} not sent: ${x.error ?? x.status}`);
                  }
                  if (r.results.every((x) => x.status === 'sent')) onOpenChange(false);
                }).catch((e) => toast.error(errorMessage(e)))}>
              {send.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />} Send
            </Button>
          )}
        </DialogFooter>
        {send.data?.results.every((x) => x.status === 'sent') && <p className="flex items-center gap-1 text-xs text-success-foreground"><CheckCircle2 className="h-3 w-3" /> Sent</p>}
      </DialogContent>
    </Dialog>
  );
}
