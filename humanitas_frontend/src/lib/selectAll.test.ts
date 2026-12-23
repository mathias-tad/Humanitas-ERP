import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_OPTION, fromAllOption, toAllOption } from './selectAll';

const SRC = resolve(__dirname, '..');
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'node_modules' ? [] : files(p);
    return /\.tsx$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });

describe('Select "All" option', () => {
  it('maps the "All" option to an empty filter and back', () => {
    expect(toAllOption('')).toBe(ALL_OPTION);
    expect(toAllOption(null)).toBe(ALL_OPTION);
    expect(toAllOption('g1')).toBe('g1');
    expect(fromAllOption(ALL_OPTION)).toBe('');
    expect(fromAllOption('g1')).toBe('g1');
  });

  it('no page has a <SelectItem> with an empty value (it crashes the page when the list opens)', () => {
    const bad: string[] = [];
    for (const f of files(SRC)) {
      const s = readFileSync(f, 'utf8');
      for (const m of s.matchAll(/<SelectItem\b([^>]*)>/g)) {
        if (/value=(""|''|\{""\}|\{''\})/.test(m[1])) bad.push(`${relative(SRC, f)}:${s.slice(0, m.index).split('\n').length}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
