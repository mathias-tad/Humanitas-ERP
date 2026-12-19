#!/usr/bin/env python3
"""Colours come from the theme (humanitas_frontend/src/index.css), never from the page.

Counts fixed colour values (#hex, rgb(), rgba(), hsl(), oklch() literals) per web source file and
fails when a file has more than the baseline in scripts/theme_colors_baseline.json, so no new page
hard-codes a colour and the old ones only go down. Tailwind palette classes (bg-blue-600, text-gray-500)
are allowed: index.css maps them to the theme. New code should still prefer the semantic names
(bg-primary, text-muted-foreground, bg-success-surface ...). AGENTS.md rule 6.

  python scripts/check_theme_colors.py            # check (exit 1 on a new fixed colour)
  python scripts/check_theme_colors.py --update   # write the baseline after removing colours
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'humanitas_frontend' / 'src'
BASELINE = ROOT / 'scripts' / 'theme_colors_baseline.json'
LITERAL = re.compile(r"#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![0-9a-fA-F-])|\b(?:rgba?|hsla?|oklch)\(\s*\d")


def counts() -> dict:
    out = {}
    for f in sorted(SRC.rglob('*')):
        if f.suffix not in ('.ts', '.tsx') or '.test.' in f.name or '.spec.' in f.name:
            continue
        n = len(LITERAL.findall(f.read_text(encoding='utf-8', errors='ignore')))
        if n:
            out[f.relative_to(ROOT).as_posix()] = n
    return out


def main() -> int:
    now = counts()
    if '--update' in sys.argv:
        BASELINE.write_text(json.dumps(now, indent=1, sort_keys=True) + '\n', encoding='utf-8')
        print(f'baseline written: {sum(now.values())} fixed colours in {len(now)} files')
        return 0
    base = json.loads(BASELINE.read_text(encoding='utf-8')) if BASELINE.exists() else {}
    worse = {f: (n, base.get(f, 0)) for f, n in now.items() if n > base.get(f, 0)}
    for f, (n, b) in sorted(worse.items()):
        print(f'{f}: {n} fixed colour value(s), at most {b} allowed: use the theme tokens (index.css)')
    if worse:
        return 1
    print(f'theme colours OK: {sum(now.values())} fixed colours left in {len(now)} files (baseline {sum(base.values())})')
    return 0


if __name__ == '__main__':
    sys.exit(main())
