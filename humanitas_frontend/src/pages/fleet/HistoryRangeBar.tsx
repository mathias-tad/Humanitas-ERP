import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { DateInput } from '@/components/ui/date-input';
import { Label } from '@/components/ui/label';
import {
  RANGE_PRESETS,
  resolveRange,
  rangeFromUrl,
  rangeToUrl,
  type HistoryRange,
  type RangePreset,
} from '@/lib/fleetHistoryRange';

interface HistoryRangeBarProps {
  onRange: (range: HistoryRange) => void;
  /** Error message from the backend (e.g. "range too long"). */
  error?: string | null;
}

/**
 * Compact bar with preset buttons and optional custom date pickers.
 * Keeps the chosen range in the URL (?range=week or ?from=...&to=...).
 */
export function HistoryRangeBar({ onRange, error }: HistoryRangeBarProps) {
  const [searchParams, setSearchParams] = useSearchParams();

  // Initialise from URL
  const initial = rangeFromUrl(searchParams);
  const [preset, setPreset] = useState<RangePreset>(initial.preset);
  const [customFrom, setCustomFrom] = useState(initial.customFrom ?? '');
  const [customTo, setCustomTo] = useState(initial.customTo ?? '');

  const apply = useCallback(
    (p: RangePreset, cf?: string, ct?: string) => {
      const range = resolveRange(p, cf, ct);
      onRange(range);
      // Update URL without navigation
      const urlStr = rangeToUrl(p, cf, ct);
      const newParams = new URLSearchParams(urlStr.startsWith('?') ? urlStr.slice(1) : urlStr);
      // Preserve other params (like tab)
      const merged = new URLSearchParams(searchParams);
      // Remove old range params
      merged.delete('range');
      merged.delete('from');
      merged.delete('to');
      // Add new ones
      for (const [k, v] of newParams) merged.set(k, v);
      setSearchParams(merged, { replace: true });
    },
    [onRange, searchParams, setSearchParams],
  );

  // Apply initial range on mount
  useEffect(() => {
    const range = resolveRange(preset, customFrom || undefined, customTo || undefined);
    onRange(range);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function selectPreset(p: RangePreset) {
    setPreset(p);
    if (p !== 'custom') {
      apply(p);
    }
  }

  function applyCustom() {
    if (customFrom && customTo) {
      apply('custom', customFrom, customTo);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {RANGE_PRESETS.map((rp) => (
          <Button
            key={rp.value}
            size="sm"
            variant={preset === rp.value ? 'default' : 'outline'}
            onClick={() => selectPreset(rp.value)}
            className="text-xs h-7 px-2.5"
          >
            {rp.label}
          </Button>
        ))}
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label htmlFor="range-from" className="text-xs">From</Label>
            <DateInput
              id="range-from"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="h-8 text-sm w-[160px]"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="range-to" className="text-xs">To</Label>
            <DateInput
              id="range-to"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="h-8 text-sm w-[160px]"
            />
          </div>
          <Button
            size="sm"
            onClick={applyCustom}
            disabled={!customFrom || !customTo}
            className="text-xs h-8"
          >
            Apply
          </Button>
        </div>
      )}

      {error && (
        <p className="text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}
