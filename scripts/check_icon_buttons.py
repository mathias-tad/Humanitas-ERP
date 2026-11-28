#!/usr/bin/env python3
"""Lists icon-only buttons without a hover description (AGENTS.md rule 24.28).

Web: every <Button size="icon|icon-sm|icon-lg"> needs an aria-label (the shared Button shows it as
its tooltip), a title, or a surrounding <TooltipTrigger>. Mobile: every IconButton( and
FloatingActionButton( (not .extended, which has a label) needs tooltip:.

Usage (from a repo root):  python scripts/check_icon_buttons.py [--strict]
--strict exits 1 when anything is missing (CI); without it the list is only printed.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def tag_end(src: str, start: int) -> int:
    """Index just after the '>' that closes the JSX opening tag starting at `start`."""
    depth = 0
    quote = None
    i = start
    while i < len(src):
        c = src[i]
        if quote:
            if c == quote and src[i - 1] != '\\':
                quote = None
        elif c in '"\'`':
            quote = c
        elif c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
        elif c == '>' and depth == 0:
            return i + 1
        i += 1
    return len(src)


def call_end(src: str, start: int) -> int:
    """Index just after the ')' that closes the call whose '(' is at `start`."""
    depth = 0
    quote = None
    i = start
    while i < len(src):
        c = src[i]
        if quote:
            if c == quote and src[i - 1] != '\\':
                quote = None
        elif c in '"\'':
            quote = c
        elif c == '(':
            depth += 1
        elif c == ')':
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return len(src)


ICON_SIZE = re.compile(r'''\bsize=(?:"icon(?:-sm|-lg)?"|'icon(?:-sm|-lg)?'|\{\s*["']icon(?:-sm|-lg)?["']\s*\})''')
LABEL = re.compile(r'\b(aria-label|title)=')


def web_missing(folder: Path):
    out = []
    for f in sorted(folder.rglob('*.tsx')):
        if '.test.' in f.name or 'node_modules' in f.parts:
            continue
        src = f.read_text(encoding='utf-8', errors='replace')
        for m in re.finditer(r'<Button\b', src):
            tag = src[m.start():tag_end(src, m.start())]
            # A spread ({...props}) may carry the label from the caller (e.g. the calendar's day buttons).
            if not ICON_SIZE.search(tag) or LABEL.search(tag) or '{...' in tag:
                continue
            before = src[max(0, m.start() - 160):m.start()]
            if re.search(r'<TooltipTrigger[^>]*>\s*$', before):
                continue
            out.append(f'{f.relative_to(ROOT)}:{src.count(chr(10), 0, m.start()) + 1}')
    return out


def mobile_missing(folder: Path):
    out = []
    for f in sorted(folder.rglob('*.dart')):
        src = f.read_text(encoding='utf-8', errors='replace')
        for m in re.finditer(r'\b(IconButton|FloatingActionButton)(\.\w+)?\(', src):
            if m.group(2) in ('.extended', '.styleFrom'):
                continue
            call = src[m.start():call_end(src, m.end() - 1)]
            if 'tooltip:' in call:
                continue
            out.append(f'{f.relative_to(ROOT)}:{src.count(chr(10), 0, m.start()) + 1}')
    return out


def main() -> int:
    strict = '--strict' in sys.argv
    missing = []
    for web in [ROOT / 'humanitas_frontend' / 'src']:
        if web.is_dir():
            missing += [f'web    {x}' for x in web_missing(web)]
    for mob in [ROOT / 'humanitas-ERP_mobile' / 'lib', ROOT / 'humanitas_mobile' / 'lib']:
        if mob.is_dir():
            missing += [f'mobile {x}' for x in mobile_missing(mob)]
    for x in missing:
        print(x)
    print(f'icon-only buttons without a hover description: {len(missing)}')
    return 1 if strict and missing else 0


if __name__ == '__main__':
    sys.exit(main())
