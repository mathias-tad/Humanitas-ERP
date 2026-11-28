import { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BarcodeScanDialog } from '@/components/platform/BarcodeScanDialog';
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner';
import { errorMessage } from '@/lib/errors';
import { parseLotLines, useSplitMoveLots, type Tracking } from '@/hooks/useLots';

export interface LotLine {
  id: string;
  product_name: string;
  quantity: string;
  tracking: Tracking;
}

/**
 * Give a transfer line its lots or serial numbers (Odoo's detailed operations): type, paste or scan
 * them — "B-104, 6" for a lot, one number per line for serials. A receipt creates new numbers; a
 * delivery takes them from the bins that hold them.
 */
export function MoveLotsDialog({ transferId, inbound, line, onClose }: { transferId: string; inbound: boolean; line: LotLine | null; onClose: () => void }) {
  const [text, setText] = useState('');
  const [scanOpen, setScanOpen] = useState(false);
  const split = useSplitMoveLots();
  useEffect(() => setText(''), [line?.id]);
  const addScanned = (code: string) => setText((t) => (t.trim() ? `${t.replace(/\s+$/, '')}\n${code}` : code));
  useBarcodeScanner(addScanned, { enabled: !!line && !scanOpen });
  if (!line) return null;
  const quantity = Number(line.quantity);
  const parsed = parseLotLines(text, line.tracking, quantity);
  const total = parsed.parts.reduce((s, p) => s + p.quantity, 0);
  const save = async () => {
    try {
      await split.mutateAsync({ transferId, moveId: line.id, lots: parsed.parts });
      toast.success(`${parsed.parts.length} ${line.tracking === 'serial' ? 'serial numbers' : 'lots'} set`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{line.tracking === 'serial' ? 'Serial numbers' : 'Lots'} for {line.product_name}</DialogTitle>
          <DialogDescription>
            {line.tracking === 'serial'
              ? `One serial number per line, ${quantity} in all. Scan them one after another.`
              : 'One lot per line with its quantity, e.g. "B-104, 6"; a lot without a quantity takes the rest.'}
            {inbound ? ' New numbers are created with their dates.' : ' They must already be in stock.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="move-lots">{line.tracking === 'serial' ? 'Serial numbers' : 'Lots'}</Label>
            <Button type="button" size="sm" variant="ghost" onClick={() => setScanOpen(true)}><Camera className="mr-1 h-3.5 w-3.5" /> Scan</Button>
          </div>
          <Textarea id="move-lots" rows={8} value={text} onChange={(e) => setText(e.target.value)} className="font-mono text-sm" autoFocus />
          <p className={`text-xs ${parsed.error ? 'text-destructive' : 'text-muted-foreground'}`} role={parsed.error ? 'alert' : undefined}>
            {parsed.error ?? `${Math.round(total * 10_000) / 10_000} of ${quantity}${total < quantity ? ' — the rest stays on the line without a number' : ''}`}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!!parsed.error || !parsed.parts.length || split.isPending} onClick={() => void save()}>Save</Button>
        </DialogFooter>
        <BarcodeScanDialog open={scanOpen} onOpenChange={setScanOpen} onDetected={addScanned} title="Scan a lot or serial number" />
      </DialogContent>
    </Dialog>
  );
}
