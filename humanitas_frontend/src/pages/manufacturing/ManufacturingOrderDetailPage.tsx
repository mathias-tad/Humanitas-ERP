import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, Play, Square, XCircle, Package } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  useManufacturingOrder,
  useConfirmManufacturingOrder,
  useStartManufacturingOrder,
  useProduceManufacturingOrder,
  useDoneManufacturingOrder,
  useCancelManufacturingOrder,
  useWorkOrders,
  useQualityChecks,
  MO_STATE_LABELS,
  WO_STATE_LABELS,
  type MOState,
  type WorkOrderState,
  type QualityCheckState,
} from '@/hooks/useManufacturing';

const STATE_BADGE_VARIANT: Record<MOState, 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface'> = {
  draft: 'secondary',
  confirmed: 'info-surface',
  progress: 'warning-surface',
  done: 'success-surface',
  cancelled: 'destructive-surface',
};

const WO_BADGE_VARIANT: Record<WorkOrderState, 'secondary' | 'info-surface' | 'warning-surface' | 'success-surface' | 'destructive-surface'> = {
  pending: 'secondary',
  ready: 'info-surface',
  progress: 'warning-surface',
  done: 'success-surface',
  cancelled: 'destructive-surface',
};

const QC_BADGE_VARIANT: Record<QualityCheckState, 'secondary' | 'success-surface' | 'destructive-surface'> = {
  todo: 'secondary',
  pass: 'success-surface',
  fail: 'destructive-surface',
};

const qty = (v: string | number | undefined) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

export default function ManufacturingOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const order = useManufacturingOrder(id);
  const workOrders = useWorkOrders({ mo_id: id });
  const qualityChecks = useQualityChecks({ mo_id: id });
  const [tab, setTab] = useState('components');

  const confirmMO = useConfirmManufacturingOrder();
  const startMO = useStartManufacturingOrder();
  const produceMO = useProduceManufacturingOrder();
  const doneMO = useDoneManufacturingOrder();
  const cancelMO = useCancelManufacturingOrder();

  const mo = order.data;

  const runAction = (action: typeof confirmMO, label: string) => {
    if (!id) return;
    action.mutate(id, {
      onSuccess: () => toast.success(`${label} successful`),
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  const runProduce = () => {
    if (!id) return;
    produceMO.mutate(
      { id },
      {
        onSuccess: () => toast.success('Production recorded'),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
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

  const canEdit = hasPermission('edit_manufacturing_orders');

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
          <div className="flex gap-2">
            {mo.state === 'draft' && canEdit && (
              <>
                <Button onClick={() => runAction(confirmMO, 'Confirmation')} disabled={confirmMO.isPending}>
                  <CheckCircle2 className="mr-2 h-4 w-4" /> Confirm
                </Button>
                <Button variant="outline" onClick={() => runAction(cancelMO, 'Cancellation')} disabled={cancelMO.isPending}>
                  <XCircle className="mr-2 h-4 w-4" /> Cancel
                </Button>
              </>
            )}
            {mo.state === 'confirmed' && canEdit && (
              <>
                <Button onClick={() => runAction(startMO, 'Start production')} disabled={startMO.isPending}>
                  <Play className="mr-2 h-4 w-4" /> Start Production
                </Button>
                <Button variant="outline" onClick={() => runAction(cancelMO, 'Cancellation')} disabled={cancelMO.isPending}>
                  <XCircle className="mr-2 h-4 w-4" /> Cancel
                </Button>
              </>
            )}
            {mo.state === 'progress' && canEdit && (
              <>
                <Button variant="outline" onClick={runProduce} disabled={produceMO.isPending}>
                  <Play className="mr-2 h-4 w-4" /> Record Production
                </Button>
                <Button onClick={() => runAction(doneMO, 'Mark done')} disabled={doneMO.isPending}>
                  <Square className="mr-2 h-4 w-4" /> Mark Done
                </Button>
              </>
            )}
          </div>
        }
      />
      <ActiveScopeBanner />

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <InfoField label="Product" value={mo.product_name} sub={mo.product_sku} />
        <InfoField label="Bill of Materials" value={mo.bom_product_name ?? '—'} />
        <InfoField label="Quantity" value={`${qty(mo.quantity_produced)} / ${qty(mo.quantity)} ${mo.uom_name}`} />
        <InfoField label="Priority" value={mo.priority === 'urgent' ? 'Urgent' : 'Normal'} />
        <InfoField label="Scheduled Start" value={mo.scheduled_start?.slice(0, 10) ?? '—'} />
        <InfoField label="Scheduled End" value={mo.scheduled_end?.slice(0, 10) ?? '—'} />
        <InfoField label="Origin" value={mo.origin ?? '—'} />
        {mo.notes && <InfoField label="Notes" value={mo.notes} />}
      </section>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="components">Components ({mo.consume_lines?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="finished">Finished Products ({mo.produce_lines?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="work-orders">Work Orders ({workOrders.data?.data?.length ?? 0})</TabsTrigger>
          <TabsTrigger value="quality">Quality Checks ({qualityChecks.data?.data?.length ?? 0})</TabsTrigger>
        </TabsList>

        <TabsContent value="components" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Planned</TableHead>
                  <TableHead className="text-right">Done</TableHead>
                  <TableHead>UoM</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(mo.consume_lines ?? []).map((line) => (
                  <TableRow key={line.id} className="erp-table-row">
                    <TableCell>
                      <div className="font-medium">{line.product_name}</div>
                      {line.product_sku && <div className="text-xs text-muted-foreground">{line.product_sku}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{qty(line.quantity_planned)}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(line.quantity_done)}</TableCell>
                    <TableCell>{line.uom_name}</TableCell>
                  </TableRow>
                ))}
                {!(mo.consume_lines ?? []).length && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">No components</TableCell>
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
                  <TableHead className="text-right">Planned</TableHead>
                  <TableHead className="text-right">Done</TableHead>
                  <TableHead>UoM</TableHead>
                  <TableHead>Lot</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(mo.produce_lines ?? []).map((line) => (
                  <TableRow key={line.id} className="erp-table-row">
                    <TableCell>
                      <div className="font-medium">{line.product_name}</div>
                      {line.product_sku && <div className="text-xs text-muted-foreground">{line.product_sku}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{qty(line.quantity_planned)}</TableCell>
                    <TableCell className="text-right tabular-nums">{qty(line.quantity_done)}</TableCell>
                    <TableCell>{line.uom_name}</TableCell>
                    <TableCell>{line.lot_name ?? '—'}</TableCell>
                  </TableRow>
                ))}
                {!(mo.produce_lines ?? []).length && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No finished products</TableCell>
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
                  <TableHead>Work Center</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead className="text-right">Expected (min)</TableHead>
                  <TableHead className="text-right">Actual (min)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(workOrders.data?.data ?? []).map((wo) => (
                  <TableRow key={wo.id} className="erp-table-row">
                    <TableCell className="font-medium">{wo.operation_name}</TableCell>
                    <TableCell>{wo.work_center_name}</TableCell>
                    <TableCell><Badge variant={WO_BADGE_VARIANT[wo.state]}>{WO_STATE_LABELS[wo.state]}</Badge></TableCell>
                    <TableCell className="text-right tabular-nums">{wo.duration_expected}</TableCell>
                    <TableCell className="text-right tabular-nums">{wo.duration_actual ?? '—'}</TableCell>
                  </TableRow>
                ))}
                {!(workOrders.data?.data ?? []).length && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                      {workOrders.isLoading ? 'Loading...' : 'No work orders'}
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
                  <TableHead>Name</TableHead>
                  <TableHead>Check Type</TableHead>
                  <TableHead>State</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead>Checked By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(qualityChecks.data?.data ?? []).map((qc) => (
                  <TableRow key={qc.id} className="erp-table-row">
                    <TableCell className="font-medium">{qc.name}</TableCell>
                    <TableCell className="capitalize">{qc.check_type.replace('_', ' ')}</TableCell>
                    <TableCell><Badge variant={QC_BADGE_VARIANT[qc.state]}>{qc.state === 'todo' ? 'To Do' : qc.state === 'pass' ? 'Pass' : 'Fail'}</Badge></TableCell>
                    <TableCell>{qc.measure_value ? `${qc.measure_value} ${qc.measure_uom ?? ''}` : '—'}</TableCell>
                    <TableCell>{qc.checked_by_name ?? '—'}</TableCell>
                  </TableRow>
                ))}
                {!(qualityChecks.data?.data ?? []).length && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                      {qualityChecks.isLoading ? 'Loading...' : 'No quality checks'}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function InfoField({ label, value, sub }: { label: string; value: string; sub?: string | null }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-semibold">{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}
