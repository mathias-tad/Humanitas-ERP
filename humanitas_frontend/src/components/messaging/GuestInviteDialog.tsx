import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Link2, Shield } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCreateGuestLink } from '@/hooks/useChatCalls';
import { errorMessage } from '@/lib/errors';

interface GuestInviteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId?: string | null;
  callId?: string | null;
}

export function GuestInviteDialog({
  open,
  onOpenChange,
  conversationId = null,
  callId = null,
}: GuestInviteDialogProps) {
  const createGuestLink = useCreateGuestLink();
  const [hours, setHours] = useState('24');
  const [pin, setPin] = useState('');
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setHours('24');
      setPin('');
      setLinkUrl(null);
      setCopied(false);
    }
  }, [open]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await createGuestLink.mutateAsync({
        conversation_id: conversationId || undefined,
        call_id: callId || undefined,
        expires_in_hours: Number(hours) || 24,
        pin: pin.trim() || undefined,
      });
      const fullUrl = res.url.startsWith('http')
        ? res.url
        : `${window.location.origin}${res.url}`;
      setLinkUrl(fullUrl);
      toast.success('Guest invite link ready');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function handleCopy() {
    if (!linkUrl) return;
    void navigator.clipboard?.writeText(linkUrl);
    setCopied(true);
    toast.success('Guest link copied');
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-primary" />
            Invite External Guest
          </DialogTitle>
          <DialogDescription>
            Anyone with this link can join from their browser after waiting in the lobby for your approval.
          </DialogDescription>
        </DialogHeader>

        {linkUrl ? (
          <div className="space-y-4 py-2">
            <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
              <div className="flex items-center gap-2">
                <Input readOnly value={linkUrl} className="text-xs font-mono" aria-label="Guest invite link" />
                <Button type="button" size="sm" variant="outline" onClick={handleCopy} aria-label="Copy guest link" title="Copy guest link">
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
              {pin.trim() && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Shield className="h-3 w-3" /> Protected with PIN
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => onOpenChange(false)}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="guest-expiry">Link expiry</Label>
              <Select value={hours} onValueChange={setHours}>
                <SelectTrigger id="guest-expiry" aria-label="Link expiry">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 hour</SelectItem>
                  <SelectItem value="24">24 hours</SelectItem>
                  <SelectItem value="72">3 days</SelectItem>
                  <SelectItem value="168">7 days</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="guest-pin">Optional PIN</Label>
              <Input
                id="guest-pin"
                placeholder="Leave blank for no PIN"
                maxLength={20}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createGuestLink.isPending}>
                {createGuestLink.isPending ? 'Creating…' : 'Create Guest Link'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
