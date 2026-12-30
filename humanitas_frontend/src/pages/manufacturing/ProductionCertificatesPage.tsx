import { useEffect, useRef, useState } from 'react';
import { Award, Plus, Search } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import {
  useProductionCertificates,
  useCreateProductionCertificate,
  useUpdateProductionCertificate,
  type ProductionCertificate,
} from '@/hooks/useManufacturing';

const ALL = '__all__';

type CertStatus = ProductionCertificate['status'];

const STATUS_BADGE: Record<CertStatus, { label: string; variant: 'secondary' | 'success-surface' | 'destructive-surface' }> = {
  draft: { label: 'Draft', variant: 'secondary' },
  issued: { label: 'Issued', variant: 'success-surface' },
  revoked: { label: 'Revoked', variant: 'destructive-surface' },
};

export default function ProductionCertificatesPage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(ALL);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ProductionCertificate | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const createMut = useCreateProductionCertificate();
  const updateMut = useUpdateProductionCertificate();

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);

  const filters = {
    search: term || undefined,
    status: statusFilter !== ALL ? statusFilter : undefined,
  };
  const certs = useProductionCertificates(filters);

  useShortcuts([
    { keys: '/', description: 'Search certificates', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_production_certificates')
      ? [{ keys: 'n', description: 'New certificate', group: 'Manufacturing', run: () => { setForm({}); setCreating(true); } }]
      : []),
  ]);

  const handleCreate = async () => {
    if (!form.mo_id || !form.product_id || !form.production_date || !form.quantity) return;
    try {
      await createMut.mutateAsync(form as Parameters<typeof createMut.mutateAsync>[0]);
      toast.success('Production certificate created');
      setCreating(false);
      setForm({});
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const handleStatusChange = async (cert: ProductionCertificate, newStatus: CertStatus) => {
    try {
      await updateMut.mutateAsync({ id: cert.id, status: newStatus });
      toast.success(`Certificate ${newStatus}`);
      setEditing(null);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Production Certificates"
        description="Issue and manage manufacturing production certificates for Ethiopian regulatory compliance."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Certificates' }]}
        actions={
          hasPermission('create_production_certificates') ? (
            <Button onClick={() => { setForm({}); setCreating(true); }} title={shortcutHint('New certificate', 'n')}>
              <Plus className="mr-2 h-4 w-4" /> New certificate
            </Button>
          ) : undefined
        }
      />
      <ActiveScopeBanner />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input ref={searchRef} className="pl-8" placeholder="Search certificates" aria-label="Search certificates"
            title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-36" aria-label="Status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            <SelectItem value="draft">Draft</SelectItem>
            <SelectItem value="issued">Issued</SelectItem>
            <SelectItem value="revoked">Revoked</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Cert #</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Batch</TableHead>
              <TableHead>Production Date</TableHead>
              <TableHead>Expiry Date</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {certs.rows.map((c) => {
              const badge = STATUS_BADGE[c.status];
              return (
                <TableRow key={c.id} className="erp-table-row cursor-pointer" onClick={() => setEditing(c)}>
                  <TableCell className="font-medium">{c.certificate_no}</TableCell>
                  <TableCell>{c.product_name ?? c.product_id}</TableCell>
                  <TableCell>{c.batch_number ?? '—'}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{c.production_date?.slice(0, 10)}</TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{c.expiry_date?.slice(0, 10) ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(c.quantity).toLocaleString()}</TableCell>
                  <TableCell><Badge variant={badge.variant}>{badge.label}</Badge></TableCell>
                  <TableCell className="text-right">
                    {c.status === 'draft' && hasPermission('edit_production_certificates') && (
                      <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); handleStatusChange(c, 'issued'); }}>
                        Issue
                      </Button>
                    )}
                    {c.status === 'issued' && hasPermission('edit_production_certificates') && (
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={(e) => { e.stopPropagation(); handleStatusChange(c, 'revoked'); }}>
                        Revoke
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!certs.rows.length && (
              <TableRow>
                <TableCell colSpan={8} className="py-12 text-center text-sm text-muted-foreground">
                  {certs.isLoading ? 'Loading...' : (
                    <div className="flex flex-col items-center gap-2">
                      <Award className="h-8 w-8 opacity-40" />
                      No production certificates found.
                    </div>
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <LoadMore hasNextPage={certs.hasNextPage} isFetchingNextPage={certs.isFetchingNextPage}
        fetchNextPage={certs.fetchNextPage} loaded={certs.rows.length} total={certs.total} noun="certificates" />

      {/* Create dialog */}
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New production certificate</DialogTitle>
            <DialogDescription>Issue a production certificate linked to a manufacturing order.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="cert-mo">Manufacturing Order ID</Label>
              <Input id="cert-mo" placeholder="MO UUID" value={(form.mo_id as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, mo_id: e.target.value }))} />
            </div>
            <div>
              <Label htmlFor="cert-product">Product ID</Label>
              <Input id="cert-product" placeholder="Product UUID" value={(form.product_id as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="cert-qty">Quantity</Label>
                <Input id="cert-qty" type="number" min={0} step="any" placeholder="0"
                  value={(form.quantity as number) ?? ''} onChange={(e) => setForm((f) => ({ ...f, quantity: Number(e.target.value) }))} />
              </div>
              <div>
                <Label htmlFor="cert-batch">Batch Number</Label>
                <Input id="cert-batch" placeholder="Optional" value={(form.batch_number as string) ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value || undefined }))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="cert-prod-date">Production Date</Label>
                <DateInput id="cert-prod-date" value={(form.production_date as string) ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, production_date: e.target.value }))} />
              </div>
              <div>
                <Label htmlFor="cert-exp-date">Expiry Date</Label>
                <DateInput id="cert-exp-date" value={(form.expiry_date as string) ?? ''}
                  onChange={(e) => setForm((f) => ({ ...f, expiry_date: e.target.value || undefined }))} />
              </div>
            </div>
            <div>
              <Label htmlFor="cert-notes">Notes</Label>
              <Textarea id="cert-notes" placeholder="Optional notes" value={(form.notes as string) ?? ''}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value || undefined }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            <Button onClick={handleCreate} disabled={createMut.isPending || !form.mo_id || !form.product_id || !form.production_date || !form.quantity}>
              {createMut.isPending ? 'Creating...' : 'Create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detail dialog */}
      <Dialog open={!!editing} onOpenChange={() => setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing?.certificate_no}</DialogTitle>
          </DialogHeader>
          {editing && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div><span className="text-muted-foreground">Product:</span> {editing.product_name ?? editing.product_id}</div>
                <div><span className="text-muted-foreground">Batch:</span> {editing.batch_number ?? '—'}</div>
                <div><span className="text-muted-foreground">Production Date:</span> {editing.production_date?.slice(0, 10)}</div>
                <div><span className="text-muted-foreground">Expiry Date:</span> {editing.expiry_date?.slice(0, 10) ?? '—'}</div>
                <div><span className="text-muted-foreground">Quantity:</span> {Number(editing.quantity).toLocaleString()} {editing.unit}</div>
                <div><span className="text-muted-foreground">Status:</span> <Badge variant={STATUS_BADGE[editing.status].variant}>{STATUS_BADGE[editing.status].label}</Badge></div>
              </div>
              {editing.notes && <div><span className="text-muted-foreground">Notes:</span> {editing.notes}</div>}
            </div>
          )}
          <DialogFooter>
            {editing?.status === 'draft' && hasPermission('edit_production_certificates') && (
              <Button onClick={() => handleStatusChange(editing, 'issued')} disabled={updateMut.isPending}>
                {updateMut.isPending ? 'Issuing...' : 'Issue Certificate'}
              </Button>
            )}
            {editing?.status === 'issued' && hasPermission('edit_production_certificates') && (
              <Button variant="destructive" onClick={() => handleStatusChange(editing, 'revoked')} disabled={updateMut.isPending}>
                {updateMut.isPending ? 'Revoking...' : 'Revoke Certificate'}
              </Button>
            )}
            <Button variant="outline" onClick={() => setEditing(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
