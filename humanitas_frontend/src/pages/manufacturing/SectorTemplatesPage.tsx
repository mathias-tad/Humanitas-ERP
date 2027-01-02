import { useEffect, useRef, useState } from 'react';
import { Factory, Search } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { LoadMore } from '@/components/platform/InfiniteList';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useSectorTemplates,
  type SectorTemplate,
} from '@/hooks/useManufacturing';

export default function SectorTemplatesPage() {
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [detail, setDetail] = useState<SectorTemplate | null>(null);

  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  const templates = useSectorTemplates({ search: term || undefined });

  useShortcuts([
    { keys: '/', description: 'Search templates', group: 'Manufacturing', run: () => searchRef.current?.focus() },
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Sector Templates" description="Pre-configured industry templates for Ethiopian manufacturing sectors."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Sector Templates' }]}
      />
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input ref={searchRef} className="pl-8" placeholder="Search templates" aria-label="Search templates" title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
      </div>

      <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow><TableHead>Template</TableHead><TableHead>Sector Key</TableHead><TableHead>Description</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
        <TableBody>
          {templates.rows.map((t) => (
            <TableRow key={t.id} className="erp-table-row cursor-pointer" onClick={() => setDetail(t)}>
              <TableCell className="font-medium"><Factory className="mr-1.5 inline h-4 w-4 text-muted-foreground" />{t.sector_name}</TableCell>
              <TableCell><Badge variant="secondary">{t.sector_key}</Badge></TableCell>
              <TableCell className="max-w-xs truncate text-muted-foreground">{t.description ?? '—'}</TableCell>
              <TableCell><Badge variant={t.active ? 'success-surface' : 'secondary'}>{t.active ? 'Active' : 'Inactive'}</Badge></TableCell>
            </TableRow>
          ))}
          {!templates.rows.length && <TableRow><TableCell colSpan={4} className="py-12 text-center text-sm text-muted-foreground">{templates.isLoading ? 'Loading...' : 'No templates.'}</TableCell></TableRow>}
        </TableBody></Table></div>
      <LoadMore hasNextPage={templates.hasNextPage} isFetchingNextPage={templates.isFetchingNextPage} fetchNextPage={templates.fetchNextPage} loaded={templates.rows.length} total={templates.total} noun="templates" />

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{detail?.sector_name}</DialogTitle><DialogDescription>Sector: {detail?.sector_key}</DialogDescription></DialogHeader>
          {detail && <div className="space-y-4 text-sm">
            <p className="text-muted-foreground">{detail.description ?? 'No description.'}</p>
            {Array.isArray(detail.default_work_center_types) && detail.default_work_center_types.length > 0 && <div><h4 className="mb-1 font-medium">Default Work Center Types</h4><ul className="list-inside list-disc text-muted-foreground">{detail.default_work_center_types.map((wc, i) => <li key={i}>{String(wc)}</li>)}</ul></div>}
            {Array.isArray(detail.default_quality_parameters) && detail.default_quality_parameters.length > 0 && <div><h4 className="mb-1 font-medium">Quality Parameters</h4><ul className="list-inside list-disc text-muted-foreground">{detail.default_quality_parameters.map((p, i) => <li key={i}>{String(p)}</li>)}</ul></div>}
            {Array.isArray(detail.regulatory_requirements) && detail.regulatory_requirements.length > 0 && <div><h4 className="mb-1 font-medium">Regulatory Requirements</h4><ul className="list-inside list-disc text-muted-foreground">{detail.regulatory_requirements.map((r, i) => <li key={i}>{String(r)}</li>)}</ul></div>}
            {Array.isArray(detail.common_equipment) && detail.common_equipment.length > 0 && <div><h4 className="mb-1 font-medium">Common Equipment</h4><ul className="list-inside list-disc text-muted-foreground">{detail.common_equipment.map((eq, i) => <li key={i}>{String(eq)}</li>)}</ul></div>}
          </div>}
        </DialogContent></Dialog>
    </div>
  );
}
