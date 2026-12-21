import * as React from 'react';
import { CalendarDays, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DualCalendar } from '@/components/ui/dual-calendar';
import { formatBoth, parseIso, todayIso, withinRange } from '@/lib/dualCalendar';
import { useCalendarPreference } from '@/lib/calendarPreference';

/** Width and spacing classes go on the wrapper; looks (border, padding, text, height) on the field. */
const LAYOUT = /^(?:[a-z]+:)*(?:-?m[trblxy]?-|w-|min-w-|max-w-|flex-|grow|shrink|basis-|col-span-|row-span-|self-|justify-self-|order-|hidden$|block$|inline|absolute$|relative$|z-)/;
export function splitDateClasses(className?: string): { wrapper: string; field: string } {
  const tokens = String(className ?? '').split(/\s+/).filter(Boolean);
  return { wrapper: tokens.filter((t) => LAYOUT.test(t)).join(' '), field: tokens.filter((t) => !LAYOUT.test(t)).join(' ') };
}

export interface DateInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'> {
  /** 'YYYY-MM-DD' or empty. */
  value?: string | null;
  /** Called like a date <input>'s onChange: e.target.value is 'YYYY-MM-DD' or '' when cleared. */
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  min?: string;
  max?: string;
}

/**
 * The date field of every form (featureslist §26): shows the date in the user's calendar with the
 * other calendar beside it, and picks it in either. A drop-in for <Input type="date">: same value
 * ('YYYY-MM-DD') and onChange (e.target.value); `required` still stops an empty form being sent.
 */
export function DateInput({ value, onChange, min, max, className, id, name, required, disabled, placeholder, title, ...rest }: DateInputProps) {
  const calendar = useCalendarPreference();
  const [open, setOpen] = React.useState(false);
  const iso = parseIso(value) ? String(value).slice(0, 10) : '';
  const shown = formatBoth(iso, calendar);
  const emit = (next: string) => {
    const target = { value: next, name: name ?? '', id: id ?? '' } as HTMLInputElement;
    onChange?.({ target, currentTarget: target } as React.ChangeEvent<HTMLInputElement>);
  };
  const pick = (next: string) => { emit(next); setOpen(false); };
  const today = todayIso();
  const cls = splitDateClasses(className);

  return (
    <div className={cn('relative w-full', cls.wrapper)} data-slot="date-input">
      <Popover open={open} onOpenChange={(o) => !disabled && setOpen(o)}>
        <PopoverTrigger asChild>
          <button type="button" id={id} disabled={disabled} aria-label={rest['aria-label']} title={title ?? (shown ? `${shown.primary} · ${shown.secondary}` : undefined)}
            aria-haspopup="dialog" aria-expanded={open}
            className={cn('border-input flex h-8 w-full min-w-0 items-center gap-2 rounded-md border bg-transparent px-2.5 text-left text-sm shadow-xs outline-none',
              'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30', cls.field,
              // Room for the clear button so it never covers the date.
              !required && iso && !disabled && 'pr-7')}>
            <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
            {shown ? (
              <span className="min-w-0 truncate">
                {shown.primary}
                <span className="ml-1.5 text-xs text-muted-foreground">{shown.secondary}</span>
              </span>
            ) : (
              <span className="text-muted-foreground">{placeholder ?? 'Pick a date'}</span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <DualCalendar value={iso} calendar={calendar} min={min} max={max} onSelect={pick} />
          <div className="flex items-center justify-between border-t px-3 py-2 text-xs">
            <button type="button" className="text-primary hover:underline disabled:opacity-40" disabled={!withinRange(today, min, max)} onClick={() => pick(today)}>Today</button>
            {!required && iso && <button type="button" className="text-muted-foreground hover:underline" onClick={() => pick('')}>Clear</button>}
          </div>
        </PopoverContent>
      </Popover>
      {!required && iso && !disabled && (
        <button type="button" aria-label="Clear the date" title="Clear the date" onClick={() => emit('')}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted">
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      {/* Keeps `required` working: the browser will not send the form while this is empty. */}
      <input tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full opacity-0" name={name} required={required}
        value={iso} onChange={() => undefined} onFocus={() => setOpen(true)} />
    </div>
  );
}
