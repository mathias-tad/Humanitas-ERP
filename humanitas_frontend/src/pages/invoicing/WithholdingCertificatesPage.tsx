import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FileCheck, Loader2, Plus, Search } from 'lucide-react';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { LoadMore } from '@/components/platform/InfiniteList';
import { useAuth } from '@/context/AuthContext';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { money } from '@/lib/printFormat';
import {
  CERT_EIMS_LABELS, CERT_STATE_LABELS, WITHHOLD_TYPE_LABELS,
  useInfiniteCerts,
  type CertEimsStatus, type CertState, type CertTab,
} from '@/hooks/useWithholdingCertificates';

const STATE_STYLE: Record<CertState, string> = {
  draft: 'bg-muted-foreground/10 text-foreground border-border/20',
  confirmed: 'bg-primary/10 text-primary border-primary/20',
  sent: 'bg-warning/10 text-warning-foreground border-warning/20',
  cancelled: 'bg-rose-500/10 text-rose-700 border-rose-500/20',
};

const EIMS_STYLE: Record<CertEimsStatus, string> = {
  draft: 'bg-muted-foreground/10 text-muted-foreground', ready: 'bg-sky-500/10 text-sky-700',
  pending: 'bg-warning/10 text-warning-foreground', queued: 'bg-warning/10 text-warning-foreground',
  registered: 'bg-emerald-500/10 text-emerald-700', refused: 'bg-rose-500/10 text-rose-700',
  failed: 'bg-rose-500/10 text-rose-700',
};

function StateBadge({ state }: { state: CertState }) {
  return <Badge variant="outline" className={STATE_STYLE[state]}>{CERT_STATE_LABELS[state]}</Badge>;
}

function EimsBadge({ status }: { status: CertEimsStatus }) {
  return <Badge variant="outline" className={EIMS_STYLE[status]}>{CERT_EIMS_LABELS[status]}</Badge>;
}

const day = (v: string | null | undefined) => (v ? new Date(`${String(v).slice(0, 10)}T00:00:00`).toLocaleDateString() : '');

const TABS: { value: CertTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Drafts' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'registered', label: 'Registered' },
  { value: 'cancelled', label: 'Cancelled' },
];

export default function WithholdingCertificatesPage() {
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<CertTab>('all');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = { tab, ...(debounced ? { search: debounced } : {}) };
  const list = useInfiniteCerts(filters);
  const create = () => navigate('/invoicing/withholding-certificates/new');

  useShortcuts([
    ...(hasPermission('create_withholding_certificates') ? [{ keys: 'n', description: 'New certificate', group: 'Withholding', run: create }] : []),
    { keys: '/', description: 'Search certificates', group: 'Withholding', run: () => searchRef.current?.focus() },
  ]);

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Withholding Tax Certificates"
        description="B2B 3% income tax withholding certificates. Create from a paid vendor bill, confirm and send to MoR to get the RRN."
        actions={(
          <div className="flex gap-2">
            {hasPermission('create_withholding_certificates') && (
              <Button onClick={create} title={shortcutHint('New certificate', 'n')}>
                <Plus className="mr-2 h-4 w-4" /> New certificate
              </Button>
            )}
          </div>
        )}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={tab} onValueChange={(v) => setTab(v as CertTab)}>
          <TabsList>
            {TABS.map((t) => <TabsTrigger key={t.value} value={t.value}>{t.label}</TabsTrigger>)}
          </TabsList>
        </Tabs>
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} placeholder="Search certificates…" value={search}
            onChange={(e) => setSearch(e.target.value)} className="pl-9" data-barcode-input />
        </div>
      </div>

      <div className="rounded-md border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Number</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Vendor TIN</TableHead>
              <TableHead>Type</TableHead>
              <TableHead className="text-right">Pre-tax</TableHead>
              <TableHead className="text-right">Withheld</TableHead>
              <TableHead>State</TableHead>
              <TableHead>MoR</TableHead>
              <TableHead>RRN</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.isLoading && (
              <TableRow><TableCell colSpan={10} className="text-center py-8"><Loader2 className="inline animate-spin h-5 w-5" /></TableCell></TableRow>
            )}
            {list.data?.pages.flatMap((p) => p.data).map((c) => (
              <TableRow key={c.id} className="erp-table-row cursor-pointer"
                onClick={() => navigate(`/invoicing/withholding-certificates/${c.id}`)}>
                <TableCell className="font-medium">{c.certificate_number || '—'}</TableCell>
                <TableCell>{day(c.certificate_date)}</TableCell>
                <TableCell>{c.vendor_name}</TableCell>
                <TableCell className="font-mono text-sm">{c.vendor_tin}</TableCell>
                <TableCell>{WITHHOLD_TYPE_LABELS[c.withhold_type] ?? c.withhold_type}</TableCell>
                <TableCell className="text-right">{money(c.pre_tax_amount)}</TableCell>
                <TableCell className="text-right font-semibold">{money(c.withholding_amount)}</TableCell>
                <TableCell><StateBadge state={c.state} /></TableCell>
                <TableCell><EimsBadge status={c.eims_status} /></TableCell>
                <TableCell className="font-mono text-xs">{c.rrn ?? ''}</TableCell>
              </TableRow>
            ))}
            {!list.isLoading && !list.data?.pages.flatMap((p) => p.data).length && (
              <TableRow>
                <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                  <FileCheck className="inline h-8 w-8 mb-2 opacity-30" /><br />
                  No withholding certificates found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <LoadMore hasNextPage={!!list.hasNextPage} isFetchingNextPage={list.isFetchingNextPage} fetchNextPage={list.fetchNextPage} loaded={list.rows.length} total={list.total} noun="certificates" />
    </div>
  );
}
