import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { useAuth } from '@/context/AuthContext';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  MO_STATES,
  MO_STATE_LABELS,
  useInfiniteManufacturingOrders,
  type MOState,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const STATE_BADGE: Record<MOState, 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface'> = {
  draft: 'secondary',
  confirmed: 'info-surface',
  progress: 'warning-surface',
  done: 'success-surface',
  cancelled: 'destructive-surface',
};

export default function ManufacturingOrdersPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [stateFilter, setStateFilter] = useState<string>(ALL);
  const [priorityFilter, setPriorityFilter] = useState<string>(ALL);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    state: stateFilter !== ALL ? (stateFilter as MOState) : undefined,
    priority: priorityFilter !== ALL ? (priorityFilter as 'normal' | 'urgent') : undefined,
  };
  const orders = useInfiniteManufacturingOrders(filters);

  useShortcuts([
    { keys: '/', description: 'Search manufacturing orders', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_manufacturing_orders')
      ? [{ keys: 'n', description: 'New manufacturing order', group: 'Manufacturing', run: () => navigate('/manufacturing/orders/new') }]
      : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Manufacturing Orders"
        description="Production orders to manufacture finished goods from bills of materials."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Manufacturing Orders' }]}
        actions={
          hasPermission('create_manufacturing_orders') ? (
            <Button onClick={() => navigate('/manufacturing/orders/new')} title={shortcutHint('New manufacturing order', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New order
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            ref={searchRef}
            className="pl-8"
            placeholder="Search orders, products"
            aria-label="Search manufacturing orders"
            title={shortcutHint('Search manufacturing orders', '/')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={stateFilter} onValueChange={setStateFilter}>
          <SelectTrigger className="w-44" aria-label="State filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All states</SelectItem>
            {MO_STATES.map((s) => (
              <SelectItem key={s} value={s}>{MO_STATE_LABELS[s]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="w-36" aria-label="Priority filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any priority</SelectItem>
            <SelectItem value="normal">Normal</SelectItem>
            <SelectItem value="urgent">Urgent</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Reference</TableHead>
              <TableHead>Product</TableHead>
              <TableHead className="text-right">Progress</TableHead>
              <TableHead>State</TableHead>
              <TableHead>Priority</TableHead>
              <TableHead>Scheduled</TableHead>
              <TableHead>Source</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.rows.map((mo) => {
              const planned = Number(mo.quantity);
              const produced = Number(mo.quantity_produced);
              const progressPct = planned > 0 ? Math.min(100, Math.round((produced / planned) * 100)) : 0;
              return (
                <TableRow
                  key={mo.id}
                  className="erp-table-row cursor-pointer"
                  tabIndex={0}
                  onClick={() => navigate(`/manufacturing/orders/${mo.id}`)}
                  onKeyDown={(e) => e.key === 'Enter' && navigate(`/manufacturing/orders/${mo.id}`)}
                >
                  <TableCell className="font-medium">{mo.name}</TableCell>
                  <TableCell>
                    <div>{mo.product_name}</div>
                    {mo.product_sku && <div className="text-xs text-muted-foreground">{mo.product_sku}</div>}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <div className="h-1.5 w-16 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {produced.toLocaleString()} / {planned.toLocaleString()} {mo.uom_name}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATE_BADGE[mo.state]}>{MO_STATE_LABELS[mo.state]}</Badge>
                  </TableCell>
                  <TableCell>
                    {mo.priority === 'urgent' ? (
                      <Badge variant="destructive-surface">Urgent</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">Normal</span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {mo.scheduled_start ? mo.scheduled_start.slice(0, 10) : '--'}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {mo.origin ?? '--'}
                  </TableCell>
                </TableRow>
              );
            })}
            {!orders.rows.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {orders.isLoading ? 'Loading...' : 'No manufacturing orders yet.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <LoadMore
        hasNextPage={!!orders.hasNextPage}
        isFetchingNextPage={orders.isFetchingNextPage}
        fetchNextPage={orders.fetchNextPage}
        loaded={orders.rows.length}
        total={orders.total}
        noun="manufacturing orders"
      />
    </div>
  );
}
