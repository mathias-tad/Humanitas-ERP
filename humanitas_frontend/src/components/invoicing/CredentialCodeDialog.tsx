import { useEffect, useState } from 'react';
import { Loader2, Mail, MessageSquare } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useSendCredentialCode } from '@/hooks/useInvoicing';
import { errorMessage } from '@/lib/errors';

/**
 * Asks for the one-time code needed to change MoR credentials already saved: the user picks email
 * or SMS, the code goes to their own account's email or phone, and Confirm saves with it.
 */
export function CredentialCodeDialog({ open, message, busy, onConfirm, onClose }: {
  open: boolean;
  /** The server's reason (what needs the code, or why the last code failed). */
  message?: string | null;
  busy?: boolean;
  onConfirm: (code: string) => void;
  onClose: () => void;
}) {
  const send = useSendCredentialCode();
  const [code, setCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  useEffect(() => {
    if (!open) { setCode(''); setSentTo(null); }
  }, [open]);

  const ask = (channel: 'email' | 'sms') =>
    send.mutateAsync(channel)
      .then((r) => { setSentTo(r.sent_to); toast.success(`Code sent to ${r.sent_to}`); })
      .catch((e) => toast.error(errorMessage(e)));
  const valid = /^[0-9]{6}$/.test(code);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Confirm it is you</DialogTitle>
          <DialogDescription>
            {message || 'Changing saved MoR credentials needs a one-time code.'} The code goes to the email or phone on your own user account and works for 10 minutes.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" disabled={send.isPending} onClick={() => ask('email')}>
              {send.isPending && send.variables === 'email' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
              Send code by email
            </Button>
            <Button type="button" variant="outline" className="flex-1" disabled={send.isPending} onClick={() => ask('sms')}>
              {send.isPending && send.variables === 'sms' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageSquare className="mr-2 h-4 w-4" />}
              Send code by SMS
            </Button>
          </div>
          {sentTo && <p className="text-sm text-muted-foreground">Sent to {sentTo}.</p>}
          <div className="space-y-1.5">
            <Label htmlFor="credential-code">6-digit code</Label>
            <Input id="credential-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => { if (e.key === 'Enter' && valid && !busy) onConfirm(code); }} />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={!valid || busy} onClick={() => onConfirm(code)}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
