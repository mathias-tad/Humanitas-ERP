import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { BOM_TYPE_LABELS, useBomsByProduct } from '@/hooks/useManufacturing';
import type { SlotProps } from '@/lib/moduleSlots';

export function ProductBomsTab({ productId }: SlotProps['product.tabs']) {
  const boms = useBomsByProduct(productId);
  const rows = boms.data?.data ?? [];
  const { hasPermission } = useAuth();

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium">Bills of Materials</h3>
        <div className="flex gap-3">
          {hasPermission('create_boms') && (
            <Link className="text-xs text-primary underline" to={`/manufacturing/boms/new?product_id=${productId}`}>
              New BoM
            </Link>
          )}
          <Link className="text-xs text-primary underline" to={`/manufacturing/boms?product_id=${productId}`}>
            View all BoMs
          </Link>
        </div>
      </div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead>Version</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Components</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((b) => (
              <TableRow key={b.id} className="cursor-pointer hover:bg-muted/50">
                <TableCell>
                  <Link to={`/manufacturing/boms/${b.id}`} className="text-primary underline">
                    {BOM_TYPE_LABELS[b.bom_type]}
                  </Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">{Number(b.quantity).toLocaleString()}</TableCell>
                <TableCell>{b.uom_name}</TableCell>
                <TableCell>v{b.version}</TableCell>
                <TableCell>
                  <Badge variant={b.active ? 'success-surface' : 'secondary'}>
                    {b.active ? 'Active' : 'Inactive'}
                  </Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {b.line_count ?? '--'}
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">
                  {boms.isLoading ? 'Loading...' : 'No bills of materials for this product.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
