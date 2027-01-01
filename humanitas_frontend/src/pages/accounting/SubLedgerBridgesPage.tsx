import { useState } from 'react';
import { Check, ChevronsUpDown, Edit2, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  useAccountingAccounts,
  usePayrollMappings, useCreatePayrollMapping, useUpdatePayrollMapping, useDeletePayrollMapping,
  useFleetMappings, useCreateFleetMapping, useUpdateFleetMapping, useDeleteFleetMapping,
  type PayrollMapping, type FleetMapping, type AccountRow,
} from '@/hooks/useAccounting';
import { cn } from '@/lib/utils';

const PAYROLL_COMPONENTS = [
  { key: 'basic_salary', label: 'Basic Salary' },
  { key: 'income_tax', label: 'Income Tax' },
  { key: 'pension_employee', label: 'Employee Pension' },
  { key: 'pension_employer', label: 'Employer Pension' },
  { key: 'loan_deduction', label: 'Loan Deduction' },
  { key: 'overtime_pay', label: 'Overtime Pay' },
  { key: 'transport_allowance', label: 'Transport Allowance' },
  { key: 'housing_allowance', label: 'Housing Allowance' },
  { key: 'other_earnings', label: 'Other Earnings' },
  { key: 'other_deductions', label: 'Other Deductions' },
];

const FLEET_COST_TYPES = [
  'fuel', 'maintenance', 'insurance', 'fines', 'toll', 'parking', 'other',
];

function AccountPicker({ accounts, value, onChange, disabled, label }: {
  accounts: AccountRow[]; value: string; onChange: (v: string) => void; disabled?: boolean; label: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = accounts.find((a) => a.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} aria-label={label} className="w-full justify-between" disabled={disabled}>
          {selected ? `${selected.code} · ${selected.name}` : 'Select account…'}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0 z-[1100]" align="start">
        <Command>
          <CommandInput placeholder="Search accounts…" />
          <CommandList>
            <CommandEmpty>No account found.</CommandEmpty>
            <CommandGroup>
              {accounts.map((a) => (
                <CommandItem key={a.id} value={`${a.code} ${a.name}`} onSelect={() => { onChange(a.id); setOpen(false); }}>
                  <Check className={cn('mr-2 h-4 w-4', a.id === value ? 'opacity-100' : 'opacity-0')} />
                  {a.code} · {a.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function PayrollBridgeTab({ accounts }: { accounts: AccountRow[] }) {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_payroll_bridge');
  const mappings = usePayrollMappings();
  const create = useCreatePayrollMapping();
  const update = useUpdatePayrollMapping();
  const del = useDeletePayrollMapping();

  const [editing, setEditing] = useState<PayrollMapping | 'new' | null>(null);
  const [componentKey, setComponentKey] = useState('');
  const [componentLabel, setComponentLabel] = useState('');
  const [debitId, setDebitId] = useState('');
  const [creditId, setCreditId] = useState('');
  const [active, setActive] = useState(true);

  const openNew = () => {
    setEditing('new'); setComponentKey(''); setComponentLabel(''); setDebitId(''); setCreditId(''); setActive(true);
  };
  const openEdit = (m: PayrollMapping) => {
    setEditing(m); setComponentKey(m.component_key); setComponentLabel(m.component_label);
    setDebitId(m.debit_account_id); setCreditId(m.credit_account_id); setActive(m.is_active);
  };

  const submit = () => {
    if (!componentKey || !debitId || !creditId) { toast.error('Fill required fields'); return; }
    const body = { component_key: componentKey, component_label: componentLabel || componentKey, debit_account_id: debitId, credit_account_id: creditId };
    const promise = editing === 'new'
      ? create.mutateAsync(body)
      : update.mutateAsync({ id: (editing as PayrollMapping).id, body: { ...body, is_active: active } });
    promise.then(() => { setEditing(null); toast.success('Saved'); }).catch((e) => toast.error(errorMessage(e)));
  };

  const rows = mappings.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Map payroll components to debit/credit accounts for automatic journal entries when pay runs complete.</p>
        {canManage && <Button size="sm" onClick={openNew}><Plus className="mr-1 h-4 w-4" /> Add mapping</Button>}
      </div>
      {mappings.isLoading ? (
        <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Component</TableHead>
                <TableHead>Debit account</TableHead>
                <TableHead>Credit account</TableHead>
                <TableHead className="w-20">Active</TableHead>
                {canManage && <TableHead className="w-16" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-6">No payroll mappings configured.</TableCell></TableRow>
              )}
              {rows.map((m) => {
                const da = accounts.find((a) => a.id === m.debit_account_id);
                const ca = accounts.find((a) => a.id === m.credit_account_id);
                return (
                  <TableRow key={m.id} className="erp-table-row">
                    <TableCell className="font-medium">{m.component_label}<span className="block text-xs text-muted-foreground">{m.component_key}</span></TableCell>
                    <TableCell className="text-sm">{da ? `${da.code} · ${da.name}` : m.debit_account_id}</TableCell>
                    <TableCell className="text-sm">{ca ? `${ca.code} · ${ca.name}` : m.credit_account_id}</TableCell>
                    <TableCell><Badge variant={m.is_active ? 'default' : 'secondary'}>{m.is_active ? 'Yes' : 'No'}</Badge></TableCell>
                    {canManage && (
                      <TableCell className="flex gap-1">
                        <Button size="icon-sm" variant="ghost" aria-label="Edit mapping" onClick={() => openEdit(m)}><Edit2 className="h-3.5 w-3.5" /></Button>
                        <Button size="icon-sm" variant="ghost" aria-label="Delete mapping" onClick={() => del.mutateAsync(m.id).then(() => toast.success('Deleted')).catch((e) => toast.error(errorMessage(e)))}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New payroll mapping' : 'Edit payroll mapping'}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Component</Label>
              <Select value={componentKey} onValueChange={(v) => { setComponentKey(v); setComponentLabel(PAYROLL_COMPONENTS.find((c) => c.key === v)?.label ?? v); }}>
                <SelectTrigger aria-label="Payroll component"><SelectValue placeholder="Select component…" /></SelectTrigger>
                <SelectContent>
                  {PAYROLL_COMPONENTS.map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Label</Label>
              <Input value={componentLabel} onChange={(e) => setComponentLabel(e.target.value)} placeholder="Display label" />
            </div>
            <div className="space-y-1.5">
              <Label>Debit account</Label>
              <AccountPicker accounts={accounts} value={debitId} onChange={setDebitId} label="Debit account" />
            </div>
            <div className="space-y-1.5">
              <Label>Credit account</Label>
              <AccountPicker accounts={accounts} value={creditId} onChange={setCreditId} label="Credit account" />
            </div>
            {editing !== 'new' && (
              <div className="flex items-center gap-2">
                <Switch id="pm-active" checked={active} onCheckedChange={setActive} />
                <Label htmlFor="pm-active">Active</Label>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={submit} disabled={create.isPending || update.isPending}>
              {(create.isPending || update.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FleetBridgeTab({ accounts }: { accounts: AccountRow[] }) {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_fleet_bridge');
  const mappings = useFleetMappings();
  const create = useCreateFleetMapping();
  const update = useUpdateFleetMapping();
  const del = useDeleteFleetMapping();

  const [editing, setEditing] = useState<FleetMapping | 'new' | null>(null);
  const [costType, setCostType] = useState('');
  const [debitId, setDebitId] = useState('');
  const [creditId, setCreditId] = useState('');
  const [active, setActive] = useState(true);

  const openNew = () => { setEditing('new'); setCostType(''); setDebitId(''); setCreditId(''); setActive(true); };
  const openEdit = (m: FleetMapping) => {
    setEditing(m); setCostType(m.cost_type); setDebitId(m.debit_account_id ?? ''); setCreditId(m.credit_account_id ?? ''); setActive(m.is_active);
  };

  const submit = () => {
    if (!costType) { toast.error('Select a cost type'); return; }
    const body = {
      cost_type: costType,
      debit_account_id: debitId || undefined,
      credit_account_id: creditId || undefined,
    };
    const promise = editing === 'new'
      ? create.mutateAsync(body)
      : update.mutateAsync({ id: (editing as FleetMapping).id, body: { ...body, is_active: active } });
    promise.then(() => { setEditing(null); toast.success('Saved'); }).catch((e) => toast.error(errorMessage(e)));
  };

  const rows = mappings.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Map fleet cost types to debit/credit accounts. Unmapped types use the default fleet_expense account.</p>
        {canManage && <Button size="sm" onClick={openNew}><Plus className="mr-1 h-4 w-4" /> Add mapping</Button>}
      </div>
      {mappings.isLoading ? (
        <div className="flex justify-center p-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>Cost type</TableHead>
                <TableHead>Debit account</TableHead>
                <TableHead>Credit account</TableHead>
                <TableHead className="w-20">Active</TableHead>
                {canManage && <TableHead className="w-16" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-6">No fleet mappings configured.</TableCell></TableRow>
              )}
              {rows.map((m) => {
                const da = m.debit_account_id ? accounts.find((a) => a.id === m.debit_account_id) : null;
                const ca = m.credit_account_id ? accounts.find((a) => a.id === m.credit_account_id) : null;
                return (
                  <TableRow key={m.id} className="erp-table-row">
                    <TableCell className="font-medium capitalize">{m.cost_type}</TableCell>
                    <TableCell className="text-sm">{da ? `${da.code} · ${da.name}` : <span className="text-muted-foreground">Default</span>}</TableCell>
                    <TableCell className="text-sm">{ca ? `${ca.code} · ${ca.name}` : <span className="text-muted-foreground">Default</span>}</TableCell>
                    <TableCell><Badge variant={m.is_active ? 'default' : 'secondary'}>{m.is_active ? 'Yes' : 'No'}</Badge></TableCell>
                    {canManage && (
                      <TableCell className="flex gap-1">
                        <Button size="icon-sm" variant="ghost" aria-label="Edit mapping" onClick={() => openEdit(m)}><Edit2 className="h-3.5 w-3.5" /></Button>
                        <Button size="icon-sm" variant="ghost" aria-label="Delete mapping" onClick={() => del.mutateAsync(m.id).then(() => toast.success('Deleted')).catch((e) => toast.error(errorMessage(e)))}><Trash2 className="h-3.5 w-3.5 text-destructive" /></Button>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New fleet mapping' : 'Edit fleet mapping'}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Cost type</Label>
              <Select value={costType} onValueChange={setCostType}>
                <SelectTrigger aria-label="Fleet cost type"><SelectValue placeholder="Select cost type…" /></SelectTrigger>
                <SelectContent>
                  {FLEET_COST_TYPES.map((t) => <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Debit account (optional, overrides default)</Label>
              <AccountPicker accounts={accounts} value={debitId} onChange={setDebitId} label="Debit account" />
            </div>
            <div className="space-y-1.5">
              <Label>Credit account (optional, overrides default)</Label>
              <AccountPicker accounts={accounts} value={creditId} onChange={setCreditId} label="Credit account" />
            </div>
            {editing !== 'new' && (
              <div className="flex items-center gap-2">
                <Switch id="fm-active" checked={active} onCheckedChange={setActive} />
                <Label htmlFor="fm-active">Active</Label>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={submit} disabled={create.isPending || update.isPending}>
              {(create.isPending || update.isPending) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function SubLedgerBridgesPage() {
  const accounts = useAccountingAccounts({ active: 'active' });
  const activeAccounts = accounts.data?.data ?? [];

  return (
    <div className="max-w-5xl space-y-6 p-6">
      <PageHeader
        title="Sub-Ledger Bridges"
        description="Configure how operational modules (Payroll, Fleet) post journal entries to the general ledger automatically."
      />
      <Tabs defaultValue="payroll">
        <TabsList>
          <TabsTrigger value="payroll">Payroll</TabsTrigger>
          <TabsTrigger value="fleet">Fleet</TabsTrigger>
        </TabsList>
        <TabsContent value="payroll" className="mt-4">
          <PayrollBridgeTab accounts={activeAccounts} />
        </TabsContent>
        <TabsContent value="fleet" className="mt-4">
          <FleetBridgeTab accounts={activeAccounts} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
