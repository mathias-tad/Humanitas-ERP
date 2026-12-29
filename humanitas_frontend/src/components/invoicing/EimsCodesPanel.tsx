import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useEimsCodeActions, useEimsCodes, type EimsCodeList } from '@/hooks/useEimsReports';

/**
 * MoR master-data codes. Units and regions can be added when MoR publishes new ones (and switched
 * off when nothing uses them); the other lists are read-only because the tax calculation and MoR's
 * document rules depend on them.
 */
export function EimsCodesPanel() {
  const codes = useEimsCodes();
  if (codes.isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />;
  if (codes.isError) return <p className="text-sm text-destructive">{errorMessage(codes.error)}</p>;
  const lists = codes.data ?? [];
  const editable = lists.filter((l) => l.editable);
  const fixed = lists.filter((l) => !l.editable);
  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        MoR publishes its code lists in the EIMS master data. Units and regions it adds later can be entered here; a unit is then
        chosen on the unit of measure (Products → Units). The other lists change only with an update of the system.
      </p>
      {editable.map((l) => <EditableList key={l.list_name} list={l} />)}
      <div className="grid gap-4 md:grid-cols-2">
        {fixed.map((l) => (
          <section key={l.list_name} className="rounded-lg border">
            <h3 className="border-b px-3 py-2 text-sm font-medium">{l.label} <span className="font-normal text-muted-foreground">(read-only)</span></h3>
            <Table>
              <TableBody>
                {l.codes.map((c) => (
                  <TableRow key={c.code}>
                    <TableCell className="w-28 font-mono text-xs">{c.code}</TableCell>
                    <TableCell className="text-xs">{c.name}{c.rate !== null && c.rate !== 0 ? ` · ${c.rate}%` : ''}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>
        ))}
      </div>
    </div>
  );
}

function EditableList({ list }: { list: EimsCodeList }) {
  const { hasPermission } = useAuth();
  const can = hasPermission('manage_einvoicing');
  const { add, update } = useEimsCodeActions();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const submit = () => {
    add.mutateAsync({ list_name: list.list_name as 'unit' | 'region', code: code.trim(), name: name.trim() })
      .then(() => { toast.success(`${code.trim().toUpperCase()} added to ${list.label}`); setCode(''); setName(''); })
      .catch((e) => toast.error(errorMessage(e)));
  };
  return (
    <section className="rounded-lg border">
      <h3 className="border-b px-3 py-2 text-sm font-medium">{list.label}</h3>
      <Table>
        <TableHeader className="erp-table-header">
          <TableRow><TableHead className="w-28">Code</TableHead><TableHead>Name</TableHead><TableHead className="w-40">Used by</TableHead><TableHead className="w-24 text-right">On</TableHead></TableRow>
        </TableHeader>
        <TableBody>
          {list.codes.map((c) => (
            <TableRow key={c.code}>
              <TableCell className="font-mono text-xs">{c.code}</TableCell>
              <TableCell className="text-xs">{c.name}</TableCell>
              <TableCell className="text-xs text-muted-foreground">
                {c.used_by ? `${c.used_by} ${list.list_name === 'unit' ? (c.used_by === 1 ? 'unit' : 'units') : 'seller'}` : '—'}
              </TableCell>
              <TableCell className="text-right">
                {can ? (
                  <Switch
                    aria-label={`${c.code} switched on`}
                    checked={c.is_active}
                    disabled={update.isPending || (c.is_active && c.used_by > 0)}
                    title={c.is_active && c.used_by > 0 ? 'In use: change what uses it first' : c.is_active ? 'Switch off' : 'Switch on'}
                    onCheckedChange={(v) => update.mutateAsync({ list: list.list_name, code: c.code, is_active: v }).catch((e) => toast.error(errorMessage(e)))}
                  />
                ) : <Badge variant="outline">{c.is_active ? 'On' : 'Off'}</Badge>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {can && (
        <form className="flex flex-wrap items-end gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="space-y-1">
            <Label htmlFor={`code-${list.list_name}`}>New code</Label>
            <Input id={`code-${list.list_name}`} className="w-32 font-mono uppercase" maxLength={10} value={code} onChange={(e) => setCode(e.target.value)} />
          </div>
          <div className="flex-1 space-y-1">
            <Label htmlFor={`name-${list.list_name}`}>Name, as MoR publishes it</Label>
            <Input id={`name-${list.list_name}`} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <Button type="submit" size="sm" disabled={!code.trim() || !name.trim() || add.isPending}>
            {add.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />} Add
          </Button>
          {list.hint && <p className="w-full text-xs text-muted-foreground">{list.hint}</p>}
        </form>
      )}
    </section>
  );
}
