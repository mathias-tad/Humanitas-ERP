/// <reference types="node" />
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * AGENTS.md rule 24.28: every icon-only button explains itself on hover. A <Button> of size icon,
 * icon-sm or icon-lg needs an aria-label (the shared Button shows it as the tooltip), a title, a
 * surrounding <TooltipTrigger>, or a props spread that brings one. Same rule as
 * scripts/check_icon_buttons.py, so CI fails when a new screen forgets it.
 */
// Vitest runs from the frontend folder (package.json), so src/ is relative to the working directory.
const SRC = resolve(process.cwd(), 'src');
const ICON_SIZE = /\bsize=(?:"icon(?:-sm|-lg)?"|'icon(?:-sm|-lg)?'|\{\s*["']icon(?:-sm|-lg)?["']\s*\})/;
const LABEL = /\b(aria-label|title)=/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === 'node_modules' ? [] : files(p);
    return p.endsWith('.tsx') && !p.includes('.test.') ? [p] : [];
  });
}

/** Index just after the '>' closing the JSX opening tag that starts at `start`. */
function tagEnd(src: string, start: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start; i < src.length; i += 1) {
    const c = src[i];
    if (quote) {
      if (c === quote && src[i - 1] !== '\\') quote = null;
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    else if (c === '>' && depth === 0) return i + 1;
  }
  return src.length;
}

function missing(): string[] {
  const out: string[] = [];
  for (const f of files(SRC)) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/<Button\b/g)) {
      const start = m.index ?? 0;
      const tag = src.slice(start, tagEnd(src, start));
      if (!ICON_SIZE.test(tag) || LABEL.test(tag) || tag.includes('{...')) continue;
      if (/<TooltipTrigger[^>]*>\s*$/.test(src.slice(Math.max(0, start - 160), start))) continue;
      out.push(`${relative(SRC, f)}:${src.slice(0, start).split('\n').length}`);
    }
  }
  return out;
}

describe('icon-only buttons (rule 24.28)', () => {
  it('every icon-only button has a hover description', () => {
    expect(missing()).toEqual([]);
    // Reads every .tsx in src: on a slow disk this takes longer than the default 5 seconds.
  }, 120_000);
});
