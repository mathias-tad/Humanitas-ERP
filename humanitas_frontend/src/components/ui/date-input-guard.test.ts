import { describe, expect, it } from 'vitest';

/**
 * AGENTS.md rule 24.31: every date field uses the shared DateInput, which shows both calendars and
 * opens in the person's calendar. A plain <Input type="date"> or <input type="date"> fails here.
 */
const sources = import.meta.glob(['../../**/*.tsx', '!../../**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('date fields', () => {
  it('use DateInput (both calendars), never a plain date input', () => {
    const offenders = Object.entries(sources)
      .filter(([path]) => !/(^|\/)date-input\.tsx$/.test(path))
      .filter(([, src]) => /type=\{?["']date["']\}?/.test(src))
      .map(([path]) => path);
    expect(Object.keys(sources).length).toBeGreaterThan(50);
    expect(offenders).toEqual([]);
  });
});
