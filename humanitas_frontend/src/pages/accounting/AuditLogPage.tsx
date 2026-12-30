import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore, useInfiniteList } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { api } from '@/lib/api';
import { scopeKey, toQueryString } from '@/hooks/useProducts';

interface AuditEvent {
  id: string;
  created_at: string;
  action: string;
  entity_type: string;
  entity_id: string;
  user_name: string | null;
  details: string | null;
}

const ACTION_OPTIONS = ['all', 'create', 'update', 'delete', 'post', 'reverse', 'close', 'reopen'] as const;

export default function AuditLogPage() {
  const { hasPermission } = useAuth();
  const canView = hasPermission('view_accounting_audit_log');

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [action, setAction] = useState('all');

  const list = useInfiniteList<AuditEvent>(
    ['accounting', 'audit-log', ...scopeKey(), from, to, action],
    (page, limit) =>
      api.get<{ data: AuditEvent[]; meta: { total: number; page: number; limit: number } }>(
        `/accounting/audit-log${toQueryString({
          page,
          limit,
          from: from || undefined,
          to: to || undefined,
          action: action === 'all' ? undefined : action,
        })}`
      ),
  );

  if (!canView) {
    return <div className="p-6 text-sm text-muted-foreground">You do not have permission to view the audit log.</div>;
  }

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Accounting Audit Log" description="A read-only trail of every accounting action." />

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="al-from">From</Label>
          <DateInput id="al-from" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="al-to">To</Label>
          <DateInput id="al-to" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>Action</Label>
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="w-40" aria-label="Filter by action"><SelectValue /></SelectTrigger>
            <SelectContent>
              {ACTION_OPTIONS.map((a) => (
                <SelectItem key={a} value={a}>{a === 'all' ? 'All actions' : a}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {list.isLoading && (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}
      {list.isError && <div className="text-sm text-destructive">{errorMessage(list.error)}</div>}

      {!list.isLoading && list.rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">No audit events found.</div>
      )}

      {list.rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-44">Timestamp</TableHead>
                <TableHead className="w-28">Action</TableHead>
                <TableHead>Entity</TableHead>
                <TableHead className="w-56">Entity ID</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.rows.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="text-xs tabular-nums">{new Date(e.created_at).toLocaleString()}</TableCell>
                  <TableCell><Badge variant="outline">{e.action}</Badge></TableCell>
                  <TableCell className="text-sm">{e.entity_type}</TableCell>
                  <TableCell className="font-mono text-xs">{e.entity_id}</TableCell>
                  <TableCell className="text-sm">{e.user_name ?? '—'}</TableCell>
                  <TableCell className="max-w-xs truncate text-xs text-muted-foreground">{e.details ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <LoadMore
        hasNextPage={list.hasNextPage}
        isFetchingNextPage={list.isFetchingNextPage}
        fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length}
        total={list.total}
        noun="events"
      />
    </div>
  );
}
