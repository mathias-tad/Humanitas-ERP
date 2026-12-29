import { useState } from 'react';
import { Loader2, Plug, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useEimsSystemActions, useEimsSystems, type EimsSystemType } from '@/hooks/useEimsReports';

const TYPES: { value: EimsSystemType; label: string }[] = [
  { value: 'POS', label: 'POS (till)' },
  { value: 'SPOS', label: 'Smart POS (device)' },
  { value: 'ERP', label: 'ERP (back office)' },
  { value: 'CRM', label: 'CRM' },
];
const NONE = '__none__';

/**
 * MoR source systems per branch or POS terminal (featureslist §39). The system in the Connection tab
 * is the main one; a terminal or branch listed here sends its documents under its own MoR system
 * number, with its own counters and sign-in. A terminal's system comes before its branch's.
 */
export function EimsSystemsPanel() {
  const { hasPermission } = useAuth();
  const can = hasPermission('manage_einvoicing');
  const list = useEimsSystems();
  const { add, update, test } = useEimsSystemActions();
  const [name, setName] = useState('');
  const [number, setNumber] = useState('');
  const [type, setType] = useState<EimsSystemType>('POS');
  const [terminal, setTerminal] = useState(NONE);
  const [branch, setBranch] = useState(NONE);

  if (list.isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />;
  if (list.isError) return <p className="text-sm text-destructive">{errorMessage(list.error)}</p>;
  const data = list.data!;
  const branchName = (id: string | null) => data.branches.find((b) => b.id === id)?.name;

  const submit = () => {
    add.mutateAsync({
      name: name.trim(), system_number: number.trim(), system_type: type,
      pos_config_id: terminal === NONE ? null : terminal, branch_id: terminal === NONE && branch !== NONE ? branch : null,
    })
      .then((r) => { toast.success(`System ${r.system_number} added`); setName(''); setNumber(''); setTerminal(NONE); setBranch(NONE); })
      .catch((e) => toast.error(errorMessage(e)));
  };
  const runTest = (id: string) =>
    test.mutateAsync(id).then((r) => (r.ok ? toast.success(r.message) : toast.error(r.message))).catch((e) => toast.error(errorMessage(e)));

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        Register each till, device or branch with MoR to get its own system number, then add it here. Its documents and receipts go to MoR under
        that number, with their own counters and previous-IRN chain; everything else uses the main system. A terminal&apos;s system comes before its
        branch&apos;s. The credentials and certificate are the company&apos;s (Connection and Certificates tabs).
      </p>

      <section className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>System</TableHead>
              <TableHead className="w-32">Number</TableHead>
              <TableHead>Used for</TableHead>
              <TableHead className="w-28 text-right">Invoices</TableHead>
              <TableHead className="w-28 text-right">Receipts</TableHead>
              <TableHead className="w-40">Last used</TableHead>
              <TableHead className="w-28 text-right">On</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.main && (
              <TableRow>
                <TableCell className="text-sm">Main system <Badge variant="secondary" className="ml-1">{data.main.system_type}</Badge></TableCell>
                <TableCell className="font-mono text-xs">{data.main.system_number}</TableCell>
                <TableCell className="text-xs text-muted-foreground">Everything without a system of its own</TableCell>
                <TableCell className="text-right tabular-nums">{data.main.invoice_counter}</TableCell>
                <TableCell className="text-right tabular-nums">{data.main.receipt_counter}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{data.main.last_used_at ? new Date(data.main.last_used_at).toLocaleString() : '—'}</TableCell>
                <TableCell />
              </TableRow>
            )}
            {data.systems.map((x) => (
              <TableRow key={x.id} className={x.is_active ? undefined : 'text-muted-foreground'}>
                <TableCell className="text-sm">{x.name} <Badge variant="outline" className="ml-1">{x.system_type}</Badge></TableCell>
                <TableCell className="font-mono text-xs">{x.system_number}</TableCell>
                <TableCell className="text-xs">
                  {x.pos_config_name ? `Terminal ${x.pos_config_name}${x.branch_name ? ` · ${x.branch_name}` : ''}` : x.branch_name ? `Branch ${x.branch_name}` : '—'}
                </TableCell>
                <TableCell className="text-right tabular-nums">{x.invoice_counter}</TableCell>
                <TableCell className="text-right tabular-nums">{x.receipt_counter}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{x.last_used_at ? new Date(x.last_used_at).toLocaleString() : '—'}</TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    {can && (
                      <Button variant="ghost" size="icon" aria-label={`Test ${x.system_number}`} title="Sign in to MoR as this system"
                        disabled={test.isPending} onClick={() => void runTest(x.id)}>
                        <Plug className="h-4 w-4" />
                      </Button>
                    )}
                    {can ? (
                      <Switch
                        aria-label={`${x.system_number} switched on`}
                        checked={x.is_active}
                        disabled={update.isPending}
                        title={x.is_active ? 'Switch off: its documents go out under the main (or branch) system' : 'Switch on'}
                        onCheckedChange={(v) => update.mutateAsync({ id: x.id, is_active: v }).catch((e) => toast.error(errorMessage(e)))}
                      />
                    ) : <Badge variant="outline">{x.is_active ? 'On' : 'Off'}</Badge>}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!data.systems.length && (
              <TableRow><TableCell colSpan={7} className="text-center text-xs text-muted-foreground">No source systems yet: every document uses the main system.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>

        {can && (
          <form className="grid gap-2 border-t p-3 md:grid-cols-6 md:items-end" onSubmit={(e) => { e.preventDefault(); submit(); }}>
            <div className="space-y-1 md:col-span-2">
              <Label htmlFor="sys-name">Name</Label>
              <Input id="sys-name" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="Bole till 1" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="sys-number">MoR system number</Label>
              <Input id="sys-number" className="font-mono" maxLength={10} value={number} onChange={(e) => setNumber(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => setType(v as EimsSystemType)}>
                <SelectTrigger aria-label="System type"><SelectValue /></SelectTrigger>
                <SelectContent>{TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>POS terminal</Label>
              <Select value={terminal} onValueChange={setTerminal}>
                <SelectTrigger aria-label="POS terminal"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None (a branch)</SelectItem>
                  {data.terminals.map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}{branchName(t.branch_id) ? ` · ${branchName(t.branch_id)}` : ''}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Branch</Label>
              <Select value={terminal === NONE ? branch : NONE} onValueChange={setBranch} disabled={terminal !== NONE}>
                <SelectTrigger aria-label="Branch"><SelectValue placeholder="The terminal's" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{terminal === NONE ? 'Choose a branch' : "The terminal's"}</SelectItem>
                  {data.branches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-6 flex justify-end">
              <Button type="submit" size="sm" disabled={!name.trim() || !number.trim() || (terminal === NONE && branch === NONE) || add.isPending}>
                {add.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />} Add system
              </Button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
