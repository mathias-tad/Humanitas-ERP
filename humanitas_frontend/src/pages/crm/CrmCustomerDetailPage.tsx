import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, Building2, Loader2, Mail, MapPin, Phone, Plus, Trash2, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  formatMoney, useCustomer, useAddRelatedCompany, useRemoveRelatedCompany,
  useInfiniteFeedback, useFeedbackSummary, useSubmitFeedback, useDeleteFeedback,
  FEEDBACK_TYPE_LABEL,
  type CrmCustomerDetail, type FeedbackType, type Feedback,
} from '@/hooks/useCrm';
import { ActivitiesPanel } from '@/components/crm/ActivitiesPanel';
import { DuplicateDetection } from '@/components/crm/DuplicateDetection';
import { ContactHierarchy } from '@/components/crm/ContactHierarchy';
import { CallSmsButtons } from '@/components/crm/CallSmsButtons';
import { HealthScoreBadge } from '@/components/crm/HealthScoreBadge';

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString();
}

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardContent className="pt-4">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}

function RelatedCompaniesSection({ customer }: { customer: CrmCustomerDetail }) {
  const { hasPermission } = useAuth();
  const addRelated = useAddRelatedCompany();
  const removeRelated = useRemoveRelatedCompany();
  const [addOpen, setAddOpen] = useState(false);
  const [relatedId, setRelatedId] = useState('');
  const [relationship, setRelationship] = useState('related');
  const [relNotes, setRelNotes] = useState('');

  const handleAdd = () => {
    if (!relatedId.trim()) { toast.error('Enter a contact ID'); return; }
    addRelated.mutate({ contactId: customer.id, input: { related_contact_id: relatedId.trim(), relationship, notes: relNotes.trim() || undefined } }, {
      onSuccess: () => { toast.success('Related company added'); setAddOpen(false); setRelatedId(''); setRelNotes(''); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Related Companies</h3>
        {hasPermission('edit_crm_opportunities') && (
          <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}><Plus className="mr-1 h-3 w-3" /> Add</Button>
        )}
      </div>
      {customer.related.length > 0 ? (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Relationship</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {customer.related.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.related_name}</TableCell>
                  <TableCell><Badge variant="outline">{r.relationship}</Badge></TableCell>
                  <TableCell className="text-sm text-muted-foreground">{r.notes ?? '—'}</TableCell>
                  <TableCell className="text-right">
                    {hasPermission('edit_crm_opportunities') && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${r.related_name}`}
                        onClick={() => removeRelated.mutate(r.id, { onSuccess: () => toast.success('Removed'), onError: (e) => toast.error(errorMessage(e)) })}>
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No related companies.</p>
      )}
      <Dialog open={addOpen} onOpenChange={(o) => !o && setAddOpen(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Add Related Company</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="rel-company">Company</Label>
              <EntityPicker id="rel-company" type="contact" value={relatedId || null} onChange={(id) => setRelatedId(id ?? '')} placeholder="Find the company…" />
            </div>
            <div className="space-y-1.5">
              <Label>Relationship</Label>
              <Select value={relationship} onValueChange={setRelationship}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="related">Related</SelectItem>
                  <SelectItem value="parent">Parent</SelectItem>
                  <SelectItem value="subsidiary">Subsidiary</SelectItem>
                  <SelectItem value="partner">Partner</SelectItem>
                  <SelectItem value="supplier">Supplier</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input value={relNotes} onChange={(e) => setRelNotes(e.target.value)} placeholder="Optional" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button disabled={addRelated.isPending} onClick={handleAdd}>
              {addRelated.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FeedbackSection({ contactId }: { contactId: string }) {
  const { hasPermission } = useAuth();
  const feedbackList = useInfiniteFeedback({ contact_id: contactId });
  const summary = useFeedbackSummary().data;
  const submit = useSubmitFeedback();
  const remove = useDeleteFeedback();
  const [addOpen, setAddOpen] = useState(false);
  const [fbType, setFbType] = useState<FeedbackType>('general');
  const [score, setScore] = useState('');
  const [comment, setComment] = useState('');

  const handleSubmit = () => {
    submit.mutate({ contact_id: contactId, feedback_type: fbType, score: score ? Number(score) : undefined, comment: comment.trim() || undefined }, {
      onSuccess: () => { toast.success('Feedback submitted'); setAddOpen(false); setScore(''); setComment(''); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Feedback</h3>
        {hasPermission('create_crm_feedback') && (
          <Button size="sm" variant="outline" onClick={() => setAddOpen(true)}><Plus className="mr-1 h-3 w-3" /> Submit Feedback</Button>
        )}
      </div>

      {summary && summary.overall.total > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <Card><CardContent className="pt-3">
            <p className="text-xs text-muted-foreground">Average Score</p>
            <p className="text-xl font-semibold">{summary.overall.avg_score > 0 ? summary.overall.avg_score.toFixed(1) : '—'}<span className="text-sm font-normal text-muted-foreground">/10</span></p>
          </CardContent></Card>
          <Card><CardContent className="pt-3">
            <p className="text-xs text-muted-foreground">NPS</p>
            <p className="text-xl font-semibold">{summary.overall.nps != null ? summary.overall.nps : '—'}</p>
          </CardContent></Card>
          <Card><CardContent className="pt-3">
            <p className="text-xs text-muted-foreground">Responses</p>
            <p className="text-xl font-semibold">{summary.overall.total}</p>
          </CardContent></Card>
        </div>
      )}

      {feedbackList.rows.length > 0 ? (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Score</TableHead>
                <TableHead>Comment</TableHead>
                <TableHead>Date</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {feedbackList.rows.map((f: Feedback) => (
                <TableRow key={f.id}>
                  <TableCell><Badge variant="outline">{FEEDBACK_TYPE_LABEL[f.feedback_type] ?? f.feedback_type}</Badge></TableCell>
                  <TableCell className="text-sm">{f.score ?? '—'}</TableCell>
                  <TableCell className="max-w-xs truncate text-sm">{f.comment ?? '—'}</TableCell>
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
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{feedbackList.isLoading ? 'Loading...' : 'No feedback yet.'}</p>
      )}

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
              <Label>Score (1–10)</Label>
              <Input type="number" min={1} max={10} value={score} onChange={(e) => setScore(e.target.value)} placeholder="Optional" />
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

export default function CrmCustomerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: customer, isLoading } = useCustomer(id);

  if (isLoading) return <div className="flex items-center justify-center p-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  if (!customer) return <div className="p-6 text-center text-sm text-muted-foreground">Customer not found.</div>;

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Link to="/crm/customers"><Button variant="ghost" size="icon-sm" aria-label="Back to customers"><ArrowLeft className="h-4 w-4" /></Button></Link>
        <PageHeader title={customer.name} description={[customer.contact_type, customer.industry, customer.region].filter(Boolean).join(' · ')} />
        <HealthScoreBadge contactId={customer.id} />
        <CallSmsButtons type="contact" id={customer.id} name={customer.name} phone={customer.phone || customer.mobile} />
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Open Deals" value={customer.stats.open_deals} />
        <StatCard label="Won Deals" value={customer.stats.won_deals} />
        <StatCard label="Pipeline Value" value={formatMoney(customer.stats.pipeline_value)} />
        <StatCard label="Won Revenue" value={formatMoney(customer.stats.won_revenue)} />
      </div>

      {/* Contact info */}
      <Card>
        <CardHeader><CardTitle className="text-base">Contact Information</CardTitle></CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            {customer.email && <div className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-muted-foreground" /> {customer.email}</div>}
            {customer.phone && <div className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-muted-foreground" /> {customer.phone}</div>}
            {customer.mobile && <div className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-muted-foreground" /> {customer.mobile}</div>}
            {customer.tin && <div><span className="text-muted-foreground">TIN:</span> {customer.tin}</div>}
            {customer.vat_number && <div><span className="text-muted-foreground">VAT:</span> {customer.vat_number}</div>}
            {customer.account_manager_name && <div><span className="text-muted-foreground">Account Manager:</span> {customer.account_manager_name}</div>}
            {(customer.city || customer.country) && (
              <div className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5 text-muted-foreground" /> {[customer.street, customer.city, customer.country].filter(Boolean).join(', ')}</div>
            )}
            {customer.category_name && <div className="flex items-center gap-2"><Building2 className="h-3.5 w-3.5 text-muted-foreground" /> {customer.category_name}</div>}
          </div>
          {customer.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">{customer.notes}</p>}
        </CardContent>
      </Card>

      <Tabs defaultValue="deals">
        <TabsList>
          <TabsTrigger value="deals"><TrendingUp className="mr-1 h-3.5 w-3.5" /> Deals ({customer.deals.length})</TabsTrigger>
          <TabsTrigger value="activities">Activities</TabsTrigger>
          <TabsTrigger value="related">Related Companies ({customer.related.length})</TabsTrigger>
          <TabsTrigger value="feedback">Feedback</TabsTrigger>
          <TabsTrigger value="duplicates">Duplicates</TabsTrigger>
          <TabsTrigger value="hierarchy">Hierarchy</TabsTrigger>
        </TabsList>

        <TabsContent value="deals" className="mt-4">
          {customer.deals.length > 0 ? (
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Stage</TableHead>
                    <TableHead className="text-right">Revenue</TableHead>
                    <TableHead>Close Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customer.deals.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="text-xs text-muted-foreground">{d.code}</TableCell>
                      <TableCell><Link to={`/crm/opportunities?contact_id=${customer.id}`} className="font-medium hover:underline">{d.name}</Link></TableCell>
                      <TableCell><Badge variant={d.status === 'won' ? 'success-surface' : d.status === 'lost' ? 'destructive-surface' : 'default'}>{d.status}</Badge></TableCell>
                      <TableCell className="text-sm">{d.stage_name}</TableCell>
                      <TableCell className="text-right text-sm">{formatMoney(d.expected_revenue)} {d.currency}</TableCell>
                      <TableCell className="text-sm">{formatDate(d.expected_close_date)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">No deals yet.</p>
          )}
        </TabsContent>

        <TabsContent value="activities" className="mt-4">
          <ActivitiesPanel related={{ type: 'contact', id: customer.id, name: customer.name }} />
        </TabsContent>

        <TabsContent value="related" className="mt-4">
          <RelatedCompaniesSection customer={customer} />
        </TabsContent>

        <TabsContent value="feedback" className="mt-4">
          <FeedbackSection contactId={customer.id} />
        </TabsContent>

        <TabsContent value="duplicates" className="mt-4">
          <DuplicateDetection contactId={customer.id} />
        </TabsContent>

        <TabsContent value="hierarchy" className="mt-4">
          <ContactHierarchy contactId={customer.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
