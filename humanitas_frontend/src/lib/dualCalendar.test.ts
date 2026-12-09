import { describe, expect, it } from 'vitest';
import { formatBoth, monthGrid, monthLength, monthOf, monthTitle, parseIso, shiftMonth, withinRange } from './dualCalendar';

describe('dates in both calendars', () => {
  it('reads only real dates', () => {
    expect(parseIso('2026-12-08')).toEqual({ y: 2026, m: 12, d: 8 });
    expect(parseIso('2026-12-08T10:00:00Z')).toEqual({ y: 2026, m: 12, d: 8 });
    expect(parseIso('2026-02-30')).toBeNull();
    expect(parseIso('')).toBeNull();
  });

  it('knows month lengths, Pagume included', () => {
    expect(monthLength('gregorian', 2028, 2)).toBe(29);
    expect(monthLength('ethiopian', 2019, 1)).toBe(30);
    expect(monthLength('ethiopian', 2019, 13)).toBe(6); // 2019 E.C. is a leap year
    expect(monthLength('ethiopian', 2018, 13)).toBe(5);
  });

  it('moves between months across the year end of each calendar', () => {
    expect(shiftMonth('gregorian', 2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth('gregorian', 2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth('ethiopian', 2018, 13, 1)).toEqual({ year: 2019, month: 1 });
    expect(shiftMonth('ethiopian', 2019, 1, -1)).toEqual({ year: 2018, month: 13 });
  });

  it('builds a Gregorian month with the Ethiopian day under each day', () => {
    const g = monthGrid('gregorian', 2026, 12);
    expect(g.days).toHaveLength(31);
    expect(g.lead).toBe(1); // 1 December 2026 is a Tuesday
    expect(g.days[7]).toMatchObject({ iso: '2026-12-08', day: 8, otherDay: 29 });
    const tir1 = g.days.find((d) => d.otherDay === 1)!;
    expect(tir1).toMatchObject({ iso: '2026-12-10', otherMonth: 'ታኅሣሥ' });
    expect(g.days[0].otherMonth).toBe('ኅዳር');
    expect(g.days[7].label).toBe('Tuesday 8 December 2026 · ኅዳር 29, 2019');
  });

  it('builds an Ethiopian month with the Gregorian day under each day', () => {
    const e = monthGrid('ethiopian', 2019, 3); // ኅዳር 2019
    expect(e.days).toHaveLength(30);
    expect(e.days[0]).toMatchObject({ iso: '2026-11-10', otherDay: 10, otherMonth: 'Nov' });
    expect(e.days[28]).toMatchObject({ iso: '2026-12-08', day: 29, otherDay: 8 });
    expect(e.days.find((d) => d.otherDay === 1)).toMatchObject({ iso: '2026-12-01', otherMonth: 'Dec' });
    expect(monthGrid('ethiopian', 2019, 13).days.map((d) => d.iso)).toEqual(
      ['2027-09-06', '2027-09-07', '2027-09-08', '2027-09-09', '2027-09-10', '2027-09-11']);
  });

  it('titles the month in both calendars and opens on the right month', () => {
    expect(monthTitle('gregorian', 2026, 12)).toEqual({ main: 'December 2026', other: 'ኅዳር – ታኅሣሥ 2019' });
    expect(monthTitle('ethiopian', 2019, 3)).toEqual({ main: 'ኅዳር 2019', other: 'Nov – Dec 2026' });
    expect(monthTitle('gregorian', 2026, 9).other).toBe('ነሐሴ – መስከረም 2018/2019'); // 1 Sep is ነሐሴ 26, 30 Sep is መስከረም 20
    expect(monthOf('ethiopian', '2026-12-08')).toEqual({ year: 2019, month: 3 });
    expect(monthOf('gregorian', '2026-12-08')).toEqual({ year: 2026, month: 12 });
  });

  it('shows a date in the user calendar first and the other beside it', () => {
    expect(formatBoth('2026-12-08', 'gregorian')).toEqual({ primary: '8 Dec 2026', secondary: 'ኅዳር 29, 2019 ዓ.ም' });
    expect(formatBoth('2026-12-08', 'ethiopian')).toEqual({ primary: 'ኅዳር 29, 2019 ዓ.ም', secondary: '8 Dec 2026' });
    expect(formatBoth('', 'gregorian')).toBeNull();
  });

  it('keeps picks inside min and max', () => {
    expect(withinRange('2026-12-08', '2026-12-01', '2026-12-31')).toBe(true);
    expect(withinRange('2026-11-30', '2026-12-01', null)).toBe(false);
    expect(withinRange('2027-01-01', '', '2026-12-31')).toBe(false);
  });
});
