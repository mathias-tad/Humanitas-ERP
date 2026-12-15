import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

// Postgres refuses a query whose parameter list has a value no $n uses ("could not determine data
// type of parameter"): GPS device authorization failed this way. Every fleet query must use each value.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') && !p.endsWith('.spec.ts') ? [p] : [];
  });
}

describe('fleet SQL parameters', () => {
  it('uses every parameter it passes', () => {
    const root = join(__dirname, '..');
    const offenders: string[] = [];
    for (const f of ['fleet', 'fleet-hr', 'fleet-invoicing'].flatMap((d) => files(join(root, d)))) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\.query\(\s*`([^`]*)`\s*,\s*\[([^\]]*)\]/g)) {
        const [, sql, args] = m;
        if (sql.includes('${') || args.includes('...')) continue;
        const count = args.split(/,(?![^([{]*[)\]}])/).filter((a) => a.trim()).length;
        const used = new Set([...sql.matchAll(/\$(\d+)/g)].map((x) => Number(x[1])));
        for (let i = 1; i <= count; i++) if (!used.has(i)) offenders.push(`${f}: $${i} passed but not used`);
        for (const u of used) if (u > count) offenders.push(`${f}: $${u} used but not passed`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
