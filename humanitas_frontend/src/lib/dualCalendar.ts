/**
 * Dates in both calendars (featureslist §26): month grids, titles and labels for the date picker,
 * in the user's calendar first (Gregorian or Ethiopian) with the other one beside it. Pure, so the
 * web picker and its tests share it; the app has the same rules in core/utils/dual_calendar.dart.
 */
import { ETHIOPIAN_MONTHS_AM, fromEthiopian, pagumeDays, toEthiopian } from './ethiopianDate';

export type CalendarKind = 'gregorian' | 'ethiopian';
export const CALENDAR_KINDS: CalendarKind[] = ['gregorian', 'ethiopian'];

export const GREGORIAN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const GC_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Weeks start on Monday in both calendars. */
export const WEEKDAYS: Record<CalendarKind, string[]> = {
  gregorian: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  ethiopian: ['ሰኞ', 'ማክ', 'ረቡ', 'ሐሙ', 'ዓር', 'ቅዳ', 'እሑ'],
};

const pad = (n: number) => String(n).padStart(2, '0');
export const isoOf = (y: number, m: number, d: number) => `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;

/** 'YYYY-MM-DD' (anything after the date, like a time, is ignored) or null when it is not a real date. */
export function parseIso(v: string | null | undefined): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? '').trim());
  if (!match) return null;
  const y = Number(match[1]), m = Number(match[2]), d = Number(match[3]);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() + 1 !== m || probe.getUTCDate() !== d) return null;
  return { y, m, d };
}

export const todayIso = (now = new Date()) => isoOf(now.getFullYear(), now.getMonth() + 1, now.getDate());

export function monthLength(cal: CalendarKind, year: number, month: number): number {
  if (cal === 'ethiopian') return month === 13 ? pagumeDays(year) : 30;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** The month before or after (Ethiopian years have 13 months). */
export function shiftMonth(cal: CalendarKind, year: number, month: number, delta: number): { year: number; month: number } {
  const per = cal === 'ethiopian' ? 13 : 12;
  const index = year * per + (month - 1) + delta;
  return { year: Math.floor(index / per), month: (((index % per) + per) % per) + 1 };
}

/** The month of `iso` in the calendar shown (today when empty). */
export function monthOf(cal: CalendarKind, iso: string | null | undefined): { year: number; month: number } {
  const p = parseIso(iso) ?? parseIso(todayIso())!;
  if (cal === 'gregorian') return { year: p.y, month: p.m };
  const e = toEthiopian(isoOf(p.y, p.m, p.d));
  return { year: e.year, month: e.month };
}

export interface DayCell {
  iso: string;
  day: number;
  /** The same day in the other calendar. */
  otherDay: number;
  /** The other calendar's month name on the first day of its month (and on the 1st of the grid). */
  otherMonth: string | null;
  /** "Monday 6 December 2026 · ኅዳር 27, 2019" for screen readers and tooltips. */
  label: string;
}

/** A month in the calendar shown: blank cells before the 1st (weeks start on Monday) and the days. */
export function monthGrid(cal: CalendarKind, year: number, month: number): { lead: number; days: DayCell[] } {
  const n = monthLength(cal, year, month);
  const days: DayCell[] = [];
  for (let d = 1; d <= n; d++) {
    const iso = cal === 'gregorian' ? isoOf(year, month, d) : fromEthiopian(year, month, d);
    const p = parseIso(iso)!;
    const e = toEthiopian(iso);
    const otherDay = cal === 'gregorian' ? e.day : p.d;
    const otherMonthName = cal === 'gregorian' ? ETHIOPIAN_MONTHS_AM[e.month - 1] : GC_SHORT[p.m - 1];
    days.push({ iso, day: d, otherDay, otherMonth: otherDay === 1 || d === 1 ? otherMonthName : null, label: longLabel(iso, cal) });
  }
  const first = parseIso(days[0].iso)!;
  const weekday = new Date(Date.UTC(first.y, first.m - 1, first.d)).getUTCDay(); // 0 = Sunday
  return { lead: (weekday + 6) % 7, days };
}

/** "December 2026" with "ኅዳር – ታኅሣሥ 2019" beneath it (or the reverse for the Ethiopian view). */
export function monthTitle(cal: CalendarKind, year: number, month: number): { main: string; other: string } {
  const n = monthLength(cal, year, month);
  const firstIso = cal === 'gregorian' ? isoOf(year, month, 1) : fromEthiopian(year, month, 1);
  const lastIso = cal === 'gregorian' ? isoOf(year, month, n) : fromEthiopian(year, month, n);
  if (cal === 'gregorian') {
    const a = toEthiopian(firstIso), b = toEthiopian(lastIso);
    const names = a.month === b.month ? ETHIOPIAN_MONTHS_AM[a.month - 1] : `${ETHIOPIAN_MONTHS_AM[a.month - 1]} – ${ETHIOPIAN_MONTHS_AM[b.month - 1]}`;
    return { main: `${GREGORIAN_MONTHS[month - 1]} ${year}`, other: `${names} ${a.year === b.year ? a.year : `${a.year}/${b.year}`}` };
  }
  const a = parseIso(firstIso)!, b = parseIso(lastIso)!;
  const names = a.m === b.m ? GREGORIAN_MONTHS[a.m - 1] : `${GC_SHORT[a.m - 1]} – ${GC_SHORT[b.m - 1]}`;
  return { main: `${ETHIOPIAN_MONTHS_AM[month - 1]} ${year}`, other: `${names} ${a.y === b.y ? a.y : `${a.y}/${b.y}`}` };
}

/** "6 Dec 2026" and "ኅዳር 27, 2019 ዓ.ም" for a date, in the user's calendar first. */
export function formatBoth(iso: string | null | undefined, cal: CalendarKind): { primary: string; secondary: string } | null {
  const p = parseIso(iso);
  if (!p) return null;
  const e = toEthiopian(isoOf(p.y, p.m, p.d));
  const gc = `${p.d} ${GC_SHORT[p.m - 1]} ${p.y}`;
  const et = `${ETHIOPIAN_MONTHS_AM[e.month - 1]} ${e.day}, ${e.year} ዓ.ም`;
  return cal === 'gregorian' ? { primary: gc, secondary: et } : { primary: et, secondary: gc };
}

function longLabel(iso: string, cal: CalendarKind): string {
  const p = parseIso(iso)!;
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()];
  const e = toEthiopian(iso);
  const gc = `${p.d} ${GREGORIAN_MONTHS[p.m - 1]} ${p.y}`;
  const et = `${ETHIOPIAN_MONTHS_AM[e.month - 1]} ${e.day}, ${e.year}`;
  return cal === 'gregorian' ? `${weekday} ${gc} · ${et}` : `${weekday} ${et} · ${gc}`;
}

/** Inside min/max (both 'YYYY-MM-DD', either may be empty). */
export function withinRange(iso: string, min?: string | null, max?: string | null): boolean {
  const a = parseIso(min), b = parseIso(max);
  if (a && iso < isoOf(a.y, a.m, a.d)) return false;
  if (b && iso > isoOf(b.y, b.m, b.d)) return false;
  return true;
}
