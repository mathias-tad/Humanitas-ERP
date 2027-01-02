import { useEffect, useRef, useState } from 'react';
import { Anchor, Coffee, FileText, Globe, Plus, Search, Ship } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LoadMore } from '@/components/platform/InfiniteList';
import { ActiveScopeBanner } from '@/components/inventory/ActiveScopeBanner';
import { CompanyBranchSelect } from '@/components/platform/CompanyBranchSelect';
import { DateInput } from '@/components/ui/date-input';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { shortcutHint, useShortcuts } from '@/lib/shortcuts';
import {
  useLcAllocations, useCreateLcAllocation, useCustomsDeclarations, useCreateCustomsDeclaration,
  useDutyDrawbacks, useCreateDutyDrawback,
  useExportPermits, useCreateExportPermit, useBuyerCompliance, useCreateBuyerCompliance,
  useCoffeeTraceability, useCreateCoffeeTraceability,
} from '@/hooks/useManufacturing';

export default function TradePage() {
  const { hasPermission } = useAuth();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState('lc');
  const [dialog, setDialog] = useState<string | null>(null);

  useEffect(() => { const t = setTimeout(() => setTerm(search.trim()), 300); return () => clearTimeout(t); }, [search]);
  const filters = { search: term || undefined };
  const lc = useLcAllocations(filters);
  const customs = useCustomsDeclarations(filters);
  const drawbacks = useDutyDrawbacks(filters);
  const permits = useExportPermits(filters);
  const buyers = useBuyerCompliance(filters);
  const coffee = useCoffeeTraceability(filters);

  useShortcuts([
    { keys: '/', description: 'Search trade', group: 'Manufacturing', run: () => searchRef.current?.focus() },
    ...(hasPermission('create_trade_records') ? [{ keys: 'n', description: 'New', group: 'Manufacturing', run: () => setDialog(tab) }] : []),
  ]);

  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Trade & Customs" description="Import materials (LC, forex, customs) and export production (duty drawback, permits, buyer compliance, coffee traceability). Landed costs are managed in Purchasing."
        breadcrumbs={[{ label: 'Manufacturing', href: '/manufacturing' }, { label: 'Trade & Customs' }]}
        actions={hasPermission('create_trade_records') ? <Button onClick={() => setDialog(tab)} title={shortcutHint('New', 'n')}><Plus className="mr-2 h-4 w-4" /> New</Button> : undefined}
      />
      <ActiveScopeBanner />
      <div className="flex flex-wrap items-center gap-3"><div className="relative w-full max-w-sm"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input ref={searchRef} className="pl-8" placeholder="Search" aria-label="Search trade records" title={shortcutHint('Search', '/')} value={search} onChange={(e) => setSearch(e.target.value)} /></div></div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="lc"><Globe className="mr-1.5 h-4 w-4" />LC Allocations</TabsTrigger>
          <TabsTrigger value="customs"><Anchor className="mr-1.5 h-4 w-4" />Customs</TabsTrigger>
          <TabsTrigger value="drawbacks"><Ship className="mr-1.5 h-4 w-4" />Duty Drawbacks</TabsTrigger>
          <TabsTrigger value="permits"><FileText className="mr-1.5 h-4 w-4" />Export Permits</TabsTrigger>
          <TabsTrigger value="buyers">Buyer Compliance</TabsTrigger>
          <TabsTrigger value="coffee"><Coffee className="mr-1.5 h-4 w-4" />Coffee Traceability</TabsTrigger>
        </TabsList>

        <TabsContent value="lc" className="mt-4">
          <DataTable columns={['LC Number', 'Bank', 'Currency', 'Amount', 'Allocated', 'Status', 'Date']}
            rows={lc.rows} renderRow={(r) => { const ra = r as unknown as Record<string, unknown>; return [r.lc_number, r.bank_name ?? '—', r.currency, r.amount, String(ra.allocated_amount ?? '—'), <Badge key="s" variant={r.status === 'allocated' ? 'success-surface' : 'secondary'}>{r.status}</Badge>, r.created_at?.slice(0, 10)]; }}
            isLoading={lc.isLoading} emptyMsg="No LC allocations." />
          <LoadMore hasNextPage={lc.hasNextPage} isFetchingNextPage={lc.isFetchingNextPage} fetchNextPage={lc.fetchNextPage} loaded={lc.rows.length} total={lc.total} noun="allocations" />
        </TabsContent>

        <TabsContent value="customs" className="mt-4">
          <DataTable columns={['Declaration #', 'Type', 'Product', 'HS Code', 'Duty', 'Status', 'Date']}
            rows={customs.rows} renderRow={(r) => { const ra = r as unknown as Record<string, unknown>; return [r.declaration_number, r.declaration_type ?? '—', String(ra.product_name ?? r.description ?? '—'), r.hs_code ?? '—', r.duty_amount ?? '—', <Badge key="s" variant="secondary">{r.status ?? 'pending'}</Badge>, String(ra.declaration_date ?? r.created_at?.slice(0, 10) ?? '—')]; }}
            isLoading={customs.isLoading} emptyMsg="No customs declarations." />
          <LoadMore hasNextPage={customs.hasNextPage} isFetchingNextPage={customs.isFetchingNextPage} fetchNextPage={customs.fetchNextPage} loaded={customs.rows.length} total={customs.total} noun="declarations" />
        </TabsContent>

        <TabsContent value="drawbacks" className="mt-4">
          <DataTable columns={['Export Invoice', 'Product', 'Original Duty', 'Drawback Amount', 'Status', 'Date']}
            rows={drawbacks.rows} renderRow={(r) => { const ra = r as unknown as Record<string, unknown>; return [String(ra.export_invoice ?? '—'), r.product_name ?? '—', String(ra.original_duty ?? '—'), r.drawback_amount, <Badge key="s" variant={r.status === 'approved' ? 'success-surface' : 'warning-surface'}>{r.status}</Badge>, r.claim_date?.slice(0, 10)]; }}
            isLoading={drawbacks.isLoading} emptyMsg="No duty drawbacks." />
          <LoadMore hasNextPage={drawbacks.hasNextPage} isFetchingNextPage={drawbacks.isFetchingNextPage} fetchNextPage={drawbacks.fetchNextPage} loaded={drawbacks.rows.length} total={drawbacks.total} noun="drawbacks" />
        </TabsContent>

        <TabsContent value="permits" className="mt-4">
          <DataTable columns={['Permit #', 'Product', 'Destination', 'Quantity', 'Valid Until', 'Status']}
            rows={permits.rows} renderRow={(r) => [r.permit_number, r.product_name ?? '—', r.destination_country ?? '—', r.quantity ?? '—', r.expiry_date?.slice(0, 10) ?? '—', <Badge key="s" variant={r.status === 'active' ? 'success-surface' : 'secondary'}>{r.status}</Badge>]}
            isLoading={permits.isLoading} emptyMsg="No export permits." />
          <LoadMore hasNextPage={permits.hasNextPage} isFetchingNextPage={permits.isFetchingNextPage} fetchNextPage={permits.fetchNextPage} loaded={permits.rows.length} total={permits.total} noun="permits" />
        </TabsContent>

        <TabsContent value="buyers" className="mt-4">
          <DataTable columns={['Buyer', 'Country', 'Requirement', 'Compliance Status', 'Last Verified', 'Notes']}
            rows={buyers.rows} renderRow={(r) => { const ra = r as unknown as Record<string, unknown>; return [r.buyer_name, r.country ?? '—', r.compliance_type ?? '—', <Badge key="s" variant={r.status === 'compliant' ? 'success-surface' : 'destructive-surface'}>{r.status === 'compliant' ? 'Compliant' : 'Non-compliant'}</Badge>, r.last_audit_date?.slice(0, 10) ?? '—', String(ra.notes ?? '—')]; }}
            isLoading={buyers.isLoading} emptyMsg="No buyer compliance records." />
          <LoadMore hasNextPage={buyers.hasNextPage} isFetchingNextPage={buyers.isFetchingNextPage} fetchNextPage={buyers.fetchNextPage} loaded={buyers.rows.length} total={buyers.total} noun="records" />
        </TabsContent>

        <TabsContent value="coffee" className="mt-4">
          <DataTable columns={['Product', 'ECX Grade', 'Origin Region', 'Lot #', 'EU Deforestation', 'Due Diligence', 'Date']}
            rows={coffee.rows} renderRow={(r) => { const ra = r as unknown as Record<string, unknown>; return [String(ra.product_name ?? '—'), r.ecx_grade ?? '—', r.origin_region ?? '—', r.lot_number ?? '—', r.eu_deforestation_status === 'compliant' ? <Badge key="eu" variant="success-surface">Compliant</Badge> : <Badge key="eu" variant="warning-surface">Pending</Badge>, r.eu_deforestation_status ?? '—', r.created_at?.slice(0, 10)]; }}
            isLoading={coffee.isLoading} emptyMsg="No coffee traceability records." />
          <LoadMore hasNextPage={coffee.hasNextPage} isFetchingNextPage={coffee.isFetchingNextPage} fetchNextPage={coffee.fetchNextPage} loaded={coffee.rows.length} total={coffee.total} noun="records" />
        </TabsContent>
      </Tabs>

      {/* Create dialogs */}
      <Dialog open={dialog === 'lc'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New LC allocation</DialogTitle><DialogDescription>Record a letter of credit allocation.</DialogDescription></DialogHeader>
          <LcForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
      <Dialog open={dialog === 'customs'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New customs declaration</DialogTitle><DialogDescription>Record a customs/import declaration.</DialogDescription></DialogHeader>
          <CustomsForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
      <Dialog open={dialog === 'drawbacks'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New duty drawback</DialogTitle><DialogDescription>Record a duty drawback/voucher claim.</DialogDescription></DialogHeader>
          <DrawbackForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
      <Dialog open={dialog === 'permits'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New export permit</DialogTitle><DialogDescription>Record an export permit.</DialogDescription></DialogHeader>
          <PermitForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
      <Dialog open={dialog === 'buyers'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New buyer compliance</DialogTitle><DialogDescription>Record buyer compliance requirements.</DialogDescription></DialogHeader>
          <BuyerForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
      <Dialog open={dialog === 'coffee'} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent className="sm:max-w-lg"><DialogHeader><DialogTitle>New coffee traceability</DialogTitle><DialogDescription>Record ECX grade and deforestation due diligence.</DialogDescription></DialogHeader>
          <CoffeeForm onDone={() => setDialog(null)} onCancel={() => setDialog(null)} /></DialogContent></Dialog>
    </div>
  );
}

function DataTable<T extends { id: string }>({ columns, rows, renderRow, isLoading, emptyMsg }: { columns: string[]; rows: T[]; renderRow: (r: T) => React.ReactNode[]; isLoading: boolean; emptyMsg: string }) {
  return (
    <div className="rounded-lg border"><Table><TableHeader className="erp-table-header"><TableRow>{columns.map((c) => <TableHead key={c}>{c}</TableHead>)}</TableRow></TableHeader>
      <TableBody>
        {rows.map((r) => <TableRow key={r.id} className="erp-table-row">{renderRow(r).map((cell, i) => <TableCell key={i}>{cell}</TableCell>)}</TableRow>)}
        {!rows.length && <TableRow><TableCell colSpan={columns.length} className="py-12 text-center text-sm text-muted-foreground">{isLoading ? 'Loading...' : emptyMsg}</TableCell></TableRow>}
      </TableBody>
    </Table></div>
  );
}

function LcForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateLcAllocation();
  const [form, setForm] = useState({ lc_number: '', bank_name: '', currency: 'USD', amount: '', company_id: null as string | null, branch_id: null as string | null });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ lc_number: form.lc_number.trim(), bank_name: form.bank_name.trim() || undefined, currency: form.currency, amount: form.amount, company_id: form.company_id, branch_id: form.branch_id }); toast.success('Created'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="lc-num">LC Number</Label><Input id="lc-num" required value={form.lc_number} onChange={(e) => setForm((f) => ({ ...f, lc_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="lc-bank">Bank</Label><Input id="lc-bank" value={form.bank_name} onChange={(e) => setForm((f) => ({ ...f, bank_name: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="lc-cur">Currency</Label><Input id="lc-cur" value={form.currency} onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="lc-amt">Amount</Label><Input id="lc-amt" type="number" step="any" required value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} /></div></div><CompanyBranchSelect companyId={form.company_id} onCompanyChange={(id) => setForm((f) => ({ ...f, company_id: id }))} branchId={form.branch_id} onBranchChange={(id) => setForm((f) => ({ ...f, branch_id: id }))} showBranch /><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create'}</Button></div></form>);
}

function CustomsForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateCustomsDeclaration();
  const [form, setForm] = useState({ declaration_number: '', product_id: '', hs_code: '', duty_amount: '', declaration_date: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ declaration_number: form.declaration_number.trim(), hs_code: form.hs_code.trim() || undefined, duty_amount: form.duty_amount || undefined, description: form.product_id || undefined }); toast.success('Created'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="cd-num">Declaration #</Label><Input id="cd-num" required value={form.declaration_number} onChange={(e) => setForm((f) => ({ ...f, declaration_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cd-prod">Product ID</Label><Input id="cd-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cd-hs">HS Code</Label><Input id="cd-hs" value={form.hs_code} onChange={(e) => setForm((f) => ({ ...f, hs_code: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cd-duty">Duty Amount</Label><Input id="cd-duty" type="number" step="any" value={form.duty_amount} onChange={(e) => setForm((f) => ({ ...f, duty_amount: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="cd-date">Date</Label><DateInput id="cd-date" value={form.declaration_date} onChange={(e) => setForm((f) => ({ ...f, declaration_date: e.target.value }))} /></div></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create'}</Button></div></form>);
}

function DrawbackForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateDutyDrawback();
  const [form, setForm] = useState({ product_id: '', export_invoice: '', original_duty: '', drawback_amount: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ product_id: form.product_id || undefined, drawback_amount: form.drawback_amount }); toast.success('Created'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="db-prod">Product ID</Label><Input id="db-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="db-inv">Export Invoice</Label><Input id="db-inv" value={form.export_invoice} onChange={(e) => setForm((f) => ({ ...f, export_invoice: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="db-orig">Original Duty</Label><Input id="db-orig" type="number" step="any" value={form.original_duty} onChange={(e) => setForm((f) => ({ ...f, original_duty: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="db-amt">Drawback Amount</Label><Input id="db-amt" type="number" step="any" required value={form.drawback_amount} onChange={(e) => setForm((f) => ({ ...f, drawback_amount: e.target.value }))} /></div></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create'}</Button></div></form>);
}

function PermitForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateExportPermit();
  const [form, setForm] = useState({ permit_number: '', product_id: '', destination_country: '', quantity: '', valid_until: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ permit_number: form.permit_number.trim(), product_id: form.product_id || undefined, destination_country: form.destination_country.trim() || undefined, quantity: form.quantity || undefined, expiry_date: form.valid_until || undefined }); toast.success('Created'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="ep-num">Permit #</Label><Input id="ep-num" required value={form.permit_number} onChange={(e) => setForm((f) => ({ ...f, permit_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ep-prod">Product ID</Label><Input id="ep-prod" required value={form.product_id} onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ep-dest">Destination</Label><Input id="ep-dest" value={form.destination_country} onChange={(e) => setForm((f) => ({ ...f, destination_country: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ep-qty">Quantity</Label><Input id="ep-qty" type="number" step="any" value={form.quantity} onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ep-valid">Valid Until</Label><DateInput id="ep-valid" value={form.valid_until} onChange={(e) => setForm((f) => ({ ...f, valid_until: e.target.value }))} /></div></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create'}</Button></div></form>);
}

function BuyerForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateBuyerCompliance();
  const [form, setForm] = useState({ buyer_name: '', country: '', compliance_type: '', notes: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ buyer_name: form.buyer_name.trim(), country: form.country.trim() || undefined, compliance_type: form.compliance_type.trim() || undefined }); toast.success('Created'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="bc-name">Buyer Name</Label><Input id="bc-name" required value={form.buyer_name} onChange={(e) => setForm((f) => ({ ...f, buyer_name: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="bc-country">Country</Label><Input id="bc-country" value={form.country} onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))} /></div><div className="space-y-1.5 sm:col-span-2"><Label htmlFor="bc-req">Compliance Type</Label><Input id="bc-req" value={form.compliance_type} onChange={(e) => setForm((f) => ({ ...f, compliance_type: e.target.value }))} /></div></div><div className="space-y-1.5"><Label htmlFor="bc-notes">Notes</Label><Textarea id="bc-notes" rows={2} value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} /></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create'}</Button></div></form>);
}

function CoffeeForm({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const create = useCreateCoffeeTraceability();
  const [form, setForm] = useState({ lot_number: '', ecx_grade: '', origin_region: '', eu_deforestation_status: '' });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); try { await create.mutateAsync({ lot_number: form.lot_number.trim(), ecx_grade: form.ecx_grade.trim() || undefined, origin_region: form.origin_region.trim() || undefined }); toast.success('Created'); onDone(); } catch (err) { toast.error(errorMessage(err)); } };
  return (<form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="ct-lot">Lot Number</Label><Input id="ct-lot" required value={form.lot_number} onChange={(e) => setForm((f) => ({ ...f, lot_number: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ct-grade">ECX Grade</Label><Input id="ct-grade" value={form.ecx_grade} onChange={(e) => setForm((f) => ({ ...f, ecx_grade: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ct-region">Origin Region</Label><Input id="ct-region" value={form.origin_region} onChange={(e) => setForm((f) => ({ ...f, origin_region: e.target.value }))} /></div><div className="space-y-1.5"><Label htmlFor="ct-dd">EU Deforestation Status</Label><Input id="ct-dd" value={form.eu_deforestation_status} onChange={(e) => setForm((f) => ({ ...f, eu_deforestation_status: e.target.value }))} /></div></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button type="submit" disabled={create.isPending}>{create.isPending ? 'Creating...' : 'Create'}</Button></div></form>);
}
