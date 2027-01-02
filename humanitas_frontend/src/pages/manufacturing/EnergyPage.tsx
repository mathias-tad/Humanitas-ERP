import { useEffect, useRef, useState } from 'react';
import { Fuel, Gauge, Plus, Search, Trash2, Zap } from 'lucide-react';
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
  useEnergyMeters,
  useCreateEnergyMeter,
  useUpdateEnergyMeter,
  useDeleteEnergyMeter,
  useEnergyReadings,
  useAddEnergyReading,
  useEnergyAllocations,
  useCreateEnergyAllocation,
  useGeneratorLogs,
  useAddGeneratorLog,
  useEnergyCostPerUnit,
  type EnergyMeter,
} from '@/hooks/useManufacturing';

const ALL = '__all__';
const TYPE_LABELS: Record<string, string> = { electricity: 'Electricity', water: 'Water', steam: 'Steam', gas: 'Gas', fuel: 'Fuel' };
const TYPE_BADGE: Record<string, { variant: 'success-surface' | 'warning-surface' | 'destructive-surface' | 'secondary' }> = {
  electricity: { variant: 'warning-surface' }, water: { variant: 'success-surface' }, steam: { variant: 'secondary' }, gas: { variant: 'destructive-surface' }, fuel: { variant: 'secondary' },
};

export default function EnergyPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState('meters');
  const [typeFilter, setTypeFilter] = useState<string>(ALL);
  const [editing, setEditing] = useState<EnergyMeter | 'new' | null>(null);
  const [addingAlloc, setAddingAlloc] = useState(false);
  const [addingLog, setAddingLog] = useState(false);
  const [selectedMeterId, setSelectedMeterId] = useState<string>('');
  const [addingReading, setAddingReading] = useState(false);

  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(t); }, [search]);

  const filters = { search: term || undefined, type: typeFilter !== ALL ? typeFilter : undefined };
  const meters = useEnergyMeters(filters);
  const allocations = useEnergyAllocations(filters);
  const generatorLogs = useGeneratorLogs(filters);
  const costPerUnit = useEnergyCostPerUnit(filters);

  useShortcuts([
    { keys: '/', description: 'Search energy', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_energy_data') ? [{ keys: 'n', description: 'New', group: 'Manufacturing', run: () => {
      if (tab === 'meters') setEditing('new');
      else if (tab === 'readings') setAddingReading(true);
      else if (tab === 'allocations') setAddingAlloc(true);
      else if (tab === 'generators') setAddingLog(true);
    } }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Energy & Utilities" description="Track electricity, water, steam, gas and fuel consumption per work center."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Energy & Utilities' }]}
        actions={hasPermission('create_energy_data') ? <Button onClick={() => { if (tab === 'meters') setEditing('new'); else if (tab === 'readings') setAddingReading(true); else if (tab === 'allocations') setAddingAlloc(true); else setAddingLog(true); }} title={shortcutHint('New', 'n')}><Plus className="mr-2 h-4 w-4" /> New</Button> : undefined}
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search" aria-label="Search energy" title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {tab === 'meters' && (
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-36" aria-label="Type"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>All types</SelectItem>{Object.entries(TYPE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="meters"><Gauge className="mr-1.5 h-4 w-4" />Meters</TabsTrigger>
          <TabsTrigger value="readings"><Zap className="mr-1.5 h-4 w-4" />Readings</TabsTrigger>
          <TabsTrigger value="allocations">Allocations</TabsTrigger>
          <TabsTrigger value="generators"><Fuel className="mr-1.5 h-4 w-4" />Generator Logs</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
        </TabsList>

        <TabsContent value="meters" className="mt-4">
          <div className="rounded-lg border"><Table>
            <TableHeader className="erp-table-header"><TableRow>
              <TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>Work Center</TableHead>
              <TableHead>Unit</TableHead><TableHead className="text-right">Cost/Unit</TableHead><TableHead />
            </TableRow></TableHeader>
            <TableBody>
              {meters.rows.map((m) => (
                <TableRow key={m.id} className="erp-table-row cursor-pointer" onClick={() => setEditing(m)}>
                  <TableCell className="font-medium">{m.name}</TableCell>
                  <TableCell><Badge variant={TYPE_BADGE[m.meter_type]?.variant ?? 'secondary'}>{TYPE_LABELS[m.meter_type] ?? m.meter_type}</Badge></TableCell>
                  <TableCell>{m.work_center_name ?? '—'}</TableCell>
                  <TableCell>{m.unit ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{m.cost_per_unit ?? '—'}</TableCell>
                  <TableCell className="text-right">{hasPermission('delete_energy_data') && <DelMeterBtn id={m.id} />}</TableCell>
                </TableRow>
              ))}
              {!meters.rows.length && <TableRow><TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">{meters.isLoading ? 'Loading...' : <div className="flex flex-col items-center gap-2"><Gauge className="h-8 w-8 opacity-40" />No meters found.</div>}</TableCell></TableRow>}
            </TableBody>
          </Table></div>
          <LoadMore hasNextPage={meters.hasNextPage} isFetchingNextPage={meters.isFetchingNextPage} fetchNextPage={meters.fetchNextPage} loaded={meters.rows.length} total={meters.total} noun="meters" />
        </TabsContent>

        <TabsContent value="readings" className="mt-4">
          <div className="mb-4 flex items-center gap-3">
            <Select value={selectedMeterId} onValueChange={setSelectedMeterId}>
              <SelectTrigger className="w-64" aria-label="Select meter"><SelectValue placeholder="Select a meter" /></SelectTrigger>
              <SelectContent>
                {meters.rows.map((m) => <SelectItem key={m.id} value={m.id}>{m.name} ({TYPE_LABELS[m.meter_type] ?? m.meter_type})</SelectItem>)}
              </SelectContent>
            </Select>
            {selectedMeterId && hasPermission('create_energy_data') && (
              <Button size="sm" onClick={() => setAddingReading(true)} aria-label="Add reading"><Plus className="mr-1 h-3.5 w-3.5" />Add Reading</Button>
            )}
          </div>
          {selectedMeterId ? <EnergyReadingsTable meterId={selectedMeterId} /> : (
            <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">Select a meter above to view its readings.</div>
          )}
        </TabsContent>

        <TabsContent value="allocations" className="mt-4">
          <div className="rounded-lg border"><Table>
            <TableHeader className="erp-table-header"><TableRow>
              <TableHead>Period</TableHead><TableHead>Work Center</TableHead><TableHead>Meter</TableHead>
              <TableHead className="text-right">Consumption</TableHead><TableHead className="text-right">Cost</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {allocations.rows.map((a) => (
                <TableRow key={a.id} className="erp-table-row">
                  <TableCell className="font-mono text-xs">{a.period}</TableCell>
                  <TableCell>{a.work_center_name ?? '—'}</TableCell>
                  <TableCell>{a.meter_name ?? a.meter_id}</TableCell>
                  <TableCell className="text-right tabular-nums">{a.consumption}</TableCell>
                  <TableCell className="text-right tabular-nums">{a.cost}</TableCell>
                </TableRow>
              ))}
              {!allocations.rows.length && <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">{allocations.isLoading ? 'Loading...' : 'No allocations.'}</TableCell></TableRow>}
            </TableBody>
          </Table></div>
          <LoadMore hasNextPage={allocations.hasNextPage} isFetchingNextPage={allocations.isFetchingNextPage} fetchNextPage={allocations.fetchNextPage} loaded={allocations.rows.length} total={allocations.total} noun="allocations" />
        </TabsContent>

        <TabsContent value="generators" className="mt-4">
          <div className="rounded-lg border"><Table>
            <TableHeader className="erp-table-header"><TableRow>
              <TableHead>Generator</TableHead><TableHead>Start</TableHead><TableHead>End</TableHead>
              <TableHead className="text-right">Fuel (L)</TableHead><TableHead className="text-right">kWh</TableHead>
            </TableRow></TableHeader>
            <TableBody>
              {generatorLogs.rows.map((g) => (
                <TableRow key={g.id} className="erp-table-row">
                  <TableCell className="font-medium">{g.generator_name}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{g.start_time?.slice(0, 16).replace('T', ' ')}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{g.end_time?.slice(0, 16).replace('T', ' ')}</TableCell>
                  <TableCell className="text-right tabular-nums">{g.fuel_liters}</TableCell>
                  <TableCell className="text-right tabular-nums">{g.kwh_produced ?? '—'}</TableCell>
                </TableRow>
              ))}
              {!generatorLogs.rows.length && <TableRow><TableCell colSpan={5} className="py-12 text-center text-sm text-muted-foreground">{generatorLogs.isLoading ? 'Loading...' : 'No generator logs.'}</TableCell></TableRow>}
            </TableBody>
          </Table></div>
          <LoadMore hasNextPage={generatorLogs.hasNextPage} isFetchingNextPage={generatorLogs.isFetchingNextPage} fetchNextPage={generatorLogs.fetchNextPage} loaded={generatorLogs.rows.length} total={generatorLogs.total} noun="logs" />
        </TabsContent>

        <TabsContent value="reports" className="mt-4">
          <div className="rounded-lg border p-6">
            <h3 className="mb-4 text-lg font-semibold">Energy Cost per Unit Produced</h3>
            {costPerUnit.data && Array.isArray(costPerUnit.data) ? (
              <Table>
                <TableHeader className="erp-table-header"><TableRow>
                  <TableHead>Work Center</TableHead><TableHead>Type</TableHead>
                  <TableHead className="text-right">Total Cost</TableHead><TableHead className="text-right">Units Produced</TableHead>
                  <TableHead className="text-right">Cost / Unit</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {costPerUnit.data.map((r: { work_center_name: string; type: string; total_cost: string; units_produced: string; cost_per_unit: string }, i: number) => (
                    <TableRow key={i} className="erp-table-row">
                      <TableCell className="font-medium">{r.work_center_name}</TableCell>
                      <TableCell>{TYPE_LABELS[r.type] ?? r.type}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.total_cost}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.units_produced}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">{r.cost_per_unit}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">{costPerUnit.isLoading ? 'Loading...' : 'No report data available.'}</p>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New meter' : 'Edit meter'}</DialogTitle><DialogDescription>Track an energy or utility meter.</DialogDescription></DialogHeader>
          {editing && <MeterForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} onCancel={() => setEditing(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={addingAlloc} onOpenChange={(o) => !o && setAddingAlloc(false)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>New allocation</DialogTitle><DialogDescription>Allocate energy cost to a work center for a period.</DialogDescription></DialogHeader>
          <AllocationForm onDone={() => setAddingAlloc(false)} onCancel={() => setAddingAlloc(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={addingLog} onOpenChange={(o) => !o && setAddingLog(false)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>New generator log</DialogTitle><DialogDescription>Record generator run time and fuel consumption.</DialogDescription></DialogHeader>
          <GeneratorLogForm onDone={() => setAddingLog(false)} onCancel={() => setAddingLog(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={addingReading} onOpenChange={(o) => !o && setAddingReading(false)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>New meter reading</DialogTitle><DialogDescription>Record a meter reading value.</DialogDescription></DialogHeader>
          <ReadingForm meterId={selectedMeterId} onDone={() => setAddingReading(false)} onCancel={() => setAddingReading(false)} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DelMeterBtn({ id }: { id: string }) {
  const del = useDeleteEnergyMeter();
  return <Button size="sm" variant="ghost" aria-label="Delete meter" onClick={(e) => { e.stopPropagation(); if (!confirm('Delete?')) return; del.mutate(id, { onSuccess: () => toast.success('Deleted'), onError: (err) => toast.error(errorMessage(err)) }); }}><Trash2 className="h-3.5 w-3.5" /></Button>;
}

function MeterForm({ initial, onDone, onCancel }: { initial?: EnergyMeter; onDone: () => void; onCancel: () => void }) {
  const create = useCreateEnergyMeter();
  const update = useUpdateEnergyMeter();
  const [form, setForm] = useState({
    name: initial?.name ?? '', meter_type: initial?.meter_type ?? 'electricity' as EnergyMeter['meter_type'], work_center_id: initial?.work_center_id ?? '',
    unit: initial?.unit ?? '', cost_per_unit: initial?.cost_per_unit ?? '',
    company_id: initial?.company_id ?? null as string | null, branch_id: initial?.branch_id ?? null as string | null,
  });
  const saving = create.isPending || update.isPending;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = { name: form.name.trim(), meter_type: form.meter_type, work_center_id: form.work_center_id || undefined, unit: form.unit.trim() || undefined, cost_per_unit: form.cost_per_unit || undefined };
    try {
      if (initial) { await update.mutateAsync({ id: initial.id, ...body }); toast.success('Updated'); }
      else { await create.mutateAsync({ ...body, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); }
      onDone();
    } catch (err) { toast.error(errorMessage(err)); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="em-name">Name</Label><Input id="em-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="em-type">Type</Label>
          <Select value={form.meter_type} onValueChange={(v) => setForm((f) => ({ ...f, meter_type: v as EnergyMeter['meter_type'] }))}><SelectTrigger id="em-type"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(TYPE_LABELS).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
          </Select></div>
        <div className="space-y-1.5"><Label htmlFor="em-wc">Work Center ID</Label><Input id="em-wc" value={form.work_center_id} onChange={(e) => setForm((f) => ({ ...f, work_center_id: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="em-unit">Unit</Label><Input id="em-unit" value={form.unit} onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))} placeholder="kWh, m³, L" /></div>
        <div className="space-y-1.5"><Label htmlFor="em-cpu">Cost per Unit</Label><Input id="em-cpu" type="number" step="any" min={0} value={form.cost_per_unit} onChange={(e) => setForm((f) => ({ ...f, cost_per_unit: e.target.value }))} /></div>
      </div>
      {!initial && <CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch />}
      <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? 'Saving...' : initial ? 'Save' : 'Create'}</Button></div>
    </form>
  );
}

function AllocationForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateEnergyAllocation();
  const [form, setForm] = useState({ period: '', work_center_id: '', meter_id: '', consumption: '', cost: '' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await create.mutateAsync({ period: form.period, work_center_id: form.work_center_id, meter_id: form.meter_id, consumption: form.consumption, cost: form.cost }); toast.success('Allocation created'); onDone(); }
    catch (err) { toast.error(errorMessage(err)); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="ea-period">Period</Label><Input id="ea-period" required value={form.period} onChange={(e) => setForm((f) => ({ ...f, period: e.target.value }))} placeholder="2027-01" /></div>
        <div className="space-y-1.5"><Label htmlFor="ea-wc">Work Center ID</Label><Input id="ea-wc" required value={form.work_center_id} onChange={(e) => setForm((f) => ({ ...f, work_center_id: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="ea-meter">Meter ID</Label><Input id="ea-meter" required value={form.meter_id} onChange={(e) => setForm((f) => ({ ...f, meter_id: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="ea-cons">Consumption</Label><Input id="ea-cons" type="number" step="any" required value={form.consumption} onChange={(e) => setForm((f) => ({ ...f, consumption: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="ea-cost">Cost</Label><Input id="ea-cost" type="number" step="any" required value={form.cost} onChange={(e) => setForm((f) => ({ ...f, cost: e.target.value }))} /></div>
      </div>
      <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create'}</Button></div>
    </form>
  );
}

function EnergyReadingsTable({ meterId }: { meterId: string }) {
  const readings = useEnergyReadings(meterId);
  return (
    <>
      <div className="rounded-lg border"><Table>
        <TableHeader className="erp-table-header"><TableRow>
          <TableHead>Timestamp</TableHead><TableHead className="text-right">Value</TableHead><TableHead className="text-right">Consumption</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {readings.rows.map((r) => (
            <TableRow key={r.id} className="erp-table-row">
              <TableCell className="whitespace-nowrap text-xs">{r.reading_at?.slice(0, 19).replace('T', ' ')}</TableCell>
              <TableCell className="text-right tabular-nums">{r.value}</TableCell>
              <TableCell className="text-right tabular-nums">{r.consumption ?? '—'}</TableCell>
            </TableRow>
          ))}
          {!readings.rows.length && <TableRow><TableCell colSpan={3} className="py-12 text-center text-sm text-muted-foreground">{readings.isLoading ? 'Loading...' : 'No readings for this meter.'}</TableCell></TableRow>}
        </TableBody>
      </Table></div>
      <LoadMore hasNextPage={readings.hasNextPage} isFetchingNextPage={readings.isFetchingNextPage} fetchNextPage={readings.fetchNextPage} loaded={readings.rows.length} total={readings.total} noun="readings" />
    </>
  );
}

function ReadingForm({ meterId, onDone, onCancel }: { meterId: string; onDone: () => void; onCancel: () => void }) {
  const create = useAddEnergyReading();
  const [form, setForm] = useState({ value: '', reading_at: '' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await create.mutateAsync({ meterId, value: Number(form.value), reading_at: form.reading_at || undefined });
      toast.success('Reading recorded');
      onDone();
    } catch (err) { toast.error(errorMessage(err)); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="er-val">Value</Label><Input id="er-val" type="number" step="any" required value={form.value} onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="er-at">Reading Time</Label><Input id="er-at" type="datetime-local" value={form.reading_at} onChange={(e) => setForm((f) => ({ ...f, reading_at: e.target.value }))} /></div>
      </div>
      <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Recording...' : 'Record'}</Button></div>
    </form>
  );
}

function GeneratorLogForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useAddGeneratorLog();
  const [form, setForm] = useState({ generator_name: '', start_time: '', end_time: '', fuel_liters: '', kwh_produced: '' });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await create.mutateAsync({ generator_name: form.generator_name.trim(), start_time: form.start_time, end_time: form.end_time, fuel_liters: form.fuel_liters, kwh_produced: form.kwh_produced || undefined }); toast.success('Log recorded'); onDone(); }
    catch (err) { toast.error(errorMessage(err)); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="gl-name">Generator Name</Label><Input id="gl-name" required value={form.generator_name} onChange={(e) => setForm((f) => ({ ...f, generator_name: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="gl-start">Start Time</Label><Input id="gl-start" type="datetime-local" required value={form.start_time} onChange={(e) => setForm((f) => ({ ...f, start_time: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="gl-end">End Time</Label><Input id="gl-end" type="datetime-local" required value={form.end_time} onChange={(e) => setForm((f) => ({ ...f, end_time: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="gl-fuel">Fuel (litres)</Label><Input id="gl-fuel" type="number" step="any" min={0} required value={form.fuel_liters} onChange={(e) => setForm((f) => ({ ...f, fuel_liters: e.target.value }))} /></div>
        <div className="space-y-1.5"><Label htmlFor="gl-kwh">kWh Produced</Label><Input id="gl-kwh" type="number" step="any" min={0} value={form.kwh_produced} onChange={(e) => setForm((f) => ({ ...f, kwh_produced: e.target.value }))} /></div>
      </div>
      <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Recording...' : 'Record'}</Button></div>
    </form>
  );
}
