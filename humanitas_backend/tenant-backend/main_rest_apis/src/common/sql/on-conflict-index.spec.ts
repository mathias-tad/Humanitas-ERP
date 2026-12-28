import * as fs from 'fs';
import * as path from 'path';

/**
 * An `INSERT … ON CONFLICT ((expression))` needs a unique index on exactly that expression,
 * or Postgres refuses the statement ("there is no unique or exclusion constraint matching the
 * ON CONFLICT specification"). Mocked unit tests never see this: the Manufacturing settings
 * save failed in every database this way. This checks each such upsert in the code against
 * the tenant migrations.
 */
const SRC = path.join(__dirname, '..', '..');
const MIGRATIONS = path.join(SRC, 'migrations', 'tenant');

const squash = (s: string) => s.replace(/\s+/g, '').toLowerCase();

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'migrations' ? [] : sourceFiles(p);
    return e.name.endsWith('.ts') && !e.name.endsWith('.spec.ts') ? [p] : [];
  });
}

/** [table, expression] of every upsert on an expression. */
function expressionUpserts(): { file: string; table: string; expr: string }[] {
  const found: { file: string; table: string; expr: string }[] = [];
  for (const file of sourceFiles(SRC)) {
    const text = fs.readFileSync(file, 'utf8');
    const re = /INSERT\s+INTO\s+(\w+)[\s\S]*?ON\s+CONFLICT\s*\(\((.+?)\)\)\s*(?:DO|WHERE)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) found.push({ file: path.relative(SRC, file), table: m[1], expr: m[2] });
  }
  return found;
}

/** Full (not partial) unique indexes: table → squashed column/expression list. */
function uniqueIndexes(): { table: string; cols: string }[] {
  const out: { table: string; cols: string }[] = [];
  for (const f of fs.readdirSync(MIGRATIONS).filter((n) => n.endsWith('.sql'))) {
    const sql = fs.readFileSync(path.join(MIGRATIONS, f), 'utf8');
    const re = /CREATE\s+UNIQUE\s+INDEX[^;]*?\bON\s+(\w+)\s*(\((?:[^;])*?\))\s*(WHERE[^;]*)?;/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sql))) if (!m[3]) out.push({ table: m[1].toLowerCase(), cols: squash(m[2]) });
  }
  return out;
}

describe('ON CONFLICT on an expression has its unique index', () => {
  const upserts = expressionUpserts();
  const indexes = uniqueIndexes();

  it('finds the upserts it checks', () => {
    expect(upserts.map((u) => u.table)).toEqual(expect.arrayContaining(['inventory_settings']));
  });

  it.each(upserts.map((u) => [`${u.table} (${u.file})`, u] as const))('%s', (_label, u) => {
    const want = squash(u.expr);
    const ok = indexes.some((i) => i.table === u.table.toLowerCase() && (i.cols === `(${want})` || i.cols === `((${want}))`));
    expect({ table: u.table, expression: u.expr, hasUniqueIndex: ok }).toEqual({ table: u.table, expression: u.expr, hasUniqueIndex: true });
  });
});
