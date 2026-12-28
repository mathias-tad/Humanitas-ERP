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
import { BOM_TYPE_LABELS, useBom, useDeleteBom } from '@/hooks/useManufacturing';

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

  const componentsCost = b.components.reduce((sum, c) => sum + Number(c.cost ?? 0) * Number(c.quantity), 0);
  const operationsCost = b.operations.reduce((sum, op) => {
    const hours = op.duration_expected / 60;
    return sum + hours * 0;
  }, 0);
  const totalCost = b.cost_total != null ? Number(b.cost_total) : componentsCost + operationsCost;

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title={b.product_name}
        description={`BoM v${b.version} - ${BOM_TYPE_LABELS[b.bom_type]}`}
        breadcrumbs={[
          { label: 'Manufacturing', href: '/manufacturing' },
          { label: 'Bills of Materials', href: '/manufacturing/boms' },
          { label: b.product_name },
        ]}
        badge={
          <div className="flex gap-2">
            <Badge variant={b.is_active ? 'success-surface' : 'secondary'}>
              {b.is_active ? 'Active' : 'Inactive'}
            </Badge>
            <Badge variant="outline">{BOM_TYPE_LABELS[b.bom_type]}</Badge>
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
          <div className="text-lg font-semibold tabular-nums">{Number(b.quantity).toLocaleString()} {b.uom_name}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">Components</div>
          <div className="text-lg font-semibold tabular-nums">{b.components.length}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">Operations</div>
          <div className="text-lg font-semibold tabular-nums">{b.operations.length}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">Total cost</div>
          <div className="text-lg font-semibold tabular-nums">{money(totalCost)}</div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="components">Components ({b.components.length})</TabsTrigger>
          <TabsTrigger value="operations">Operations ({b.operations.length})</TabsTrigger>
          <TabsTrigger value="cost">Cost Summary</TabsTrigger>
        </TabsList>

        <TabsContent value="components" className="mt-4">
          <div className="rounded-lg border">
            <Table>
              <TableHeader className="erp-table-header">
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead>UoM</TableHead>
                  <TableHead className="text-right">Cost / unit</TableHead>
                  <TableHead className="text-right">Subtotal</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {b.components.map((c) => (
                  <TableRow key={c.id} className="erp-table-row">
                    <TableCell>
                      <div className="font-medium">{c.product_name}</div>
                      {c.product_sku && <div className="text-xs text-muted-foreground">{c.product_sku}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{Number(c.quantity).toLocaleString()}</TableCell>
                    <TableCell className="text-xs">{c.uom_name}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.cost)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(Number(c.cost ?? 0) * Number(c.quantity))}</TableCell>
                  </TableRow>
                ))}
                {!b.components.length && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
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
                  <TableHead className="text-right">Duration (min)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {b.operations
                  .sort((a, o) => a.sequence - o.sequence)
                  .map((op) => (
                    <TableRow key={op.id} className="erp-table-row">
                      <TableCell className="tabular-nums text-muted-foreground">{op.sequence}</TableCell>
                      <TableCell className="font-medium">{op.name}</TableCell>
                      <TableCell>{op.work_center_name}</TableCell>
                      <TableCell className="text-right tabular-nums">{op.duration_expected}</TableCell>
                    </TableRow>
                  ))}
                {!b.operations.length && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center text-sm text-muted-foreground">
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
              <span className="text-muted-foreground">Component cost</span>
              <span className="font-medium tabular-nums">{money(componentsCost)}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Operation cost</span>
              <span className="font-medium tabular-nums">{money(operationsCost)}</span>
            </div>
            <div className="border-t pt-3 flex items-center justify-between text-sm font-semibold">
              <span>Total cost</span>
              <span className="tabular-nums">{money(totalCost)}</span>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this BoM?</DialogTitle>
            <DialogDescription>
              This will permanently remove the bill of materials for {b.product_name} v{b.version}. This action cannot be undone.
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
