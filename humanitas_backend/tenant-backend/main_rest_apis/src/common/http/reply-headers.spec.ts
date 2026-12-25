import * as fs from 'fs';
import * as path from 'path';

/**
 * The API runs on Fastify: a controller's @Res() reply has header(), not Express's setHeader().
 * Calling setHeader threw "res.setHeader is not a function", so CSV, PDF and bank-file downloads
 * answered 500. Every controller must set headers with reply.header() (or @Header()).
 */
function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : p.endsWith('.controller.ts') ? [p] : [];
  });
}

describe('Fastify replies', () => {
  it('no controller calls setHeader on the reply', () => {
    const bad = files(path.join(__dirname, '..', '..', 'modules'))
      .filter((f) => {
        const src = fs.readFileSync(f, 'utf8');
        // email-tracking checks for setHeader before calling it (raw response fallback).
        return /\bres\.setHeader\(/.test(src) && !/if \(res\.setHeader\)/.test(src);
      })
      .map((f) => path.relative(path.join(__dirname, '..', '..'), f));
    expect(bad).toEqual([]);
  });
});
