import { describe, expect, it } from 'vitest';

// Pages render slot panels from other modules (invoices, deliveries, bills ...) under a record.
// On a new record (/sales/orders/new) the record is not loaded yet: the panels must wait for it,
// or the page crashes with "Cannot read properties of undefined (reading 'id')".
const pages = import.meta.glob('../pages/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('slot panels wait for their record', () => {
  it('finds the pages', () => {
    expect(Object.keys(pages).length).toBeGreaterThan(20);
  });

  it('never passes a non-null-asserted record id to a slot panel', () => {
    const offenders: string[] = [];
    for (const [file, src] of Object.entries(pages)) {
      src.split('\n').forEach((line, i) => {
        if (/<\w+\.Component\b/.test(line) && /\w!\.id\b/.test(line)) offenders.push(`${file}:${i + 1}`);
      });
    }
    expect(offenders).toEqual([]);
  });
});
