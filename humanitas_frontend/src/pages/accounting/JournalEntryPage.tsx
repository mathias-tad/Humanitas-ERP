import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, ChevronsUpDown, ExternalLink, FileText, Loader2, Paperclip, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  accountingSourceLabel,
  accountingSourceLink,
  checkEntryGridBalance,
  formatEtb,
  useAccountingAccounts,
  useAccountingJournals,
  useCreateJournalEntry,
  useDeleteJournalEntry,
  useJournalEntry,
  usePostJournalEntry,
  useReverseJournalEntry,
  useUpdateJournalEntry,
  useEntryAttachments,
  useAddEntryAttachment,
  useRemoveEntryAttachment,
  downloadEntryAttachment,
  type AccountRow,
} from '@/hooks/useAccounting';

interface GridLine {
  key: string;
  account_id: string | null;
  partner_id: string | null;
  partner_name: string | null;
  label: string;
  debit: string;
  credit: string;
}

let lineSeq = 0;
const nextKey = () => `jl-${++lineSeq}`;
const todayIso = () => new Date().toISOString().slice(0, 10);

const emptyLine = (): GridLine => ({
  key: nextKey(),
  account_id: null,
  partner_id: null,
  partner_name: null,
  label: '',
  debit: '',
  credit: '',
});

/** Searchable account picker (code + name). */
function AccountPicker({
  accounts,
  value,
  onChange,
  disabled,
}: {
  accounts: AccountRow[];
  value: string | null;
  onChange: (accountId: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = accounts.find((a) => a.id === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className="truncate">
            {selected ? `${selected.code} · ${selected.name}` : 'Pick account…'}
          </span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[340px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search code or name…" />
          <CommandList>
            <CommandEmpty>No account found.</CommandEmpty>
            <CommandGroup>
              {accounts.map((a) => (
                <CommandItem
                  key={a.id}
                  value={`${a.code} ${a.name}`}
                  onSelect={() => {
                    onChange(a.id);
                    setOpen(false);
                  }}
                >
                  <Check className={`mr-2 h-3.5 w-3.5 ${a.id === value ? 'opacity-100' : 'opacity-0'}`} />
                  <span className="font-mono text-xs mr-2">{a.code}</span>
                  <span className="truncate">{a.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function AttachmentsSection({ entryId, isDraft }: { entryId: string; isDraft: boolean }) {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_entry_attachments');
  const attachments = useEntryAttachments(entryId);
  const addAttachment = useAddEntryAttachment();
  const removeAttachment = useRemoveEntryAttachment();
  const input = useRef<HTMLInputElement>(null);
  const rows = attachments.data ?? [];

  const upload = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    addAttachment.mutateAsync({ entryId, file })
      .then(() => toast.success(`${file.name} attached`))
      .catch((err) => toast.error(errorMessage(err)))
      .finally(() => { if (input.current) input.current.value = ''; });
  };

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-medium">Attachments</h3>
          {rows.length > 0 && <Badge variant="secondary">{rows.length}</Badge>}
        </div>
        {canManage && isDraft && (
          <>
            <input ref={input} type="file" className="hidden" aria-label="Attachment file"
              accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.docx,.xlsx,.pptx,.doc,.xls,.csv,.txt"
              onChange={(e) => upload(e.target.files)} />
            <Button variant="outline" size="sm" disabled={addAttachment.isPending} onClick={() => input.current?.click()}>
              {addAttachment.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Plus className="mr-1 h-3.5 w-3.5" />} Attach file
            </Button>
          </>
        )}
      </div>
      {rows.length === 0 && !attachments.isLoading && (
        <p className="text-xs text-muted-foreground">
          {isDraft
            ? 'No attachments yet. Attach the receipt, contract or bank advice behind this entry before posting it (PDF, picture, Office or CSV, up to 5 MB).'
            : 'No attachments. Documents are attached while the entry is a draft.'}
        </p>
      )}
      {rows.length > 0 && (
        <div className="space-y-1.5">
          {rows.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-2 rounded border px-3 py-2 text-sm">
              <button type="button" className="flex min-w-0 items-center gap-2 text-left hover:underline"
                onClick={() => downloadEntryAttachment(a).catch((err) => toast.error(errorMessage(err)))}>
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate font-medium">{a.file_name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatFileSize(a.file_size)}</span>
              </button>
              {canManage && isDraft && (
                <Button
                  variant="ghost" size="icon-sm" aria-label="Remove attachment" title="Remove attachment"
                  onClick={() => removeAttachment.mutateAsync(a.id).then(() => toast.success('Removed')).catch((err) => toast.error(errorMessage(err)))}
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Journal Entry form & detail (/accounting/entries/new, /accounting/entries/:id).
 */
export default function JournalEntryPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { hasPermission } = useAuth();

  const entry = useJournalEntry(isNew ? undefined : id);
  const journals = useAccountingJournals();
  const accounts = useAccountingAccounts({ active: 'active' });
  const createMut = useCreateJournalEntry();
  const updateMut = useUpdateJournalEntry();
  const deleteMut = useDeleteJournalEntry();
  const postMut = usePostJournalEntry();
  const reverseMut = useReverseJournalEntry();

  const [journalId, setJournalId] = useState('');
  const [entryDate, setEntryDate] = useState(todayIso);
  const [ref, setRef] = useState('');
  const [partnerId, setPartnerId] = useState<string | null>(null);
  const [partnerLabel, setPartnerLabel] = useState<string | null>(null);
  const [lines, setLines] = useState<GridLine[]>(() => [emptyLine(), emptyLine()]);
  const [dirty, setDirty] = useState(false);

  const [reverseOpen, setReverseOpen] = useState(false);
  const [revDate, setRevDate] = useState(todayIso);
  const [revReason, setRevReason] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    const e = entry.data;
    if (!e) return;
    setJournalId(e.journal_id);
    setEntryDate(e.entry_date);
    setRef(e.ref ?? '');
    setPartnerId(e.partner_id);
    setPartnerLabel(e.partner_name);
    setLines(
      e.items.map((it) => ({
        key: nextKey(),
        account_id: it.account_id,
        partner_id: it.partner_id,
        partner_name: it.partner_name,
        label: it.label ?? '',
        debit: Number(it.debit) > 0 ? String(it.debit) : '',
        credit: Number(it.credit) > 0 ? String(it.credit) : '',
      })),
    );
    setDirty(false);
  }, [entry.data]);

  useEffect(() => {
    if (isNew && !journalId && journals.data?.length) {
      const misc = journals.data.find((j) => j.journal_type === 'general' && j.is_active) ?? journals.data[0];
      if (misc) setJournalId(misc.id);
    }
  }, [isNew, journalId, journals.data]);

  const e = entry.data;
  const state = e?.state ?? 'draft';
  const editable = isNew ? hasPermission('create_journal_entries') : state === 'draft' && hasPermission('create_journal_entries');
  const canPost = !isNew && state === 'draft' && hasPermission('post_journal_entries');
  const canDelete = !isNew && state === 'draft' && !e?.source_model && hasPermission('delete_journal_entries');
  const canReverse = !isNew && state === 'posted' && !e?.reversed_by_id && hasPermission('reverse_journal_entries');

  const balance = useMemo(() => checkEntryGridBalance(lines), [lines]);
  const busy = createMut.isPending || updateMut.isPending || postMut.isPending || reverseMut.isPending || deleteMut.isPending;

  const patchLine = (key: string, patch: Partial<GridLine>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    setDirty(true);
  };
  const addLine = () => {
    setLines((ls) => [...ls, emptyLine()]);
    setDirty(true);
  };
  const removeLine = (key: string) => {
    setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.key !== key) : ls));
    setDirty(true);
  };

  const payloadLines = () =>
    lines
      .filter((l) => l.account_id && (Number(l.debit || 0) > 0 || Number(l.credit || 0) > 0))
      .map((l) => ({
        account_id: l.account_id as string,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        ...(l.label.trim() ? { label: l.label.trim() } : {}),
        ...(l.partner_id ? { partner_id: l.partner_id } : {}),
      }));

  const doSave = async () => {
    if (isNew && !journalId) {
      toast.error('Choose a journal');
      return null;
    }
    const items = payloadLines();
    if (!items.length) {
      toast.error('Add at least one line with an amount');
      return null;
    }
    try {
      if (isNew) {
        const created = await createMut.mutateAsync({
          journal_id: journalId,
          entry_date: entryDate,
          ...(ref.trim() ? { ref: ref.trim() } : {}),
          ...(partnerId ? { partner_id: partnerId } : {}),
          lines: items,
        });
        toast.success('Draft journal entry created');
        setDirty(false);
        navigate(`/accounting/entries/${created.id}`, { replace: true });
        return created;
      } else {
        const updated = await updateMut.mutateAsync({
          id: id!,
          body: {
            entry_date: entryDate,
            ref: ref.trim() || undefined,
            partner_id: partnerId || undefined,
            lines: items,
          },
        });
        toast.success('Saved');
        setDirty(false);
        return updated;
      }
    } catch (err) {
      toast.error(errorMessage(err));
      return null;
    }
  };

  const doPost = async () => {
    if (!id || isNew) return;
    if (dirty && editable) {
      const saved = await doSave();
      if (!saved) return;
    }
    try {
      await postMut.mutateAsync(id);
      toast.success('Journal entry posted');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const doReverse = async () => {
    if (!id || isNew) return;
    try {
      const rev = await reverseMut.mutateAsync({
        id,
        date: revDate || undefined,
        reason: revReason.trim() || undefined,
      });
      toast.success(`Reversed with ${rev.name ?? 'reversal entry'}`);
      setReverseOpen(false);
      navigate(`/accounting/entries/${rev.id}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const doDelete = async () => {
    if (!id || isNew) return;
    try {
      await deleteMut.mutateAsync(id);
      toast.success('Draft entry deleted');
      navigate('/accounting/entries');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  useShortcuts([
    ...(editable ? [{ keys: 'mod+s', allowInInputs: true, description: 'Save draft', group: 'Journal Entry', run: () => { void doSave(); } }] : []),
    ...(editable ? [{ keys: 'alt+n', allowInInputs: true, description: 'Add line', group: 'Journal Entry', run: addLine }] : []),
    ...(canPost && balance.balanced ? [{ keys: 'p', description: 'Post entry', group: 'Journal Entry', run: () => { void doPost(); } }] : []),
  ]);

  if (!isNew && entry.isLoading) {
    return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }
  if (!isNew && entry.isError) {
    return <div className="p-6 text-sm text-destructive">{errorMessage(entry.error)}</div>;
  }

  const activeAccounts = accounts.data?.data ?? [];
  const sourceLink = accountingSourceLink(e?.source_model, e?.source_id);
  const hasFx = !editable && e?.items.some((i) => i.currency) === true;

  return (
    <div className="space-y-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" asChild aria-label="Back to journal entries" title="Back to journal entries">
            <Link to="/accounting/entries"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <h1 className="text-xl font-semibold">{isNew ? 'New journal entry' : (e?.name ?? 'Draft journal entry')}</h1>
            <p className="text-xs text-muted-foreground">
              {isNew ? 'Double-entry manual posting' : `${e?.journal_code} · ${e?.journal_name}`}
            </p>
          </div>
        </div>

        <Badge variant={state === 'posted' ? 'success-surface' : 'secondary'}>
          {state === 'posted' ? 'Posted' : 'Draft'}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {editable && (
          <Button onClick={() => void doSave()} disabled={busy || (!dirty && !isNew)} title={shortcutHint('Save', 'mod+s')}>
            <Save className="mr-1.5 h-4 w-4" /> Save
          </Button>
        )}
        {canPost && (
          <Button
            variant="default"
            onClick={() => void doPost()}
            disabled={busy || !balance.balanced}
            title={balance.problem ?? shortcutHint('Post entry', 'p')}
          >
            <Check className="mr-1.5 h-4 w-4" /> Post
          </Button>
        )}
        {canReverse && (
          <Button variant="outline" onClick={() => { setRevDate(todayIso()); setRevReason(''); setReverseOpen(true); }} disabled={busy}>
            <RotateCcw className="mr-1.5 h-4 w-4" /> Reverse
          </Button>
        )}
        {canDelete && (
          <Button variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)} disabled={busy}>
            <Trash2 className="mr-1.5 h-4 w-4" /> Delete
          </Button>
        )}
      </div>

      {(sourceLink || e?.reversed_entry_id || e?.reversed_by_id) && (
        <div className="flex flex-wrap gap-3 rounded-lg border bg-muted/30 px-4 py-2.5 text-xs">
          {sourceLink && (
            <Link to={sourceLink} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
              Source: {accountingSourceLabel(e?.source_model)} <ExternalLink className="h-3 w-3" />
            </Link>
          )}
          {e?.reversed_entry_id && (
            <Link to={`/accounting/entries/${e.reversed_entry_id}`} className="font-medium text-primary hover:underline">
              Reversal of original entry →
            </Link>
          )}
          {e?.reversed_by_id && (
            <Link to={`/accounting/entries/${e.reversed_by_id}`} className="font-medium text-warning-foreground hover:underline">
              Reversed by another entry →
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-4 rounded-lg border p-4 md:grid-cols-4">
        <div className="space-y-1.5">
          <Label>Journal</Label>
          <Select value={journalId} onValueChange={(v) => { setJournalId(v); setDirty(true); }} disabled={!isNew}>
            <SelectTrigger aria-label="Journal"><SelectValue placeholder="Journal…" /></SelectTrigger>
            <SelectContent>
              {(journals.data ?? []).filter((j) => j.is_active).map((j) => (
                <SelectItem key={j.id} value={j.id}>{j.code} · {j.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="je-date">Entry date</Label>
          <DateInput id="je-date" value={entryDate} disabled={!editable} onChange={(ev) => { setEntryDate(ev.target.value); setDirty(true); }} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="je-ref">Reference</Label>
          <Input id="je-ref" value={ref} maxLength={300} disabled={!editable} placeholder="Optional reference"
            onChange={(ev) => { setRef(ev.target.value); setDirty(true); }} />
        </div>

        <div className="space-y-1.5">
          <Label>Partner</Label>
          <EntityPicker
            type="contact"
            value={partnerId}
            valueLabel={partnerLabel}
            disabled={!editable}
            placeholder="Optional partner…"
            onChange={(pid, rec) => {
              setPartnerId(pid);
              setPartnerLabel(rec ? ((rec as { name?: string }).name ?? null) : null);
              setDirty(true);
            }}
          />
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead className="w-[28%]">Account</TableHead>
              <TableHead className="w-[22%]">Partner</TableHead>
              <TableHead>Label</TableHead>
              <TableHead className="w-32 text-right">Debit</TableHead>
              <TableHead className="w-32 text-right">Credit</TableHead>
              {hasFx && <TableHead className="w-36 text-right">Foreign amount</TableHead>}
              {editable && <TableHead className="w-10" />}
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l, idx) => (
              <TableRow key={l.key} className="erp-table-row">
                <TableCell>
                  {editable ? (
                    <AccountPicker
                      accounts={activeAccounts}
                      value={l.account_id}
                      onChange={(aid) => patchLine(l.key, { account_id: aid })}
                    />
                  ) : (
                    <span className="text-sm">
                      {(() => {
                        const item = e?.items[idx];
                        return item ? `${item.account_code} · ${item.account_name}` : '—';
                      })()}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  {editable ? (
                    <EntityPicker
                      type="contact"
                      value={l.partner_id}
                      valueLabel={l.partner_name}
                      placeholder="Partner…"
                      onChange={(pid, rec) => patchLine(l.key, {
                        partner_id: pid,
                        partner_name: rec ? ((rec as { name?: string }).name ?? null) : null,
                      })}
                    />
                  ) : (
                    <span className="text-sm text-muted-foreground">{l.partner_name ?? '—'}</span>
                  )}
                </TableCell>
                <TableCell>
                  {editable ? (
                    <Input value={l.label} maxLength={300} aria-label="Line label" placeholder="Description"
                      onChange={(ev) => patchLine(l.key, { label: ev.target.value })} />
                  ) : (
                    <span className="text-sm">{l.label || '—'}</span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {editable ? (
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      className="text-right tabular-nums"
                      aria-label="Debit"
                      value={l.debit}
                      onChange={(ev) => patchLine(l.key, { debit: ev.target.value, ...(Number(ev.target.value) > 0 ? { credit: '' } : {}) })}
                    />
                  ) : (
                    <span className="tabular-nums">{Number(l.debit || 0) > 0 ? formatEtb(l.debit, false) : ''}</span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {editable ? (
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      className="text-right tabular-nums"
                      aria-label="Credit"
                      value={l.credit}
                      onChange={(ev) => patchLine(l.key, { credit: ev.target.value, ...(Number(ev.target.value) > 0 ? { debit: '' } : {}) })}
                    />
                  ) : (
                    <span className="tabular-nums">{Number(l.credit || 0) > 0 ? formatEtb(l.credit, false) : ''}</span>
                  )}
                </TableCell>
                {hasFx && (
                  <TableCell className="text-right">
                    {(() => {
                      const item = e?.items[idx];
                      if (!item?.currency) return null;
                      const n = Number(item.amount_currency ?? 0);
                      return <span className="tabular-nums">{formatEtb(Math.abs(n), false)} {item.currency}</span>;
                    })()}
                  </TableCell>
                )}
                {editable && (
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remove line"
                      title="Remove line"
                      onClick={() => removeLine(l.key)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 px-4 py-2.5 text-sm">
          <div>
            {editable && (
              <Button variant="ghost" size="sm" onClick={addLine} title={shortcutHint('Add line', 'alt+n')}>
                <Plus className="mr-1 h-4 w-4" /> Add line
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-6 tabular-nums">
            <span>Debit: <b>{formatEtb(balance.totalDebit)}</b></span>
            <span>Credit: <b>{formatEtb(balance.totalCredit)}</b></span>
            <span className={balance.balanced ? 'text-success-foreground font-medium' : 'text-destructive font-medium'}>
              {balance.balanced ? 'Balanced' : (balance.problem ?? `Difference: ${formatEtb(balance.difference)}`)}
            </span>
          </div>
        </div>
      </div>

      {!isNew && id && <AttachmentsSection entryId={id} isDraft={(entry.data?.state ?? 'draft') === 'draft'} />}

      <Dialog open={reverseOpen} onOpenChange={setReverseOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Reverse {e?.name}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="rev-date">Reversal date</Label>
              <DateInput id="rev-date" value={revDate} onChange={(ev) => setRevDate(ev.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rev-reason">Reason</Label>
              <Input id="rev-reason" value={revReason} maxLength={200} onChange={(ev) => setRevReason(ev.target.value)} placeholder="Correction" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReverseOpen(false)}>Cancel</Button>
            <Button onClick={() => void doReverse()} disabled={reverseMut.isPending}>
              {reverseMut.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Reverse entry
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Delete draft entry?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">This draft has never been posted and will be permanently removed.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Keep it</Button>
            <Button variant="destructive" onClick={() => void doDelete()} disabled={deleteMut.isPending}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
