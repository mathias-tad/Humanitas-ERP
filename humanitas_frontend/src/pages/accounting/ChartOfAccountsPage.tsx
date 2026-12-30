import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, ArchiveRestore, Edit2, Loader2, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  accountNormalBalance,
  formatEtb,
  useAccountingAccounts,
  useSaveAccount,
  type AccountRow,
  type AccountType,
} from '@/hooks/useAccounting';

/**
 * Chart of Accounts (/accounting/accounts): grouped by account type, normal-side balance,
 * search, type filter, archived toggle, create/edit/archive dialogs, click row -> General Ledger.
 */
export default function ChartOfAccountsPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_chart_of_accounts');

  const [q, setQ] = useState('');
  const [accountType, setAccountType] = useState<string>('all');
  const [showArchived, setShowArchived] = useState(false);

  const accounts = useAccountingAccounts({
    q: q.trim() || undefined,
    account_type: accountType === 'all' ? undefined : accountType,
    active: showArchived ? 'all' : 'active',
  });
  const save = useSaveAccount();

  const [editing, setEditing] = useState<AccountRow | 'new' | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('expense');
  const [reconcile, setReconcile] = useState(false);
  const [note, setNote] = useState('');
  const [parentId, setParentId] = useState<string>('');

  const openNew = () => {
    setEditing('new');
    setCode('');
    setName('');
    setType('expense');
    setReconcile(false);
    setNote('');
    setParentId('');
  };

  const openEdit = (a: AccountRow) => {
    setEditing(a);
    setCode(a.code);
    setName(a.name);
    setType(a.account_type);
    setReconcile(!!a.reconcile);
    setNote(a.note ?? '');
    setParentId(a.parent_id ?? '');
  };

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined;
    save
      .mutateAsync({
        id,
        body: {
          code: code.trim(),
          name: name.trim(),
          account_type: type,
          reconcile,
          note: note.trim() || undefined,
          parent_id: parentId || null,
        },
      })
      .then(() => {
        toast.success(id ? 'Account updated' : 'Account created');
        setEditing(null);
      })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const toggleArchive = (a: AccountRow) => {
    save
      .mutateAsync({ id: a.id, body: { is_active: !a.is_active } })
      .then(() => toast.success(a.is_active ? 'Account archived' : 'Account restored'))
      .catch((e) => toast.error(errorMessage(e)));
  };

  const grouped = useMemo(() => {
    const rows = accounts.data?.data ?? [];
    const byId = new Map(rows.map((r) => [r.id, r]));
    const depthOf = (r: AccountRow): number => {
      const pid = r.parent_id;
      if (!pid) return 0;
      const p = byId.get(pid);
      return p ? 1 + depthOf(p) : 1;
    };
    const withDepth = rows.map((r) => ({ ...r, _depth: depthOf(r) }));
    const byType = new Map<string, (AccountRow & { _depth: number })[]>();
    for (const r of withDepth) {
      const list = byType.get(r.account_type) ?? [];
      list.push(r);
      byType.set(r.account_type, list);
    }
    return ACCOUNT_TYPES.filter((t) => byType.has(t)).map((t) => ({
      type: t,
      label: ACCOUNT_TYPE_LABELS[t],
      rows: byType.get(t) ?? [],
    }));
  }, [accounts.data]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Chart of Accounts"
        description="Accounts grouped by statement type. Click any account to open its General Ledger."
        actions={
          canManage ? (
            <Button onClick={openNew}>
              <Plus className="mr-2 h-4 w-4" /> New account
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Search code or name"
            aria-label="Search accounts"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <Select value={accountType} onValueChange={setAccountType}>
          <SelectTrigger aria-label="Filter by account type" className="w-56">
            <SelectValue placeholder="All account types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All account types</SelectItem>
            {ACCOUNT_TYPES.map((t) => (
              <SelectItem key={t} value={t}>{ACCOUNT_TYPE_LABELS[t]}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="flex items-center gap-2">
          <Switch id="acc-show-archived" checked={showArchived} onCheckedChange={setShowArchived} />
          <Label htmlFor="acc-show-archived" className="text-sm font-normal">Show archived</Label>
        </div>
      </div>

      {accounts.isLoading && (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}
      {accounts.isError && <div className="text-sm text-destructive">{errorMessage(accounts.error)}</div>}

      {!accounts.isLoading && grouped.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">
          No accounts found. Set up Accounting in Settings first if the chart has not been installed.
        </div>
      )}

      <div className="space-y-4">
        {grouped.map((g) => (
          <div key={g.type} className="rounded-lg border">
            <div className="border-b bg-muted/40 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {g.label}
            </div>
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="w-28">Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead className="w-28">Reconcile</TableHead>
                  <TableHead className="w-44 text-right">Balance</TableHead>
                  {canManage && <TableHead className="w-24 text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {g.rows.map((a) => {
                  const bal = accountNormalBalance(a.account_type, a.debit, a.credit);
                  return (
                    <TableRow
                      key={a.id}
                      className={`erp-table-row cursor-pointer ${!a.is_active ? 'opacity-60' : ''}`}
                      onClick={() => navigate(`/accounting/reports?tab=gl&accountId=${a.id}`)}
                    >
                      <TableCell className="font-mono text-xs font-medium">{a.code}</TableCell>
                      <TableCell className="font-medium" style={a._depth ? { paddingLeft: `${1 + a._depth * 1.25}rem` } : undefined}>
                        {a.name}
                        {!a.is_active && <Badge variant="outline" className="ml-2 text-xs">Archived</Badge>}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{a.reconcile ? 'Yes' : 'No'}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatEtb(bal)}</TableCell>
                      {canManage && (
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Edit account ${a.code}`}
                              title={`Edit account ${a.code}`}
                              onClick={() => openEdit(a)}
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={a.is_active ? `Archive account ${a.code}` : `Restore account ${a.code}`}
                              title={a.is_active ? `Archive account ${a.code}` : `Restore account ${a.code}`}
                              disabled={save.isPending}
                              onClick={() => toggleArchive(a)}
                            >
                              {a.is_active ? <Archive className="h-3.5 w-3.5" /> : <ArchiveRestore className="h-3.5 w-3.5" />}
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ))}
      </div>

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New account' : `Edit ${editing?.code}`}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="coa-code">Code</Label>
                <Input id="coa-code" value={code} maxLength={20} onChange={(e) => setCode(e.target.value)} placeholder="6150" />
              </div>
              <div className="space-y-1.5">
                <Label>Account type</Label>
                <Select value={type} onValueChange={(v) => setType(v as AccountType)}>
                  <SelectTrigger aria-label="Account type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ACCOUNT_TYPES.map((t) => <SelectItem key={t} value={t}>{ACCOUNT_TYPE_LABELS[t]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="coa-name">Name</Label>
              <Input id="coa-name" value={name} maxLength={200} onChange={(e) => setName(e.target.value)} placeholder="Office Supplies" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="coa-parent">Parent account (optional)</Label>
              <Select value={parentId || '_none'} onValueChange={(v) => setParentId(v === '_none' ? '' : v)}>
                <SelectTrigger id="coa-parent"><SelectValue placeholder="None (top-level)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">None (top-level)</SelectItem>
                  {(accounts.data?.data ?? []).filter((a) => editing !== 'new' && editing ? a.id !== editing.id : true).map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <Label htmlFor="coa-reconcile">Allow reconciliation</Label>
                <p className="text-xs text-muted-foreground">For receivable, payable, and bank clearing accounts.</p>
              </div>
              <Switch id="coa-reconcile" checked={reconcile} onCheckedChange={setReconcile} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="coa-note">Note (optional)</Label>
              <Textarea id="coa-note" rows={2} value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!code.trim() || !name.trim() || save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
