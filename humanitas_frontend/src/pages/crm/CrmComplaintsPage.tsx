import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle, Download, Loader2, Plus, RotateCcw, Search, Star, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { DateInput } from '@/components/ui/date-input';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { UserSelect } from '@/components/crm/CrmCommon';
import {
  COMPLAINT_STATUS_LABEL, COMPLAINT_PRIORITY_LABEL, downloadCrmCsv,
  useInfiniteComplaints, useComplaintSummary, useSaveComplaint, useComplaintAction,
  type Complaint, type ComplaintStatus, type ComplaintPriority, type ComplaintFilters,
} from '@/hooks/useCrm';

const STATUS_VARIANT: Record<ComplaintStatus, 'info-surface' | 'default' | 'success-surface' | 'secondary' | 'warning'> = {
  open: 'info-surface', in_progress: 'default', resolved: 'success-surface', closed: 'secondary', reopened: 'warning',
};
const PRIORITY_VARIANT: Record<ComplaintPriority, 'secondary' | 'default' | 'warning' | 'destructive-surface'> = {
  low: 'secondary', medium: 'default', high: 'warning', urgent: 'destructive-surface',
};

function formatDate(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString();
}

function formatResolutionTime(hours: number | null | undefined): string {
  if (!hours || hours <= 0) return '0 hrs';
  if (hours < 24) return `${Math.round(hours)} hrs`;
  return `${Math.round(hours / 24)} days`;
}

/** CRM -> Complaints & Support (CRM 1.8): track, resolve and rate customer complaints. */
export default function CrmComplaintsPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);

  // ── Filters ───────────────────────────────────────────────────────────────
  const [search, setSearch] = useState('');
  const [q, setQ] = useState<string | undefined>();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [requestType, setRequestType] = useState<string>('all');
  useEffect(() => { const t = setTimeout(() => setQ(search.trim() || undefined), 300); return () => clearTimeout(t); }, [search]);

  const filters: ComplaintFilters = {
    q,
    ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
    ...(priorityFilter !== 'all' ? { priority: priorityFilter } : {}),
    ...(requestType !== 'all' ? { request_type: requestType } : {}),
  };
  const complaints = useInfiniteComplaints(filters);
  const summary = useComplaintSummary(requestType !== 'all' ? requestType : undefined).data;

  // ── Dialogs ───────────────────────────────────────────────────────────────
  const [detailOpen, setDetailOpen] = useState(false);
  const [selected, setSelected] = useState<Complaint | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // ── Resolve sub-state ─────────────────────────────────────────────────────
  const [resolving, setResolving] = useState(false);
  const [resolutionNotes, setResolutionNotes] = useState('');

  // ── Rate sub-state ────────────────────────────────────────────────────────
  const [rating, setRating] = useState(false);
  const [ratingValue, setRatingValue] = useState(0);
  const [ratingComment, setRatingComment] = useState('');

  // ── Create form ───────────────────────────────────────────────────────────
  const [createSubject, setCreateSubject] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createPriority, setCreatePriority] = useState<ComplaintPriority>('medium');
  const [createDueDate, setCreateDueDate] = useState('');
  const [createAssignedTo, setCreateAssignedTo] = useState<string | null>(null);
  const [createTags, setCreateTags] = useState('');
  const [createReportedName, setCreateReportedName] = useState('');
  const [createReportedEmail, setCreateReportedEmail] = useState('');
  const [createReportedPhone, setCreateReportedPhone] = useState('');

  const save = useSaveComplaint();
  const action = useComplaintAction();

  const openDetail = (c: Complaint) => {
    setSelected(c);
    setDetailOpen(true);
    setResolving(false);
    setRating(false);
    setResolutionNotes('');
    setRatingValue(c.satisfaction_rating ?? 0);
    setRatingComment(c.satisfaction_comment ?? '');
  };

  const closeDetail = () => {
    setDetailOpen(false);
    setSelected(null);
    setResolving(false);
    setRating(false);
  };

  const resetCreate = () => {
    setCreateSubject('');
    setCreateDescription('');
    setCreatePriority('medium');
    setCreateDueDate('');
    setCreateAssignedTo(null);
    setCreateTags('');
    setCreateReportedName('');
    setCreateReportedEmail('');
    setCreateReportedPhone('');
  };

  const openCreate = () => {
    resetCreate();
    setCreateOpen(true);
  };

  const handleCreate = () => {
    if (!createSubject.trim()) { toast.error('Subject is required'); return; }
    const tags = createTags.split(',').map((t) => t.trim()).filter(Boolean);
    save.mutate({
      input: {
        subject: createSubject.trim(),
        description: createDescription.trim() || null,
        priority: createPriority,
        due_date: createDueDate || null,
        assigned_to: createAssignedTo,
        tags,
        reported_by_name: createReportedName.trim() || null,
        reported_by_email: createReportedEmail.trim() || null,
        reported_by_phone: createReportedPhone.trim() || null,
        ...(requestType === 'service_request' ? { request_type: 'service_request' } : {}),
      } as Partial<Complaint>,
    }, {
      onSuccess: () => { toast.success(requestType === 'service_request' ? 'Service request created' : 'Complaint created'); setCreateOpen(false); resetCreate(); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const handleAction = (act: 'resolve' | 'close' | 'reopen' | 'rate', body?: unknown) => {
    if (!selected) return;
    action.mutate({ id: selected.id, action: act, body }, {
      onSuccess: () => {
        const labels: Record<string, string> = { resolve: 'Complaint resolved', close: 'Complaint closed', reopen: 'Complaint reopened', rate: 'Rating saved' };
        toast.success(labels[act]);
        closeDetail();
      },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const handleStartWorking = () => {
    if (!selected) return;
    save.mutate({ id: selected.id, input: { status: 'in_progress' } as Partial<Complaint> }, {
      onSuccess: () => { toast.success('Complaint is now in progress'); closeDetail(); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const handlePutOnHold = () => {
    if (!selected) return;
    save.mutate({ id: selected.id, input: { status: 'open' } as Partial<Complaint> }, {
      onSuccess: () => { toast.success('Complaint put on hold'); closeDetail(); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  // ── Shortcuts ─────────────────────────────────────────────────────────────
  useShortcuts([
    ...(hasPermission('create_crm_complaints') ? [{ keys: 'n', description: 'New complaint', group: 'Complaints', run: openCreate }] : []),
    { keys: '/', description: 'Search complaints', group: 'Complaints', run: () => searchRef.current?.focus() },
  ]);

  const busy = save.isPending || action.isPending;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Complaints & Support"
        description="Track customer complaints, resolve issues and monitor satisfaction."
        actions={
          <div className="flex gap-2">
            {hasPermission('export_crm_complaints') && (
              <Button variant="outline" onClick={() => downloadCrmCsv('complaints', { q, status: statusFilter !== 'all' ? statusFilter : undefined, priority: priorityFilter !== 'all' ? priorityFilter : undefined }).catch((e) => toast.error(errorMessage(e)))}>
                <Download className="mr-2 h-4 w-4" /> Export CSV
              </Button>
            )}
            {hasPermission('create_crm_complaints') && (
              <Button onClick={openCreate} title={shortcutHint('New complaint', 'n')}>
                <Plus className="mr-2 h-4 w-4" /> New complaint
              </Button>
            )}
          </div>
        }
      />

      {/* ── Summary cards ──────────────────────────────────────────────────── */}
      {summary && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">Open</p>
            <p className="text-2xl font-semibold">{summary.open}</p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">In Progress</p>
            <p className="text-2xl font-semibold">{summary.in_progress}</p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">Resolved</p>
            <p className="text-2xl font-semibold">{summary.resolved}</p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">Closed</p>
            <p className="text-2xl font-semibold">{summary.closed}</p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">Avg Resolution</p>
            <p className="text-2xl font-semibold">{formatResolutionTime(summary.avg_resolution_hours)}</p>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <p className="text-sm text-muted-foreground">Avg Satisfaction</p>
            <p className="flex items-center gap-1 text-2xl font-semibold">
              {summary.avg_satisfaction > 0 ? summary.avg_satisfaction.toFixed(1) : '—'}
              <Star className="h-5 w-5 text-warning-foreground" />
              <span className="text-sm font-normal text-muted-foreground">/ 5</span>
            </p>
          </div>
        </div>
      )}

      {/* ── Type tabs ─────────────────────────────────────────────────────── */}
      <div className="flex gap-1 rounded-lg border bg-muted p-1">
        {[{ key: 'all', label: 'All' }, { key: 'complaint', label: 'Complaints' }, { key: 'service_request', label: 'Service Requests' }].map((t) => (
          <button key={t.key} type="button" onClick={() => setRequestType(t.key)}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${requestType === t.key ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Filter bar ─────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search subject, code, contact or reporter" aria-label="Search complaints" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40" aria-label="Status filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="in_progress">In Progress</SelectItem>
            <SelectItem value="resolved">Resolved</SelectItem>
            <SelectItem value="closed">Closed</SelectItem>
            <SelectItem value="reopened">Reopened</SelectItem>
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="w-36" aria-label="Priority filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            <SelectItem value="low">Low</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="urgent">Urgent</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Subject</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Assigned To</TableHead>
              <TableHead>Created</TableHead>
              <TableHead>Due Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {complaints.rows.map((c) => (
              <TableRow key={c.id} className="erp-table-row cursor-pointer" tabIndex={0} onClick={() => openDetail(c)} onKeyDown={(e) => e.key === 'Enter' && openDetail(c)}>
                <TableCell>
                  <div className="text-xs text-muted-foreground">{c.code}</div>
                </TableCell>
                <TableCell>
                  <div className="font-medium">{c.subject}</div>
                  {!c.is_active && <Badge variant="outline">Archived</Badge>}
                </TableCell>
                <TableCell><Badge variant={STATUS_VARIANT[c.status]}>{COMPLAINT_STATUS_LABEL[c.status]}</Badge></TableCell>
                <TableCell><Badge variant={PRIORITY_VARIANT[c.priority]}>{COMPLAINT_PRIORITY_LABEL[c.priority]}</Badge></TableCell>
                <TableCell className="text-sm">{c.contact_name ?? '—'}</TableCell>
                <TableCell className="text-sm">{c.assigned_to_name ?? <span className="text-muted-foreground">Unassigned</span>}</TableCell>
                <TableCell className="text-sm">{formatDate(c.created_at)}</TableCell>
                <TableCell className={`text-sm ${c.due_date && new Date(c.due_date) < new Date() && c.status !== 'resolved' && c.status !== 'closed' ? 'text-destructive' : ''}`}>
                  {formatDate(c.due_date) || '—'}
                </TableCell>
              </TableRow>
            ))}
            {!complaints.rows.length && (
              <TableRow><TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                {complaints.isLoading ? 'Loading complaints...' : (
                  <div className="flex flex-col items-center gap-2">
                    <AlertTriangle className="h-8 w-8 opacity-40" />
                    {q ? `No complaints match "${q}".` : 'No complaints here yet.'}
                    {hasPermission('create_crm_complaints') && <Button size="sm" variant="outline" onClick={openCreate}><Plus className="mr-1 h-3 w-3" /> New complaint</Button>}
                  </div>
                )}
              </TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!complaints.hasNextPage} isFetchingNextPage={complaints.isFetchingNextPage} fetchNextPage={complaints.fetchNextPage} loaded={complaints.rows.length} total={complaints.total} noun="complaints" />

      {/* ── Detail dialog ──────────────────────────────────────────────────── */}
      <Dialog open={detailOpen} onOpenChange={(o) => !o && closeDetail()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{selected?.code} &mdash; {selected?.subject}</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                <div><span className="text-muted-foreground">Status:</span> <Badge variant={STATUS_VARIANT[selected.status]}>{COMPLAINT_STATUS_LABEL[selected.status]}</Badge></div>
                <div><span className="text-muted-foreground">Priority:</span> <Badge variant={PRIORITY_VARIANT[selected.priority]}>{COMPLAINT_PRIORITY_LABEL[selected.priority]}</Badge></div>
                <div><span className="text-muted-foreground">Contact:</span> {selected.contact_name ?? '—'}</div>
                <div><span className="text-muted-foreground">Assigned To:</span> {selected.assigned_to_name ?? 'Unassigned'}</div>
                <div><span className="text-muted-foreground">Team:</span> {selected.team_name ?? '—'}</div>
                <div><span className="text-muted-foreground">Created:</span> {formatDate(selected.created_at)}</div>
                <div><span className="text-muted-foreground">Due Date:</span> {formatDate(selected.due_date) || '—'}</div>
                {selected.resolved_at && <div><span className="text-muted-foreground">Resolved:</span> {formatDate(selected.resolved_at)}</div>}
                {selected.closed_at && <div><span className="text-muted-foreground">Closed:</span> {formatDate(selected.closed_at)}</div>}
              </div>

              {/* Reported by */}
              {(selected.reported_by_name || selected.reported_by_email || selected.reported_by_phone) && (
                <div>
                  <p className="font-medium text-muted-foreground">Reported By</p>
                  <p>{[selected.reported_by_name, selected.reported_by_email, selected.reported_by_phone].filter(Boolean).join(' · ')}</p>
                </div>
              )}

              {selected.description && (
                <div>
                  <p className="font-medium text-muted-foreground">Description</p>
                  <p className="whitespace-pre-wrap">{selected.description}</p>
                </div>
              )}

              {selected.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selected.tags.map((tag) => <Badge key={tag} variant="outline">{tag}</Badge>)}
                </div>
              )}

              {selected.resolution_notes && (
                <div>
                  <p className="font-medium text-muted-foreground">Resolution Notes</p>
                  <p className="whitespace-pre-wrap">{selected.resolution_notes}</p>
                </div>
              )}

              {selected.satisfaction_rating != null && selected.satisfaction_rating > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Satisfaction:</span>
                  <span className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((v) => (
                      <Star key={v} className={`h-4 w-4 ${v <= (selected.satisfaction_rating ?? 0) ? 'fill-warning-foreground text-warning-foreground' : 'text-muted-foreground'}`} />
                    ))}
                  </span>
                  {selected.satisfaction_comment && <span className="text-muted-foreground">({selected.satisfaction_comment})</span>}
                </div>
              )}

              {/* ── Resolve sub-form ─────────────────────────────────────── */}
              {resolving && (
                <div className="space-y-2 rounded-md border p-3">
                  <Label htmlFor="resolution-notes">Resolution Notes</Label>
                  <Textarea id="resolution-notes" value={resolutionNotes} onChange={(e) => setResolutionNotes(e.target.value)} placeholder="Describe how the issue was resolved..." rows={3} />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => handleAction('resolve', { resolution_notes: resolutionNotes.trim() || null })}>
                      {busy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Confirm Resolve
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setResolving(false)}>Cancel</Button>
                  </div>
                </div>
              )}

              {/* ── Rate sub-form ────────────────────────────────────────── */}
              {rating && (
                <div className="space-y-2 rounded-md border p-3">
                  <Label>Satisfaction Rating</Label>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((v) => (
                      <button key={v} type="button" onClick={() => setRatingValue(v)} aria-label={`Rate ${v} out of 5`} className="p-0.5">
                        <Star className={`h-6 w-6 transition-colors ${v <= ratingValue ? 'fill-warning-foreground text-warning-foreground' : 'text-muted-foreground hover:text-warning-foreground'}`} />
                      </button>
                    ))}
                  </div>
                  <Textarea value={ratingComment} onChange={(e) => setRatingComment(e.target.value)} placeholder="Optional comment..." rows={2} />
                  <div className="flex gap-2">
                    <Button size="sm" disabled={busy || ratingValue === 0} onClick={() => handleAction('rate', { rating: ratingValue, comment: ratingComment.trim() || null })}>
                      {busy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Submit Rating
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setRating(false)}>Cancel</Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Action buttons based on status ───────────────────────────── */}
          {selected && !resolving && !rating && hasPermission('edit_crm_complaints') && (
            <DialogFooter className="flex-wrap gap-2 sm:justify-start">
              {(selected.status === 'open' || selected.status === 'reopened') && (
                <>
                  <Button size="sm" variant="outline" disabled={busy} onClick={handleStartWorking}>
                    {busy && <Loader2 className="mr-1 h-3 w-3 animate-spin" />} Start Working
                  </Button>
                  <Button size="sm" disabled={busy} onClick={() => setResolving(true)}>
                    <CheckCircle className="mr-1 h-3 w-3" /> Resolve
                  </Button>
                </>
              )}
              {selected.status === 'in_progress' && (
                <>
                  <Button size="sm" disabled={busy} onClick={() => setResolving(true)}>
                    <CheckCircle className="mr-1 h-3 w-3" /> Resolve
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={handlePutOnHold}>
                    Put on Hold
                  </Button>
                </>
              )}
              {selected.status === 'resolved' && (
                <>
                  <Button size="sm" disabled={busy} onClick={() => handleAction('close')}>
                    <XCircle className="mr-1 h-3 w-3" /> Close
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => handleAction('reopen')}>
                    <RotateCcw className="mr-1 h-3 w-3" /> Reopen
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setRating(true)}>
                    <Star className="mr-1 h-3 w-3" /> Rate
                  </Button>
                </>
              )}
              {selected.status === 'closed' && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => handleAction('reopen')}>
                  <RotateCcw className="mr-1 h-3 w-3" /> Reopen
                </Button>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* ── Create dialog ──────────────────────────────────────────────────── */}
      <Dialog open={createOpen} onOpenChange={(o) => !o && setCreateOpen(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>New Complaint</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="complaint-subject">Subject *</Label>
              <Input id="complaint-subject" value={createSubject} onChange={(e) => setCreateSubject(e.target.value)} placeholder="Brief description of the issue" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="complaint-description">Description</Label>
              <Textarea id="complaint-description" value={createDescription} onChange={(e) => setCreateDescription(e.target.value)} placeholder="Detailed description of the complaint..." rows={3} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="complaint-priority">Priority</Label>
                <Select value={createPriority} onValueChange={(v) => setCreatePriority(v as ComplaintPriority)}>
                  <SelectTrigger id="complaint-priority"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="complaint-due-date">Due Date</Label>
                <DateInput id="complaint-due-date" value={createDueDate} onChange={(e) => setCreateDueDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="complaint-assigned">Assigned To</Label>
              <UserSelect id="complaint-assigned" value={createAssignedTo} onChange={setCreateAssignedTo} placeholder="Unassigned" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="complaint-tags">Tags</Label>
              <Input id="complaint-tags" value={createTags} onChange={(e) => setCreateTags(e.target.value)} placeholder="Comma-separated tags" />
            </div>
            <fieldset className="space-y-3 rounded-md border p-3">
              <legend className="px-1 text-sm font-medium text-muted-foreground">Reported By</legend>
              <div className="space-y-1.5">
                <Label htmlFor="reported-name">Name</Label>
                <Input id="reported-name" value={createReportedName} onChange={(e) => setCreateReportedName(e.target.value)} placeholder="Reporter name" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="reported-email">Email</Label>
                  <Input id="reported-email" type="email" value={createReportedEmail} onChange={(e) => setCreateReportedEmail(e.target.value)} placeholder="email@example.com" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="reported-phone">Phone</Label>
                  <Input id="reported-phone" type="tel" value={createReportedPhone} onChange={(e) => setCreateReportedPhone(e.target.value)} placeholder="+251..." />
                </div>
              </div>
            </fieldset>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button disabled={save.isPending || !createSubject.trim()} onClick={handleCreate}>
              {save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
