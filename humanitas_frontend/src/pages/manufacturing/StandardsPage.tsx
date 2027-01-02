import { useEffect, useRef, useState } from 'react';
import { Award, FileCheck, Plus, Search, Shield, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useProductStandards, useCreateProductStandard, useUpdateProductStandard, useDeleteProductStandard,
  useEsMarkAuthorizations, useCreateEsMarkAuthorization, useUpdateEsMarkAuthorization,
  useConformityCertificates, useCreateConformityCertificate, useUpdateConformityCertificate,
  useMetrologyRecords, useCreateMetrologyRecord, useUpdateMetrologyRecord,
  useAccreditedLabResults, useCreateAccreditedLabResult,
  type ProductStandard, type EsMarkAuthorization, type ConformityCertificate, type MetrologyRecord,
} from '@/hooks/useManufacturing';

const ES_STATUS: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'destructive-surface' | 'secondary' }> = {
  active: { label: 'Active', variant: 'success-surface' }, expired: { label: 'Expired', variant: 'destructive-surface' }, suspended: { label: 'Suspended', variant: 'warning-surface' },
};

export default function StandardsPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState('standards');
  const [dialog, setDialog] = useState<{ type: string; data?: unknown } | null>(null);

  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  const filters = { search: term || undefined };
  const standards = useProductStandards(filters);
  const esMarks = useEsMarkAuthorizations(filters);
  const certs = useConformityCertificates(filters);
  const metrology = useMetrologyRecords(filters);
  const labResults = useAccreditedLabResults(filters);

  useShortcuts([
    { keys: '/', description: 'Search standards', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_standards') ? [{ keys: 'n', description: 'New', group: 'Manufacturing', run: () => setDialog({ type: tab }) }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Ethiopian Standards (IES)" description="Product standards, ES marks, conformity certificates, metrology and accredited lab results."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Standards' }]}
        actions={hasPermission('create_standards') ? <Button onClick={() => setDialog({ type: tab })} title={shortcutHint('New', 'n')}><Plus className="mr-2 h-4 w-4" /> New</Button> : undefined}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-3"><div className="relative w-full max-w-sm"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input ref={searchRef} className="pl-8" placeholder="Search" aria-label="Search standards" title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="standards"><FileCheck className="mr-1.5 h-4 w-4" />Product Standards</TabsTrigger>
          <TabsTrigger value="es-marks"><Award className="mr-1.5 h-4 w-4" />ES Marks</TabsTrigger>
          <TabsTrigger value="certificates"><Shield className="mr-1.5 h-4 w-4" />Conformity Certs</TabsTrigger>
          <TabsTrigger value="metrology">Metrology</TabsTrigger>
          <TabsTrigger value="lab-results">Lab Results</TabsTrigger>
        </TabsList>

        <TabsContent value="standards" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Product</TableHead><TableHead>ES Number</TableHead><TableHead>Title</TableHead><TableHead>Revision</TableHead><TableHead>Effective Date</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>{standards.rows.map((s) => (<TableRow key={s.id} className="erp-table-row cursor-pointer" onClick={() => setDialog({ type: 'edit-standard', data: s })}><TableCell className="font-medium">{s.product_name ?? s.product_id}</TableCell><TableCell className="font-mono text-xs">{s.es_number}</TableCell><TableCell>{s.title}</TableCell><TableCell>{s.revision ?? '—'}</TableCell><TableCell className="whitespace-nowrap text-xs">{s.effective_date?.slice(0, 10) ?? '—'}</TableCell><TableCell className="text-right">{hasPermission('delete_standards') && <DelBtn id={s.id} hook={useDeleteProductStandard} label="Delete standard" />}</TableCell></TableRow>))}
              {!standards.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{standards.isLoading ? 'Loading...' : 'No product standards found.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={standards.hasNextPage} isFetchingNextPage={standards.isFetchingNextPage} fetchNextPage={standards.fetchNextPage} loaded={standards.rows.length} total={standards.total} noun="standards" />
        </TabsContent>

        <TabsContent value="es-marks" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Product</TableHead><TableHead>ES Number</TableHead><TableHead>Auth. Number</TableHead><TableHead>Issued</TableHead><TableHead>Expires</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>{esMarks.rows.map((m) => { const badge = ES_STATUS[m.status] ?? ES_STATUS.active; return (<TableRow key={m.id} className="erp-table-row cursor-pointer" onClick={() => setDialog({ type: 'edit-es-mark', data: m })}><TableCell className="font-medium">{m.product_name ?? m.product_id}</TableCell><TableCell className="font-mono text-xs">{m.es_number}</TableCell><TableCell>{m.authorization_number}</TableCell><TableCell className="whitespace-nowrap text-xs">{m.issue_date?.slice(0, 10) ?? '—'}</TableCell><TableCell className="whitespace-nowrap text-xs">{m.expiry_date?.slice(0, 10) ?? '—'}</TableCell><TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell></TableRow>); })}
              {!esMarks.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{esMarks.isLoading ? 'Loading...' : 'No ES mark authorizations.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={esMarks.hasNextPage} isFetchingNextPage={esMarks.isFetchingNextPage} fetchNextPage={esMarks.fetchNextPage} loaded={esMarks.rows.length} total={esMarks.total} noun="marks" />
        </TabsContent>

        <TabsContent value="certificates" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Product</TableHead><TableHead>Certificate #</TableHead><TableHead>Issuing Body</TableHead><TableHead>Test Report #</TableHead><TableHead>Issued</TableHead><TableHead>Expires</TableHead></TableRow></TableHeader>
            <TableBody>{certs.rows.map((c) => (<TableRow key={c.id} className="erp-table-row cursor-pointer" onClick={() => setDialog({ type: 'edit-cert', data: c })}><TableCell className="font-medium">{c.product_name ?? c.product_id}</TableCell><TableCell className="font-mono text-xs">{c.certificate_number}</TableCell><TableCell>{c.issuing_body ?? 'ECAE'}</TableCell><TableCell className="text-xs">{c.test_report_number ?? '—'}</TableCell><TableCell className="whitespace-nowrap text-xs">{c.issue_date?.slice(0, 10) ?? '—'}</TableCell><TableCell className="whitespace-nowrap text-xs">{c.expiry_date?.slice(0, 10) ?? '—'}</TableCell></TableRow>))}
              {!certs.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{certs.isLoading ? 'Loading...' : 'No conformity certificates.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={certs.hasNextPage} isFetchingNextPage={certs.isFetchingNextPage} fetchNextPage={certs.fetchNextPage} loaded={certs.rows.length} total={certs.total} noun="certificates" />
        </TabsContent>

        <TabsContent value="metrology" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Instrument</TableHead><TableHead>Equipment</TableHead><TableHead>Traceable To</TableHead><TableHead>Calibration Date</TableHead><TableHead>Next Due</TableHead><TableHead>Certificate #</TableHead></TableRow></TableHeader>
            <TableBody>{metrology.rows.map((m) => (<TableRow key={m.id} className="erp-table-row cursor-pointer" onClick={() => setDialog({ type: 'edit-metrology', data: m })}><TableCell className="font-medium">{m.instrument_name}</TableCell><TableCell>{String((m as unknown as Record<string, unknown>).equipment_name ?? m.equipment_id ?? '—')}</TableCell><TableCell>{m.traceable_to ?? 'Ethiopian Metrology Institute'}</TableCell><TableCell className="whitespace-nowrap text-xs">{m.calibration_date?.slice(0, 10) ?? '—'}</TableCell><TableCell className="whitespace-nowrap text-xs">{m.next_due?.slice(0, 10) ?? '—'}</TableCell><TableCell className="font-mono text-xs">{m.certificate_number ?? '—'}</TableCell></TableRow>))}
              {!metrology.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{metrology.isLoading ? 'Loading...' : 'No metrology records.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={metrology.hasNextPage} isFetchingNextPage={metrology.isFetchingNextPage} fetchNextPage={metrology.fetchNextPage} loaded={metrology.rows.length} total={metrology.total} noun="records" />
        </TabsContent>

        <TabsContent value="lab-results" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Lab Name</TableHead><TableHead>Accreditation #</TableHead><TableHead>Sample ID</TableHead><TableHead>Parameter</TableHead><TableHead>Result</TableHead><TableHead>Unit</TableHead><TableHead>Pass</TableHead></TableRow></TableHeader>
            <TableBody>{labResults.rows.map((r) => (<TableRow key={r.id} className="erp-table-row"><TableCell className="font-medium">{r.lab_name}</TableCell><TableCell className="font-mono text-xs">{r.accreditation_number ?? '—'}</TableCell><TableCell className="text-xs">{r.sample_id ?? '—'}</TableCell><TableCell>{r.parameter}</TableCell><TableCell className="tabular-nums">{r.result}</TableCell><TableCell>{r.unit ?? '—'}</TableCell><TableCell>{r.pass ? <Badge variant="success-surface">Pass</Badge> : <Badge variant="destructive-surface">Fail</Badge>}</TableCell></TableRow>))}
              {!labResults.rows.length && <TableRow><TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">{labResults.isLoading ? 'Loading...' : 'No lab results.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={labResults.hasNextPage} isFetchingNextPage={labResults.isFetchingNextPage} fetchNextPage={labResults.fetchNextPage} loaded={labResults.rows.length} total={labResults.total} noun="results" />
        </TabsContent>
      </Tabs>

      {/* Product Standard dialog */}
      <Dialog open={dialog?.type === 'standards' || dialog?.type === 'edit-standard'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{dialog?.data ? 'Edit standard' : 'New product standard'}</DialogTitle><DialogDescription>IES Ethiopian Standards reference.</DialogDescription></DialogHeader>
          <StdForm initial={dialog?.data as ProductStandard | undefined} onDone={() => setDialog(null)} onCancel={() => setDialog(null)} />
        </DialogContent></Dialog>

      {/* ES Mark dialog */}
      <Dialog open={dialog?.type === 'es-marks' || dialog?.type === 'edit-es-mark'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{dialog?.data ? 'Edit ES mark' : 'New ES mark authorization'}</DialogTitle><DialogDescription>Ethiopian Standards mark.</DialogDescription></DialogHeader>
          <EsMarkForm initial={dialog?.data as EsMarkAuthorization | undefined} onDone={() => setDialog(null)} onCancel={() => setDialog(null)} />
        </DialogContent></Dialog>

      {/* Conformity cert dialog */}
      <Dialog open={dialog?.type === 'certificates' || dialog?.type === 'edit-cert'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{dialog?.data ? 'Edit certificate' : 'New conformity certificate'}</DialogTitle><DialogDescription>ECAE conformity certificate.</DialogDescription></DialogHeader>
          <CertForm initial={dialog?.data as ConformityCertificate | undefined} onDone={() => setDialog(null)} onCancel={() => setDialog(null)} />
        </DialogContent></Dialog>

      {/* Metrology dialog */}
      <Dialog open={dialog?.type === 'metrology' || dialog?.type === 'edit-metrology'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{dialog?.data ? 'Edit metrology record' : 'New metrology record'}</DialogTitle><DialogDescription>Traceable calibration record.</DialogDescription></DialogHeader>
          <MetrologyForm initial={dialog?.data as MetrologyRecord | undefined} onDone={() => setDialog(null)} onCancel={() => setDialog(null)} />
        </DialogContent></Dialog>

      {/* Lab result dialog */}
      <Dialog open={dialog?.type === 'lab-results'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New accredited lab result</DialogTitle><DialogDescription>Record from an EAS-accredited lab.</DialogDescription></DialogHeader>
          <LabResultForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} />
        </DialogContent></Dialog>
    </div>
  );
}

function DelBtn({ id, hook, label }: { id: string; hook: () => { mutate: (id: string, opts: { onSuccess: () => void; onError: (e: unknown) => void }) => void }; label: string }) {
  const del = hook();
  return <Button size="sm" variant="ghost" aria-label={label} onClick={(e) => { e.stopPropagation(); if (!confirm('Delete?')) return; del.mutate(id, { onSuccess: () => toast.success('Deleted'), onError: (err) => toast.error(errorMessage(err)) }); }}><Trash2 className="h-3.5 w-3.5" /></Button>;
}

function StdForm({ initial, onDone, onCancel }: { initial?: ProductStandard; onDone: () => void; onCancel: () => void }) {
  const create = useCreateProductStandard(); const update = useUpdateProductStandard();
  const [form, setForm] = useState({ product_id: initial?.product_id ?? '', es_number: initial?.es_number ?? '', title: initial?.title ?? '', revision: initial?.revision ?? '', effective_date: initial?.effective_date?.slice(0, 10) ?? '', company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { product_id: form.product_id, es_number: form.es_number.trim(), title: form.title.trim(), revision: form.revision.trim() || undefined, effective_date: form.effective_date || undefined }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="std-prod">Product ID</Label><Input id="std-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="std-es">ES Number</Label><Input id="std-es" required value={form.es_number} onChange={(e) => setForm((f) => ({ ...f, es_number: e.target.value }))} placeholder="ES 1234" /></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="std-title">Title</Label><Input id="std-title" required value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="std-rev">Revision</Label><Input id="std-rev" value={form.revision} onChange={(e) => setForm((f) => ({ ...f, revision: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="std-eff">Effective Date</Label><DateInput id="std-eff" value={form.effective_date} onChange={(e) => setForm((f) => ({ ...f, effective_date: e.target.value }))} /></div></div>{!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}

function EsMarkForm({ initial, onDone, onCancel }: { initial?: EsMarkAuthorization; onDone: () => void; onCancel: () => void }) {
  const create = useCreateEsMarkAuthorization(); const update = useUpdateEsMarkAuthorization();
  const [form, setForm] = useState({ product_id: initial?.product_id ?? '', es_number: initial?.es_number ?? '', authorization_number: initial?.authorization_number ?? '', issue_date: initial?.issue_date?.slice(0, 10) ?? '', expiry_date: initial?.expiry_date?.slice(0, 10) ?? '', status: initial?.status ?? 'active', company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { product_id: form.product_id, es_number: form.es_number.trim(), authorization_number: form.authorization_number.trim(), issue_date: form.issue_date || undefined, expiry_date: form.expiry_date || undefined, status: form.status }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="esm-prod">Product ID</Label><Input id="esm-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="esm-es">ES Number</Label><Input id="esm-es" required value={form.es_number} onChange={(e) => setForm((f) => ({ ...f, es_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="esm-auth">Authorization #</Label><Input id="esm-auth" required value={form.authorization_number} onChange={(e) => setForm((f) => ({ ...f, authorization_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="esm-status">Status</Label><Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v as typeof form.status }))}><SelectTrigger id="esm-status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="expired">Expired</SelectItem><SelectItem value="suspended">Suspended</SelectItem></SelectContent></Select></div><div className="space-y-1.5"><Label htmlFor="esm-issued">Issue Date</Label><DateInput id="esm-issued" value={form.issue_date} onChange={(e) => setForm((f) => ({ ...f, issue_date: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="esm-exp">Expiry Date</Label><DateInput id="esm-exp" value={form.expiry_date} onChange={(e) => setForm((f) => ({ ...f, expiry_date: e.target.value }))} /></div></div>{!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}

function CertForm({ initial, onDone, onCancel }: { initial?: ConformityCertificate; onDone: () => void; onCancel: () => void }) {
  const create = useCreateConformityCertificate(); const update = useUpdateConformityCertificate();
  const [form, setForm] = useState({ product_id: initial?.product_id ?? '', certificate_number: initial?.certificate_number ?? '', issuing_body: initial?.issuing_body ?? 'ECAE', test_report_number: initial?.test_report_number ?? '', issue_date: initial?.issue_date?.slice(0, 10) ?? '', expiry_date: initial?.expiry_date?.slice(0, 10) ?? '', company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { product_id: form.product_id, certificate_number: form.certificate_number.trim(), issuing_body: form.issuing_body.trim(), test_report_number: form.test_report_number.trim() || undefined, issue_date: form.issue_date || undefined, expiry_date: form.expiry_date || undefined }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="cert-prod">Product ID</Label><Input id="cert-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cert-num">Certificate #</Label><Input id="cert-num" required value={form.certificate_number} onChange={(e) => setForm((f) => ({ ...f, certificate_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cert-body">Issuing Body</Label><Input id="cert-body" value={form.issuing_body} onChange={(e) => setForm((f) => ({ ...f, issuing_body: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cert-tr">Test Report #</Label><Input id="cert-tr" value={form.test_report_number} onChange={(e) => setForm((f) => ({ ...f, test_report_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cert-issued">Issue Date</Label><DateInput id="cert-issued" value={form.issue_date} onChange={(e) => setForm((f) => ({ ...f, issue_date: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cert-exp">Expiry Date</Label><DateInput id="cert-exp" value={form.expiry_date} onChange={(e) => setForm((f) => ({ ...f, expiry_date: e.target.value }))} /></div></div>{!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}

function MetrologyForm({ initial, onDone, onCancel }: { initial?: MetrologyRecord; onDone: () => void; onCancel: () => void }) {
  const create = useCreateMetrologyRecord(); const update = useUpdateMetrologyRecord();
  const [form, setForm] = useState({ instrument_name: initial?.instrument_name ?? '', equipment_id: initial?.equipment_id ?? '', traceable_to: initial?.traceable_to ?? 'Ethiopian Metrology Institute', calibration_date: initial?.calibration_date?.slice(0, 10) ?? '', next_due: initial?.next_due?.slice(0, 10) ?? '', certificate_number: initial?.certificate_number ?? '', company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { instrument_name: form.instrument_name.trim(), equipment_id: form.equipment_id || undefined, traceable_to: form.traceable_to.trim(), calibration_date: form.calibration_date || undefined, next_due: form.next_due || undefined, certificate_number: form.certificate_number.trim() || undefined }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="met-inst">Instrument Name</Label><Input id="met-inst" required value={form.instrument_name} onChange={(e) => setForm((f) => ({ ...f, instrument_name: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="met-eq">Equipment ID</Label><Input id="met-eq" value={form.equipment_id} onChange={(e) => setForm((f) => ({ ...f, equipment_id: e.target.value }))} /></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="met-trace">Traceable To</Label><Input id="met-trace" value={form.traceable_to} onChange={(e) => setForm((f) => ({ ...f, traceable_to: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="met-cal">Calibration Date</Label><DateInput id="met-cal" value={form.calibration_date} onChange={(e) => setForm((f) => ({ ...f, calibration_date: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="met-due">Next Due</Label><DateInput id="met-due" value={form.next_due} onChange={(e) => setForm((f) => ({ ...f, next_due: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="met-cert">Certificate #</Label><Input id="met-cert" value={form.certificate_number} onChange={(e) => setForm((f) => ({ ...f, certificate_number: e.target.value }))} /></div></div>{!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}

function LabResultForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateAccreditedLabResult();
  const [form, setForm] = useState({ lab_name: '', accreditation_number: '', sample_id: '', parameter: '', result: '', unit: '', pass: true });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ lab_name: form.lab_name.trim(), accreditation_number: form.accreditation_number.trim() || undefined, sample_id: form.sample_id.trim() || undefined, parameter: form.parameter.trim(), result: form.result.trim(), unit: form.unit.trim() || undefined, pass: form.pass }); toast.success('Created'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="lr-lab">Lab Name</Label><Input id="lr-lab" required value={form.lab_name} onChange={(e) => setForm((f) => ({ ...f, lab_name: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="lr-acc">Accreditation #</Label><Input id="lr-acc" value={form.accreditation_number} onChange={(e) => setForm((f) => ({ ...f, accreditation_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="lr-sample">Sample ID</Label><Input id="lr-sample" value={form.sample_id} onChange={(e) => setForm((f) => ({ ...f, sample_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="lr-param">Parameter</Label><Input id="lr-param" required value={form.parameter} onChange={(e) => setForm((f) => ({ ...f, parameter: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="lr-res">Result</Label><Input id="lr-res" required value={form.result} onChange={(e) => setForm((f) => ({ ...f, result: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="lr-unit">Unit</Label><Input id="lr-unit" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} /></div></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create'}</Button></div></form>);
}
