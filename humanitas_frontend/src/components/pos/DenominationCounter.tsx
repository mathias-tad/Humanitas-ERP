import { useMemo } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { money } from '@/lib/printFormat';
import { usePosDenominations } from '@/hooks/usePOS';
import { denominationTotal } from '@/lib/posDenominations';

interface DenominationCounterProps {
  currencyCode?: string;
  counts: Record<string, number>;
  onChange: (counts: Record<string, number>) => void;
}

export function DenominationCounter({ currencyCode = 'ETB', counts, onChange }: DenominationCounterProps) {
  const { data: denominations } = usePosDenominations(currencyCode);
  const denoms = useMemo(() => denominations ?? [], [denominations]);
  const total = useMemo(() => denominationTotal(counts, denoms), [denoms, counts]);

  const setCount = (label: string, value: number) => {
    onChange({ ...counts, [label]: Math.max(0, Math.round(value)) });
  };

  return (
    <div className="space-y-3">
      <Label className="text-sm font-medium">Denomination Counter</Label>
      <div className="rounded-lg border divide-y">
        <div className="grid grid-cols-4 gap-2 px-3 py-2 text-xs font-medium text-muted-foreground bg-muted/30">
          <span>Denomination</span>
          <span>Value</span>
          <span>Count</span>
          <span className="text-right">Subtotal</span>
        </div>
        {denoms.map((d) => {
          const count = counts[d.label] || 0;
          const subtotal = count * Number(d.value);
          return (
            <div key={d.id} className="grid grid-cols-4 gap-2 px-3 py-1.5 items-center">
              <span className="text-sm font-medium">{d.label}</span>
              <span className="text-sm text-muted-foreground">{money(d.value)}</span>
              <Input
                type="number"
                min={0}
                step={1}
                className="h-8 w-20 tabular-nums"
                value={count || ''}
                onChange={(e) => setCount(d.label, parseInt(e.target.value) || 0)}
                aria-label={`Count for ${d.label}`}
              />
              <span className="text-sm text-right tabular-nums font-medium">
                {subtotal > 0 ? money(subtotal) : '—'}
              </span>
            </div>
          );
        })}
      </div>
      <div className="flex justify-between items-center rounded-lg bg-muted/50 px-3 py-2">
        <span className="font-medium">Total</span>
        <span className="text-lg font-bold tabular-nums">{money(total)} {currencyCode}</span>
      </div>
    </div>
  );
}
