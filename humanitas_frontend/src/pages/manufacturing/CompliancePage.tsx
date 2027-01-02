import { useEffect, useRef, useState } from 'react';
import { CheckCircle, ClipboardList, FileText, Plus, Search, ShieldCheck, Thermometer, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useBatchRecords, useCreateBatchRecord, useUpdateBatchRecord, useApproveBatchRecord,
  useCleaningLogs, useCreateCleaningLog, useVerifyCleaningLog,
  useEnvironmentalMonitoring, useAddEnvironmentalReading,
  useCalibrationRecords, useCreateCalibrationRecord, useUpdateCalibrationRecord,
  useProductRegistrations, useCreateProductRegistration, useUpdateProductRegistration,
  useDeviationLogs, useCreateDeviationLog, useUpdateDeviationLog, useResolveDeviationLog,
  type BatchRecord, type CalibrationRecord, type ProductRegistration, type DeviationLog,
} from '@/hooks/useManufacturing';

const ALL = '__all__';
const GMP_BADGE: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'destructive-surface' | 'secondary' }> = {
  draft: { label: 'Draft', variant: 'secondary' }, in_review: { label: 'In Review', variant: 'warning-surface' }, approved: { label: 'Approved', variant: 'success-surface' }, rejected: { label: 'Rejected', variant: 'destructive-surface' },
};
const DEV_SEVERITY: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'destructive-surface' | 'secondary' }> = {
  minor: { label: 'Minor', variant: 'secondary' }, major: { label: 'Major', variant: 'warning-surface' }, critical: { label: 'Critical', variant: 'destructive-surface' },
};
const DEV_STATUS: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'destructive-surface' | 'secondary' }> = {
  open: { label: 'Open', variant: 'destructive-surface' }, investigating: { label: 'Investigating', variant: 'warning-surface' }, resolved: { label: 'Resolved', variant: 'success-surface' }, closed: { label: 'Closed', variant: 'secondary' },
};
const REG_STATUS: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'destructive-surface' | 'secondary' }> = {
  pending: { label: 'Pending', variant: 'warning-surface' }, approved: { label: 'Approved', variant: 'success-surface' }, renewal: { label: 'Renewal', variant: 'secondary' },
};

export default function CompliancePage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState('batch');
  const [statusFilter] = useState<string>(ALL);
  const [dialogState, setDialogState] = useState<{ type: string; data?: unknown } | null>(null);

  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(t); }, [search]);

  const filters = { search: term || undefined, status: statusFilter !== ALL ? statusFilter : undefined };
  const batches = useBatchRecords(filters);
  const cleaning = useCleaningLogs(filters);
  const environmental = useEnvironmentalMonitoring(filters);
  const calibration = useCalibrationRecords(filters);
  const registrations = useProductRegistrations(filters);
  const deviations = useDeviationLogs(filters);

  useShortcuts([
    { keys: '/', description: 'Search compliance', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_compliance_records') ? [{ keys: 'n', description: 'New record', group: 'Manufacturing', run: () => setDialogState({ type: tab }) }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="EFDA Compliance" description="GMP, GDP, GSP records — batch records, cleaning, environmental monitoring, calibration, product registration and deviations."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Compliance' }]}
        actions={hasPermission('create_compliance_records') ? <Button onClick={() => setDialogState({ type: tab })} title={shortcutHint('New', 'n')}><Plus className="mr-2 h-4 w-4" /> New</Button> : undefined}
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search" aria-label="Search compliance" title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="batch"><ClipboardList className="mr-1.5 h-4 w-4" />Batch Records</TabsTrigger>
          <TabsTrigger value="cleaning"><CheckCircle className="mr-1.5 h-4 w-4" />Cleaning Logs</TabsTrigger>
          <TabsTrigger value="environmental"><Thermometer className="mr-1.5 h-4 w-4" />Environmental</TabsTrigger>
          <TabsTrigger value="calibration"><ShieldCheck className="mr-1.5 h-4 w-4" />Calibration</TabsTrigger>
          <TabsTrigger value="registrations"><FileText className="mr-1.5 h-4 w-4" />Registrations</TabsTrigger>
          <TabsTrigger value="deviations"><AlertTriangle className="mr-1.5 h-4 w-4" />Deviations</TabsTrigger>
        </TabsList>

        <TabsContent value="batch" className="mt-4">
          <div className="rounded-lg border"><Table>
            <TableHeader className="erp-table-header"><TableRow><TableHead>Batch</TableHead><TableHead>Product</TableHead><TableHead>MO</TableHead><TableHead>Status</TableHead><TableHead>Date</TableHead><TableHead>Approved By</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {batches.rows.map((b) => { const badge = GMP_BADGE[b.gmp_status] ?? GMP_BADGE.draft; return (
                <TableRow key={b.id} className="erp-table-row cursor-pointer" onClick={() => setDialogState({ type: 'edit-batch', data: b })}>
                  <TableCell className="font-mono text-xs">{b.batch_number}</TableCell>
                  <TableCell className="font-medium">{b.product_name ?? b.product_id}</TableCell>
                  <TableCell className="font-mono text-xs">{(b as any).mo_name ?? b.mo_id ?? '—'}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{b.production_date?.slice(0, 10) ?? '—'}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{(b as any).approved_by_name ?? '—'}</TableCell>
                  <TableCell className="text-right">{hasPermission('approve_compliance_records') && b.gmp_status !== 'approved' && <ApproveBatchBtn id={b.id} />}</TableCell>
                </TableRow>
              ); })}
              {!batches.rows.length && <TableRow><TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">{batches.isLoading ? 'Loading...' : 'No batch records.'}</TableCell></TableRow>}
            </TableBody>
          </Table></div>
          <LoadMore hasNextPage={batches.hasNextPage} isFetchingNextPage={batches.isFetchingNextPage} fetchNextPage={batches.fetchNextPage} loaded={batches.rows.length} total={batches.total} noun="records" />
        </TabsContent>

        <TabsContent value="cleaning" className="mt-4">
          <div className="rounded-lg border"><Table>
            <TableHeader className="erp-table-header"><TableRow><TableHead>Area</TableHead><TableHead>Equipment</TableHead><TableHead>Type</TableHead><TableHead>Performed By</TableHead><TableHead>Verified</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {cleaning.rows.map((c) => (
                <TableRow key={c.id} className="erp-table-row">
                  <TableCell className="font-medium">{c.area}</TableCell>
                  <TableCell>{(c as any).equipment_name ?? c.equipment_id ?? '—'}</TableCell>
                  <TableCell><Badge variant="secondary">{c.cleaning_type}</Badge></TableCell>
                  <TableCell>{(c as any).performed_by_name ?? '—'}</TableCell>
                  <TableCell>{c.verified ? <Badge variant="success-surface">Verified</Badge> : <Badge variant="warning-surface">Pending</Badge>}</TableCell>
                  <TableCell className="text-right">{hasPermission('approve_compliance_records') && !c.verified && <VerifyCleaningBtn id={c.id} />}</TableCell>
                </TableRow>
              ))}
              {!cleaning.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{cleaning.isLoading ? 'Loading...' : 'No cleaning logs.'}</TableCell></TableRow>}
            </TableBody>
          </Table></div>
          <LoadMore hasNextPage={cleaning.hasNextPage} isFetchingNextPage={cleaning.isFetchingNextPage} fetchNextPage={cleaning.fetchNextPage} loaded={cleaning.rows.length} total={cleaning.total} noun="logs" />
        </TabsContent>

        <TabsContent value="environmental" className="mt-4">
          <div className="rounded-lg border"><Table>
            <TableHeader className="erp-table-header"><TableRow><TableHead>Location</TableHead><TableHead>Parameter</TableHead><TableHead className="text-right">Value</TableHead><TableHead>Unit</TableHead><TableHead>Time</TableHead><TableHead>In Spec</TableHead></TableRow></TableHeader>
            <TableBody>
              {environmental.rows.map((e) => (
                <TableRow key={e.id} className="erp-table-row">
                  <TableCell className="font-medium">{e.location}</TableCell>
                  <TableCell>{e.parameter}</TableCell>
                  <TableCell className="text-right tabular-nums">{e.value}</TableCell>
                  <TableCell>{e.unit ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{e.reading_time?.slice(0, 16).replace('T', ' ')}</TableCell>
                  <TableCell>{e.in_spec ? <Badge variant="success-surface">Yes</Badge> : <Badge variant="destructive-surface">No</Badge>}</TableCell>
                </TableRow>
              ))}
              {!environmental.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{environmental.isLoading ? 'Loading...' : 'No readings.'}</TableCell></TableRow>}
            </TableBody>
          </Table></div>
          <LoadMore hasNextPage={environmental.hasNextPage} isFetchingNextPage={environmental.isFetchingNextPage} fetchNextPage={environmental.fetchNextPage} loaded={environmental.rows.length} total={environmental.total} noun="readings" />
        </TabsContent>

        <TabsContent value="calibration" className="mt-4">
          <div className="rounded-lg border"><Table>
            <TableHeader className="erp-table-header"><TableRow><TableHead>Instrument</TableHead><TableHead>Equipment</TableHead><TableHead>Standard</TableHead><TableHead>Result</TableHead><TableHead>Calibrated By</TableHead><TableHead>Next Due</TableHead></TableRow></TableHeader>
            <TableBody>
              {calibration.rows.map((c) => (
                <TableRow key={c.id} className="erp-table-row cursor-pointer" onClick={() => setDialogState({ type: 'edit-calibration', data: c })}>
                  <TableCell className="font-medium">{c.instrument_name}</TableCell>
                  <TableCell>{(c as any).equipment_name ?? c.equipment_id ?? '—'}</TableCell>
                  <TableCell>{c.standard_used ?? '—'}</TableCell>
                  <TableCell><Badge variant={c.result === 'pass' ? 'success-surface' : c.result === 'fail' ? 'destructive-surface' : 'warning-surface'}>{c.result}</Badge></TableCell>
                  <TableCell className="text-xs text-muted-foreground">{(c as any).calibrated_by_name ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{c.next_due_date?.slice(0, 10) ?? '—'}</TableCell>
                </TableRow>
              ))}
              {!calibration.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{calibration.isLoading ? 'Loading...' : 'No calibration records.'}</TableCell></TableRow>}
            </TableBody>
          </Table></div>
          <LoadMore hasNextPage={calibration.hasNextPage} isFetchingNextPage={calibration.isFetchingNextPage} fetchNextPage={calibration.fetchNextPage} loaded={calibration.rows.length} total={calibration.total} noun="records" />
        </TabsContent>

        <TabsContent value="registrations" className="mt-4">
          <div className="rounded-lg border"><Table>
            <TableHeader className="erp-table-header"><TableRow><TableHead>Product</TableHead><TableHead>Reg. Number</TableHead><TableHead>Authority</TableHead><TableHead>Category</TableHead><TableHead>Status</TableHead><TableHead>Issued</TableHead><TableHead>Expires</TableHead></TableRow></TableHeader>
            <TableBody>
              {registrations.rows.map((r) => { const badge = REG_STATUS[r.status] ?? REG_STATUS.pending; return (
                <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => setDialogState({ type: 'edit-registration', data: r })}>
                  <TableCell className="font-medium">{r.product_name ?? r.product_id}</TableCell>
                  <TableCell className="font-mono text-xs">{r.registration_number}</TableCell>
                  <TableCell>{r.authority ?? 'EFDA'}</TableCell>
                  <TableCell>{r.category ?? '—'}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{r.issue_date?.slice(0, 10) ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{r.expiry_date?.slice(0, 10) ?? '—'}</TableCell>
                </TableRow>
              ); })}
              {!registrations.rows.length && <TableRow><TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">{registrations.isLoading ? 'Loading...' : 'No registrations.'}</TableCell></TableRow>}
            </TableBody>
          </Table></div>
          <LoadMore hasNextPage={registrations.hasNextPage} isFetchingNextPage={registrations.isFetchingNextPage} fetchNextPage={registrations.fetchNextPage} loaded={registrations.rows.length} total={registrations.total} noun="registrations" />
        </TabsContent>

        <TabsContent value="deviations" className="mt-4">
          <div className="rounded-lg border"><Table>
            <TableHeader className="erp-table-header"><TableRow><TableHead>Batch</TableHead><TableHead>Severity</TableHead><TableHead>Description</TableHead><TableHead>Status</TableHead><TableHead>Resolution Date</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {deviations.rows.map((d) => { const sev = DEV_SEVERITY[d.severity] ?? DEV_SEVERITY.minor; const st = DEV_STATUS[d.status] ?? DEV_STATUS.open; return (
                <TableRow key={d.id} className="erp-table-row cursor-pointer" onClick={() => setDialogState({ type: 'edit-deviation', data: d })}>
                  <TableCell className="font-mono text-xs">{d.batch_number ?? '—'}</TableCell>
                  <TableCell><Badge variant={sev.variant}>{sev.label}</Badge></TableCell>
                  <TableCell className="max-w-[300px] truncate">{d.description}</TableCell>
                  <TableCell><Badge variant={st.variant}>{st.label}</Badge></TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{d.resolution_date?.slice(0, 10) ?? '—'}</TableCell>
                  <TableCell className="text-right">{hasPermission('approve_compliance_records') && (d.status === 'open' || d.status === 'investigating') && <ResolveDevBtn id={d.id} />}</TableCell>
                </TableRow>
              ); })}
              {!deviations.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{deviations.isLoading ? 'Loading...' : 'No deviations.'}</TableCell></TableRow>}
            </TableBody>
          </Table></div>
          <LoadMore hasNextPage={deviations.hasNextPage} isFetchingNextPage={deviations.isFetchingNextPage} fetchNextPage={deviations.fetchNextPage} loaded={deviations.rows.length} total={deviations.total} noun="deviations" />
        </TabsContent>
      </Tabs>

      {/* Generic create dialogs */}
      <Dialog open={dialogState?.type === 'batch' || dialogState?.type === 'edit-batch'} onOpenChange={(o) => !o && setDialogState(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{dialogState?.data ? 'Edit batch record' : 'New batch record'}</DialogTitle><DialogDescription>GMP electronic batch record.</DialogDescription></DialogHeader>
          <BatchRecordForm initial={dialogState?.data as BatchRecord | undefined} onDone={() => setDialogState(null)} onCancel={() => setDialogState(null)} />
        </DialogContent>
      </Dialog>
      <Dialog open={dialogState?.type === 'cleaning'} onOpenChange={(o) => !o && setDialogState(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>New cleaning log</DialogTitle><DialogDescription>Record cleaning / line clearance.</DialogDescription></DialogHeader>
          <CleaningLogForm onDone={() => setDialogState(null)} onCancel={() => setDialogState(null)} />
        </DialogContent>
      </Dialog>
      <Dialog open={dialogState?.type === 'environmental'} onOpenChange={(o) => !o && setDialogState(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>New reading</DialogTitle><DialogDescription>Record an environmental monitoring reading.</DialogDescription></DialogHeader>
          <EnvReadingForm onDone={() => setDialogState(null)} onCancel={() => setDialogState(null)} />
        </DialogContent>
      </Dialog>
      <Dialog open={dialogState?.type === 'calibration' || dialogState?.type === 'edit-calibration'} onOpenChange={(o) => !o && setDialogState(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{dialogState?.data ? 'Edit calibration' : 'New calibration record'}</DialogTitle><DialogDescription>Equipment calibration.</DialogDescription></DialogHeader>
          <CalibrationForm initial={dialogState?.data as CalibrationRecord | undefined} onDone={() => setDialogState(null)} onCancel={() => setDialogState(null)} />
        </DialogContent>
      </Dialog>
      <Dialog open={dialogState?.type === 'registrations' || dialogState?.type === 'edit-registration'} onOpenChange={(o) => !o && setDialogState(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{dialogState?.data ? 'Edit registration' : 'New product registration'}</DialogTitle><DialogDescription>EFDA product marketing authorization.</DialogDescription></DialogHeader>
          <RegistrationForm initial={dialogState?.data as ProductRegistration | undefined} onDone={() => setDialogState(null)} onCancel={() => setDialogState(null)} />
        </DialogContent>
      </Dialog>
      <Dialog open={dialogState?.type === 'deviations' || dialogState?.type === 'edit-deviation'} onOpenChange={(o) => !o && setDialogState(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{dialogState?.data ? 'Edit deviation' : 'New deviation'}</DialogTitle><DialogDescription>Report a manufacturing deviation.</DialogDescription></DialogHeader>
          <DeviationForm initial={dialogState?.data as DeviationLog | undefined} onDone={() => setDialogState(null)} onCancel={() => setDialogState(null)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ApproveBatchBtn({ id }: { id: string }) {
  const approve = useApproveBatchRecord();
  return <Button size="sm" variant="outline" aria-label="Approve batch record" onClick={(e) => { e.stopPropagation(); approve.mutate(id, { onSuccess: () => toast.success('Approved'), onError: (err) => toast.error(errorMessage(err)) }); }}><CheckCircle className="mr-1 h-3 w-3" />Approve</Button>;
}

function VerifyCleaningBtn({ id }: { id: string }) {
  const verify = useVerifyCleaningLog();
  return <Button size="sm" variant="outline" aria-label="Verify cleaning log" onClick={(e) => { e.stopPropagation(); verify.mutate({ id }, { onSuccess: () => toast.success('Verified'), onError: (err) => toast.error(errorMessage(err)) }); }}>Verify</Button>;
}

function ResolveDevBtn({ id }: { id: string }) {
  const resolve = useResolveDeviationLog();
  return <Button size="sm" variant="outline" aria-label="Resolve deviation" onClick={(e) => { e.stopPropagation(); resolve.mutate({ id }, { onSuccess: () => toast.success('Resolved'), onError: (err) => toast.error(errorMessage(err)) }); }}>Resolve</Button>;
}

function BatchRecordForm({ initial, onDone, onCancel }: { initial?: BatchRecord; onDone: () => void; onCancel: () => void }) {
  const create = useCreateBatchRecord();
  const update = useUpdateBatchRecord();
  const [form, setForm] = useState({ batch_number: initial?.batch_number ?? '', product_id: initial?.product_id ?? '', mo_id: initial?.mo_id ?? '', production_date: initial?.production_date?.slice(0, 10) ?? '', environmental_conditions: initial?.environmental_conditions ?? '', company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { batch_number: form.batch_number.trim(), product_id: form.product_id, mo_id: form.mo_id || undefined, production_date: form.production_date || undefined, environmental_conditions: form.environmental_conditions.trim() || undefined }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="br-batch">Batch Number</Label><Input id="br-batch" required value={form.batch_number} onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="br-prod">Product ID</Label><Input id="br-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="br-mo">MO ID</Label><Input id="br-mo" value={form.mo_id} onChange={(e) => setForm((f) => ({ ...f, mo_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="br-date">Production Date</Label><DateInput id="br-date" value={form.production_date} onChange={(e) => setForm((f) => ({ ...f, production_date: e.target.value }))} /></div></div><div className="space-y-1.5"><Label htmlFor="br-env">Environmental Conditions</Label><Textarea id="br-env" rows={2} value={form.environmental_conditions} onChange={(e) => setForm((f) => ({ ...f, environmental_conditions: e.target.value }))} /></div>{!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}

function CleaningLogForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateCleaningLog();
  const [form, setForm] = useState({ area: '', equipment_id: '', cleaning_type: 'routine', procedure: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ area: form.area.trim(), equipment_id: form.equipment_id || undefined, cleaning_type: form.cleaning_type, procedure: form.procedure.trim() || undefined }); toast.success('Created'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="cl-area">Area</Label><Input id="cl-area" required value={form.area} onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cl-eq">Equipment ID</Label><Input id="cl-eq" value={form.equipment_id} onChange={(e) => setForm((f) => ({ ...f, equipment_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cl-type">Type</Label><Select value={form.cleaning_type} onValueChange={(v) => setForm((f) => ({ ...f, cleaning_type: v }))}><SelectTrigger id="cl-type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="routine">Routine</SelectItem><SelectItem value="deep">Deep</SelectItem><SelectItem value="line_clearance">Line Clearance</SelectItem></SelectContent></Select></div></div><div className="space-y-1.5"><Label htmlFor="cl-proc">Procedure</Label><Textarea id="cl-proc" rows={3} value={form.procedure} onChange={(e) => setForm((f) => ({ ...f, procedure: e.target.value }))} /></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create'}</Button></div></form>);
}

function EnvReadingForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useAddEnvironmentalReading();
  const [form, setForm] = useState({ location: '', parameter: 'temperature', value: '', unit: '', in_spec: true });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ location: form.location.trim(), parameter: form.parameter, value: form.value.trim(), unit: form.unit.trim() || undefined, in_spec: form.in_spec }); toast.success('Recorded'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="env-loc">Location</Label><Input id="env-loc" required value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="env-param">Parameter</Label><Select value={form.parameter} onValueChange={(v) => setForm((f) => ({ ...f, parameter: v }))}><SelectTrigger id="env-param"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="temperature">Temperature</SelectItem><SelectItem value="humidity">Humidity</SelectItem><SelectItem value="particulate">Particulate</SelectItem><SelectItem value="pressure_diff">Pressure Diff</SelectItem></SelectContent></Select></div><div className="space-y-1.5"><Label htmlFor="env-val">Value</Label><Input id="env-val" type="number" step="any" required value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="env-unit">Unit</Label><Input id="env-unit" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} /></div></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Recording...' : 'Record'}</Button></div></form>);
}

function CalibrationForm({ initial, onDone, onCancel }: { initial?: CalibrationRecord; onDone: () => void; onCancel: () => void }) {
  const create = useCreateCalibrationRecord();
  const update = useUpdateCalibrationRecord();
  const [form, setForm] = useState({ equipment_id: initial?.equipment_id ?? '', instrument_name: initial?.instrument_name ?? '', standard_used: initial?.standard_used ?? '', result: initial?.result ?? 'pass', next_due_date: initial?.next_due_date?.slice(0, 10) ?? '', company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { equipment_id: form.equipment_id || undefined, instrument_name: form.instrument_name.trim(), standard_used: form.standard_used.trim() || undefined, result: form.result, next_due_date: form.next_due_date || undefined }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="cal-inst">Instrument Name</Label><Input id="cal-inst" required value={form.instrument_name} onChange={(e) => setForm((f) => ({ ...f, instrument_name: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cal-eq">Equipment ID</Label><Input id="cal-eq" value={form.equipment_id} onChange={(e) => setForm((f) => ({ ...f, equipment_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cal-std">Standard Used</Label><Input id="cal-std" value={form.standard_used} onChange={(e) => setForm((f) => ({ ...f, standard_used: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cal-result">Result</Label><Select value={form.result} onValueChange={(v) => setForm((f) => ({ ...f, result: v }))}><SelectTrigger id="cal-result"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pass">Pass</SelectItem><SelectItem value="fail">Fail</SelectItem><SelectItem value="adjusted">Adjusted</SelectItem></SelectContent></Select></div><div className="space-y-1.5"><Label htmlFor="cal-due">Next Due Date</Label><DateInput id="cal-due" value={form.next_due_date} onChange={(e) => setForm((f) => ({ ...f, next_due_date: e.target.value }))} /></div></div>{!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}

function RegistrationForm({ initial, onDone, onCancel }: { initial?: ProductRegistration; onDone: () => void; onCancel: () => void }) {
  const create = useCreateProductRegistration();
  const update = useUpdateProductRegistration();
  const [form, setForm] = useState({ product_id: initial?.product_id ?? '', registration_number: initial?.registration_number ?? '', authority: initial?.authority ?? 'EFDA', category: initial?.category ?? '', status: (initial?.status ?? 'pending') as ProductRegistration['status'], issue_date: initial?.issue_date?.slice(0, 10) ?? '', expiry_date: initial?.expiry_date?.slice(0, 10) ?? '', company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { product_id: form.product_id, registration_number: form.registration_number.trim(), authority: form.authority.trim(), category: form.category.trim() || undefined, status: form.status, issue_date: form.issue_date || undefined, expiry_date: form.expiry_date || undefined }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="reg-prod">Product ID</Label><Input id="reg-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="reg-num">Registration Number</Label><Input id="reg-num" required value={form.registration_number} onChange={(e) => setForm((f) => ({ ...f, registration_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="reg-auth">Authority</Label><Input id="reg-auth" value={form.authority} onChange={(e) => setForm((f) => ({ ...f, authority: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="reg-cat">Category</Label><Input id="reg-cat" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="reg-status">Status</Label><Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v as ProductRegistration['status'] }))}><SelectTrigger id="reg-status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pending">Pending</SelectItem><SelectItem value="approved">Approved</SelectItem><SelectItem value="renewal">Renewal</SelectItem></SelectContent></Select></div><div className="space-y-1.5"><Label htmlFor="reg-issued">Issue Date</Label><DateInput id="reg-issued" value={form.issue_date} onChange={(e) => setForm((f) => ({ ...f, issue_date: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="reg-exp">Expiry Date</Label><DateInput id="reg-exp" value={form.expiry_date} onChange={(e) => setForm((f) => ({ ...f, expiry_date: e.target.value }))} /></div></div>{!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}

function DeviationForm({ initial, onDone, onCancel }: { initial?: DeviationLog; onDone: () => void; onCancel: () => void }) {
  const create = useCreateDeviationLog();
  const update = useUpdateDeviationLog();
  const [form, setForm] = useState({ batch_number: initial?.batch_number ?? '', severity: (initial?.severity ?? 'minor') as DeviationLog['severity'], description: initial?.description ?? '', root_cause: initial?.root_cause ?? '', corrective_action: initial?.corrective_action ?? '', company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { batch_number: form.batch_number.trim() || undefined, severity: form.severity, description: form.description.trim(), root_cause: form.root_cause.trim() || undefined, corrective_action: form.corrective_action.trim() || undefined }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="dv-batch">Batch Number</Label><Input id="dv-batch" value={form.batch_number} onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="dv-sev">Severity</Label><Select value={form.severity} onValueChange={(v) => setForm((f) => ({ ...f, severity: v as DeviationLog['severity'] }))}><SelectTrigger id="dv-sev"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="minor">Minor</SelectItem><SelectItem value="major">Major</SelectItem><SelectItem value="critical">Critical</SelectItem></SelectContent></Select></div></div><div className="space-y-1.5"><Label htmlFor="dv-desc">Description</Label><Textarea id="dv-desc" rows={3} required value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="dv-root">Root Cause</Label><Textarea id="dv-root" rows={2} value={form.root_cause} onChange={(e) => setForm((f) => ({ ...f, root_cause: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="dv-ca">Corrective Action</Label><Textarea id="dv-ca" rows={2} value={form.corrective_action} onChange={(e) => setForm((f) => ({ ...f, corrective_action: e.target.value }))} /></div>{!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}
