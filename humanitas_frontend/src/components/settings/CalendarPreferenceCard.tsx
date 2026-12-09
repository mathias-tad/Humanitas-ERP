import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { saveCalendarPreference, useCalendarPreference } from '@/lib/calendarPreference';
import { formatBoth, todayIso, type CalendarKind } from '@/lib/dualCalendar';

/** Each user's own calendar (featureslist §26); the other calendar is always shown beside it. */
export function CalendarPreferenceCard() {
  const calendar = useCalendarPreference();
  const [status, setStatus] = useState<string | null>(null);
  const today = todayIso();
  const choose = async (next: CalendarKind) => {
    if (next === calendar) return;
    setStatus('Saving…');
    try {
      await saveCalendarPreference(next);
      setStatus('Saved: dates now show in this calendar first.');
    } catch {
      setStatus('Could not save; try again.');
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>My calendar</CardTitle>
        <CardDescription>The calendar you see and pick dates in first. The other calendar is always shown beside it. This is your own setting, on every device.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid max-w-xl gap-3 sm:grid-cols-2" role="radiogroup" aria-label="My calendar">
          {(['gregorian', 'ethiopian'] as const).map((k) => {
            const sample = formatBoth(today, k)!;
            return (
              <button key={k} type="button" role="radio" aria-checked={calendar === k} onClick={() => void choose(k)}
                className={cn('rounded-lg border p-3 text-left transition-colors', calendar === k ? 'border-primary ring-2 ring-primary/30' : 'hover:bg-muted')}>
                <div className="text-sm font-medium">{k === 'gregorian' ? 'Gregorian (G.C.)' : 'የኢትዮጵያ ዘመን አቆጣጠር (E.C.)'}</div>
                <div className="mt-1 text-sm">{sample.primary}</div>
                <div className="text-xs text-muted-foreground">{sample.secondary}</div>
              </button>
            );
          })}
        </div>
        {status && <p className="text-xs text-muted-foreground" aria-live="polite">{status}</p>}
      </CardContent>
    </Card>
  );
}
