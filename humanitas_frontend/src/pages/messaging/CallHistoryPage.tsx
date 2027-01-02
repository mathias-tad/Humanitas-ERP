import { useState } from 'react';
import { Phone, PhoneMissed, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useCallHistory } from '@/hooks/useChatCalls';
import { callClock } from '@/lib/callText';
import { errorMessage } from '@/lib/errors';

const REASON_BADGE: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  completed: 'default',
  missed: 'destructive',
  declined: 'secondary',
  cancelled: 'outline',
};

export default function CallHistoryPage() {
  const [kind, setKind] = useState<'all' | 'audio' | 'video'>('all');
  const [reason, setReason] = useState<'all' | 'completed' | 'missed' | 'declined' | 'cancelled'>('all');
  const q = useCallHistory({ kind, end_reason: reason });
  const rows = q.data?.pages.flatMap((p) => p.data) ?? [];
  const total = q.data?.pages[0]?.meta.total ?? 0;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Call History"
        description="Voice and video calls across your conversations."
        actions={
          <Button variant="outline" asChild>
            <Link to="/chat/meetings">Scheduled Meetings</Link>
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
          <SelectTrigger className="w-40" aria-label="Call type">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="audio">Voice calls</SelectItem>
            <SelectItem value="video">Video calls</SelectItem>
          </SelectContent>
        </Select>

        <Select value={reason} onValueChange={(v) => setReason(v as typeof reason)}>
          <SelectTrigger className="w-44" aria-label="Outcome">
            <SelectValue placeholder="All outcomes" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All outcomes</SelectItem>
            <SelectItem value="completed">Completed</SelectItem>
            <SelectItem value="missed">Missed</SelectItem>
            <SelectItem value="declined">Declined</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {q.isError ? (
        <p className="text-sm text-destructive">{errorMessage(q.error)}</p>
      ) : (
        <>
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Conversation</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Started by</TableHead>
                  <TableHead>Outcome</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Record</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const Icon = r.end_reason === 'missed' ? PhoneMissed : r.kind === 'video' ? Video : Phone;
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.conversation_title || 'Direct Chat'}</TableCell>
                      <TableCell>
                        <span className="inline-flex items-center gap-1.5 text-sm capitalize">
                          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                          {r.kind}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm">{r.started_by_name ?? '—'}</TableCell>
                      <TableCell>
                        <Badge variant={REASON_BADGE[r.end_reason ?? ''] ?? 'outline'}>
                          {r.end_reason ?? r.state}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm tabular-nums">
                        {r.duration_seconds ? callClock(r.duration_seconds) : '—'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {r.source_model ? r.source_model.replace(/_/g, ' ') : '—'}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {new Date(r.created_at).toLocaleString()}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!rows.length && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                      {q.isLoading ? 'Loading call history…' : 'No calls recorded yet.'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <LoadMore
            hasNextPage={!!q.hasNextPage}
            isFetchingNextPage={q.isFetchingNextPage}
            fetchNextPage={q.fetchNextPage}
            loaded={rows.length}
            total={total}
            noun="calls"
          />
        </>
      )}
    </div>
  );
}
