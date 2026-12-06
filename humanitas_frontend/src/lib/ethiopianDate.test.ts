import { describe, expect, it } from 'vitest';
import {
  ETHIOPIAN_MONTHS_AM,
  ETHIOPIAN_MONTHS_EN,
  formatEthiopian,
  fromEthiopian,
  isEthiopianLeap,
  ethiopianNumeric,
  pagumeDays,
  toEthiopian,
} from './ethiopianDate';

describe('ethiopianDate', () => {
  it('converts known reference dates', () => {
    expect(toEthiopian('2026-11-29')).toEqual({ year: 2019, month: 3, day: 20 });
    expect(toEthiopian('2026-09-11')).toEqual({ year: 2019, month: 1, day: 1 });
    expect(toEthiopian(new Date(2026, 10, 29))).toEqual({ year: 2019, month: 3, day: 20 });
  });

  it('matches the dates printed on MoR invoices', () => {
    expect(toEthiopian('2026-08-11')).toEqual({ year: 2018, month: 12, day: 5 });
    expect(ethiopianNumeric('2026-08-11')).toBe('05-12-2018');
  });

  it('handles 2027-09-11 / 2027-09-12 leap boundary', () => {
    expect(isEthiopianLeap(2019)).toBe(true);
    expect(pagumeDays(2019)).toBe(6);
    expect(toEthiopian('2027-09-11')).toEqual({ year: 2019, month: 13, day: 6 });
    expect(toEthiopian('2027-09-12')).toEqual({ year: 2020, month: 1, day: 1 });
    expect(fromEthiopian(2019, 13, 6)).toBe('2027-09-11');
    expect(fromEthiopian(2020, 1, 1)).toBe('2027-09-12');
  });

  it('validates Pagume 5 vs 6 days', () => {
    expect(pagumeDays(2018)).toBe(5);
    expect(fromEthiopian(2018, 13, 5)).toBe('2026-09-10');
    expect(() => fromEthiopian(2018, 13, 6)).toThrow();

    expect(pagumeDays(2015)).toBe(6);
    expect(fromEthiopian(2015, 13, 6)).toBe('2023-09-11');
    expect(fromEthiopian(2016, 1, 1)).toBe('2023-09-12');
    expect(() => fromEthiopian(2015, 13, 7)).toThrow();
  });

  it('formats Amharic and English dates', () => {
    const d = toEthiopian('2026-11-29');
    expect(formatEthiopian(d, 'am')).toBe('ኅዳር 20 ቀን 2019 ዓ.ም.');
    expect(formatEthiopian(d, 'en')).toBe('Hidar 20, 2019 E.C.');
    expect(ETHIOPIAN_MONTHS_EN).toHaveLength(13);
    expect(ETHIOPIAN_MONTHS_AM).toHaveLength(13);
  });

  it('round-trips every day from 2020-01-01 to 2030-12-31', () => {
    const start = Date.UTC(2020, 0, 1);
    const end = Date.UTC(2030, 11, 31);
    let count = 0;
    for (let t = start; t <= end; t += 86_400_000) {
      const dt = new Date(t);
      const iso = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
      const eth = toEthiopian(iso);
      expect(eth.month).toBeGreaterThanOrEqual(1);
      expect(eth.month).toBeLessThanOrEqual(13);
      expect(eth.day).toBeGreaterThanOrEqual(1);
      expect(fromEthiopian(eth.year, eth.month, eth.day)).toBe(iso);
      count++;
    }
    expect(count).toBe(4018);
  });
});
