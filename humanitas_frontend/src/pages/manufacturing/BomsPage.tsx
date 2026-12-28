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
  BOM_TYPE_LABELS,
  useInfiniteBoms,
  type BomType,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

const TYPE_BADGE: Record<BomType, 'default' | 'secondary' | 'info-surface'> = {
  normal: 'default',
  phantom: 'secondary',
  subcontracting: 'info-surface',
};

const cost = (v: string | number | null | undefined) => {
  if (v == null) return '--';
  return Number(v).toFixed(2);
};

export default function BomsPage() {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>(ALL);

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    bom_type: typeFilter !== ALL ? (typeFilter as BomType) : undefined,
  };
  const boms = useInfiniteBoms(filters);

  useShortcuts([
    { keys: '/', description: 'Search BoMs', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_boms')
      ? [{ keys: 'n', description: 'New bill of materials', group: 'Manufacturing', run: () => navigate('/manufacturing/boms/new') }]
      : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Bills of Materials"
        description="Define how products are manufactured: the components consumed and the operations performed."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Bills of Materials' }]}
        actions={
          hasPermission('create_boms') ? (
            <Button onClick={() => navigate('/manufacturing/boms/new')} title={shortcutHint('New BoM', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New BoM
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
            placeholder="Search product or BoM"
            aria-label="Search bills of materials"
            title={shortcutHint('Search BoMs', '/')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-52" aria-label="BoM type filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All types</SelectItem>
            <SelectItem value="normal">Manufacture</SelectItem>
            <SelectItem value="phantom">Kit / Phantom</SelectItem>
            <SelectItem value="subcontracting">Subcontracting</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Product</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead className="text-right">Version</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Cost</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {boms.rows.map((b) => (
              <TableRow
                key={b.id}
                className="erp-table-row cursor-pointer"
                tabIndex={0}
                onClick={() => navigate(`/manufacturing/boms/${b.id}`)}
                onKeyDown={(e) => e.key === 'Enter' && navigate(`/manufacturing/boms/${b.id}`)}
              >
                <TableCell>
                  <div className="font-medium">{b.product_name}</div>
                  {b.product_sku && <div className="text-xs text-muted-foreground">{b.product_sku}</div>}
                </TableCell>
                <TableCell>
                  <Badge variant={TYPE_BADGE[b.bom_type]}>{BOM_TYPE_LABELS[b.bom_type]}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">{Number(b.quantity).toLocaleString()}</TableCell>
                <TableCell className="text-xs">{b.uom_name}</TableCell>
                <TableCell className="text-right tabular-nums">{b.version}</TableCell>
                <TableCell>
                  {b.is_active ? (
                    <Badge variant="success-surface">Active</Badge>
                  ) : (
                    <Badge variant="secondary">Inactive</Badge>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{cost(b.cost_total)}</TableCell>
              </TableRow>
            ))}
            {!boms.rows.length && (
              <TableRow>
                <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                  {boms.isLoading ? 'Loading...' : 'No bills of materials yet.'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <LoadMore
        hasNextPage={!!boms.hasNextPage}
        isFetchingNextPage={boms.isFetchingNextPage}
        fetchNextPage={boms.fetchNextPage}
        loaded={boms.rows.length}
        total={boms.total}
        noun="bills of materials"
      />
    </div>
  );
}
