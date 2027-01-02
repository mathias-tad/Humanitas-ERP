import { useEffect, useState, type FormEvent } from 'react';
import { CalendarClock, Check, Copy, Link2 } from 'lucide-react';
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
import { DateInput } from '@/components/ui/date-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useCreateMeeting } from '@/hooks/useChatCalls';
import { errorMessage } from '@/lib/errors';

interface ScheduleMeetingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTitle?: string;
  conversationId?: string | null;
  sourceModel?: string | null;
  sourceId?: string | null;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ScheduleMeetingDialog({
  open,
  onOpenChange,
  defaultTitle = '',
  conversationId = null,
  sourceModel = null,
  sourceId = null,
}: ScheduleMeetingDialogProps) {
  const createMeeting = useCreateMeeting();
  const [title, setTitle] = useState(defaultTitle);
  const [date, setDate] = useState(todayIso());
  const [time, setTime] = useState('10:00');
  const [duration, setDuration] = useState('30');
  const [createdUrl, setCreatedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setTitle(defaultTitle);
      setDate(todayIso());
      setCreatedUrl(null);
      setCopied(false);
    }
  }, [open, defaultTitle]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Please enter a meeting title');
      return;
    }
    const iso = new Date(`${date}T${time || '10:00'}:00`).toISOString();
    try {
      const res = await createMeeting.mutateAsync({
        title: title.trim(),
        conversation_id: conversationId || undefined,
        source_model: sourceModel || undefined,
        source_id: sourceId || undefined,
        scheduled_for: iso,
        duration_minutes: Number(duration) || 30,
      });
      const fullUrl = res.join_url.startsWith('http')
        ? res.join_url
        : `${window.location.origin}${res.join_url}`;
      setCreatedUrl(fullUrl);
      toast.success('Meeting scheduled');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  function handleCopy() {
    if (!createdUrl) return;
    void navigator.clipboard?.writeText(createdUrl);
    setCopied(true);
    toast.success('Join link copied');
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-primary" />
            Schedule Meeting
          </DialogTitle>
          <DialogDescription>
            Create a scheduled meeting and generate an instant guest join link.
          </DialogDescription>
        </DialogHeader>

        {createdUrl ? (
          <div className="space-y-4 py-2">
            <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Link2 className="h-3.5 w-3.5" />
                Join Link
              </div>
              <div className="flex items-center gap-2">
                <Input readOnly value={createdUrl} className="text-xs font-mono" aria-label="Meeting join link" />
                <Button type="button" size="sm" variant="outline" onClick={handleCopy}>
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => onOpenChange(false)}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="meeting-title">Title</Label>
              <Input
                id="meeting-title"
                placeholder="Weekly sync / Client call"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="meeting-date">Date</Label>
                <DateInput id="meeting-date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="meeting-time">Time</Label>
                <Input
                  id="meeting-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="meeting-duration">Duration</Label>
              <Select value={duration} onValueChange={setDuration}>
                <SelectTrigger id="meeting-duration" aria-label="Duration">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 minutes</SelectItem>
                  <SelectItem value="30">30 minutes</SelectItem>
                  <SelectItem value="45">45 minutes</SelectItem>
                  <SelectItem value="60">1 hour</SelectItem>
                  <SelectItem value="90">1.5 hours</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMeeting.isPending}>
                {createMeeting.isPending ? 'Scheduling…' : 'Schedule Meeting'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
