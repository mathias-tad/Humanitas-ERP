import * as fs from 'fs';
import * as path from 'path';
import { dayText } from './day-text';

describe('dayText', () => {
  it('reads a Date (as node-postgres returns DATE columns) as its local calendar day', () => {
    expect(dayText(new Date(2026, 11, 25))).toBe('2026-12-25');
    expect(dayText(new Date(2026, 0, 1, 0, 0, 0))).toBe('2026-01-01');
    expect(String(new Date(2026, 11, 25)).slice(0, 10)).not.toBe('2026-12-25'); // why the helper exists
  });
  it('cuts text to the day and gives an empty string for nothing', () => {
    expect(dayText('2026-12-25')).toBe('2026-12-25');
    expect(dayText('2026-12-25T21:30:00.000Z')).toBe('2026-12-25');
    expect(dayText(null)).toBe('');
    expect(dayText(undefined)).toBe('');
    expect(dayText(new Date('nope'))).toBe('');
    expect(Number(dayText(new Date(2026, 11, 25)).slice(0, 4))).toBe(2026);
  });

  // Posting an invoice failed with "invalid input syntax for type integer: NaN" because
  // String(invoice_date).slice(0, 10) gave "Fri Dec 25". Database dates go through dayText.
  it('no service turns a database date into text with String(...).slice', () => {
    const root = path.join(__dirname, '..', '..');
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(d, e.name);
      return e.isDirectory() ? walk(p) : p.endsWith('.ts') && !p.endsWith('.spec.ts') ? [p] : [];
    });
    const bad: string[] = [];
    const re = /String\(\s*[\w.?]*(date|_at|\.day)\b(?:[^()]|\(\))*\)\.(slice|substring|substr)\(\s*0\s*,\s*(4|7|10)\s*\)/;
    for (const f of [...walk(path.join(root, 'modules')), ...walk(path.join(root, 'common'))]) {
      fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (re.test(line) && !/instanceof Date/.test(line)) bad.push(`${path.relative(root, f)}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
