#!/usr/bin/env node
/**
 * Type-checks every static SQL query of the tenant API against a real PostgreSQL (PREPARE, nothing
 * is run): finds "inconsistent types deduced for parameter $N" and "could not determine data type"
 * before production does (PostgreSQL 16 broke invoice posting and document numbering this way).
 *
 *   DATABASE_URL=postgres://user:pass@host:5432/tenant_db node scripts/check_sql_params.js
 *
 * Use a tenant database with every migration applied. Queries built with ${...} are skipped.
 */
const fs = require('fs');
const path = require('path');
const { Client } = require(path.join(__dirname, '..', 'humanitas_backend', 'tenant-backend', 'main_rest_apis', 'node_modules', 'pg'));

const root = path.join(__dirname, '..', 'humanitas_backend', 'tenant-backend', 'main_rest_apis', 'src');
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (p.endsWith('.ts') && !p.endsWith('.spec.ts')) files.push(p);
  }
})(root);

(async () => {
  if (!process.env.DATABASE_URL) { console.error('Set DATABASE_URL to a tenant database'); process.exit(2); }
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  let checked = 0;
  const bad = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/`([^`]*)`/g)) {
      const sql = m[1];
      if (!/^\s*(SELECT|INSERT|UPDATE|DELETE|WITH)\b/i.test(sql) || sql.includes('${') || !/\$\d/.test(sql)) continue;
      checked++;
      try {
        await c.query(`PREPARE sql_param_check AS ${sql}`);
        await c.query('DEALLOCATE sql_param_check');
      } catch (e) {
        if (/inconsistent types|could not determine data type/i.test(e.message)) {
          bad.push(`${path.relative(root, f)}:${src.slice(0, m.index).split('\n').length}: ${e.message}`);
        }
        await c.query('DEALLOCATE ALL').catch(() => {});
      }
    }
  }
  await c.end();
  console.log(`SQL queries type-checked: ${checked}`);
  if (bad.length) { console.log(bad.join('\n')); process.exit(1); }
  console.log('SQL PARAMETERS OK');
})().catch((e) => { console.error(e.message); process.exit(2); });
