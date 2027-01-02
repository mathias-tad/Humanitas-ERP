import { useEffect, useRef, useState } from 'react';
import { Activity, AlertCircle, Bell, Plus, Search, Trash2, Wifi } from 'lucide-react';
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
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useIotDevices,
  useCreateIotDevice,
  useUpdateIotDevice,
  useDeleteIotDevice,
  useIotReadings,
  useIotAlerts,
  useAcknowledgeIotAlert,
  useResolveIotAlert,
  useIotAlertRules,
  useCreateIotAlertRule,
  useDeleteIotAlertRule,
  type IotDevice,
  type IotAlert,
  type IotAlertRule,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const PROTOCOL_LABELS: Record<string, string> = { mqtt: 'MQTT', opcua: 'OPC UA', modbus: 'Modbus', http: 'HTTP' };
const METRIC_LABELS: Record<string, string> = { temperature: 'Temperature', pressure: 'Pressure', humidity: 'Humidity', counter: 'Counter', energy: 'Energy', vibration: 'Vibration', other: 'Other' };
const SEVERITY_BADGE: Record<string, { label: string; variant: 'success-surface' | 'warning-surface' | 'destructive-surface' | 'secondary' }> = {
  info: { label: 'Info', variant: 'secondary' },
  warning: { label: 'Warning', variant: 'warning-surface' },
  critical: { label: 'Critical', variant: 'destructive-surface' },
};
const OPERATOR_LABELS: Record<string, string> = { gt: '>', lt: '<', eq: '=', gte: '≥', lte: '≤' };

export default function IotDevicesPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState('devices');
  const [protocolFilter, setProtocolFilter] = useState<string>(ALL);
  const [editing, setEditing] = useState<IotDevice | 'new' | null>(null);
  const [editingRule, setEditingRule] = useState<IotAlertRule | 'new' | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(t); }, [search]);

  const filters = { search: term || undefined, protocol: protocolFilter !== ALL ? protocolFilter : undefined };
  const devices = useIotDevices(filters);
  const alerts = useIotAlerts(filters);
  const rules = useIotAlertRules(filters);

  useShortcuts([
    { keys: '/', description: 'Search IoT', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_iot_devices') ? [{ keys: 'n', description: 'New device', group: 'Manufacturing', run: () => setEditing('new') }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="IoT / PLC Devices" description="Connect and monitor shop-floor devices, sensors and PLCs."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'IoT Devices' }]}
        actions={hasPermission('create_iot_devices') ? <Button onClick={() => tab === 'rules' ? setEditingRule('new') : setEditing('new')} title={shortcutHint('New', 'n')}><Plus className="mr-2 h-4 w-4" /> New</Button> : undefined}
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search" aria-label="Search IoT" title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {tab === 'devices' && (
          <Select value={protocolFilter} onValueChange={setProtocolFilter}>
            <SelectTrigger className="w-36" aria-label="Protocol"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All protocols</SelectItem>{Object.entries(PROTOCOL_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="devices"><Wifi className="mr-1.5 h-4 w-4" />Devices</TabsTrigger>
          <TabsTrigger value="readings"><Activity className="mr-1.5 h-4 w-4" />Readings</TabsTrigger>
          <TabsTrigger value="alerts"><AlertCircle className="mr-1.5 h-4 w-4" />Alerts</TabsTrigger>
          <TabsTrigger value="rules"><Bell className="mr-1.5 h-4 w-4" />Alert Rules</TabsTrigger>
        </TabsList>

        <TabsContent value="devices" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header"><TableRow>
                <TableHead>Name</TableHead><TableHead>External ID</TableHead><TableHead>Protocol</TableHead>
                <TableHead>Metric</TableHead><TableHead>Unit</TableHead><TableHead>Work Center</TableHead>
                <TableHead>Active</TableHead><TableHead />
              </TableRow></TableHeader>
              <TableBody>
                {devices.rows.map((d) => (
                  <TableRow key={d.id} className="erp-table-row cursor-pointer" onClick={() => setEditing(d)}>
                    <TableCell className="font-medium">{d.name}</TableCell>
                    <TableCell className="font-mono text-xs">{d.device_id_external ?? '—'}</TableCell>
                    <TableCell><Badge variant="secondary">{PROTOCOL_LABELS[d.protocol] ?? d.protocol}</Badge></TableCell>
                    <TableCell>{METRIC_LABELS[d.metric_type] ?? d.metric_type}</TableCell>
                    <TableCell>{d.unit ?? '—'}</TableCell>
                    <TableCell>{d.work_center_name ?? '—'}</TableCell>
                    <TableCell>{d.active ? <Badge variant="success-surface">Active</Badge> : <Badge variant="secondary">Inactive</Badge>}</TableCell>
                    <TableCell className="text-right">
                      {hasPermission('delete_iot_devices') && <DeleteDeviceBtn id={d.id} />}
                    </TableCell>
                  </TableRow>
                ))}
                {!devices.rows.length && <TableRow><TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">{devices.isLoading ? 'Loading...' : <div className="flex flex-col items-center gap-2"><Wifi className="h-8 w-8 opacity-40" />No devices found.</div>}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={devices.hasNextPage} isFetchingNextPage={devices.isFetchingNextPage} fetchNextPage={devices.fetchNextPage} loaded={devices.rows.length} total={devices.total} noun="devices" />
        </TabsContent>

        <TabsContent value="readings" className="mt-4">
          <div className="mb-4 flex items-center gap-3">
            <Select value={selectedDeviceId} onValueChange={setSelectedDeviceId}>
              <SelectTrigger className="w-64" aria-label="Select device"><SelectValue placeholder="Select a device" /></SelectTrigger>
              <SelectContent>
                {devices.rows.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {selectedDeviceId ? <ReadingsTable deviceId={selectedDeviceId} /> : (
            <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">Select a device above to view its readings.</div>
          )}
        </TabsContent>

        <TabsContent value="alerts" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header"><TableRow>
                <TableHead>Device</TableHead><TableHead>Severity</TableHead><TableHead>Message</TableHead>
                <TableHead>Triggered</TableHead><TableHead>Acknowledged</TableHead><TableHead>Resolved</TableHead><TableHead />
              </TableRow></TableHeader>
              <TableBody>
                {alerts.rows.map((a) => {
                  const sev = SEVERITY_BADGE[a.severity] ?? SEVERITY_BADGE.info;
                  return (
                    <TableRow key={a.id} className="erp-table-row">
                      <TableCell className="font-medium">{a.device_name ?? a.device_id}</TableCell>
                      <TableCell><Badge variant={sev.variant}>{sev.label}</Badge></TableCell>
                      <TableCell className="max-w-[300px] truncate">{a.message}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{a.triggered_at?.slice(0, 16).replace('T', ' ')}</TableCell>
                      <TableCell>{a.acknowledged ? '✓' : '—'}</TableCell>
                      <TableCell>{a.resolved ? '✓' : '—'}</TableCell>
                      <TableCell className="text-right"><AlertActions alert={a} /></TableCell>
                    </TableRow>
                  );
                })}
                {!alerts.rows.length && <TableRow><TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">{alerts.isLoading ? 'Loading...' : 'No alerts.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={alerts.hasNextPage} isFetchingNextPage={alerts.isFetchingNextPage} fetchNextPage={alerts.fetchNextPage} loaded={alerts.rows.length} total={alerts.total} noun="alerts" />
        </TabsContent>

        <TabsContent value="rules" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header"><TableRow>
                <TableHead>Device</TableHead><TableHead>Metric</TableHead><TableHead>Condition</TableHead>
                <TableHead>Threshold</TableHead><TableHead>Severity</TableHead><TableHead>Cooldown (s)</TableHead><TableHead />
              </TableRow></TableHeader>
              <TableBody>
                {rules.rows.map((r) => {
                  const sev = SEVERITY_BADGE[r.severity] ?? SEVERITY_BADGE.info;
                  return (
                    <TableRow key={r.id} className="erp-table-row">
                      <TableCell className="font-medium">{r.device_name ?? r.device_id}</TableCell>
                      <TableCell>{r.metric}</TableCell>
                      <TableCell>{OPERATOR_LABELS[r.operator] ?? r.operator}</TableCell>
                      <TableCell className="tabular-nums">{r.threshold}</TableCell>
                      <TableCell><Badge variant={sev.variant}>{sev.label}</Badge></TableCell>
                      <TableCell className="tabular-nums">{r.cooldown_seconds}</TableCell>
                      <TableCell className="text-right">{hasPermission('delete_iot_devices') && <DeleteRuleBtn id={r.id} />}</TableCell>
                    </TableRow>
                  );
                })}
                {!rules.rows.length && <TableRow><TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">{rules.isLoading ? 'Loading...' : 'No alert rules.'}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          <LoadMore hasNextPage={rules.hasNextPage} isFetchingNextPage={rules.isFetchingNextPage} fetchNextPage={rules.fetchNextPage} loaded={rules.rows.length} total={rules.total} noun="rules" />
        </TabsContent>
      </Tabs>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New device' : 'Edit device'}</DialogTitle><DialogDescription>Register an IoT/PLC device.</DialogDescription></DialogHeader>
          {editing && <DeviceForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!editingRule} onOpenChange={(o) => !o && setEditingRule(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>New alert rule</DialogTitle><DialogDescription>Create a threshold rule for device alerts.</DialogDescription></DialogHeader>
          {editingRule && <RuleForm onDone={() => setEditingRule(null)} onCancel={() => setEditingRule(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AlertActions({ alert }: { alert: IotAlert }) {
  const { hasPermission } = useAuth();
  const ack = useAcknowledgeIotAlert();
  const resolve = useResolveIotAlert();
  if (!hasPermission('edit_iot_devices')) return null;
  return (
    <div className="flex gap-1">
      {!alert.acknowledged && <Button size="sm" variant="outline" onClick={() => ack.mutate(alert.id, { onSuccess: () => toast.success('Acknowledged'), onError: (e) => toast.error(errorMessage(e)) })} aria-label="Acknowledge alert">Ack</Button>}
      {!alert.resolved && <Button size="sm" variant="outline" onClick={() => resolve.mutate(alert.id, { onSuccess: () => toast.success('Resolved'), onError: (e) => toast.error(errorMessage(e)) })} aria-label="Resolve alert">Resolve</Button>}
    </div>
  );
}

function DeleteDeviceBtn({ id }: { id: string }) {
  const del = useDeleteIotDevice();
  return <Button size="sm" variant="ghost" aria-label="Delete device" onClick={(e) => { e.stopPropagation(); if (!confirm('Delete this device?')) return; del.mutate(id, { onSuccess: () => toast.success('Deleted'), onError: (err) => toast.error(errorMessage(err)) }); }}><Trash2 className="h-3.5 w-3.5" /></Button>;
}

function DeleteRuleBtn({ id }: { id: string }) {
  const del = useDeleteIotAlertRule();
  return <Button size="sm" variant="ghost" aria-label="Delete rule" onClick={(e) => { e.stopPropagation(); if (!confirm('Delete this rule?')) return; del.mutate(id, { onSuccess: () => toast.success('Deleted'), onError: (err) => toast.error(errorMessage(err)) }); }}><Trash2 className="h-3.5 w-3.5" /></Button>;
}

function DeviceForm({ initial, onDone, onCancel }: { initial?: IotDevice; onDone: () => void; onCancel: () => void }) {
  const create = useCreateIotDevice();
  const update = useUpdateIotDevice();
  const [form, setForm] = useState({
    name: initial?.name ?? '', device_id_external: initial?.device_id_external ?? '',
    protocol: initial?.protocol ?? 'mqtt', connection_string: initial?.connection_string ?? '',
    work_center_id: initial?.work_center_id ?? '', metric_type: initial?.metric_type ?? 'temperature',
    unit: initial?.unit ?? '', polling_interval_seconds: initial?.polling_interval_seconds ?? 60, active: initial?.active ?? true,
    company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null,
  });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { name: form.name.trim(), device_id_external: form.device_id_external.trim() || undefined, protocol: form.protocol, connection_string: form.connection_string.trim() || undefined, work_center_id: form.work_center_id || undefined, metric_type: form.metric_type, unit: form.unit.trim() || undefined, polling_interval_seconds: Number(form.polling_interval_seconds), active: form.active };
    try {
      if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); }
      else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); }
      onDone();
    } catch (err) { toast.error(errorMessage(err)); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="iot-name">Name</Label><Input id="iot-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="iot-ext">External ID</Label><Input id="iot-ext" value={form.device_id_external} onChange={(e) => setForm((f) => ({ ...f, device_id_external: e.target.value }))} /></div>
        <div className="space-y-1.5">
          <Label htmlFor="iot-proto">Protocol</Label>
          <Select value={form.protocol} onValueChange={(v) => setForm((f) => ({ ...f, protocol: v as typeof form.protocol }))}><SelectTrigger id="iot-proto"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(PROTOCOL_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="iot-metric">Metric Type</Label>
          <Select value={form.metric_type} onValueChange={(v) => setForm((f) => ({ ...f, metric_type: v }))}><SelectTrigger id="iot-metric"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(METRIC_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label htmlFor="iot-unit">Unit</Label><Input id="iot-unit" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} placeholder="°C, bar, %" /></div>
        <div className="space-y-1.5"><Label htmlFor="iot-poll">Polling (sec)</Label><Input id="iot-poll" type="number" min={1} value={form.polling_interval_seconds} onChange={(e) => setForm((f) => ({ ...f, polling_interval_seconds: Number(e.target.value) }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="iot-wc">Work Center ID</Label><Input id="iot-wc" value={form.work_center_id} onChange={(e) => setForm((f) => ({ ...f, work_center_id: e.target.value }))} /></div>
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="iot-conn">Connection String</Label><Input id="iot-conn" value={form.connection_string} onChange={(e) => setForm((f) => ({ ...f, connection_string: e.target.value }))} placeholder="mqtt://broker:1883/topic" /></div>
      </div>
      {!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save changes' : 'Create'}</Button>
      </div>
    </form>
  );
}

function ReadingsTable({ deviceId }: { deviceId: string }) {
  const readings = useIotReadings(deviceId);
  return (
    <>
      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header"><TableRow>
            <TableHead>Timestamp</TableHead><TableHead className="text-right">Value</TableHead><TableHead>Unit</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {readings.rows.map((r) => (
              <TableRow key={r.id} className="erp-table-row">
                <TableCell className="whitespace-nowrap text-xs">{r.reading_at?.slice(0, 19).replace('T', ' ')}</TableCell>
                <TableCell className="text-right tabular-nums">{r.value}</TableCell>
                <TableCell>{r.unit ?? '—'}</TableCell>
              </TableRow>
            ))}
            {!readings.rows.length && <TableRow><TableCell colSpan={3} className="py-12 text-center text-sm text-muted-foreground">{readings.isLoading ? 'Loading...' : 'No readings for this device.'}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={readings.hasNextPage} isFetchingNextPage={readings.isFetchingNextPage} fetchNextPage={readings.fetchNextPage} loaded={readings.rows.length} total={readings.total} noun="readings" />
    </>
  );
}

function RuleForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateIotAlertRule();
  const [form, setForm] = useState({ device_id: '', metric: '', operator: 'gt', threshold: '', severity: 'warning', cooldown_seconds: 300 });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await create.mutateAsync({ device_id: form.device_id, metric: form.metric.trim(), operator: form.operator as IotAlertRule['operator'], threshold: form.threshold, severity: form.severity as IotAlertRule['severity'], cooldown_seconds: Number(form.cooldown_seconds) });
      toast.success('Alert rule created');
      onDone();
    } catch (err) { toast.error(errorMessage(err)); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="ar-dev">Device ID</Label><Input id="ar-dev" required value={form.device_id} onChange={(e) => setForm((f) => ({ ...f, device_id: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="ar-metric">Metric</Label><Input id="ar-metric" required value={form.metric} onChange={(e) => setForm((f) => ({ ...f, metric: e.target.value }))} /></div>
        <div className="space-y-1.5">
          <Label htmlFor="ar-op">Operator</Label>
          <Select value={form.operator} onValueChange={(v) => setForm((f) => ({ ...f, operator: v }))}><SelectTrigger id="ar-op"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(OPERATOR_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label htmlFor="ar-thresh">Threshold</Label><Input id="ar-thresh" type="number" step="any" required value={form.threshold} onChange={(e) => setForm((f) => ({ ...f, threshold: e.target.value }))} /></div>
        <div className="space-y-1.5">
          <Label htmlFor="ar-sev">Severity</Label>
          <Select value={form.severity} onValueChange={(v) => setForm((f) => ({ ...f, severity: v }))}><SelectTrigger id="ar-sev"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.keys(SEVERITY_BADGE).map((k) => <SelectItem key={k} value={k}>{SEVERITY_BADGE[k].label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label htmlFor="ar-cool">Cooldown (sec)</Label><Input id="ar-cool" type="number" min={0} value={form.cooldown_seconds} onChange={(e) => setForm((f) => ({ ...f, cooldown_seconds: Number(e.target.value) }))} /></div>
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create Rule'}</Button>
      </div>
    </form>
  );
}
