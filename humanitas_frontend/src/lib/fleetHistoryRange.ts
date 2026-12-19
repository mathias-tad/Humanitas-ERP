/**
 * Fleet history range helpers: preset resolution, speed colours, URL serialisation.
 * The backend expects ISO instants (from = start of first day, to = start of day after the last)
 * in the user's local time zone, plus the IANA zone name.
 */

export type RangePreset = 'today' | 'yesterday' | 'this_week' | 'this_month' | 'last_30_days' | 'custom';

export interface HistoryRange {
  /** ISO instant — start of the first day in the user's local time. */
  from: string;
  /** ISO instant — start of the day after the last day in the user's local time. */
  to: string;
  /** IANA time zone of the user. */
  tz: string;
}

/** All presets in display order. */
export const RANGE_PRESETS: { value: RangePreset; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'this_week', label: 'This week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_30_days', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom' },
];

/** Start of a day (midnight) in local time, as an ISO string. */
function startOfDay(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}T00:00:00`;
}

/** Add `days` calendar days to a Date (can be negative). */
function addDays(d: Date, days: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + days);
  return r;
}

/** Start of Monday of the ISO week containing `d`. */
function startOfWeek(d: Date): Date {
  const r = new Date(d);
  const dow = r.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = dow === 0 ? -6 : 1 - dow; // Monday-based
  r.setDate(r.getDate() + diff);
  return r;
}

/** Start of the first day of the month containing `d`. */
function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/**
 * Resolve a range preset (or custom dates) into an absolute HistoryRange.
 *
 * Rules:
 * - `from` = start of the first day, `to` = start of the day after the last day
 * - All in the user's local time zone
 * - For 'custom', customFrom/customTo are YYYY-MM-DD strings
 */
export function resolveRange(preset: RangePreset, customFrom?: string, customTo?: string): HistoryRange {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = new Date();
  const tomorrow = addDays(now, 1);

  switch (preset) {
    case 'today':
      return { from: startOfDay(now), to: startOfDay(tomorrow), tz };

    case 'yesterday': {
      const yd = addDays(now, -1);
      return { from: startOfDay(yd), to: startOfDay(now), tz };
    }

    case 'this_week': {
      const mon = startOfWeek(now);
      return { from: startOfDay(mon), to: startOfDay(tomorrow), tz };
    }

    case 'this_month': {
      const first = startOfMonth(now);
      return { from: startOfDay(first), to: startOfDay(tomorrow), tz };
    }

    case 'last_30_days': {
      const d30 = addDays(now, -30);
      return { from: startOfDay(d30), to: startOfDay(tomorrow), tz };
    }

    case 'custom': {
      if (!customFrom || !customTo) {
        // Fall back to today if custom dates not provided
        return { from: startOfDay(now), to: startOfDay(tomorrow), tz };
      }
      const fDate = new Date(customFrom + 'T00:00:00');
      const tDate = new Date(customTo + 'T00:00:00');
      const dayAfter = addDays(tDate, 1);
      return { from: startOfDay(fDate), to: startOfDay(dayAfter), tz };
    }
  }
}

// ── Speed colours ────────────────────────────────────────────────────────

export const SPEED_COLORS: { max: number; color: string; label: string }[] = [
  { max: 30, color: '#22c55e', label: '< 30 km/h' },
  { max: 60, color: '#3b82f6', label: '30 - 60 km/h' },
  { max: 90, color: '#f97316', label: '60 - 90 km/h' },
  { max: Infinity, color: '#ef4444', label: '> 90 km/h' },
];

/** Route segment colour by speed (km/h). */
export function speedColor(kmh: number): string {
  if (kmh < 30) return '#22c55e';  // green
  if (kmh < 60) return '#3b82f6';  // blue
  if (kmh < 90) return '#f97316';  // orange
  return '#ef4444';                 // red
}

// ── Duration text ────────────────────────────────────────────────────────

/** "2 h 05 min" style duration (matches the backend's durationText). */
export function durationText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h && m) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (h) return `${h} h`;
  return `${m} min`;
}

// ── URL serialisation ────────────────────────────────────────────────────

const PRESET_URL_MAP: Record<string, RangePreset> = {
  today: 'today',
  yesterday: 'yesterday',
  week: 'this_week',
  month: 'this_month',
  '30d': 'last_30_days',
};

const PRESET_TO_URL: Partial<Record<RangePreset, string>> = {
  today: 'today',
  yesterday: 'yesterday',
  this_week: 'week',
  this_month: 'month',
  last_30_days: '30d',
};

/** Build query params from a resolved range. */
export function rangeToParams(range: HistoryRange): URLSearchParams {
  const p = new URLSearchParams();
  p.set('from', range.from);
  p.set('to', range.to);
  p.set('tz', range.tz);
  return p;
}

/** Read preset + custom dates from URL search params. */
export function rangeFromUrl(params: URLSearchParams): { preset: RangePreset; customFrom?: string; customTo?: string } {
  const rangeParam = params.get('range');
  if (rangeParam && PRESET_URL_MAP[rangeParam]) {
    return { preset: PRESET_URL_MAP[rangeParam] };
  }
  const from = params.get('from');
  const to = params.get('to');
  if (from && to) {
    return { preset: 'custom', customFrom: from.slice(0, 10), customTo: to.slice(0, 10) };
  }
  return { preset: 'today' };
}

/** Build a URL search string (?range=week or ?from=...&to=...). */
export function rangeToUrl(preset: RangePreset, customFrom?: string, customTo?: string): string {
  if (preset === 'custom' && customFrom && customTo) {
    return `?from=${encodeURIComponent(customFrom)}&to=${encodeURIComponent(customTo)}`;
  }
  const slug = PRESET_TO_URL[preset];
  if (slug) return `?range=${slug}`;
  return '?range=today';
}
