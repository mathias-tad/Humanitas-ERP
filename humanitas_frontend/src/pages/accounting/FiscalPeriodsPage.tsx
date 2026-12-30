import { useState } from 'react';
import { Lock, Loader2, Plus, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useFiscalPeriods, useCreateFiscalPeriod, useCloseFiscalPeriod, useReopenFiscalPeriod } from '@/hooks/useAccounting';

function StateBadge({ state }: { state: string }) {
  const cls: Record<string, string> = {
    open: 'border-primary text-primary',
    closed: 'border-success text-success-foreground',
  };
  return <Badge variant="outline" className={cls[state] ?? 'border-border text-muted-foreground'}>{state}</Badge>;
}

export default function FiscalPeriodsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('manage_fiscal_periods');
  const periods = useFiscalPeriods();
  const create = useCreateFiscalPeriod();
  const close = useCloseFiscalPeriod();
  const reopen = useReopenFiscalPeriod();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const openNew = () => {
    setName('');
    setDateFrom('');
    setDateTo('');
    setDialogOpen(true);
  };

  const submit = () => {
    create
      .mutateAsync({ name: name.trim(), date_from: dateFrom, date_to: dateTo })
      .then(() => {
        toast.success('Fiscal period created');
        setDialogOpen(false);
      })
      .catch((e) => toast.error(errorMessage(e)));
  };

  const toggleState = (id: string, state: string) => {
    const mutation = state === 'open' ? close : reopen;
    mutation
      .mutateAsync(id)
      .then(() => toast.success(state === 'open' ? 'Period closed' : 'Period reopened'))
      .catch((e) => toast.error(errorMessage(e)));
  };

  const rows = periods.data ?? [];

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Fiscal Periods"
        description="Manage fiscal periods to control when journal entries can be posted."
        actions={
          canManage ? (
            <Button onClick={openNew}>
              <Plus className="mr-2 h-4 w-4" /> New period
            </Button>
          ) : undefined
        }
      />

      {periods.isLoading && (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}
      {periods.isError && <div className="text-sm text-destructive">{errorMessage(periods.error)}</div>}

      {!periods.isLoading && rows.length === 0 && (
        <div className="rounded-lg border p-12 text-center text-sm text-muted-foreground">
          No fiscal periods defined yet.
        </div>
      )}

      {rows.length > 0 && (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead>State</TableHead>
                {canManage && <TableHead className="w-24 text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p: { id: string; name: string; date_from: string; date_to: string; state: string }) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">{p.name}</TableCell>
                  <TableCell className="text-sm">{p.date_from}</TableCell>
                  <TableCell className="text-sm">{p.date_to}</TableCell>
                  <TableCell><StateBadge state={p.state} /></TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={p.state === 'open' ? `Close period ${p.name}` : `Reopen period ${p.name}`}
                        title={p.state === 'open' ? 'Close period' : 'Reopen period'}
                        disabled={close.isPending || reopen.isPending}
                        onClick={() => toggleState(p.id, p.state)}
                      >
                        {p.state === 'open' ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={(v) => !v && setDialogOpen(false)}>
        <DialogContent>
          <DialogHeader><DialogTitle>New fiscal period</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="fp-name">Name</Label>
              <Input id="fp-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="FY 2025" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="fp-from">From</Label>
                <DateInput id="fp-from" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fp-to">To</Label>
                <DateInput id="fp-to" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button disabled={!name.trim() || !dateFrom || !dateTo || create.isPending} onClick={submit}>
              {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
