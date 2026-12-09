import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EntityPicker } from '@/components/platform/EntityPicker';
import { errorMessage } from '@/lib/errors';
import { useStockForProduct } from '@/hooks/useInventory';
import { SCRAP_REASONS, SCRAP_REASON_LABELS, scrapFormProblem, useCreateScrap, type ScrapReason } from '@/hooks/useScrap';
import '@/components/products/registerProductEntities';

const ALL = '__all__';

/**
 * Scrap stock from one location (featureslist §2): the product, the stock line it comes from
 * (location and lot), how many and why. Opened from Inventory -> Scrap, a product's Stock tab or a lot.
 */
export function ScrapDialog({ open, onClose, productId, productLabel, locationId, lotId }: {
  open: boolean; onClose: () => void; productId?: string; productLabel?: string | null; locationId?: string; lotId?: string | null;
}) {
  const [product, setProduct] = useState(productId ?? '');
  const [lineKey, setLineKey] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState<ScrapReason | ''>('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const stock = useStockForProduct(open && product ? product : undefined);
  const create = useCreateScrap();
  const key = (loc: string, lot: string | null | undefined) => `${loc}|${lot ?? ''}`;

  useEffect(() => {
    if (!open) return;
    setProduct(productId ?? '');
    setLineKey(locationId ? key(locationId, lotId) : '');
    setQuantity('');
    setReason('');
    setNotes('');
    setError(null);
  }, [open, productId, locationId, lotId]);

  // Only stock in storage locations can be scrapped, and goods lost on the road from a Transit location.
  const lines = useMemo(
    () => (stock.data?.data ?? []).filter((r) => (r.usage === 'internal' || r.usage === 'transit') && Number(r.quantity) > 0),
    [stock.data],
  );
  const line = lines.find((r) => key(r.location_id, r.lot_id) === lineKey);
  const tracked = (stock.data?.config?.tracking ?? 'none') !== 'none';

  const save = async () => {
    const problem = scrapFormProblem({
      product_id: product, location_id: line?.location_id, quantity, reason, notes, tracked, lot_id: line?.lot_id ?? undefined,
      available: line ? Number(line.quantity) : undefined,
    });
    if (problem) return setError(problem);
    try {
      const r = await create.mutateAsync({
        product_id: product, location_id: line!.location_id, ...(line?.lot_id ? { lot_id: line.lot_id } : {}),
        quantity: Number(quantity), reason: reason as ScrapReason, ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      toast.success(`${r.reference}: ${r.quantity} scrapped`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Scrap</DialogTitle>
          <DialogDescription>The stock moves to the warehouse's scrap location, at the cost it is held at.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!productId && (
            <div className="space-y-1.5">
              <Label htmlFor="scrap-product">Product *</Label>
              <EntityPicker type="product" value={product || null} valueLabel={productLabel} onChange={(id) => { setProduct(id ?? ''); setLineKey(''); }} placeholder="Product…" id="scrap-product" />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="scrap-line">From *</Label>
            <Select value={lineKey || ALL} onValueChange={(v) => setLineKey(v === ALL ? '' : v)} disabled={!product}>
              <SelectTrigger id="scrap-line" className="w-full"><SelectValue placeholder="Location and lot" /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{stock.isLoading ? 'Loading…' : lines.length ? 'Choose…' : 'Nothing in stock'}</SelectItem>
                {lines.map((r) => (
                  <SelectItem key={r.id} value={key(r.location_id, r.lot_id)}>
                    {r.warehouse_name ? `${r.warehouse_name} · ` : ''}{r.location_code}{r.lot_name ? ` · ${r.lot_name}` : ''} ({Number(r.quantity)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="scrap-qty">Quantity *</Label>
              <Input id="scrap-qty" inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder={line ? `Up to ${Number(line.quantity)}` : '0'} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="scrap-reason">Reason *</Label>
              <Select value={reason || ALL} onValueChange={(v) => setReason(v === ALL ? '' : (v as ScrapReason))}>
                <SelectTrigger id="scrap-reason" className="w-full"><SelectValue placeholder="Why" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Choose…</SelectItem>
                  {SCRAP_REASONS.map((r) => <SelectItem key={r} value={r}>{SCRAP_REASON_LABELS[r]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="scrap-notes">Note{reason === 'other' ? ' *' : ''}</Label>
            <Textarea id="scrap-notes" rows={2} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
          </div>
          {error && <p className="text-xs text-destructive" role="alert">{error}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" disabled={create.isPending} onClick={() => void save()}>Scrap</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
