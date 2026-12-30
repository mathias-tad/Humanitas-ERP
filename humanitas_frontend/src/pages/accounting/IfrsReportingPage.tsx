import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Edit2, Loader2, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { formatEtb, useAccountingAccounts } from '@/hooks/useAccounting';
import {
  FRAMEWORKS,
  STATEMENT_TYPES,
  useCompanyFramework,
  useSaveCompanyFramework,
  useStatementLines,
  useSaveStatementLine,
  useDeleteStatementLine,
  useStatementMappings,
  useSaveStatementMapping,
  useGenerateStatement,
  useDisclosureNotes,
  useSaveDisclosureNote,
  useDeleteDisclosureNote,
  type StatementLine,
  type StatementMapping,
  type GeneratedStatement,
  type DisclosureNote,
} from '@/hooks/useIfrs';

export default function IfrsReportingPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('view_accounting_reports');
  const canManage = hasPermission('manage_ifrs_reporting');

  if (!canView) {
    return <div className="p-6 text-sm text-muted-foreground">You do not have permission to view IFRS reporting.</div>;
  }

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="IFRS / GAAP Reporting" description="Map your chart of accounts to standardized financial statements." />

      <Tabs defaultValue="framework">
        <TabsList>
          <TabsTrigger value="framework">Framework</TabsTrigger>
          <TabsTrigger value="lines">Statement Lines</TabsTrigger>
          <TabsTrigger value="mappings">Mappings</TabsTrigger>
          <TabsTrigger value="generate">Generate</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
        </TabsList>

        <TabsContent value="framework" className="pt-2"><FrameworkTab canManage={canManage} /></TabsContent>
        <TabsContent value="lines" className="pt-2"><LinesTab canManage={canManage} /></TabsContent>
        <TabsContent value="mappings" className="pt-2"><MappingsTab canManage={canManage} /></TabsContent>
        <TabsContent value="generate" className="pt-2"><GenerateTab /></TabsContent>
        <TabsContent value="notes" className="pt-2"><NotesTab canManage={canManage} /></TabsContent>
      </Tabs>
    </div>
  );
}

function FrameworkTab({ canManage }: { canManage: boolean }) {
  const fw = useCompanyFramework();
  const save = useSaveCompanyFramework();
  const [value, setValue] = useState('');

  const current = fw.data?.framework ?? '';
  const changed = value && value !== current;

  const submit = () => {
    save
      .mutateAsync({ framework: value })
      .then(() => toast.success('Framework updated'))
      .catch((e) => toast.error(errorMessage(e)));
  };

  return (
    <div className="max-w-md space-y-3">
      <p className="text-sm text-muted-foreground">Choose the reporting framework for the active company.</p>
      {fw.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
      {!fw.isLoading && (
        <>
          <Select value={value || current || undefined} onValueChange={setValue} disabled={!canManage}>
            <SelectTrigger aria-label="Framework"><SelectValue placeholder="Choose framework" /></SelectTrigger>
            <SelectContent>
              {FRAMEWORKS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
            </SelectContent>
          </Select>
          {canManage && changed && (
            <Button disabled={save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function LinesTab({ canManage }: { canManage: boolean }) {
  const [stmtType, setStmtType] = useState<string>(STATEMENT_TYPES[0].value);
  const lines = useStatementLines(stmtType);
  const save = useSaveStatementLine();
  const del = useDeleteStatementLine();

  const [editing, setEditing] = useState<StatementLine | 'new' | null>(null);
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [parentId, setParentId] = useState('');
  const [seq, setSeq] = useState('0');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const openNew = () => { setEditing('new'); setCode(''); setLabel(''); setParentId(''); setSeq('0'); };
  const openEdit = (l: StatementLine) => { setEditing(l); setCode(l.code); setLabel(l.label); setParentId(l.parent_id ?? ''); setSeq(String(l.sequence)); };

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined;
    save
      .mutateAsync({ id, body: { statement_type: stmtType, code: code.trim(), label: label.trim(), parent_id: parentId || null, sequence: Number(seq) } })
      .then(() => { toast.success(id ? 'Line updated' : 'Line created'); setEditing(null); })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const toggle = (id: string) => setExpanded((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const rows: StatementLine[] = lines.data ?? [];
  const roots = useMemo(() => rows.filter((r) => !r.parent_id), [rows]);
  const childrenOf = (pid: string) => rows.filter((r) => r.parent_id === pid);

  const renderRow = (l: StatementLine, depth: number): React.ReactNode[] => {
    const kids = childrenOf(l.id);
    const isExpanded = expanded.has(l.id);
    return [
      <TableRow key={l.id}>
        <TableCell style={{ paddingLeft: `${depth * 24 + 8}px` }}>
          {kids.length > 0 ? (
            <Button variant="ghost" size="icon-sm" aria-label={isExpanded ? 'Collapse' : 'Expand'} title={isExpanded ? 'Collapse' : 'Expand'} onClick={() => toggle(l.id)}>
              {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </Button>
          ) : <span className="inline-block w-7" />}
          <span className="font-mono text-xs">{l.code}</span>
        </TableCell>
        <TableCell className="font-medium">{l.label}</TableCell>
        <TableCell className="text-xs tabular-nums">{l.sequence}</TableCell>
        {canManage && (
          <TableCell className="text-right">
            <div className="inline-flex gap-1">
              <Button variant="ghost" size="icon-sm" aria-label={`Edit ${l.code}`} title="Edit" onClick={() => openEdit(l)}>
                <Edit2 className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Delete ${l.code}`} title="Delete" onClick={() => del.mutateAsync(l.id).then(() => toast.success('Line deleted')).catch((e) => toast.error(errorMessage(e)))}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </TableCell>
        )}
      </TableRow>,
      ...(isExpanded ? kids.flatMap((c) => renderRow(c, depth + 1)) : []),
    ];
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={stmtType} onValueChange={setStmtType}>
          <SelectTrigger className="w-64" aria-label="Statement type"><SelectValue /></SelectTrigger>
          <SelectContent>
            {STATEMENT_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
          </SelectContent>
        </Select>
        {canManage && <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" /> New line</Button>}
      </div>

      {lines.isLoading && <div className="flex justify-center p-8"><Loader2 className="h-4 w-4 animate-spin" /></div>}

      {!lines.isLoading && roots.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No statement lines for this type.</div>
      )}

      {roots.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-56">Code</TableHead>
                <TableHead>Label</TableHead>
                <TableHead className="w-20">Seq</TableHead>
                {canManage && <TableHead className="w-24 text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>{roots.flatMap((r) => renderRow(r, 0))}</TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New statement line' : 'Edit statement line'}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sl-code">Code</Label>
                <Input id="sl-code" value={code} maxLength={20} onChange={(e) => setCode(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="sl-seq">Sequence</Label>
                <Input id="sl-seq" type="number" min={0} value={seq} onChange={(e) => setSeq(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sl-label">Label</Label>
              <Input id="sl-label" value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Parent (optional)</Label>
              <Select value={parentId || 'none'} onValueChange={(v) => setParentId(v === 'none' ? '' : v)}>
                <SelectTrigger aria-label="Parent line"><SelectValue placeholder="None (root)" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None (root)</SelectItem>
                  {rows.map((r) => <SelectItem key={r.id} value={r.id}>{r.code} · {r.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!code.trim() || !label.trim() || save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MappingsTab({ canManage }: { canManage: boolean }) {
  const [stmtType, setStmtType] = useState<string>(STATEMENT_TYPES[0].value);
  const stmtLines = useStatementLines(stmtType);
  const mappings = useStatementMappings(stmtType);
  const accounts = useAccountingAccounts({ active: 'active' });
  const save = useSaveStatementMapping();

  const [lineId, setLineId] = useState('');
  const [accountId, setAccountId] = useState('');

  const submit = () => {
    save
      .mutateAsync({ statement_line_id: lineId, account_id: accountId })
      .then(() => { toast.success('Mapping saved'); setAccountId(''); })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const lineList: StatementLine[] = stmtLines.data ?? [];
  const mapList: StatementMapping[] = mappings.data ?? [];
  const accts = accounts.data?.data ?? [];

  return (
    <div className="space-y-3">
      <Select value={stmtType} onValueChange={setStmtType}>
        <SelectTrigger className="w-64" aria-label="Statement type"><SelectValue /></SelectTrigger>
        <SelectContent>
          {STATEMENT_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
        </SelectContent>
      </Select>

      {canManage && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
          <div className="space-y-1.5">
            <Label>Statement line</Label>
            <Select value={lineId || undefined} onValueChange={setLineId}>
              <SelectTrigger className="w-56" aria-label="Statement line"><SelectValue placeholder="Choose line" /></SelectTrigger>
              <SelectContent>
                {lineList.map((l) => <SelectItem key={l.id} value={l.id}>{l.code} · {l.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Account</Label>
            <Select value={accountId || undefined} onValueChange={setAccountId}>
              <SelectTrigger className="w-64" aria-label="Account"><SelectValue placeholder="Choose account" /></SelectTrigger>
              <SelectContent>
                {accts.map((a) => <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button disabled={!lineId || !accountId || save.isPending} onClick={submit}>
            {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Add mapping
          </Button>
        </div>
      )}

      {mappings.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}

      {mapList.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Statement line</TableHead>
                <TableHead>Account</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {mapList.map((m, i) => (
                <TableRow key={i}>
                  <TableCell className="text-sm">{m.line_code} · {m.line_label}</TableCell>
                  <TableCell className="text-sm">{m.account_code} · {m.account_name}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function GenerateTab() {
  const [stmtType, setStmtType] = useState<string>(STATEMENT_TYPES[0].value);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const generate = useGenerateStatement();
  const [result, setResult] = useState<GeneratedStatement | null>(null);

  const run = () => {
    generate
      .mutateAsync({ statement_type: stmtType, date_from: dateFrom, date_to: dateTo })
      .then((r) => setResult(r))
      .catch((e) => toast.error(errorMessage(e)));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label>Statement type</Label>
          <Select value={stmtType} onValueChange={setStmtType}>
            <SelectTrigger className="w-64" aria-label="Statement type"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STATEMENT_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="gen-from">From</Label>
          <DateInput id="gen-from" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="gen-to">To</Label>
          <DateInput id="gen-to" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </div>
        <Button disabled={!dateFrom || !dateTo || generate.isPending} onClick={run}>
          {generate.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Generate
        </Button>
      </div>

      {result && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Line</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.lines.map((l, i) => (
                <TableRow key={i} className={l.is_total ? 'bg-muted/50 font-semibold' : ''}>
                  <TableCell className="font-mono text-xs" style={{ paddingLeft: `${(l.depth ?? 0) * 20 + 12}px` }}>{l.code}</TableCell>
                  <TableCell>{l.label}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatEtb(l.amount, false)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function NotesTab({ canManage }: { canManage: boolean }) {
  const notes = useDisclosureNotes();
  const save = useSaveDisclosureNote();
  const del = useDeleteDisclosureNote();

  const [editing, setEditing] = useState<DisclosureNote | 'new' | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [stmtType, setStmtType] = useState('');
  const [period, setPeriod] = useState('');

  const openNew = () => { setEditing('new'); setTitle(''); setBody(''); setStmtType(''); setPeriod(''); };
  const openEdit = (n: DisclosureNote) => { setEditing(n); setTitle(n.title); setBody(n.body); setStmtType(n.statement_type ?? ''); setPeriod(n.period ?? ''); };

  const submit = () => {
    const id = editing && editing !== 'new' ? editing.id : undefined;
    save
      .mutateAsync({ id, body: { title: title.trim(), body: body.trim(), statement_type: stmtType || null, period: period || null } })
      .then(() => { toast.success(id ? 'Note updated' : 'Note created'); setEditing(null); })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const rows: DisclosureNote[] = notes.data ?? [];

  return (
    <div className="space-y-3">
      {canManage && (
        <div className="flex justify-end">
          <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" /> New note</Button>
        </div>
      )}

      {notes.isLoading && <Loader2 className="h-4 w-4 animate-spin" />}

      {!notes.isLoading && rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No disclosure notes.</div>
      )}

      {rows.length > 0 && (
        <div className="space-y-2">
          {rows.map((n) => (
            <div key={n.id} className="rounded-lg border p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-medium">{n.title}</h4>
                  <div className="flex gap-2 text-xs text-muted-foreground">
                    {n.statement_type && <Badge variant="outline">{n.statement_type}</Badge>}
                    {n.period && <span>{n.period}</span>}
                  </div>
                </div>
                {canManage && (
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label={`Edit ${n.title}`} title="Edit" onClick={() => openEdit(n)}>
                      <Edit2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${n.title}`} title="Delete" onClick={() => del.mutateAsync(n.id).then(() => toast.success('Note deleted')).catch((e) => toast.error(errorMessage(e)))}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm">{n.body}</p>
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === 'new' ? 'New disclosure note' : 'Edit note'}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="dn-title">Title</Label>
              <Input id="dn-title" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Statement type (optional)</Label>
                <Select value={stmtType || 'none'} onValueChange={(v) => setStmtType(v === 'none' ? '' : v)}>
                  <SelectTrigger aria-label="Statement type"><SelectValue placeholder="All" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">All</SelectItem>
                    {STATEMENT_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="dn-period">Period (optional)</Label>
                <Input id="dn-period" value={period} maxLength={50} onChange={(e) => setPeriod(e.target.value)} placeholder="FY 2025" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dn-body">Body</Label>
              <Textarea id="dn-body" rows={6} value={body} maxLength={10000} onChange={(e) => setBody(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={!title.trim() || !body.trim() || save.isPending} onClick={submit}>
              {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
