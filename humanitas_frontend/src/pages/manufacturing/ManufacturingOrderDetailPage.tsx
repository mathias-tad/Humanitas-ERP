import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, GitBranch, Package, Pause, Pencil, Play, Scissors, Square, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  useManufacturingOrder,
  useConfirmManufacturingOrder,
  useStartManufacturingOrder,
  useProduceManufacturingOrder,
  useDoneManufacturingOrder,
  useSplitManufacturingOrder,
  useCancelManufacturingOrder,
  useStartWorkOrder,
  usePauseWorkOrder,
  useFinishWorkOrder,
  useQualityChecks,
  MO_PRIORITY_LABELS,
  MO_STATE_LABELS,
  QC_CHECK_TYPE_LABELS,
  QC_RESULT_LABELS,
  WO_STATE_LABELS,
  num,
  type MOState,
  type QualityCheck,
  type QualityCheckResult,
  type QualityCheckType,
  type WorkOrder,
  type WorkOrderState,
} from '@/hooks/useManufacturing';

type Variant = 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface';

const STATE_BADGE_VARIANT: Record<MOState, Variant> = {
  draft: 'secondary',
  confirmed: 'info-surface',
  progress: 'warning-surface',
  done: 'success-surface',
  cancelled: 'destructive-surface',
};

const WO_BADGE_VARIANT: Record<WorkOrderState, Variant> = {
  pending: 'secondary',
  ready: 'info-surface',
  progress: 'warning-surface',
  done: 'success-surface',
  cancelled: 'destructive-surface',
};

const QC_BADGE_VARIANT: Record<QualityCheckResult, Variant> = {
  pending: 'secondary',
  pass: 'success-surface',
  fail: 'destructive-surface',
  warning: 'warning-surface',
};

const qty = (v: string | number | null | undefined) => num(v).toLocaleString(undefined, { maximumFractionDigits: 4 });
const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : '—');

type CheckRow = QualityCheck & { check_type?: QualityCheckType };

export default function ManufacturingOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const order = useManufacturingOrder(id);
  const qualityChecks = useQualityChecks({ mo_id: id });
  const [tab, setTab] = useState('components');
  const [producing, setProducing] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);

  const confirmMO = useConfirmManufacturingOrder();
  const startMO = useStartManufacturingOrder();
  const doneMO = useDoneManufacturingOrder();
  const cancelMO = useCancelManufacturingOrder();
  const startWO = useStartWorkOrder();
  const pauseWO = usePauseWorkOrder();
  const finishWO = useFinishWorkOrder();

  const mo = order.data;

  const runAction = (action: typeof confirmMO, done: string) => {
    if (!id) return;
    action.mutate(id, {
      onSuccess: () => toast.success(done),
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const runWorkOrder = (action: typeof startWO, wo: WorkOrder, done: string) => {
    action.mutate(wo.id, {
      onSuccess: () => { toast.success(done); void order.refetch(); },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  if (order.isLoading) {
    return (
      <div className="flex items-center justify-center p-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!mo) {
    return (
      <div className="p-6 text-center text-muted-foreground">
        <Package className="mx-auto mb-2 h-8 w-8 opacity-40" />
        Manufacturing order not found.
      </div>
    );
  }

  const open = mo.state !== 'done' && mo.state !== 'cancelled';
  const consume = mo.consume_lines ?? [];
  const produce = mo.produce_lines ?? [];
  const workOrders = mo.work_orders ?? [];
  const checks = (qualityChecks.data?.data ?? []) as CheckRow[];
  const remaining = Math.max(0, num(mo.quantity) - num(mo.quantity_produced));
  const hasExcise = num(mo.excise_amount) > 0 || produce.some((l) => num(l.excise_rate) > 0 || num(l.excise_amount) > 0);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title={mo.name}
        breadcrumbs={[
          { label: 'Manufacturing', href: '/manufacturing' },
          { label: 'Orders', href: '/manufacturing/orders' },
          { label: mo.name },
        ]}
        badge={<Badge variant={STATE_BADGE_VARIANT[mo.state]}>{MO_STATE_LABELS[mo.state]}</Badge>}
        actions={
          <div className="flex flex-wrap gap-2">
            {mo.state === 'draft' && hasPermission('confirm_manufacturing_orders') && (
              <Button onClick={() => runAction(confirmMO, 'Order confirmed')} disabled={confirmMO.isPending}>
                <CheckCircle2 className="mr-2 h-4 w-4" /> Confirm
              </Button>
            )}
            {mo.state === 'confirmed' && hasPermission('start_manufacturing_orders') && (
              <Button onClick={() => runAction(startMO, 'Production started')} disabled={startMO.isPending}>
                <Play className="mr-2 h-4 w-4" /> Start production
              </Button>
            )}
            {(mo.state === 'confirmed' || mo.state === 'progress') && hasPermission('produce_manufacturing_orders') && (
              <>
                <Button variant={remaining > 0 ? 'default' : 'outline'} onClick={() => setProducing(true)}>
                  <Package className="mr-2 h-4 w-4" /> Produce
                </Button>
                {num(mo.quantity_produced) > 0 && (
                  <Button
                    onClick={() => {
                      if (num(mo.quantity_produced) < num(mo.quantity)) {
                        setDoneOpen(true);
                      } else {
                        doneMO.mutate({ id: mo.id }, {
                          onSuccess: () => toast.success('Order done'),
                          onError: (e) => toast.error(errorMessage(e)),
                        });
                      }
                    }}
                    disabled={doneMO.isPending}
                  >
                    <Square className="mr-2 h-4 w-4" /> Mark as done
                  </Button>
                )}
              </>
            )}
            {(mo.state === 'confirmed' || mo.state === 'progress') && hasPermission('split_manufacturing_orders') && remaining > 0 && (
              <Button variant="outline" onClick={() => setSplitting(true)}>
                <Scissors className="mr-2 h-4 w-4" /> Split
              </Button>
            )}
            {mo.state === 'draft' && hasPermission('edit_manufacturing_orders') && (
              <Button variant="outline" onClick={() => navigate(`/manufacturing/orders/${mo.id}/edit`)}>
                <Pencil className="mr-2 h-4 w-4" /> Edit
              </Button>
            )}
            {open && num(mo.quantity_produced) === 0 && hasPermission('cancel_manufacturing_orders') && (
              <Button variant="outline" onClick={() => runAction(cancelMO, 'Order cancelled')} disabled={cancelMO.isPending}>
                <XCircle className="mr-2 h-4 w-4" /> Cancel
              </Button>
            )}
          </div>
        }
      />
      <ActiveScopeBanner />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <InfoField label="Product" value={mo.product_name} sub={mo.product_sku} />
        <InfoField
          label="Bill of Materials"
          value={mo.bom_id ? (mo.bom_reference || 'Bill of materials') : '—'}
          to={mo.bom_id ? `/manufacturing/boms/${mo.bom_id}` : undefined}
        />
        <InfoField label="Produced" value={`${qty(mo.quantity_produced)} / ${qty(mo.quantity)} ${mo.uom_name ?? ''}`} />
        <InfoField label="Priority" value={MO_PRIORITY_LABELS[mo.priority] ?? mo.priority} />
        <InfoField label="Scheduled" value={day(mo.date_planned)} />
        <InfoField label="Deadline" value={day(mo.date_deadline)} />
        <InfoField label="Started" value={day(mo.date_start)} />
        <InfoField label="Finished" value={day(mo.date_finished)} />
        <InfoField label="Components location" value={mo.location_src_name ?? 'Default'} />
        <InfoField label="Finished products location" value={mo.location_dest_name ?? 'Default'} />
        {num(mo.excise_amount) > 0 && (
          <InfoField label="Excise Tax" value={num(mo.excise_amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} />
        )}
        {mo.origin && <InfoField label="Source document" value={mo.origin} />}
        {mo.notes && <InfoField label="Notes" value={mo.notes} />}
      </section>

      {(mo.backorder_of_name || mo.split_from_name || (mo.child_backorders && mo.child_backorders.length > 0)) && (
        <section className="rounded-lg border p-4">
          <h3 className="mb-2 text-sm font-semibold flex items-center gap-1.5">
            <GitBranch className="h-4 w-4" /> Lineage
          </h3>
          <div className="flex flex-wrap gap-4 text-sm">
            {mo.backorder_of_name && (
              <div>
                <span className="text-muted-foreground">Backorder of </span>
                <Link className="text-primary hover:underline font-medium" to={`/manufacturing/orders/${mo.backorder_of}`}>
                  {mo.backorder_of_name}
                </Link>
              </div>
            )}
            {mo.split_from_name && (
              <div>
                <span className="text-muted-foreground">Split from </span>
                <Link className="text-primary hover:underline font-medium" to={`/manufacturing/orders/${mo.split_from}`}>
                  {mo.split_from_name}
                </Link>
              </div>
            )}
            {mo.child_backorders && mo.child_backorders.length > 0 && (
              <div>
                <span className="text-muted-foreground">Backorders: </span>
                {mo.child_backorders.map((bo, i) => (
                  <span key={bo.id}>
                    {i > 0 && ', '}
                    <Link className="text-primary hover:underline font-medium" to={`/manufacturing/orders/${bo.id}`}>
                      {bo.name}
                    </Link>
                    <span className="text-muted-foreground"> ({qty(bo.quantity)})</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="components">Components ({consume.length})</TabsTrigger>
          <TabsTrigger value="finished">Produced ({produce.length})</TabsTrigger>
          <TabsTrigger value="work-orders">Work Orders ({workOrders.length})</TabsTrigger>
          <TabsTrigger value="quality">Quality Checks ({checks.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="components" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">To consume</TableHead>
                  <TableHead className="text-right">Consumed</TableHead>
                  <TableHead>Unit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {consume.map((line) => (
                  <TableRow key={line.id} className="erp-table-row">
                    <TableCell>
                      <div className="font-medium">{line.product_name}</div>
                      {line.product_sku && <div className="text-xs text-muted-foreground">{line.product_sku}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{qty(line.quantity_planned)}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(line.quantity_consumed)}</TableCell>
                    <TableCell>{line.uom_name ?? ''}</TableCell>
                  </TableRow>
                ))}
                {!consume.length && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
                      {mo.state === 'draft' ? 'Components are listed when the order is confirmed.' : 'No components'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="finished" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead>Kind</TableHead>
                  {hasExcise && <TableHead className="text-right">Excise Rate (%)</TableHead>}
                  {hasExcise && <TableHead className="text-right">Excise Amount</TableHead>}
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {produce.map((line) => (
                  <TableRow key={line.id} className="erp-table-row">
                    <TableCell>
                      <div className="font-medium">{line.product_name}</div>
                      {line.product_sku && <div className="text-xs text-muted-foreground">{line.product_sku}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{qty(line.quantity)}</TableCell>
                    <TableCell>{line.uom_name ?? ''}</TableCell>
                    <TableCell>{line.is_byproduct ? 'By-product' : 'Finished product'}</TableCell>
                    {hasExcise && <TableCell className="text-right tabular-nums">{num(line.excise_rate) > 0 ? qty(line.excise_rate) : '—'}</TableCell>}
                    {hasExcise && <TableCell className="text-right tabular-nums">{num(line.excise_amount) > 0 ? num(line.excise_amount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—'}</TableCell>}
                    <TableCell className="whitespace-nowrap text-xs">{day(line.created_at)}</TableCell>
                  </TableRow>
                ))}
                {!produce.length && (
                  <TableRow>
                    <TableCell colSpan={hasExcise ? 7 : 5} className="py-8 text-center text-sm text-muted-foreground">Nothing produced yet</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="work-orders" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Operation</TableHead>
                  <TableHead>Work center</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Expected (min)</TableHead>
                  <TableHead className="text-right">Actual (min)</TableHead>
                  <TableHead className="w-48" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {workOrders.map((wo) => (
                  <TableRow key={wo.id} className="erp-table-row">
                    <TableCell className="font-medium">{wo.name}</TableCell>
                    <TableCell>{wo.work_center_name}</TableCell>
                    <TableCell><Badge variant={WO_BADGE_VARIANT[wo.state]}>{WO_STATE_LABELS[wo.state]}</Badge></TableCell>
                    <TableCell className="text-right tabular-nums">{qty(wo.duration_expected)}</TableCell>
                    <TableCell className="text-right tabular-nums">{num(wo.duration_actual) ? qty(wo.duration_actual) : '—'}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {(wo.state === 'pending' || wo.state === 'ready') && mo.state !== 'draft' && open && hasPermission('start_work_orders') && (
                          <Button size="sm" variant="outline" onClick={() => runWorkOrder(startWO, wo, 'Work order started')} disabled={startWO.isPending}>
                            <Play className="mr-1 h-3.5 w-3.5" /> Start
                          </Button>
                        )}
                        {wo.state === 'progress' && hasPermission('pause_work_orders') && (
                          <Button size="sm" variant="outline" onClick={() => runWorkOrder(pauseWO, wo, 'Work order paused')} disabled={pauseWO.isPending}>
                            <Pause className="mr-1 h-3.5 w-3.5" /> Pause
                          </Button>
                        )}
                        {wo.state === 'progress' && hasPermission('finish_work_orders') && (
                          <Button size="sm" onClick={() => runWorkOrder(finishWO, wo, 'Work order done')} disabled={finishWO.isPending}>
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Done
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {!workOrders.length && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                      {mo.state === 'draft' ? 'Work orders are created when the order is confirmed.' : 'No work orders'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="quality" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Control point</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead className="text-right">Measured</TableHead>
                  <TableHead>Checked by</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {checks.map((qc) => (
                  <TableRow key={qc.id} className="erp-table-row">
                    <TableCell className="font-medium">{qc.control_point_name ?? '—'}</TableCell>
                    <TableCell>{qc.check_type ? QC_CHECK_TYPE_LABELS[qc.check_type] : '—'}</TableCell>
                    <TableCell><Badge variant={QC_BADGE_VARIANT[qc.result]}>{QC_RESULT_LABELS[qc.result]}</Badge></TableCell>
                    <TableCell className="text-right tabular-nums">{qc.measure_value != null ? qty(qc.measure_value) : ''}</TableCell>
                    <TableCell>{qc.checked_by_name ?? '—'}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{day(qc.checked_at ?? qc.created_at)}</TableCell>
                  </TableRow>
                ))}
                {!checks.length && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                      {qualityChecks.isLoading ? 'Loading...' : 'No quality checks'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {producing && id && (
        <ProduceDialog
          moId={id}
          remaining={remaining}
          unit={mo.uom_name ?? ''}
          onClose={() => setProducing(false)}
        />
      )}

      {splitting && id && (
        <SplitDialog
          moId={id}
          maxQty={remaining}
          unit={mo.uom_name ?? ''}
          onClose={() => setSplitting(false)}
        />
      )}

      {doneOpen && id && (
        <DoneBackorderDialog
          moId={id}
          produced={num(mo.quantity_produced)}
          planned={num(mo.quantity)}
          unit={mo.uom_name ?? ''}
          onClose={() => setDoneOpen(false)}
        />
      )}
    </div>
  );
}

function ProduceDialog({ moId, remaining, unit, onClose }: { moId: string; remaining: number; unit: string; onClose: () => void }) {
  const produceMO = useProduceManufacturingOrder();
  const [quantity, setQuantity] = useState(remaining > 0 ? String(remaining) : '');

  const save = () => {
    const q = Number(quantity);
    if (!(q > 0)) { toast.error('Enter the quantity produced'); return; }
    produceMO.mutate(
      { id: moId, quantity: q },
      {
        onSuccess: () => { toast.success('Production recorded'); onClose(); },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Record production</DialogTitle>
          <DialogDescription>
            Components are consumed from stock and the finished product is added to stock.
            {remaining > 0 ? ` ${remaining.toLocaleString()} ${unit} still to produce.` : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="produce-qty">Quantity{unit ? ` (${unit})` : ''}</Label>
            <Input id="produce-qty" type="number" min="0" step="any" value={quantity} autoFocus
              onChange={(e) => setQuantity(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={produceMO.isPending}>{produceMO.isPending ? 'Saving...' : 'Record'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SplitDialog({ moId, maxQty, unit, onClose }: { moId: string; maxQty: number; unit: string; onClose: () => void }) {
  const splitMO = useSplitManufacturingOrder();
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState('');

  const save = () => {
    const q = Number(quantity);
    if (!(q > 0) || q >= maxQty) {
      toast.error(`Enter a quantity between 0 and ${maxQty}`);
      return;
    }
    splitMO.mutate(
      { id: moId, quantity: q },
      {
        onSuccess: (data) => {
          toast.success('Order split successfully');
          onClose();
          navigate(`/manufacturing/orders/${data.split.id}`);
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Split manufacturing order</DialogTitle>
          <DialogDescription>
            Move part of the remaining quantity ({maxQty.toLocaleString()} {unit}) to a new order.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="split-qty">Quantity to split off{unit ? ` (${unit})` : ''}</Label>
            <Input id="split-qty" type="number" min="0" max={maxQty} step="any" value={quantity} autoFocus
              onChange={(e) => setQuantity(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={splitMO.isPending}>{splitMO.isPending ? 'Splitting...' : 'Split'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DoneBackorderDialog({ moId, produced, planned, unit, onClose }: {
  moId: string; produced: number; planned: number; unit: string; onClose: () => void;
}) {
  const doneMO = useDoneManufacturingOrder();
  const navigate = useNavigate();
  const remaining = planned - produced;

  const finish = (createBackorder: boolean) => {
    doneMO.mutate(
      { id: moId, create_backorder: createBackorder },
      {
        onSuccess: (data) => {
          if (createBackorder && data.backorderId) {
            toast.success('Order done — backorder created');
            navigate(`/manufacturing/orders/${data.backorderId}`);
          } else {
            toast.success('Order done');
          }
          onClose();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Partial production</DialogTitle>
          <DialogDescription>
            Only {produced.toLocaleString()} of {planned.toLocaleString()} {unit} produced.
            {remaining > 0 && ` ${remaining.toLocaleString()} ${unit} remaining.`}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Create a backorder for the remaining quantity, or close this order without one?
        </p>
        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="outline" onClick={() => finish(false)} disabled={doneMO.isPending}>
            Close without backorder
          </Button>
          <Button onClick={() => finish(true)} disabled={doneMO.isPending}>
            Create backorder
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InfoField({ label, value, sub, to }: { label: string; value: string; sub?: string | null; to?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-semibold">{to ? <Link className="text-primary hover:underline" to={to}>{value}</Link> : value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
