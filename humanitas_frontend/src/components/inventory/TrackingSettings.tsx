import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Barcode } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/context/AuthContext';
import { errorMessage } from '@/lib/errors';
import { TRACKING_LABELS, useTracking, useUpdateTracking, type Tracking } from '@/hooks/useLots';

const n = (v: string) => (v.trim() === '' ? null : Number(v));

/**
 * A product's lot/serial tracking and expiry rules (Odoo's product Inventory tab "Tracking" and
 * "Dates"): shelf life, and how many days before expiry the best-before, removal and alert dates fall.
 */
export function TrackingSettings({ productId }: { productId: string }) {
  const { hasPermission } = useAuth();
  const tracking = useTracking(productId);
  const update = useUpdateTracking();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ tracking: 'none' as Tracking, shelf: '', bestBefore: '', removal: '', alert: '30', prefix: '' });
  const t = tracking.data;
  useEffect(() => {
    if (!open || !t) return;
    setForm({
      tracking: t.tracking, shelf: t.shelf_life_days?.toString() ?? '', bestBefore: t.best_before_days?.toString() ?? '',
      removal: t.removal_days?.toString() ?? '', alert: String(t.expiry_warn_days ?? 30), prefix: t.lot_prefix ?? '',
    });
  }, [open, t]);
  if (!t) return null;
  const save = async () => {
    try {
      const r = await update.mutateAsync({
        productId,
        input: {
          tracking: form.tracking, shelf_life_days: n(form.shelf), best_before_days: n(form.bestBefore), removal_days: n(form.removal),
          expiry_warn_days: Number(form.alert || 0), lot_prefix: form.prefix.trim() || null,
        },
      });
      toast.success('Tracking saved');
      if (r.tracking !== 'none' && (r.untracked_on_hand ?? 0) > 0) {
        toast.info(`${r.untracked_on_hand} in stock has no lot yet: count it with a stocktake to give it its numbers.`);
      }
      setOpen(false);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const num = (k: 'shelf' | 'bestBefore' | 'removal' | 'alert', label: string, hint: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`trk-${k}`}>{label}</Label>
      <Input id={`trk-${k}`} inputMode="numeric" value={form[k]} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value.replace(/[^0-9]/g, '') }))} placeholder={hint} />
    </div>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2 text-sm">
      <div>
        <span className="font-medium">{TRACKING_LABELS[t.tracking]}</span>
        {t.tracking !== 'none' && (
          <span className="text-muted-foreground">
            {t.shelf_life_days ? ` · shelf life ${t.shelf_life_days} days` : ' · no shelf life'}
            {` · ${t.lot_count ?? 0} ${t.tracking === 'serial' ? 'serial numbers' : 'lots'}`}
            {(t.untracked_on_hand ?? 0) > 0 ? ` · ${t.untracked_on_hand} in stock without a lot` : ''}
          </span>
        )}
      </div>
      <div className="flex gap-2">
        {t.tracking !== 'none' && hasPermission('view_inventory_lots') && (
          <Link className="text-xs text-primary underline" to={`/inventory/batches?product_id=${productId}`}>See lots</Link>
        )}
        {hasPermission('edit_inventory_tracking') && (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Barcode className="mr-1 h-3 w-3" /> Tracking & expiry</Button>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tracking & expiry</DialogTitle>
            <DialogDescription>Tracked products need their lot or serial number on every receipt and delivery. Dates count back from the expiry.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="trk-mode">Tracking</Label>
              <Select value={form.tracking} onValueChange={(v) => setForm((f) => ({ ...f, tracking: v as Tracking }))}>
                <SelectTrigger id="trk-mode" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(['none', 'lot', 'serial'] as Tracking[]).map((k) => <SelectItem key={k} value={k}>{TRACKING_LABELS[k]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {form.tracking !== 'none' && (
              <div className="grid grid-cols-2 gap-3">
                {num('shelf', 'Shelf life (days)', 'No expiry')}
                {num('bestBefore', 'Best before (days before expiry)', '—')}
                {num('removal', 'Removal (days before expiry)', '—')}
                {num('alert', 'Alert (days before expiry)', '30')}
                <div className="col-span-2 space-y-1.5">
                  <Label htmlFor="trk-prefix">Number new lots with</Label>
                  <Input id="trk-prefix" value={form.prefix} maxLength={16} onChange={(e) => setForm((f) => ({ ...f, prefix: e.target.value }))} placeholder="LOT/ (the company's numbering)" />
                </div>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={update.isPending} onClick={() => void save()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
