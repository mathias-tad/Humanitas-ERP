import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Loader2, PackageCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { lineStockShortage, useProductForecast } from '@/hooks/useInventory';
import type { SlotProps } from '@/lib/moduleSlots';

const fmt = (n: number) => Number(n ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 });

/**
 * In-context stock availability popover on a sales order line (featureslist §2; rule 30).
 * Fetches only when opened; shows per-warehouse on-hand/forecast and shortage warning once loaded.
 */
export function SalesLineStockPopover({ productId, quantity, warehouseId, counted }: SlotProps['sales.order.line.stock']) {
  const [open, setOpen] = useState(false);
  const [openedOnce, setOpenedOnce] = useState(false);
  const forecastQ = useProductForecast(openedOnce ? productId ?? undefined : undefined);
  const shortage = forecastQ.data ? lineStockShortage(quantity, forecastQ.data, warehouseId, !!counted) : null;

  if (!productId) return null;

  return (
    <div className="inline-flex items-center gap-1">
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setOpenedOnce(true);
        }}
      >
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Check stock" title="Check stock">
            <PackageCheck className={`h-4 w-4 ${shortage ? 'text-destructive' : 'text-muted-foreground'}`} />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72 space-y-2 p-3" align="start">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Stock availability</span>
            <Link className="text-xs text-primary hover:underline" to={`/inventory/forecast/${productId}`}>
              Forecast
            </Link>
          </div>
          {forecastQ.isLoading && (
            <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking stock…
            </div>
          )}
          {forecastQ.isError && <div className="text-xs text-destructive">Could not load stock.</div>}
          {forecastQ.data && (
            <>
              <div className="space-y-1 text-xs">
                {forecastQ.data.warehouses.map((w) => {
                  const isOrderWh = !!warehouseId && w.warehouse_id === warehouseId;
                  return (
                    <div
                      key={w.warehouse_id}
                      className={`flex items-center justify-between rounded px-1.5 py-1 ${isOrderWh ? 'bg-primary/10 font-semibold' : ''}`}
                    >
                      <span className="truncate">{w.warehouse_name}</span>
                      <span className="tabular-nums text-muted-foreground">
                        On hand {fmt(w.on_hand)}{w.free !== undefined ? <> · Free {fmt(w.free)}</> : null} · Fcst <strong className={w.forecast < 0 ? 'text-destructive' : 'text-foreground'}>{fmt(w.forecast)}</strong>
                        {Number(w.staging ?? 0) > 0 && <span className="block text-[10px]">{fmt(Number(w.staging))} damaged / quarantine, not counted</span>}
                      </span>
                    </div>
                  );
                })}
                {!forecastQ.data.warehouses.length && (
                  <div className="text-muted-foreground">No warehouses found.</div>
                )}
              </div>
              {shortage && (
                <div className="flex items-center gap-1 rounded bg-destructive/10 px-2 py-1 text-xs font-medium text-destructive">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>Only {fmt(shortage.available)} available, {fmt(shortage.short)} short</span>
                </div>
              )}
            </>
          )}
        </PopoverContent>
      </Popover>
      {shortage && (
        <Badge variant="destructive" className="text-[10px]">
          Only {fmt(shortage.available)} available, {fmt(shortage.short)} short
        </Badge>
      )}
    </div>
  );
}
