import { useEffect, useRef, useState } from 'react';
import { Building2, Droplets, FileText, Plus, Search, Send } from 'lucide-react';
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
  useParkRegistrations, useCreateParkRegistration, useUpdateParkRegistration,
  useParkReports, useCreateParkReport, useUpdateParkReport, useSubmitParkReport,
  useEffluentLogs, useCreateEffluentLog,
  type ParkRegistration, type ParkReport,
} from '@/hooks/useManufacturing';

const REPORT_STATUS: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'secondary' }> = {
  draft: { label: 'Draft', variant: 'secondary' }, submitted: { label: 'Submitted', variant: 'success-surface' },
};

export default function IndustrialParksPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState('registrations');
  const [dialog, setDialog] = useState<{ type: string; data?: unknown } | null>(null);

  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  const filters = { search: term || undefined };
  const regs = useParkRegistrations(filters);
  const reports = useParkReports(filters);
  const effluent = useEffluentLogs(filters);

  useShortcuts([
    { keys: '/', description: 'Search parks', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_park_operations') ? [{ keys: 'n', description: 'New', group: 'Manufacturing', run: () => setDialog({ type: tab }) }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Industrial Parks" description="Park registrations, reporting and environmental effluent monitoring."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Industrial Parks' }]}
        actions={hasPermission('create_park_operations') ? <Button onClick={() => setDialog({ type: tab })} title={shortcutHint('New', 'n')}><Plus className="mr-2 h-4 w-4" /> New</Button> : undefined}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-3"><div className="relative w-full max-w-sm"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input ref={searchRef} className="pl-8" placeholder="Search" aria-label="Search parks" title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="registrations"><Building2 className="mr-1.5 h-4 w-4" />Registrations</TabsTrigger>
          <TabsTrigger value="reports"><FileText className="mr-1.5 h-4 w-4" />Reports</TabsTrigger>
          <TabsTrigger value="effluent"><Droplets className="mr-1.5 h-4 w-4" />Effluent Logs</TabsTrigger>
        </TabsList>

        <TabsContent value="registrations" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Park Name</TableHead><TableHead>Reg. Number</TableHead><TableHead>Zone</TableHead><TableHead>Date</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>
              {regs.rows.map((r) => (
                <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => setDialog({ type: 'edit-reg', data: r })}>
                  <TableCell className="font-medium">{r.park_name}</TableCell><TableCell className="font-mono text-xs">{r.registration_number}</TableCell>
                  <TableCell>{r.zone ?? '—'}</TableCell><TableCell className="whitespace-nowrap text-xs">{r.registration_date?.slice(0, 10) ?? '—'}</TableCell>
                  <TableCell><Badge variant={r.status === 'active' ? 'success-surface' : 'secondary'}>{r.status}</Badge></TableCell>
                </TableRow>
              ))}
              {!regs.rows.length && <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">{regs.isLoading ? 'Loading...' : 'No registrations.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={regs.hasNextPage} isFetchingNextPage={regs.isFetchingNextPage} fetchNextPage={regs.fetchNextPage} loaded={regs.rows.length} total={regs.total} noun="registrations" />
        </TabsContent>

        <TabsContent value="reports" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Park</TableHead><TableHead>Period</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {reports.rows.map((r) => { const badge = REPORT_STATUS[r.status] ?? REPORT_STATUS.draft; return (
                <TableRow key={r.id} className="erp-table-row cursor-pointer" onClick={() => setDialog({ type: 'edit-report', data: r })}>
                  <TableCell className="font-medium">{r.park_name ?? r.park_id}</TableCell><TableCell className="font-mono text-xs">{r.period}</TableCell>
                  <TableCell>{r.report_type}</TableCell><TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell className="text-right">{hasPermission('submit_park_reports') && r.status === 'draft' && <SubmitReportBtn id={r.id} />}</TableCell>
                </TableRow>
              ); })}
              {!reports.rows.length && <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">{reports.isLoading ? 'Loading...' : 'No reports.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={reports.hasNextPage} isFetchingNextPage={reports.isFetchingNextPage} fetchNextPage={reports.fetchNextPage} loaded={reports.rows.length} total={reports.total} noun="reports" />
        </TabsContent>

        <TabsContent value="effluent" className="mt-4">
          <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Park</TableHead><TableHead>Parameter</TableHead><TableHead className="text-right">Value</TableHead><TableHead>Unit</TableHead><TableHead className="text-right">Limit</TableHead><TableHead>Compliance</TableHead><TableHead>Date</TableHead></TableRow></TableHeader>
            <TableBody>
              {effluent.rows.map((e) => (
                <TableRow key={e.id} className="erp-table-row">
                  <TableCell className="font-medium">{e.park_name ?? e.park_id}</TableCell><TableCell>{e.parameter}</TableCell>
                  <TableCell className="text-right tabular-nums">{e.value}</TableCell><TableCell>{e.unit ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{e.limit_value ?? '—'}</TableCell>
                  <TableCell>{e.in_compliance ? <Badge variant="success-surface">Compliant</Badge> : <Badge variant="destructive-surface">Non-compliant</Badge>}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{e.sample_date?.slice(0, 10) ?? '—'}</TableCell>
                </TableRow>
              ))}
              {!effluent.rows.length && <TableRow><TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">{effluent.isLoading ? 'Loading...' : 'No effluent logs.'}</TableCell></TableRow>}
            </TableBody></Table></div>
          <LoadMore hasNextPage={effluent.hasNextPage} isFetchingNextPage={effluent.isFetchingNextPage} fetchNextPage={effluent.fetchNextPage} loaded={effluent.rows.length} total={effluent.total} noun="logs" />
        </TabsContent>
      </Tabs>

      <Dialog open={dialog?.type === 'registrations' || dialog?.type === 'edit-reg'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{dialog?.data ? 'Edit registration' : 'New park registration'}</DialogTitle><DialogDescription>Register an industrial park operation.</DialogDescription></DialogHeader>
          <RegForm initial={dialog?.data as ParkRegistration | undefined} onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
      <Dialog open={dialog?.type === 'reports' || dialog?.type === 'edit-report'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{dialog?.data ? 'Edit report' : 'New park report'}</DialogTitle><DialogDescription>Create a periodic park report.</DialogDescription></DialogHeader>
          <ReportForm initial={dialog?.data as ParkReport | undefined} onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
      <Dialog open={dialog?.type === 'effluent'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New effluent log</DialogTitle><DialogDescription>Record an effluent monitoring sample.</DialogDescription></DialogHeader>
          <EffluentForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
    </div>
  );
}

function SubmitReportBtn({ id }: { id: string }) {
  const submit = useSubmitParkReport();
  return <Button size="sm" variant="outline" aria-label="Submit report" onClick={(e) => { e.stopPropagation(); submit.mutate(id, { onSuccess: () => toast.success('Submitted'), onError: (err) => toast.error(errorMessage(err)) }); }}><Send className="mr-1 h-3 w-3" />Submit</Button>;
}

function RegForm({ initial, onDone, onCancel }: { initial?: ParkRegistration; onDone: () => void; onCancel: () => void }) {
  const create = useCreateParkRegistration(); const update = useUpdateParkRegistration();
  const [form, setForm] = useState({ park_name: initial?.park_name ?? '', registration_number: initial?.registration_number ?? '', zone: initial?.zone ?? '', registration_date: initial?.registration_date?.slice(0, 10) ?? '', status: initial?.status ?? 'active', company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { park_name: form.park_name.trim(), registration_number: form.registration_number.trim(), zone: form.zone.trim() || undefined, registration_date: form.registration_date || undefined, status: form.status }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="pk-name">Park Name</Label><Input id="pk-name" required value={form.park_name} onChange={(e) => setForm((f) => ({ ...f, park_name: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="pk-reg">Reg. Number</Label><Input id="pk-reg" required value={form.registration_number} onChange={(e) => setForm((f) => ({ ...f, registration_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="pk-zone">Zone</Label><Input id="pk-zone" value={form.zone} onChange={(e) => setForm((f) => ({ ...f, zone: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="pk-date">Date</Label><DateInput id="pk-date" value={form.registration_date} onChange={(e) => setForm((f) => ({ ...f, registration_date: e.target.value }))} /></div></div>{!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}<div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}

function ReportForm({ initial, onDone, onCancel }: { initial?: ParkReport; onDone: () => void; onCancel: () => void }) {
  const create = useCreateParkReport(); const update = useUpdateParkReport();
  const [form, setForm] = useState({ park_id: initial?.park_id ?? '', period: initial?.period ?? '', report_type: initial?.report_type ?? 'monthly', production_data: initial?.production_data ?? '', environmental_data: initial?.environmental_data ?? '' });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => { e.preventDefault(); const body = { park_id: form.park_id, period: form.period.trim(), report_type: form.report_type, production_data: form.production_data.trim() || undefined, environmental_data: form.environmental_data.trim() || undefined }; try { if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); } else { await create.mutateAsync(body); toast.success('Created'); } onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="rp-park">Park ID</Label><Input id="rp-park" required value={form.park_id} onChange={(e) => setForm((f) => ({ ...f, park_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="rp-period">Period</Label><Input id="rp-period" required value={form.period} onChange={(e) => setForm((f) => ({ ...f, period: e.target.value }))} placeholder="2027-Q1" /></div><div className="space-y-1.5"><Label htmlFor="rp-type">Type</Label><Select value={form.report_type} onValueChange={(v) => setForm((f) => ({ ...f, report_type: v as typeof form.report_type }))}><SelectTrigger id="rp-type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="monthly">Monthly</SelectItem><SelectItem value="quarterly">Quarterly</SelectItem><SelectItem value="annual">Annual</SelectItem></SelectContent></Select></div></div><div className="space-y-1.5"><Label htmlFor="rp-prod">Production Data</Label><Textarea id="rp-prod" rows={2} value={form.production_data} onChange={(e) => setForm((f) => ({ ...f, production_data: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="rp-env">Environmental Data</Label><Textarea id="rp-env" rows={2} value={form.environmental_data} onChange={(e) => setForm((f) => ({ ...f, environmental_data: e.target.value }))} /></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div></form>);
}

function EffluentForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateEffluentLog();
  const [form, setForm] = useState({ park_id: '', parameter: '', value: '', unit: '', limit_value: '', sample_date: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ park_id: form.park_id, parameter: form.parameter.trim(), value: form.value, unit: form.unit.trim() || undefined, limit_value: form.limit_value || undefined, sample_date: form.sample_date || undefined }); toast.success('Recorded'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="ef-park">Park ID</Label><Input id="ef-park" required value={form.park_id} onChange={(e) => setForm((f) => ({ ...f, park_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ef-param">Parameter</Label><Input id="ef-param" required value={form.parameter} onChange={(e) => setForm((f) => ({ ...f, parameter: e.target.value }))} placeholder="BOD, COD, TSS..." /></div><div className="space-y-1.5"><Label htmlFor="ef-val">Value</Label><Input id="ef-val" type="number" step="any" required value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ef-unit">Unit</Label><Input id="ef-unit" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} placeholder="mg/L" /></div><div className="space-y-1.5"><Label htmlFor="ef-limit">Limit Value</Label><Input id="ef-limit" type="number" step="any" value={form.limit_value} onChange={(e) => setForm((f) => ({ ...f, limit_value: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ef-date">Sample Date</Label><DateInput id="ef-date" value={form.sample_date} onChange={(e) => setForm((f) => ({ ...f, sample_date: e.target.value }))} /></div></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Recording...' : 'Record'}</Button></div></form>);
}
