import { describe, expect, it } from 'vitest';
import { activityMax, approvalValue, dayLabel, sampleNumber } from './useInventoryOverview';

describe('inventory overview helpers', () => {
  it('shows the next number like the server makes it', () => {
    expect(sampleNumber('WH/IN/', 42)).toBe('WH/IN/00042');
    expect(sampleNumber('', 7)).toBe('7');
    expect(sampleNumber('X/', 0)).toBe('X/00001');
  });

  it('scales the chart to the busiest day', () => {
    expect(activityMax([])).toBe(1);
    expect(activityMax([{ day: 'a', in: 2, out: 3, internal: 1 }, { day: 'b', in: 1, out: 0, internal: 0 }])).toBe(6);
  });

  it('labels a day with its date', () => {
    expect(dayLabel('2026-11-28')).toMatch(/28$/);
  });
});

describe('approvalValue', () => {
  it('saves a positive value, and nothing (one approval) for empty, 0 or junk', () => {
    expect(approvalValue('1500.555')).toBe(1500.56);
    expect(approvalValue(2000)).toBe(2000);
    expect(approvalValue('')).toBeNull();
    expect(approvalValue('0')).toBeNull();
    expect(approvalValue(null)).toBeNull();
    expect(approvalValue('.')).toBeNull();
  });
});
