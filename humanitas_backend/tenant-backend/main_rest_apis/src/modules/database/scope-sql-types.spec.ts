import * as fs from 'fs';
import * as path from 'path';

/**
 * Rule 24.29: scope SQL works whatever type a table keeps company_id / branch_id in. A few older
 * tables have them as VARCHAR, and `COALESCE(x.company_id, u.company_id)` or
 * `branches.id = NEW.branch_id` then fails ("COALESCE types character varying and uuid cannot be
 * matched"); a failing tenant migration blocks sign-in (the 28 November 2026 login 500).
 * From 20261127000003 on, scope migrations compare as text and cast to the column's own type.
 */
const MIGRATIONS = path.join(__dirname, '..', '..', 'migrations', 'tenant');
const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql') && f >= '20261127000003').sort();

const MIXED_COALESCE = /COALESCE\(\s*\w+\.(company_id|branch_id)\s*,\s*\w+\.(company_id|branch_id)\s*\)/;
const UNCAST_NEW = /=\s*NEW\.(company_id|branch_id)(?!::text)\b/;

describe('Scope SQL does not mix uuid and VARCHAR (rule 24.29)', () => {
  it('has migrations to check', () => expect(files.length).toBeGreaterThan(0));

  it.each(files)('%s casts scope values instead of mixing types', (f) => {
    const sql = fs.readFileSync(path.join(MIGRATIONS, f), 'utf8');
    expect(sql).not.toMatch(MIXED_COALESCE);
    expect(sql).not.toMatch(UNCAST_NEW);
  });
});
