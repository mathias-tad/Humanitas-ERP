import { describe, it, expect } from 'vitest';
import {
  resolveRange,
  speedColor,
  durationText,
  rangeToUrl,
  rangeFromUrl,
  type RangePreset,
} from './fleetHistoryRange';

describe('resolveRange', () => {
  it('today gives from = start of today, to = start of tomorrow', () => {
    const r = resolveRange('today');
    const now = new Date();
    const expectFrom = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T00:00:00`;
    expect(r.from).toBe(expectFrom);
    // 'to' should be start of tomorrow
    const tom = new Date(now);
    tom.setDate(tom.getDate() + 1);
    const expectTo = `${tom.getFullYear()}-${String(tom.getMonth() + 1).padStart(2, '0')}-${String(tom.getDate()).padStart(2, '0')}T00:00:00`;
    expect(r.to).toBe(expectTo);
    expect(r.tz).toBeTruthy();
  });

  it('yesterday gives from = start of yesterday, to = start of today', () => {
    const r = resolveRange('yesterday');
    const now = new Date();
    const yd = new Date(now);
    yd.setDate(yd.getDate() - 1);
    const expectFrom = `${yd.getFullYear()}-${String(yd.getMonth() + 1).padStart(2, '0')}-${String(yd.getDate()).padStart(2, '0')}T00:00:00`;
    const expectTo = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T00:00:00`;
    expect(r.from).toBe(expectFrom);
    expect(r.to).toBe(expectTo);
  });

  it('this_week starts on Monday', () => {
    const r = resolveRange('this_week');
    const fromDate = new Date(r.from);
    // getDay() 1 = Monday
    expect(fromDate.getDay()).toBe(1);
  });

  it('this_month starts on the 1st', () => {
    const r = resolveRange('this_month');
    const fromDate = new Date(r.from);
    expect(fromDate.getDate()).toBe(1);
  });

  it('last_30_days covers 30 days before today through tomorrow', () => {
    const r = resolveRange('last_30_days');
    const from = new Date(r.from);
    const to = new Date(r.to);
    const days = Math.round((to.getTime() - from.getTime()) / (24 * 3600 * 1000));
    expect(days).toBe(31); // 30 days ago through tomorrow = 31 days
  });

  it('custom range uses picked dates', () => {
    const r = resolveRange('custom', '2026-12-01', '2026-12-15');
    expect(r.from).toBe('2026-12-01T00:00:00');
    // to = start of day AFTER customTo
    expect(r.to).toBe('2026-12-16T00:00:00');
  });

  it('custom without dates falls back to today', () => {
    const r = resolveRange('custom');
    const now = new Date();
    const expectFrom = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}T00:00:00`;
    expect(r.from).toBe(expectFrom);
  });
});

describe('URL round-trip', () => {
  const cases: { preset: RangePreset; customFrom?: string; customTo?: string }[] = [
    { preset: 'today' },
    { preset: 'yesterday' },
    { preset: 'this_week' },
    { preset: 'this_month' },
    { preset: 'last_30_days' },
    { preset: 'custom', customFrom: '2026-11-01', customTo: '2026-11-30' },
  ];

  for (const c of cases) {
    it(`${c.preset} round-trips through URL`, () => {
      const url = rangeToUrl(c.preset, c.customFrom, c.customTo);
      const params = new URLSearchParams(url.startsWith('?') ? url.slice(1) : url);
      const back = rangeFromUrl(params);
      expect(back.preset).toBe(c.preset);
      if (c.preset === 'custom') {
        expect(back.customFrom).toBe(c.customFrom);
        expect(back.customTo).toBe(c.customTo);
      }
    });
  }
});

describe('speedColor', () => {
  it('< 30 is green', () => {
    expect(speedColor(0)).toBe('#22c55e');
    expect(speedColor(29)).toBe('#22c55e');
  });
  it('30-60 is blue', () => {
    expect(speedColor(30)).toBe('#3b82f6');
    expect(speedColor(59)).toBe('#3b82f6');
  });
  it('60-90 is orange', () => {
    expect(speedColor(60)).toBe('#f97316');
    expect(speedColor(89)).toBe('#f97316');
  });
  it('> 90 is red', () => {
    expect(speedColor(90)).toBe('#ef4444');
    expect(speedColor(150)).toBe('#ef4444');
  });
});

describe('durationText', () => {
  it('formats 0 as "0 min"', () => {
    expect(durationText(0)).toBe('0 min');
  });
  it('formats 65 minutes as "1 h 05 min"', () => {
    expect(durationText(65 * 60)).toBe('1 h 05 min');
  });
  it('formats exact hours as "2 h"', () => {
    expect(durationText(7200)).toBe('2 h');
  });
  it('formats 45 minutes as "45 min"', () => {
    expect(durationText(45 * 60)).toBe('45 min');
  });
  it('negative seconds treated as 0', () => {
    expect(durationText(-100)).toBe('0 min');
  });
});
