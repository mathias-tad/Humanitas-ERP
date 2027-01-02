import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Search, Star } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  downloadVendorScorecardsCsv, useVendorScorecardList,
} from '@/hooks/usePurchasing';

function ScoreStars({ score }: { score: number | null }) {
  if (score == null) return <span className="text-muted-foreground">—</span>;
  const filled = Math.round(score / 20);
  return (
    <span className="inline-flex items-center gap-0.5" title={`${score.toFixed(1)}%`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} className={`h-3.5 w-3.5 ${s <= filled ? 'fill-warning-foreground text-warning-foreground' : 'text-muted-foreground/30'}`} />
      ))}
      <span className="ml-1 text-xs tabular-nums text-muted-foreground">{score.toFixed(1)}%</span>
    </span>
  );
}

export default function VendorDirectoryPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const list = useVendorScorecardList({ search: debounced || undefined });

  const exportCsv = () => downloadVendorScorecardsCsv().catch((e) => toast.error(errorMessage(e)));

  useShortcuts([
    { keys: '/', description: 'Search vendors', group: 'Vendor Directory', run: () => searchRef.current?.focus() },
    ...(hasPermission('export_vendor_scorecards') ? [{ keys: 'e', description: 'Export to CSV', group: 'Vendor Directory', run: exportCsv }] : []),
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Vendor Directory"
        description="Vendor scorecards ranking on-time delivery, price competitiveness, quality and responsiveness."
        actions={hasPermission('export_vendor_scorecards') ? (
          <Button variant="outline" onClick={exportCsv} title={shortcutHint('Export to CSV', 'e')}><Download className="mr-2 h-4 w-4" /> Export</Button>
        ) : undefined}
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Vendor name or TIN" aria-label="Search vendors"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Vendor</TableHead>
              <TableHead>TIN</TableHead>
              <TableHead>Overall</TableHead>
              <TableHead>On-time</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Quality</TableHead>
              <TableHead>Responsiveness</TableHead>
              <TableHead className="text-right">Orders</TableHead>
              <TableHead className="text-right">Returns</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && Array.from({ length: 5 }).map((_, i) => (
              <TableRow key={i} className="erp-table-row">
                {Array.from({ length: 9 }).map((__, j) => <TableCell key={j}><Skeleton className="h-4 w-20" /></TableCell>)}
              </TableRow>
            ))}
            {!list.isLoading && list.rows.length === 0 && (
              <TableRow><TableCell colSpan={9} className="py-12 text-center text-muted-foreground">No vendor scorecards found.</TableCell></TableRow>
            )}
            {list.rows.map((v) => (
              <TableRow key={v.id} className="erp-table-row cursor-pointer" onClick={() => navigate(`/purchasing/vendors/${v.id}`)}>
                <TableCell className="font-medium">{v.vendor_name}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{v.vendor_tin ?? '—'}</TableCell>
                <TableCell><ScoreStars score={v.overall_score} /></TableCell>
                <TableCell className="tabular-nums">{v.on_time_score?.toFixed(1) ?? '—'}</TableCell>
                <TableCell className="tabular-nums">{v.price_score?.toFixed(1) ?? '—'}</TableCell>
                <TableCell className="tabular-nums">{v.quality_score?.toFixed(1) ?? '—'}</TableCell>
                <TableCell className="tabular-nums">{v.responsiveness_score?.toFixed(1) ?? '—'}</TableCell>
                <TableCell className="text-right tabular-nums">{v.total_orders}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {v.total_returns > 0 ? <Badge variant="destructive-surface">{v.total_returns}</Badge> : '0'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage}
        loaded={list.rows.length} total={list.total} noun="vendors" />
    </div>
  );
}
