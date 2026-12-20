import { useState } from 'react';
import { Edit2, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  JOURNAL_TYPES,
  JOURNAL_TYPE_LABELS,
  useAccountingAccounts,
  useAccountingJournals,
  useSaveJournal,
  type JournalRow,
  type JournalType,
} from '@/hooks/useAccounting';

/**
 * Journals (/accounting/journals): list of sales, purchase, cash, bank, and general journals
 * with create/edit dialog (name, default account, active).
 */
export default function JournalsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_accounting_journals');

  const journals = useAccountingJournals();
  const accounts = useAccountingAccounts({ active: 'active' });
  const save = useSaveJournal();

  const [editing, setEditing] = useState<JournalRow | 'new' | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [journalType, setJournalType] = useState<JournalType>('general');
  const [defaultAccountId, setDefaultAccountId] = useState('none');
  const [isActive, setIsActive] = useState(true);

  const openNew = () => {
    setEditing('new');
    setCode('');
    setName('');
    setJournalType('general');
    setDefaultAccountId('none');
    setIsActive(true);
  };

  const openEdit = (j: JournalRow) => {
    setEditing(j);
    setCode(j.code);
    setName(j.name);
    setJournalType(j.journal_type);
    setDefaultAccountId(j.default_account_id ?? 'none');
    setIsActive(!!j.is_active);
  };

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined;
    save
      .mutateAsync({
        id,
        body: id
          ? {
              name: name.trim(),
              default_account_id: defaultAccountId === 'none' ? undefined : defaultAccountId,
              is_active: isActive,
            }
          : {
              code: code.trim().toUpperCase(),
              name: name.trim(),
              journal_type: journalType,
              default_account_id: defaultAccountId === 'none' ? undefined : defaultAccountId,
            },
      })
      .then(() => {
        toast.success(id ? 'Journal updated' : 'Journal created');
        setEditing(null);
      })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const activeAccounts = accounts.data?.data ?? [];

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Journals"
        description="Sales, purchase, cash, bank, and miscellaneous journals."
        actions={
          canManage ? (
            <Button onClick={openNew}>
              <Plus className="mr-2 h-4 w-4" /> New journal
            </Button>
          ) : undefined
        }
      />

      {journals.isLoading && (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}
      {journals.isError && <div className="text-sm text-destructive">{errorMessage(journals.error)}</div>}

      {!journals.isLoading && !journals.isError && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead className="w-24">Code</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="w-32">Type</TableHead>
                <TableHead>Default account</TableHead>
                <TableHead className="w-24">Status</TableHead>
                {canManage && <TableHead className="w-16 text-right">Edit</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(journals.data ?? []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canManage ? 6 : 5} className="py-10 text-center text-muted-foreground">
                    No journals yet. Set up Accounting in Settings first.
                  </TableCell>
                </TableRow>
              ) : (
                (journals.data ?? []).map((j) => (
                  <TableRow key={j.id} className={`erp-table-row ${!j.is_active ? 'opacity-60' : ''}`}>
                    <TableCell className="font-mono text-xs font-semibold">{j.code}</TableCell>
                    <TableCell className="font-medium">{j.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{JOURNAL_TYPE_LABELS[j.journal_type] ?? j.journal_type}</TableCell>
                    <TableCell className="text-sm">
                      {j.default_account_code ? `${j.default_account_code} · ${j.default_account_name}` : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell>
                      <Badge variant={j.is_active ? 'success-surface' : 'secondary'}>
                        {j.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Edit journal ${j.code}`}
                          title={`Edit journal ${j.code}`}
                          onClick={() => openEdit(j)}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New journal' : `Edit ${editing?.code}`}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            {editing === 'new' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="jrn-code">Code</Label>
                  <Input id="jrn-code" value={code} maxLength={10} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="BNK2" />
                </div>
                <div className="space-y-1.5">
                  <Label>Type</Label>
                  <Select value={journalType} onValueChange={(v) => setJournalType(v as JournalType)}>
                    <SelectTrigger aria-label="Journal type"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {JOURNAL_TYPES.map((t) => <SelectItem key={t} value={t}>{JOURNAL_TYPE_LABELS[t]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="jrn-name">Name</Label>
              <Input id="jrn-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="Commercial Bank of Ethiopia" />
            </div>
            <div className="space-y-1.5">
              <Label>Default account</Label>
              <Select value={defaultAccountId} onValueChange={setDefaultAccountId}>
                <SelectTrigger aria-label="Default account"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {activeAccounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {editing !== 'new' && (
              <div className="flex items-center justify-between rounded-md border p-3">
                <Label htmlFor="jrn-active">Active</Label>
                <Switch id="jrn-active" checked={isActive} onCheckedChange={setIsActive} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!name.trim() || (editing === 'new' && !code.trim()) || save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
