import { useEffect, useRef, useState } from 'react';
import { Download, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { useRecordDrawer } from '@/components/platform/RecordDrawer';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  downloadTransfersCsv, useInfiniteInventoryTransfers,
  TRANSFER_STATE_LABELS, type TransferState,
} from '@/hooks/useInventory';

type StateTab = 'all' | TransferState;
const TABS: StateTab[] = ['all', 'draft', 'waiting', 'ready', 'in_progress', 'done', 'cancelled'];

const STATE_TONE: Record<TransferState, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  draft: 'outline', waiting: 'outline', ready: 'secondary', in_progress: 'secondary', done: 'default', cancelled: 'destructive',
};

export default function PurchaseReturnsPage() {
  const { hasPermission } = useAuth();
  const drawer = useRecordDrawer();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [state, setState] = useState<StateTab>('all');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = { search: term || undefined, state: state === 'all' ? undefined : state, transfer_type: 'return_out' as const };
  const transfers = useInfiniteInventoryTransfers(filters);
  const open = (id: string, name?: string) => drawer.open({ type: 'transfer', mode: 'edit', id, title: name ? `Return ${name}` : 'Return' });
  const create = () => drawer.open({ type: 'transfer', mode: 'create', initial: { transfer_type: 'return_out' } });

  const exportCsv = () => downloadTransfersCsv(filters).catch((e) => toast.error(errorMessage(e)));
  useShortcuts([
    ...(hasPermission('create_purchase_returns') ? [{ keys: 'n', description: 'New purchase return', group: 'Purchase Returns', run: create }] : []),
    { keys: '/', description: 'Search purchase returns', group: 'Purchase Returns', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_purchase_returns') ? [{ keys: 'e', description: 'Export to CSV', group: 'Purchase Returns', run: exportCsv }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Purchase Returns"
        description="Return goods to vendors. Each return creates a reverse stock move from your warehouse back to the vendor."
        actions={(
          <div className="flex gap-2">
            {hasPermission('export_purchase_returns') && (
              <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}><Download className="mr-2 h-4 w-4" /> Export</Button>
            )}
            {hasPermission('create_purchase_returns') && (
              <Button onClick={create} title={shortcutHint('New return', 'n')}><Plus className="mr-2 h-4 w-4" /> New return</Button>
            )}
          </div>
        )}
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Number, vendor or reference" aria-label="Search purchase returns"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Tabs value={state} onValueChange={(v) => setState(v as StateTab)}>
          <TabsList>
            {TABS.map((t) => <TabsTrigger key={t} value={t}>{t === 'all' ? 'All' : TRANSFER_STATE_LABELS[t]}</TabsTrigger>)}
          </TabsList>
        </Tabs>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Source</TableHead>
              <TableHead>Scheduled</TableHead>
              <TableHead className="text-right">Lines</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transfers.rows.map((t) => (
              <TableRow key={t.id} className="erp-table-row cursor-pointer" tabIndex={0} onClick={() => open(t.id, t.name)}
                onKeyDown={(e) => e.key === 'Enter' && open(t.id, t.name)}>
                <TableCell className="font-medium">{t.name}</TableCell>
                <TableCell>{t.partner_name ?? '—'}</TableCell>
                <TableCell className="text-xs">{t.origin ?? '—'}</TableCell>
                <TableCell className="text-xs">{t.scheduled_date ? t.scheduled_date.slice(0, 10) : '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{t.move_count}</TableCell>
                <TableCell><Badge variant={STATE_TONE[t.state]}>{TRANSFER_STATE_LABELS[t.state]}</Badge></TableCell>
              </TableRow>
            ))}
            {transfers.rows.length === 0 && !transfers.isLoading && (
              <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">No purchase returns found</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!transfers.hasNextPage} isFetchingNextPage={transfers.isFetchingNextPage} fetchNextPage={transfers.fetchNextPage}
        loaded={transfers.rows.length} total={transfers.total} noun="returns" />
    </div>
  );
}
