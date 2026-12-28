import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Play, CheckCircle2, Search, Clock } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  useWorkOrders,
  useInfiniteWorkCenters,
  useStartWorkOrder,
  useFinishWorkOrder,
  WO_STATE_LABELS,
  type WorkOrder,
  type WorkOrderState,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const KANBAN_COLUMNS: { state: WorkOrderState; variant: 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' }[] = [
  { state: 'pending', variant: 'secondary' },
  { state: 'ready', variant: 'info-surface' },
  { state: 'progress', variant: 'warning-surface' },
  { state: 'done', variant: 'success-surface' },
];

export default function WorkOrdersPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [workCenterId, setWorkCenterId] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const workCenters = useInfiniteWorkCenters({});
  const filters = {
    search: term || undefined,
    work_center_id: workCenterId || undefined,
  };
  const allOrders = useWorkOrders(filters);

  const startWO = useStartWorkOrder();
  const finishWO = useFinishWorkOrder();

  const handleStart = (id: string) => {
    startWO.mutate(id, {
      onSuccess: () => toast.success('Work order started'),
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const handleFinish = (id: string) => {
    finishWO.mutate(id, {
      onSuccess: () => toast.success('Work order finished'),
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  useShortcuts([
    { keys: '/', description: 'Search work orders', group: 'Shop Floor', run: () => searchRef.current?.focus() },
  ]);

  const ordersByState = (state: WorkOrderState): WorkOrder[] =>
    (allOrders.data?.data ?? []).filter((wo) => wo.state === state);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Shop Floor"
        description="Work orders by status across your work centers."
        breadcrumbs={[
          { label: 'Manufacturing', href: '/manufacturing' },
          { label: 'Shop Floor' },
        ]}
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            ref={searchRef}
            className="pl-8"
            placeholder="Search operations, MOs..."
            aria-label="Search work orders"
            title={shortcutHint('Search work orders', '/')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={workCenterId || ALL} onValueChange={(v) => setWorkCenterId(v === ALL ? '' : v)}>
          <SelectTrigger className="w-52" aria-label="Work center">
            <SelectValue placeholder="All work centers" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All work centers</SelectItem>
            {workCenters.rows.map((wc) => (
              <SelectItem key={wc.id} value={wc.id}>{wc.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {allOrders.isLoading && <p className="text-sm text-muted-foreground">Loading work orders...</p>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {KANBAN_COLUMNS.map(({ state, variant }) => {
          const items = ordersByState(state);
          return (
            <div key={state} className="flex flex-col rounded-lg border bg-muted/30">
              <div className="flex items-center justify-between border-b px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <Badge variant={variant}>{WO_STATE_LABELS[state]}</Badge>
                  <span className="text-xs text-muted-foreground tabular-nums">{items.length}</span>
                </div>
              </div>
              <div className="flex-1 space-y-2 p-2 overflow-y-auto max-h-[calc(100vh-320px)]">
                {items.map((wo) => (
                  <KanbanCard
                    key={wo.id}
                    wo={wo}
                    canEdit={hasPermission('edit_work_orders')}
                    onStart={handleStart}
                    onFinish={handleFinish}
                    isPending={startWO.isPending || finishWO.isPending}
                  />
                ))}
                {!items.length && (
                  <p className="py-6 text-center text-xs text-muted-foreground">No work orders</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function KanbanCard({
  wo,
  canEdit,
  onStart,
  onFinish,
  isPending,
}: {
  wo: WorkOrder;
  canEdit: boolean;
  onStart: (id: string) => void;
  onFinish: (id: string) => void;
  isPending: boolean;
}) {
  return (
    <div className="rounded-lg border bg-card p-3 shadow-sm transition-shadow hover:shadow-md">
      <div className="text-sm font-medium">{wo.operation_name}</div>
      <div className="mt-1 text-xs text-muted-foreground">
        <Link to={`/manufacturing/orders/${wo.mo_id}`} className="hover:underline">{wo.mo_name}</Link>
      </div>
      <div className="mt-1 text-xs text-muted-foreground">{wo.work_center_name}</div>
      <div className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
        <Clock className="h-3 w-3" />
        {wo.duration_expected} min expected
        {wo.duration_actual != null && <span> / {wo.duration_actual} min actual</span>}
      </div>
      {canEdit && wo.state === 'ready' && (
        <Button size="sm" className="mt-2 w-full" onClick={() => onStart(wo.id)} disabled={isPending}>
          <Play className="mr-1 h-3 w-3" /> Start
        </Button>
      )}
      {canEdit && wo.state === 'progress' && (
        <Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => onFinish(wo.id)} disabled={isPending}>
          <CheckCircle2 className="mr-1 h-3 w-3" /> Finish
        </Button>
      )}
    </div>
  );
}
