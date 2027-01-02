import { useState } from 'react';
import { MessageSquare, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useSendSms } from '@/hooks/useCrm';
import { PhoneActionSlot } from '@/components/platform/PhoneActionSlot';

interface Props {
  type: 'contact' | 'lead';
  id: string;
  name: string;
  phone?: string | null;
}

export function CallSmsButtons({ type, id, name, phone }: Props) {
  const { hasPermission } = useAuth();
  const sms = useSendSms();
  const [smsOpen, setSmsOpen] = useState(false);
  const [message, setMessage] = useState('');

  const canView = type === 'lead' ? hasPermission('view_crm_leads') : hasPermission('view_crm_customers');
  const canSms = hasPermission('send_crm_sms');
  if (!canView || !phone) return null;

  const handleSms = () => {
    if (!message.trim()) { toast.error('Enter a message'); return; }
    sms.mutate({ type, id, message: message.trim() }, {
      onSuccess: () => { toast.success('SMS sent'); setSmsOpen(false); setMessage(''); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <>
      <div className="flex items-center gap-2">
        {/* The VoIP module's call button (softphone), when VoIP is set up; logged against this record. */}
        <PhoneActionSlot phone={phone} contactId={type === 'contact' ? id : null} sourceModel={type === 'lead' ? 'crm_lead' : 'contact'} sourceId={id} label={name} />
        {canSms && (
          <Button size="sm" variant="outline" onClick={() => setSmsOpen(true)} aria-label={`SMS ${name}`}>
            <MessageSquare className="mr-1 h-3 w-3" /> SMS
          </Button>
        )}
      </div>

      <Dialog open={smsOpen} onOpenChange={(o) => !o && setSmsOpen(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Send SMS to {name}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Message</Label>
              <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Type your message…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSmsOpen(false)}>Cancel</Button>
            <Button disabled={sms.isPending} onClick={handleSms}>
              {sms.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
