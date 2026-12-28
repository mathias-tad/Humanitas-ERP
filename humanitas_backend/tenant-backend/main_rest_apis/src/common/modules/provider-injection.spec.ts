import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';

/**
 * Every class a module lists as a provider must be constructible by Nest's injector: a constructor
 * argument typed as a plain value (process.env, a string, a record...) needs @Inject/@Optional or a
 * factory provider. Otherwise the API does not start (VoipSecrets, 2026-12-28).
 */
const PLAIN = new Set<unknown>([Object, String, Number, Boolean, Array, Function, undefined]);

function moduleFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...moduleFiles(p));
    else if (e.name.endsWith('.module.ts')) out.push(p);
  }
  return out;
}

describe('Provider injection', () => {
  it('no provider class needs a plain-value constructor argument Nest cannot inject', () => {
    const problems: string[] = [];
    const root = path.join(__dirname, '..', '..', 'modules');
    for (const file of moduleFiles(root)) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const exported = require(file) as Record<string, unknown>;
      for (const mod of Object.values(exported)) {
        if (typeof mod !== 'function') continue;
        const providers: unknown[] = Reflect.getMetadata('providers', mod) ?? [];
        for (const p of providers) {
          if (typeof p !== 'function') continue; // factory / value / class-with-provide objects are fine
          const types: unknown[] = Reflect.getMetadata('design:paramtypes', p) ?? [];
          const injected: Array<{ index: number }> = Reflect.getMetadata('self:paramtypes', p) ?? [];
          const optional: number[] = Reflect.getMetadata('optional:paramtypes', p) ?? [];
          types.forEach((t, i) => {
            if (!PLAIN.has(t)) return;
            if (injected.some((x) => x.index === i) || optional.includes(i)) return;
            problems.push(`${path.relative(root, file)}: ${(p as { name: string }).name} argument ${i}`);
          });
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
