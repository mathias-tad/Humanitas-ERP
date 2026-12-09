import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCalendarPreference, loadCalendarPreference, resetCalendarPreference, saveCalendarPreference } from './calendarPreference';

describe('the user calendar', () => {
  beforeEach(() => {
    localStorage.clear();
    resetCalendarPreference('gregorian');
  });

  it('loads the saved calendar once for a signed-in user', async () => {
    localStorage.setItem('tenant_user', '{"id":"u1"}');
    const get = vi.fn(async () => ({ calendar: 'ethiopian' }));
    await expect(loadCalendarPreference(get)).resolves.toBe('ethiopian');
    await loadCalendarPreference(get);
    expect(get).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('humanitas_calendar')).toBe('ethiopian');
  });

  it('does not ask the server when nobody is signed in, and keeps the cached one on errors', async () => {
    const get = vi.fn(async () => ({ calendar: 'ethiopian' }));
    await expect(loadCalendarPreference(get)).resolves.toBe('gregorian');
    expect(get).not.toHaveBeenCalled();
    resetCalendarPreference('ethiopian');
    localStorage.setItem('tenant_user', '{"id":"u1"}');
    await expect(loadCalendarPreference(vi.fn(async () => { throw new Error('offline'); }))).resolves.toBe('ethiopian');
  });

  it('saves a new calendar and rolls back when the server refuses', async () => {
    const patch = vi.fn(async () => ({ calendar: 'ethiopian' }));
    await expect(saveCalendarPreference('ethiopian', patch)).resolves.toBe('ethiopian');
    expect(patch).toHaveBeenCalledWith('/users/me/preferences', { calendar: 'ethiopian' });
    await expect(saveCalendarPreference('gregorian', vi.fn(async () => { throw new Error('no'); }))).rejects.toThrow('no');
    expect(getCalendarPreference()).toBe('ethiopian');
  });
});
