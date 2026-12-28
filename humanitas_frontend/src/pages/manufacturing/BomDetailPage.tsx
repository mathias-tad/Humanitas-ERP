import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { BOM_TYPE_LABELS, num, useBom, useDeleteBom } from '@/hooks/useManufacturing';

const money = (v: string | number | null | undefined) => {
  if (v == null) return '--';
  return Number(v).toFixed(2);
};

export default function BomDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const bom = useBom(id);
  const deleteBom = useDeleteBom();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [tab, setTab] = useState('components');

  const b = bom.data;

  const handleDelete = async () => {
    if (!id) return;
    try {
      await deleteBom.mutateAsync(id);
      toast.success('Bill of materials deleted');
      navigate('/manufacturing/boms');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (bom.isLoading) {
    return (
      <div className="flex items-center justify-center p-12">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!b) {
    return (
      <div className="p-6 text-center text-sm text-muted-foreground">
        Bill of materials not found.
      </div>
    );
  }

  const lines = (b.lines ?? []).filter((l) => l.line_type !== 'byproduct');
  const byproducts = (b.lines ?? []).filter((l) => l.line_type === 'byproduct');
  const operations = [...(b.operations ?? [])].sort((a, o) => a.sequence - o.sequence);
  const lineCost = (l: (typeof lines)[number]) => num(l.product_cost) * num(l.quantity) * (1 + num(l.scrap_rate) / 100);
  const componentsCost = lines.reduce((sum, l) => sum + lineCost(l), 0);
  // An operation's duration is minutes per cycle of the BoM's quantity, plus minutes per unit.
  const operationsCost = operations.reduce(
    (sum, op) => sum + ((num(op.duration) + num(op.duration_per_unit) * num(b.quantity)) / 60) * num(op.work_center_cost_per_hour), 0);
  const totalCost = componentsCost + operationsCost;
  const perUnit = num(b.quantity) > 0 ? totalCost / num(b.quantity) : totalCost;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title={b.product_name}
        description={`${b.reference ? `${b.reference} · ` : ''}Version ${b.version} · ${BOM_TYPE_LABELS[b.bom_type] ?? b.bom_type}`}
        breadcrumbs={[
          { label: 'Manufacturing', href: '/manufacturing' },
          { label: 'Bills of Materials', href: '/manufacturing/boms' },
          { label: b.product_name },
        ]}
        badge={
          <div className="flex gap-2">
            <Badge variant={b.active ? 'success-surface' : 'secondary'}>
              {b.active ? 'Active' : 'Archived'}
            </Badge>
            {b.is_current && <Badge variant="outline">Current version</Badge>}
          </div>
        }
        actions={
          <div className="flex gap-2">
            {hasPermission('edit_boms') && (
              <Button variant="outline" onClick={() => navigate(`/manufacturing/boms/${id}/edit`)} aria-label="Edit BoM">
                <Pencil className="mr-2 h-4 w-4" /> Edit
              </Button>
            )}
            {hasPermission('delete_boms') && (
              <Button variant="outline" className="text-destructive" onClick={() => setConfirmDelete(true)} aria-label="Delete BoM">
                <Trash2 className="mr-2 h-4 w-4" /> Delete
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">Quantity</div>
          <div className="text-lg font-semibold tabular-nums">{num(b.quantity).toLocaleString()} {b.uom_name ?? ''}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">Components</div>
          <div className="text-lg font-semibold tabular-nums">{lines.length}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">Operations</div>
          <div className="text-lg font-semibold tabular-nums">{operations.length}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">Cost per unit</div>
          <div className="text-lg font-semibold tabular-nums">{money(perUnit)}</div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="components">Components ({lines.length})</TabsTrigger>
          <TabsTrigger value="operations">Operations ({operations.length})</TabsTrigger>
          <TabsTrigger value="cost">Cost Summary</TabsTrigger>
        </TabsList>

        <TabsContent value="components" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead className="text-right">Scrap %</TableHead>
                  <TableHead className="text-right">Cost / unit</TableHead>
                  <TableHead className="text-right">Subtotal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((c) => (
                  <TableRow key={c.id} className="erp-table-row">
                    <TableCell>
                      <div className="font-medium">{c.product_name}</div>
                      {c.product_sku && <div className="text-xs text-muted-foreground">{c.product_sku}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{num(c.quantity).toLocaleString()}</TableCell>
                    <TableCell className="text-xs">{c.uom_name ?? ''}</TableCell>
                    <TableCell className="text-right tabular-nums">{num(c.scrap_rate) ? `${num(c.scrap_rate)}%` : ''}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.product_cost)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(lineCost(c))}</TableCell>
                  </TableRow>
                ))}
                {byproducts.map((c) => (
                  <TableRow key={c.id} className="erp-table-row">
                    <TableCell colSpan={6}>
                      <span className="font-medium">{c.product_name}</span>
                      <span className="ml-2 text-xs text-muted-foreground">by-product · {num(c.quantity).toLocaleString()} {c.uom_name ?? ''}</span>
                    </TableCell>
                  </TableRow>
                ))}
                {!lines.length && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                      No components defined.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="operations" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead className="w-16">Seq</TableHead>
                  <TableHead>Operation</TableHead>
                  <TableHead>Work Center</TableHead>
                  <TableHead className="text-right">Minutes per cycle</TableHead>
                  <TableHead className="text-right">Minutes per unit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {operations
                  .map((op) => (
                    <TableRow key={op.id} className="erp-table-row">
                      <TableCell className="tabular-nums text-muted-foreground">{op.sequence}</TableCell>
                      <TableCell className="font-medium">{op.name}</TableCell>
                      <TableCell>{op.work_center_name}</TableCell>
                      <TableCell className="text-right tabular-nums">{num(op.duration).toLocaleString()}</TableCell>
                      <TableCell className="text-right tabular-nums">{num(op.duration_per_unit) ? num(op.duration_per_unit).toLocaleString() : ''}</TableCell>
                    </TableRow>
                  ))}
                {!operations.length && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                      No operations / routing defined.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="cost" className="mt-4">
          <div className="rounded-lg border p-6 max-w-md space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Components (at cost price)</span>
              <span className="font-medium tabular-nums">{money(componentsCost)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Operations (work center cost per hour)</span>
              <span className="font-medium tabular-nums">{money(operationsCost)}</span>
            </div>
            <div className="border-t pt-3 flex items-center justify-between text-sm font-semibold">
              <span>Total for {num(b.quantity).toLocaleString()} {b.uom_name ?? ''}</span>
              <span className="tabular-nums">{money(totalCost)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Per unit</span>
              <span className="font-medium tabular-nums">{money(perUnit)}</span>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this BoM?</DialogTitle>
            <DialogDescription>
              The bill of materials for {b.product_name} (version {b.version}) is removed; one that orders were made from is archived instead.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteBom.isPending}>
              {deleteBom.isPending ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
