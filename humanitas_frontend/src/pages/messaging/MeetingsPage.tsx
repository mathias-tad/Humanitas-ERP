import { useState } from 'react';
import { CalendarClock, Copy, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ScheduleMeetingDialog } from '@/components/messaging/ScheduleMeetingDialog';
import { useCallMeetings } from '@/hooks/useChatCalls';
import { errorMessage } from '@/lib/errors';

export default function MeetingsPage() {
  const q = useCallMeetings();
  const [scheduling, setScheduling] = useState(false);
  const rows = q.data ?? [];

  function copyLink(token: string, joinUrl?: string) {
    const path = joinUrl || `/call/guest/${token}`;
    const full = path.startsWith('http') ? path : `${window.location.origin}${path}`;
    void navigator.clipboard?.writeText(full);
    toast.success('Meeting link copied');
  }

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Scheduled Meetings"
        description="Upcoming video and voice meetings scheduled from Chat, Calendar, CRM, Recruitment, and Projects."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" asChild>
              <Link to="/chat/calls">Call History</Link>
            </Button>
            <Button onClick={() => setScheduling(true)}>
              <Plus className="mr-2 h-4 w-4" />
              Schedule Meeting
            </Button>
          </div>
        }
      />

      {q.isError ? (
        <p className="text-sm text-destructive">{errorMessage(q.error)}</p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Title</TableHead>
                <TableHead>Scheduled For</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Record</TableHead>
                <TableHead>Organizer</TableHead>
                <TableHead className="text-right">Join Link</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">
                    <span className="inline-flex items-center gap-2">
                      <CalendarClock className="h-4 w-4 text-primary" />
                      {m.title}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm">{new Date(m.scheduled_for).toLocaleString()}</TableCell>
                  <TableCell className="text-sm">{m.duration_minutes} min</TableCell>
                  <TableCell>
                    {m.source_model ? (
                      <Badge variant="outline" className="text-xs capitalize">
                        {m.source_model.replace(/_/g, ' ')}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{m.created_by_name ?? '—'}</TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => copyLink(m.join_token, m.join_url)}
                    >
                      <Copy className="mr-1.5 h-3.5 w-3.5" />
                      Copy Link
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {!rows.length && (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                    {q.isLoading ? 'Loading meetings…' : 'No scheduled meetings yet.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <ScheduleMeetingDialog open={scheduling} onOpenChange={setScheduling} />
    </div>
  );
}
