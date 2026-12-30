import * as fs from 'fs';
import * as path from 'path';

describe('IFRS migrations', () => {
  const migDir = path.join(__dirname, '../../migrations/tenant');
  const sql800 = fs.readFileSync(path.join(migDir, '20270105000800_ifrs_reporting.sql'), 'utf-8');
  const sql801 = fs.readFileSync(path.join(migDir, '20270105000801_ifrs_reporting_scope.sql'), 'utf-8');

  it('creates the reporting_frameworks table', () => {
    expect(sql800).toMatch(/CREATE TABLE IF NOT EXISTS account_reporting_frameworks/);
  });

  it('creates the statement_lines table', () => {
    expect(sql800).toMatch(/CREATE TABLE IF NOT EXISTS account_statement_lines/);
  });

  it('creates the statement_mappings table', () => {
    expect(sql800).toMatch(/CREATE TABLE IF NOT EXISTS account_statement_mappings/);
  });

  it('creates the ifrs_notes table', () => {
    expect(sql800).toMatch(/CREATE TABLE IF NOT EXISTS account_ifrs_notes/);
  });

  it('contains no DROP TABLE, DELETE FROM or TRUNCATE', () => {
    expect(sql800).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/);
    expect(sql801).not.toMatch(/\bDROP TABLE\b|\bDELETE FROM\b|\bTRUNCATE\b/);
  });

  it('is idempotent (uses IF NOT EXISTS)', () => {
    expect(sql800).toMatch(/IF NOT EXISTS/);
    expect(sql801).toMatch(/IF NOT EXISTS/);
  });

  it('scope triggers cover all four tables', () => {
    for (const table of ['reporting_frameworks', 'statement_lines', 'statement_mappings', 'ifrs_notes']) {
      expect(sql801).toContain(`trg_set_company_branch_${table}`);
    }
  });

  it('every table has company_id and branch_id', () => {
    for (const table of ['account_reporting_frameworks', 'account_statement_lines', 'account_statement_mappings', 'account_ifrs_notes']) {
      const tableMatch = sql800.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table}[\\s\\S]*?\\);`));
      expect(tableMatch).not.toBeNull();
      if (tableMatch) {
        expect(tableMatch[0]).toContain('company_id');
        expect(tableMatch[0]).toContain('branch_id');
      }
    }
  });

  it('framework CHECK allows IFRS, LOCAL_GAAP and US_GAAP', () => {
    expect(sql800).toContain("'IFRS'");
    expect(sql800).toContain("'LOCAL_GAAP'");
    expect(sql800).toContain("'US_GAAP'");
  });

  it('statement CHECK allows the five statement types', () => {
    for (const st of ['balance_sheet', 'income_statement', 'cash_flow', 'equity_changes', 'notes']) {
      expect(sql800).toContain(`'${st}'`);
    }
  });
});

describe('IFRS controller coverage', () => {
  const src = fs.readFileSync(path.join(__dirname, 'ifrs.controller.ts'), 'utf-8');

  it('has the accounting module guard', () => {
    expect(src).toContain("@RequireModule('accounting')");
  });

  it('has all three auth guards', () => {
    expect(src).toContain('JwtAuthGuard');
    expect(src).toContain('ModuleSubscriptionGuard');
    expect(src).toContain('PermissionsGuard');
  });

  const endpoints = [
    ['GET', 'framework/:companyId'],
    ['PUT', 'framework/:companyId'],
    ['GET', 'statement-lines'],
    ['POST', 'statement-lines'],
    ['PATCH', 'statement-lines/:id'],
    ['DELETE', 'statement-lines/:id'],
    ['GET', 'mappings'],
    ['POST', 'mappings/:lineId'],
    ['GET', 'statements'],
    ['GET', 'notes'],
    ['POST', 'notes'],
    ['PATCH', 'notes/:id'],
    ['DELETE', 'notes/:id'],
  ];

  for (const [method, ep] of endpoints) {
    it(`has ${method} ${ep}`, () => {
      expect(src).toContain(`@${method.charAt(0)}${method.slice(1).toLowerCase()}('${ep}')`);
    });
  }

  it('every endpoint requires a permission', () => {
    const decorators = [...src.matchAll(/@RequirePermissions\(P\.(\w+)\)/g)].map((m) => m[1]);
    expect(decorators.length).toBeGreaterThanOrEqual(13);
    for (const p of decorators) {
      expect(['view_reports', 'manage_ifrs']).toContain(p);
    }
  });
});

describe('IFRS service', () => {
  const src = fs.readFileSync(path.join(__dirname, 'ifrs.service.ts'), 'utf-8');

  it('uses entry_date, not date, for journal_entries', () => {
    expect(src).not.toMatch(/je\.date\b/);
    expect(src).toMatch(/je\.entry_date/);
  });

  it('applies company filter via companyFilter()', () => {
    expect(src).toContain('companyFilter(scope');
  });

  it('applies sign multiplier to statement line amounts', () => {
    expect(src).toContain('l.sign');
  });

  it('builds a hierarchical tree for generateStatement', () => {
    expect(src).toContain('parent_id');
    expect(src).toContain('children');
    expect(src).toContain('roots');
  });

  it('rounds amounts to 2 decimal places', () => {
    expect(src).toContain('Math.round(node.amount * 100) / 100');
  });

  it('checks isVisible before update or delete', () => {
    expect((src.match(/isVisible/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });

  it('prevents deleting a line with children', () => {
    expect(src).toContain('Remove child lines first');
  });
});

describe('IFRS DTOs', () => {
  const src = fs.readFileSync(path.join(__dirname, 'accounting.dto.ts'), 'utf-8');

  for (const cls of ['SetFrameworkDto', 'CreateStatementLineDto', 'UpdateStatementLineDto', 'StatementLinesQueryDto',
    'SetMappingsDto', 'MappingsQueryDto', 'GenerateStatementQueryDto', 'CreateNoteDto', 'UpdateNoteDto', 'NotesQueryDto']) {
    it(`exports ${cls}`, () => {
      expect(src).toContain(`export class ${cls}`);
    });
  }

  it('framework choices include IFRS, LOCAL_GAAP, US_GAAP', () => {
    expect(src).toContain("'IFRS'");
    expect(src).toContain("'LOCAL_GAAP'");
    expect(src).toContain("'US_GAAP'");
  });

  it('statement types include all five', () => {
    for (const st of ['balance_sheet', 'income_statement', 'cash_flow', 'equity_changes', 'notes']) {
      expect(src).toContain(`'${st}'`);
    }
  });
});
