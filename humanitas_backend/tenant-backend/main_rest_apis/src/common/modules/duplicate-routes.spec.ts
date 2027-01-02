import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

/**
 * Two handlers with the same method and path stop the whole API from starting (Fastify refuses the
 * second). Unit tests build controllers one by one and never see it, so this reads every controller.
 */
function controllers(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) controllers(p, out);
    else if (f.endsWith('.controller.ts') || f.endsWith('.controllers.ts')) out.push(p);
  }
  return out;
}

const norm = (...parts: string[]) => '/' + parts.join('/').split('/').filter(Boolean).map((s) => (s.startsWith(':') ? ':param' : s)).join('/');

describe('API routes', () => {
  it('no two handlers share a method and path', () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const file of controllers(join(__dirname, '..', '..', 'modules'))) {
      const src = readFileSync(file, 'utf8');
      // Each class with its own @Controller prefix.
      const classes = src.split(/(?=@Controller\()/).slice(1);
      for (const c of classes) {
        const prefix = /@Controller\(\s*(?:'([^']*)'|"([^"]*)")?/.exec(c);
        const base = prefix?.[1] ?? prefix?.[2] ?? '';
        const body = c.split(/\nexport class |\nclass /).slice(0, 2).join('\n');
        for (const m of body.matchAll(/@(Get|Post|Put|Patch|Delete)\(\s*(?:'([^']*)'|"([^"]*)")?\s*\)/g)) {
          const key = `${m[1].toUpperCase()} ${norm(base, m[2] ?? m[3] ?? '')}`;
          const where = file.split('modules')[1];
          if (seen.has(key) && seen.get(key) !== where) dupes.push(`${key}: ${seen.get(key)} and ${where}`);
          else if (seen.has(key)) dupes.push(`${key}: twice in ${where}`);
          else seen.set(key, where);
        }
      }
    }
    expect(dupes).toEqual([]);
  });
});
