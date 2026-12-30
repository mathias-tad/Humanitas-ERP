import { useState } from 'react';
import { Loader2, Pencil, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import {
  EIMS_BRANCH_FIELDS, useEimsBranchActions, useEimsBranches, useEimsCodes,
  type EimsBranchField, type EimsBranchRow, type EimsBranchValues,
} from '@/hooks/useEimsReports';

const LABELS: Record<EimsBranchField, string> = {
  seller_sub_tin: 'Sub-TIN', seller_trade_name: 'Trade name', seller_region: 'Region', seller_city: 'City', seller_zone: 'Zone',
  seller_subcity: 'Sub-city', seller_wereda: 'Wereda', seller_kebele: 'Kebele', seller_house_number: 'House number',
  seller_locality: 'Locality', seller_phone: 'Phone', seller_email: 'Email', tax_center: 'Tax center',
};
const COMPANY = '__company__';

/**
 * E-invoicing per branch (featureslist §39): a branch's own seller address, sub-TIN, trade name, contact,
 * tax center and POS auto-send. Empty means the company's value; the TIN, legal name, VAT number,
 * credentials and certificate are always the company's.
 */
export function EimsBranchesPanel() {
  const { hasPermission } = useAuth();
  const can = hasPermission('manage_einvoicing');
  const list = useEimsBranches();
  const { clear } = useEimsBranchActions();
  const [editing, setEditing] = useState<EimsBranchRow | null>(null);

  if (list.isLoading) return <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />;
  if (list.isError) return <p className="text-sm text-destructive">{errorMessage(list.error)}</p>;
  const data = list.data!;
  if (!data.company) {
    return <p className="text-sm text-muted-foreground">Save this company&apos;s e-invoicing settings (Connection tab) first. Each company has its own settings.</p>;
  }
  const ownCount = (b: EimsBranchRow) => (b.own ? EIMS_BRANCH_FIELDS.filter((k) => b.own?.[k]).length + (b.own.auto_send_pos === null ? 0 : 1) : 0);

  return (
    <div className="space-y-4">
      <p className="text-xs text-muted-foreground">
        These settings are for {data.company.seller_legal_name ?? 'this company'} (TIN {data.company.seller_tin ?? '—'}); switch the company at the top
        to set up another one. A branch can use its own address, sub-TIN, trade name, contact, tax center and POS auto-send; anything left empty
        is the company&apos;s. Documents of the branch send these details to MoR.
      </p>
      <section className="rounded-lg border">
        <Table>
          <TableHeader className="erp-table-header">
            <TableRow>
              <TableHead>Branch</TableHead>
              <TableHead>Sent to MoR as</TableHead>
              <TableHead className="w-32">POS auto-send</TableHead>
              <TableHead className="w-28 text-right" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.branches.map((b) => {
              const e = b.effective;
              const n = ownCount(b);
              return (
                <TableRow key={b.branch_id}>
                  <TableCell className="text-sm">
                    {b.branch_name}{' '}
                    {n ? <Badge variant="secondary" className="ml-1">{n} own</Badge> : <Badge variant="outline" className="ml-1">company&apos;s</Badge>}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {[e?.seller_trade_name, e?.seller_sub_tin ? `sub-TIN ${e.seller_sub_tin}` : null, e?.seller_city, e?.seller_subcity, e?.seller_phone]
                      .filter(Boolean).join(' · ') || '—'}
                  </TableCell>
                  <TableCell className="text-xs">{e?.auto_send_pos ? 'On' : 'Off'}{b.own?.auto_send_pos !== null && b.own ? ' (branch)' : ''}</TableCell>
                  <TableCell className="text-right">
                    {can && (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" aria-label={`Edit ${b.branch_name}`} title="Set this branch's own details" onClick={() => setEditing(b)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        {b.own && (
                          <Button variant="ghost" size="icon" aria-label={`Reset ${b.branch_name}`} title="Use the company's details again" disabled={clear.isPending}
                            onClick={() => clear.mutateAsync(b.branch_id).then(() => toast.success(`${b.branch_name} uses the company's details`)).catch((er) => toast.error(errorMessage(er)))}>
                            <RotateCcw className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!data.branches.length && (
              <TableRow><TableCell colSpan={4} className="text-center text-xs text-muted-foreground">This company has no branches.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </section>
      {editing && <BranchDialog row={editing} company={data.company} onClose={() => setEditing(null)} />}
    </div>
  );
}

function BranchDialog({ row, company, onClose }: { row: EimsBranchRow; company: EimsBranchValues; onClose: () => void }) {
  const { save } = useEimsBranchActions();
  const codes = useEimsCodes();
  const regions = codes.data?.find((l) => l.list_name === 'region')?.codes.filter((c) => c.is_active) ?? [];
  const [v, setV] = useState<EimsBranchValues>(() => ({
    ...(Object.fromEntries(EIMS_BRANCH_FIELDS.map((k) => [k, row.own?.[k] ?? ''])) as Record<EimsBranchField, string>),
    auto_send_pos: row.own?.auto_send_pos ?? null,
  }));
  const set = (k: EimsBranchField, val: string) => setV((s) => ({ ...s, [k]: val }));
  const submit = () =>
    save.mutateAsync({ branchId: row.branch_id, ...v })
      .then(() => { toast.success(`${row.branch_name} saved`); onClose(); })
      .catch((e) => toast.error(errorMessage(e)));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{row.branch_name}: e-invoicing details</DialogTitle>
          <DialogDescription>Leave a field empty to use the company&apos;s value (shown in grey).</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {EIMS_BRANCH_FIELDS.map((k) => (
            <div key={k} className="space-y-1">
              <Label htmlFor={`eb-${k}`}>{LABELS[k]}</Label>
              {k === 'seller_region' ? (
                <Select value={v.seller_region || COMPANY} onValueChange={(x) => set(k, x === COMPANY ? '' : x)}>
                  <SelectTrigger id={`eb-${k}`} aria-label="Region"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={COMPANY}>Company&apos;s ({company.seller_region ?? '—'})</SelectItem>
                    {regions.map((r) => <SelectItem key={r.code} value={r.code}>{r.code} {r.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              ) : (
                <Input id={`eb-${k}`} value={v[k] ?? ''} placeholder={company[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
              )}
            </div>
          ))}
          <div className="space-y-1">
            <Label>POS auto-send</Label>
            <Select value={v.auto_send_pos === null ? COMPANY : v.auto_send_pos ? 'on' : 'off'}
              onValueChange={(x) => setV((s) => ({ ...s, auto_send_pos: x === COMPANY ? null : x === 'on' }))}>
              <SelectTrigger aria-label="POS auto-send"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={COMPANY}>Company&apos;s ({company.auto_send_pos ? 'on' : 'off'})</SelectItem>
                <SelectItem value="on">On: POS sales are registered at once</SelectItem>
                <SelectItem value="off">Off: POS sales wait to be sent</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending}>{save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
