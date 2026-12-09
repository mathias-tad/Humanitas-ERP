import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  WEEKDAYS, monthGrid, monthOf, monthTitle, shiftMonth, todayIso, withinRange, type CalendarKind,
} from '@/lib/dualCalendar';

export interface DualCalendarProps {
  value?: string | null;
  /** The calendar the user works in (shown first; the other is under every day). */
  calendar: CalendarKind;
  min?: string;
  max?: string;
  onSelect: (iso: string) => void;
}

/**
 * A month in the user's calendar with the other calendar's day under every day (featureslist §26).
 * The switch at the top shows the other calendar's months without changing the user's setting.
 */
export function DualCalendar({ value, calendar, min, max, onSelect }: DualCalendarProps) {
  const [view, setView] = useState<CalendarKind>(calendar);
  const [ym, setYm] = useState(() => monthOf(calendar, value));
  useEffect(() => { setView(calendar); setYm(monthOf(calendar, value)); }, [calendar]); // eslint-disable-line react-hooks/exhaustive-deps
  const grid = useMemo(() => monthGrid(view, ym.year, ym.month), [view, ym]);
  const title = monthTitle(view, ym.year, ym.month);
  const today = todayIso();
  const switchTo = (next: CalendarKind) => { setView(next); setYm(monthOf(next, value ?? grid.days[0].iso)); };

  return (
    <div className="w-[19rem] p-3" data-testid="dual-calendar">
      <div className="mb-2 flex rounded-md bg-muted p-0.5 text-xs" role="tablist" aria-label="Calendar">
        {(['gregorian', 'ethiopian'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={view === k}
            className={cn('flex-1 rounded px-2 py-1', view === k ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground')}
            onClick={() => switchTo(k)}>
            {k === 'gregorian' ? 'Gregorian' : 'ኢትዮጵያ (Ethiopian)'}
          </button>
        ))}
      </div>
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="Previous month" title="Previous month" className="rounded p-1 hover:bg-muted"
          onClick={() => setYm(shiftMonth(view, ym.year, ym.month, -1))}>
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div className="text-center leading-tight" aria-live="polite">
          <div className="text-sm font-semibold">{title.main}</div>
          <div className="text-[11px] text-muted-foreground">{title.other}</div>
        </div>
        <button type="button" aria-label="Next month" title="Next month" className="rounded p-1 hover:bg-muted"
          onClick={() => setYm(shiftMonth(view, ym.year, ym.month, 1))}>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center" role="grid" aria-label={title.main}>
        {WEEKDAYS[view].map((w) => <div key={w} className="py-1 text-[10px] font-medium text-muted-foreground">{w}</div>)}
        {Array.from({ length: grid.lead }, (_, i) => <div key={`b${i}`} />)}
        {grid.days.map((c) => {
          const selected = c.iso === value;
          const disabled = !withinRange(c.iso, min, max);
          return (
            <button key={c.iso} type="button" disabled={disabled} aria-label={c.label} title={c.label} aria-pressed={selected}
              className={cn('flex h-10 flex-col items-center justify-center rounded-md leading-none',
                selected ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                c.iso === today && !selected && 'ring-1 ring-primary',
                disabled && 'cursor-not-allowed opacity-30 hover:bg-transparent')}
              onClick={() => onSelect(c.iso)}>
              <span className="text-sm">{c.day}</span>
              <span className={cn('mt-0.5 text-[9px]', selected ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
                {c.otherMonth ? `${c.otherMonth} ${c.otherDay}` : c.otherDay}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
