import { useState } from 'react';
import { Loader2, MessageSquare, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  FEEDBACK_TYPE_LABEL, useDeleteFeedback, useFeedbackSummary, useInfiniteFeedback, useSubmitFeedback,
  type Feedback, type FeedbackFilters, type FeedbackType,
} from '@/hooks/useCrm';

function formatDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString();
}

export default function CrmFeedbackPage() {
  const { hasPermission } = useAuth();
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const filters: FeedbackFilters = {
    ...(typeFilter !== 'all' ? { feedback_type: typeFilter } : {}),
  };
  const feedbackList = useInfiniteFeedback(filters);
  const summary = useFeedbackSummary().data;
  const remove = useDeleteFeedback();

  const [addOpen, setAddOpen] = useState(false);
  const [fbType, setFbType] = useState<FeedbackType>('general');
  const [score, setScore] = useState('');
  const [comment, setComment] = useState('');
  const [contactId, setContactId] = useState('');
  const submit = useSubmitFeedback();

  const handleSubmit = () => {
    submit.mutate({
      feedback_type: fbType,
      score: score ? Number(score) : undefined,
      comment: comment.trim() || undefined,
      contact_id: contactId.trim() || undefined,
    }, {
      onSuccess: () => { toast.success('Feedback submitted'); setAddOpen(false); setScore(''); setComment(''); setContactId(''); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  useShortcuts([
    ...(hasPermission('create_crm_feedback') ? [{ keys: 'n', description: 'New feedback', group: 'Feedback', run: () => setAddOpen(true) }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Customer Feedback"
        description="Track NPS, CSAT and general feedback from customers."
        actions={
          hasPermission('create_crm_feedback') ? (
            <Button onClick={() => setAddOpen(true)} title={shortcutHint('New feedback', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> Submit Feedback
            </Button>
          ) : undefined
        }
      />

      {/* NPS summary */}
      {summary && summary.overall.total > 0 && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Card><CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">Total Responses</p>
            <p className="text-2xl font-semibold">{summary.overall.total}</p>
          </CardContent></Card>
          <Card><CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">Average Score</p>
            <p className="text-2xl font-semibold">{summary.overall.avg_score > 0 ? summary.overall.avg_score.toFixed(1) : '—'}<span className="text-sm font-normal text-muted-foreground">/10</span></p>
          </CardContent></Card>
          <Card><CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">NPS</p>
            <p className="text-2xl font-semibold">{summary.overall.nps != null ? summary.overall.nps : '—'}</p>
          </CardContent></Card>
          <Card><CardContent className="pt-4">
            <p className="text-sm text-muted-foreground">Promoters / Detractors</p>
            <p className="text-2xl font-semibold">{summary.overall.promoters} / {summary.overall.detractors}</p>
          </CardContent></Card>
        </div>
      )}

      {/* Filters */}
      <div className="flex items-center gap-3">
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-44" aria-label="Feedback type filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {(Object.keys(FEEDBACK_TYPE_LABEL) as FeedbackType[]).map((t) => <SelectItem key={t} value={t}>{FEEDBACK_TYPE_LABEL[t]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead>Score</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Comment</TableHead>
              <TableHead>Submitted By</TableHead>
              <TableHead>Date</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {feedbackList.rows.map((f: Feedback) => (
              <TableRow key={f.id} className="erp-table-row">
                <TableCell><Badge variant="outline">{FEEDBACK_TYPE_LABEL[f.feedback_type] ?? f.feedback_type}</Badge></TableCell>
                <TableCell className="text-sm font-medium">{f.score ?? '—'}</TableCell>
                <TableCell className="text-sm">{f.contact_name ?? '—'}</TableCell>
                <TableCell className="max-w-xs truncate text-sm">{f.comment ?? '—'}</TableCell>
                <TableCell className="text-sm">{[f.submitted_by_name, f.submitted_by_email].filter(Boolean).join(' · ') || '—'}</TableCell>
                <TableCell className="text-sm">{formatDate(f.created_at)}</TableCell>
                <TableCell className="text-right">
                  {hasPermission('delete_crm_feedback') && (
                    <Button variant="ghost" size="icon-sm" aria-label="Delete feedback"
                      onClick={() => remove.mutate(f.id, { onSuccess: () => toast.success('Feedback removed'), onError: (e) => toast.error(errorMessage(e)) })}>
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!feedbackList.rows.length && (
              <TableRow><TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                {feedbackList.isLoading ? 'Loading feedback...' : (
                  <div className="flex flex-col items-center gap-2">
                    <MessageSquare className="h-8 w-8 opacity-40" />
                    No feedback yet.
                    {hasPermission('create_crm_feedback') && <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}><Plus className="mr-1 h-3 w-3" /> Submit Feedback</Button>}
                  </div>
                )}
              </TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!feedbackList.hasNextPage} isFetchingNextPage={feedbackList.isFetchingNextPage} fetchNextPage={feedbackList.fetchNextPage} loaded={feedbackList.rows.length} total={feedbackList.total} noun="feedback entries" />

      {/* Submit dialog */}
      <Dialog open={addOpen} onOpenChange={(o) => !o && setAddOpen(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Submit Feedback</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={fbType} onValueChange={(v) => setFbType(v as FeedbackType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(FEEDBACK_TYPE_LABEL) as FeedbackType[]).map((t) => <SelectItem key={t} value={t}>{FEEDBACK_TYPE_LABEL[t]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fb-score">Score (0–10)</Label>
              <Input id="fb-score" type="number" min={0} max={10} step={1} value={score} onChange={(e) => setScore(e.target.value)} placeholder="Optional" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fb-contact">Customer</Label>
              <EntityPicker id="fb-contact" type="contact" value={contactId || null} onChange={(id) => setContactId(id ?? '')} placeholder="Optional — find the customer…" />
            </div>
            <div className="space-y-1.5">
              <Label>Comment</Label>
              <Textarea rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Optional feedback comment" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button disabled={submit.isPending} onClick={handleSubmit}>
              {submit.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
