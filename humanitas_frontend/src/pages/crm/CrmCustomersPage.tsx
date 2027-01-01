import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { GitMerge, Loader2, Search, Users } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { formatMoney, useCustomerMerge, useInfiniteCustomers, type CrmCustomer } from '@/hooks/useCrm';

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString();
}

export default function CrmCustomersPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState<string | undefined>();
  useEffect(() => { const t = setTimeout(() => setQ(search.trim() || undefined), 300); return () => clearTimeout(t); }, [search]);

  const customers = useInfiniteCustomers({ search: q });

  const [mergeOpen, setMergeOpen] = useState(false);
  const [keepId, setKeepId] = useState('');
  const [mergeId, setMergeId] = useState('');
  const merge = useCustomerMerge();

  const handleMerge = () => {
    if (!keepId.trim() || !mergeId.trim()) { toast.error('Select both customers'); return; }
    merge.mutate({ keep_id: keepId.trim(), merge_id: mergeId.trim() }, {
      onSuccess: () => { toast.success('Customers merged'); setMergeOpen(false); setKeepId(''); setMergeId(''); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  useShortcuts([
    { keys: '/', description: 'Search customers', group: 'Customers', run: () => searchRef.current?.focus() },
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Customers"
        description="Contacts enriched with CRM data: deals, pipeline value, activity and account manager."
        actions={
          hasPermission('merge_crm_customers') ? (
            <Button variant="outline" onClick={() => setMergeOpen(true)} title={shortcutHint('Merge customers', 'M')}>
              <GitMerge className="mr-2 h-4 w-4" /> Merge
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search customers by name, email or phone" aria-label="Search customers" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead className="text-right">Open Deals</TableHead>
              <TableHead className="text-right">Pipeline Value</TableHead>
              <TableHead>Last Activity</TableHead>
              <TableHead>Account Manager</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.rows.map((c: CrmCustomer) => (
              <TableRow key={c.id} className="erp-table-row">
                <TableCell>
                  <Link to={`/crm/customers/${c.id}`} className="font-medium text-primary hover:underline">{c.name}</Link>
                  {c.category_name && <Badge variant="outline" className="ml-2">{c.category_name}</Badge>}
                </TableCell>
                <TableCell className="text-sm">{c.email ?? '—'}</TableCell>
                <TableCell className="text-sm">{c.phone ?? '—'}</TableCell>
                <TableCell className="text-right text-sm">{c.open_deals}</TableCell>
                <TableCell className="text-right text-sm">{formatMoney(c.pipeline_value)}</TableCell>
                <TableCell className="text-sm">{formatDate(c.last_activity_at)}</TableCell>
                <TableCell className="text-sm">{c.account_manager_name ?? <span className="text-muted-foreground">None</span>}</TableCell>
              </TableRow>
            ))}
            {!customers.rows.length && (
              <TableRow><TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                {customers.isLoading ? 'Loading customers...' : (
                  <div className="flex flex-col items-center gap-2">
                    <Users className="h-8 w-8 opacity-40" />
                    {q ? `No customers match "${q}".` : 'No customers yet. Convert leads into contacts to see them here.'}
                  </div>
                )}
              </TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!customers.hasNextPage} isFetchingNextPage={customers.isFetchingNextPage} fetchNextPage={customers.fetchNextPage} loaded={customers.rows.length} total={customers.total} noun="customers" />

      {/* ── Merge dialog ───────────────────────────────────────────────────── */}
      <Dialog open={mergeOpen} onOpenChange={(o) => !o && setMergeOpen(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Merge Customers</DialogTitle>
            <DialogDescription>Deals, activities, complaints, feedback, orders and price lists of the duplicate move to the customer you keep, and the duplicate is archived. A duplicate that already has invoices, bills or payments cannot be merged away: keep that one instead.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="merge-keep">Customer to keep</Label>
              <EntityPicker id="merge-keep" type="contact" value={keepId || null} onChange={(id) => setKeepId(id ?? '')} placeholder="Find the customer…" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="merge-into">Duplicate to merge into it (will be archived)</Label>
              <EntityPicker id="merge-into" type="contact" value={mergeId || null} onChange={(id) => setMergeId(id ?? '')} placeholder="Find the duplicate…" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMergeOpen(false)}>Cancel</Button>
            <Button disabled={merge.isPending || !keepId || !mergeId} onClick={handleMerge}>
              {merge.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Merge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
