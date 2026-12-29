import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/design-system/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DateInput } from '@/components/ui/date-input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { useExchangeRates, useSetExchangeRate } from '@/hooks/useSales';

interface RateForm {
  from_currency: string;
  to_currency: string;
  rate: string;
  rate_date: string;
}

const emptyForm: RateForm = { from_currency: '', to_currency: '', rate: '', rate_date: '' };

export default function SalesExchangeRatesPage() {
  const { hasPermission } = useAuth();
  const canCreate = hasPermission('create_exchange_rates');

  const rates = useExchangeRates();
  const save = useSetExchangeRate();

  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<RateForm>(emptyForm);

  const openNew = () => { setForm(emptyForm); setOpen(true); };

  const doSave = async () => {
    if (!form.from_currency.trim()) { toast.error('From currency is required'); return; }
    if (!form.to_currency.trim()) { toast.error('To currency is required'); return; }
    const rate = parseFloat(form.rate);
    if (isNaN(rate) || rate <= 0) { toast.error('Rate must be a positive number'); return; }
    try {
      await save.mutateAsync({
        from_currency: form.from_currency.trim().toUpperCase(),
        to_currency: form.to_currency.trim().toUpperCase(),
        rate,
        rate_date: form.rate_date || new Date().toISOString().slice(0, 10),
      });
      toast.success('Exchange rate saved');
      setOpen(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const data = rates.data?.data ?? [];

  return (
    <div className="space-y-4 p-6">
      <PageHeader title="Exchange Rates" description="Currency exchange rates for multi-currency sales invoicing." />

      <div className="flex flex-wrap items-center gap-3">
        {canCreate && <Button onClick={openNew}><Plus className="mr-1 h-4 w-4" /> New rate</Button>}
      </div>

      {rates.isLoading ? (
        <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader className="erp-table-header">
              <TableRow>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Source</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.length === 0 && (
                <TableRow><TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">No exchange rates configured yet.</TableCell></TableRow>
              )}
              {data.map((r) => (
                <TableRow key={r.id} className="erp-table-row">
                  <TableCell className="font-medium">{r.from_currency}</TableCell>
                  <TableCell className="font-medium">{r.to_currency}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(r.rate).toFixed(6)}</TableCell>
                  <TableCell>{r.rate_date}</TableCell>
                  <TableCell className="text-muted-foreground">{r.source || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>New exchange rate</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="fx-from">From currency</Label>
                <Input id="fx-from" value={form.from_currency} maxLength={3} onChange={(e) => setForm({ ...form, from_currency: e.target.value })} placeholder="e.g. USD" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fx-to">To currency</Label>
                <Input id="fx-to" value={form.to_currency} maxLength={3} onChange={(e) => setForm({ ...form, to_currency: e.target.value })} placeholder="e.g. ETB" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fx-rate">Rate</Label>
              <Input id="fx-rate" type="number" step="any" min="0" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} placeholder="e.g. 56.50" />
              <p className="text-xs text-muted-foreground">1 {form.from_currency || 'FROM'} = {form.rate || '?'} {form.to_currency || 'TO'}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fx-date">Effective date</Label>
              <DateInput id="fx-date" value={form.rate_date} onChange={(e) => setForm({ ...form, rate_date: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={doSave} disabled={save.isPending}>
              {save.isPending && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
              Save rate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
