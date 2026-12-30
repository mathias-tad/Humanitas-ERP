import { useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  useRecurringEntries,
  useSaveRecurringEntry,
  useDeleteRecurringEntry,
  useAccountingJournals,
  useAccountingAccounts,
  type RecurringEntry,
} from '@/hooks/useAccounting';

interface RecurringLine {
  account_id: string;
  debit: string;
  credit: string;
  label: string;
}

const FREQUENCIES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
] as const;

const emptyLine = (): RecurringLine => ({ account_id: '', debit: '', credit: '', label: '' });

export default function RecurringEntriesPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_recurring_entries');
  const entries = useRecurringEntries();
  const save = useSaveRecurringEntry();
  const del = useDeleteRecurringEntry();
  const journals = useAccountingJournals();
  const accounts = useAccountingAccounts({ active: 'active' });

  const [editing, setEditing] = useState<RecurringEntry | 'new' | null>(null);
  const [name, setName] = useState('');
  const [journalId, setJournalId] = useState('');
  const [frequency, setFrequency] = useState('monthly');
  const [nextDate, setNextDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [lines, setLines] = useState<RecurringLine[]>([emptyLine(), emptyLine()]);
  const [confirmDelete, setConfirmDelete] = useState<RecurringEntry | null>(null);

  const openNew = () => {
    setEditing('new');
    setName('');
    setJournalId('');
    setFrequency('monthly');
    setNextDate('');
    setEndDate('');
    setLines([emptyLine(), emptyLine()]);
  };

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined;
    save
      .mutateAsync({
        id,
        body: {
          name: name.trim(),
          journal_id: journalId,
          frequency,
          next_date: nextDate,
          end_date: endDate || null,
          lines: lines.filter((l) => l.account_id),
        },
      })
      .then(() => {
        toast.success(id ? 'Recurring entry updated' : 'Recurring entry created');
        setEditing(null);
      })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const doDelete = () => {
    if (!confirmDelete) return;
    del
      .mutateAsync(confirmDelete.id)
      .then(() => {
        toast.success('Recurring entry deleted');
        setConfirmDelete(null);
      })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const updateLine = (i: number, patch: Partial<RecurringLine>) => {
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  };

  const addLine = () => setLines((ls) => [...ls, emptyLine()]);
  const removeLine = (i: number) => setLines((ls) => ls.filter((_, j) => j !== i));

  const rows = (entries.data ?? []) as RecurringEntry[];
  const accts = accounts.data?.data ?? [];

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Recurring Entries"
        description="Automatic journal entries posted on a schedule."
        actions={
          canManage ? (
            <Button onClick={openNew}>
              <Plus className="mr-2 h-4 w-4" /> New recurring entry
            </Button>
          ) : undefined
        }
      />

      {entries.isLoading && (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}

      {!entries.isLoading && rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No recurring entries yet.</div>
      )}

      {rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Journal</TableHead>
                <TableHead>Frequency</TableHead>
                <TableHead>Next date</TableHead>
                <TableHead className="text-right">Remaining</TableHead>
                <TableHead>Active</TableHead>
                {canManage && <TableHead className="w-16 text-right">Delete</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className={!r.is_active ? 'opacity-60' : ''}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="text-sm">{r.journal_name}</TableCell>
                  <TableCell className="text-sm capitalize">{r.frequency}</TableCell>
                  <TableCell className="text-sm">{r.next_date}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.remaining ?? '∞'}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={r.is_active ? 'border-success text-success-foreground' : 'border-border text-muted-foreground'}>
                      {r.is_active ? 'Active' : 'Paused'}
                    </Badge>
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon-sm" aria-label={`Delete ${r.name}`} title="Delete" onClick={() => setConfirmDelete(r)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New recurring entry' : 'Edit recurring entry'}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="re-name">Name</Label>
                <Input id="re-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Monthly rent" />
              </div>
              <div className="space-y-1.5">
                <Label>Journal</Label>
                <Select value={journalId || undefined} onValueChange={setJournalId}>
                  <SelectTrigger aria-label="Journal"><SelectValue placeholder="Choose journal" /></SelectTrigger>
                  <SelectContent>
                    {(journals.data ?? []).map((j: { id: string; code: string; name: string }) => (
                      <SelectItem key={j.id} value={j.id}>{j.code} · {j.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Frequency</Label>
                <Select value={frequency} onValueChange={setFrequency}>
                  <SelectTrigger aria-label="Frequency"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {FREQUENCIES.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="re-next">Next date</Label>
                <DateInput id="re-next" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="re-end">End date (optional)</Label>
                <DateInput id="re-end" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Lines</Label>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Account</TableHead>
                      <TableHead className="w-28">Debit</TableHead>
                      <TableHead className="w-28">Credit</TableHead>
                      <TableHead>Label</TableHead>
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lines.map((l, i) => (
                      <TableRow key={i}>
                        <TableCell className="p-1">
                          <Select value={l.account_id || undefined} onValueChange={(v) => updateLine(i, { account_id: v })}>
                            <SelectTrigger aria-label="Account"><SelectValue placeholder="Account" /></SelectTrigger>
                            <SelectContent>
                              {accts.map((a) => <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell className="p-1">
                          <Input type="number" min={0} step="0.01" value={l.debit} onChange={(e) => updateLine(i, { debit: e.target.value })} />
                        </TableCell>
                        <TableCell className="p-1">
                          <Input type="number" min={0} step="0.01" value={l.credit} onChange={(e) => updateLine(i, { credit: e.target.value })} />
                        </TableCell>
                        <TableCell className="p-1">
                          <Input value={l.label} maxLength={200} onChange={(e) => updateLine(i, { label: e.target.value })} placeholder="Description" />
                        </TableCell>
                        <TableCell className="p-1">
                          {lines.length > 2 && (
                            <Button variant="ghost" size="icon-sm" aria-label="Remove line" title="Remove line" onClick={() => removeLine(i)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Button variant="outline" size="sm" onClick={addLine}><Plus className="mr-1 h-3.5 w-3.5" /> Add line</Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!name.trim() || !journalId || !nextDate || save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmDelete} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete recurring entry</DialogTitle></DialogHeader>
          <DialogDescription>Are you sure you want to delete "{confirmDelete?.name}"? This cannot be undone.</DialogDescription>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>Cancel</Button>
            <Button variant="destructive" disabled={del.isPending} onClick={doDelete}>
              {del.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
