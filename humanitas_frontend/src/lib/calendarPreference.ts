/**
 * The signed-in user's calendar (featureslist §26): Gregorian or Ethiopian first, the other always
 * beside it. Kept in a small store (no provider needed, so every date field can use it), cached in
 * the browser for an instant first paint, loaded once from GET /users/me/preferences and saved with
 * PATCH /users/me/preferences so it follows the user to other browsers and the app.
 */
import { useSyncExternalStore } from 'react';
import { api } from './api';
import type { CalendarKind } from './dualCalendar';

const KEY = 'humanitas_calendar';
const listeners = new Set<() => void>();
let current: CalendarKind = readCache();
let loaded = false;

function readCache(): CalendarKind {
  try {
    return localStorage.getItem(KEY) === 'ethiopian' ? 'ethiopian' : 'gregorian';
  } catch {
    return 'gregorian';
  }
}

function publish(next: CalendarKind) {
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* private mode: keep it for this page only */
  }
  listeners.forEach((l) => l());
}

/** Load the saved calendar once per page load (signed-in users only; errors keep the cached one). */
export async function loadCalendarPreference(get: (url: string) => Promise<{ calendar?: string }> = (u) => api.get(u)): Promise<CalendarKind> {
  if (loaded) return current;
  loaded = true;
  try {
    if (!localStorage.getItem('tenant_user')) return current;
    const r = await get('/users/me/preferences');
    if (r?.calendar === 'ethiopian' || r?.calendar === 'gregorian') publish(r.calendar);
  } catch {
    /* offline or signed out: the cached calendar stays */
  }
  return current;
}

/** Save the user's calendar; the change shows at once and is rolled back if the server refuses it. */
export async function saveCalendarPreference(
  next: CalendarKind,
  patch: (url: string, body: unknown) => Promise<{ calendar?: string }> = (u, b) => api.patch(u, b),
): Promise<CalendarKind> {
  const before = current;
  publish(next);
  try {
    const r = await patch('/users/me/preferences', { calendar: next });
    if (r?.calendar === 'ethiopian' || r?.calendar === 'gregorian') publish(r.calendar);
  } catch (e) {
    publish(before);
    throw e;
  }
  return current;
}

export function getCalendarPreference(): CalendarKind {
  return current;
}

function subscribe(l: () => void) {
  listeners.add(l);
  if (!loaded && typeof window !== 'undefined' && import.meta.env?.MODE !== 'test') void loadCalendarPreference();
  return () => listeners.delete(l);
}

/** The user's calendar, re-rendering when it changes. */
export function useCalendarPreference(): CalendarKind {
  return useSyncExternalStore(subscribe, getCalendarPreference, getCalendarPreference);
}

/** For tests: start over with a given calendar. */
export function resetCalendarPreference(next: CalendarKind = 'gregorian', isLoaded = false) {
  loaded = isLoaded;
  current = next;
  listeners.forEach((l) => l());
}
