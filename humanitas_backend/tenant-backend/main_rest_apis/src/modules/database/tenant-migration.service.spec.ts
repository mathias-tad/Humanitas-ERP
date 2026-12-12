import { ConfigService } from '@nestjs/config';
import { TenantMigrationService } from './tenant-migration.service';
import * as fs from 'fs';

jest.mock('fs');

describe('TenantMigrationService', () => {
  let service: TenantMigrationService;
  let mockConfigService: any;
  let mockDataSource: any;

  beforeEach(() => {
    mockConfigService = {
      get: jest.fn(),
    };

    mockDataSource = {
      query: jest.fn(),
    };

    service = new TenantMigrationService(mockConfigService as ConfigService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should run only pending migrations and record each in schema_migrations', async () => {
    // Mock fs
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    (fs.readdirSync as jest.Mock).mockReturnValue([
      '20260201000001_core.sql',
      '20260201000002_payroll.sql',
      '20260201000003_pms.sql',
    ]);
    (fs.readFileSync as jest.Mock).mockReturnValue('CREATE TABLE test_tab ();');

    // 1st query: CREATE TABLE schema_migrations
    // 2nd query: SELECT filename FROM schema_migrations (return already applied 001)
    mockDataSource.query.mockImplementation((sql: string) => {
      if (sql.includes('SELECT filename FROM schema_migrations')) {
        return Promise.resolve([{ filename: '20260201000001_core.sql' }]);
      }
      return Promise.resolve([]);
    });

    const applied = await service.runMigrations(mockDataSource, 'test_tenant_db_1');

    // Should only have applied 002 and 003
    expect(applied).toEqual([
      '20260201000002_payroll.sql',
      '20260201000003_pms.sql',
    ]);
  });

  it('should calculate accurate migration audit status', async () => {
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    (fs.readdirSync as jest.Mock).mockReturnValue([
      '20260201000001_core.sql',
      '20260201000002_payroll.sql',
    ]);

    mockDataSource.query.mockImplementation((sql: string) => {
      if (sql.includes('SELECT filename FROM schema_migrations')) {
        return Promise.resolve([{ filename: '20260201000001_core.sql' }]);
      }
      return Promise.resolve([]);
    });

    const status = await service.getTenantMigrationStatus(
      mockDataSource,
      'test_tenant_db_status',
    );

    expect(status.totalFiles).toBe(2);
    expect(status.appliedCount).toBe(1);
    expect(status.pendingCount).toBe(1);
    expect(status.applied).toEqual(['20260201000001_core.sql']);
    expect(status.pending).toEqual(['20260201000002_payroll.sql']);
  });

  it('should treat seed migrations as non-fatal on conflict/error', async () => {
    (fs.existsSync as jest.Mock).mockReturnValue(true);
    (fs.readdirSync as jest.Mock).mockReturnValue(['20260201000007_seed_data.sql']);
    (fs.readFileSync as jest.Mock).mockReturnValue('INSERT INTO settings VALUES (1);');

    mockDataSource.query.mockImplementation((sql: string) => {
      if (sql.includes('SELECT filename FROM schema_migrations')) {
        return Promise.resolve([]);
      }
      if (sql.includes('INSERT INTO settings')) {
        throw new Error('duplicate key value violates unique constraint');
      }
      return Promise.resolve([]);
    });

    // Should NOT throw for seed migrations
    await expect(
      service.runMigrations(mockDataSource, 'test_tenant_db_seed'),
    ).resolves.not.toThrow();
  });
  describe('one safe run at a time', () => {
    const runnerFor = (onQuery: (sql: string, params?: unknown[]) => unknown) => {
      const runner = {
        connect: jest.fn(async () => undefined),
        release: jest.fn(async () => undefined),
        query: jest.fn(async (sql: string, params?: unknown[]) => onQuery(sql, params)),
      };
      return { runner, ds: { query: jest.fn(), createQueryRunner: jest.fn(() => runner) } as any };
    };

    it('runs every file on one connection under an advisory lock, and releases both', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['20260201000001_core.sql']);
      (fs.readFileSync as jest.Mock).mockReturnValue('CREATE TABLE t ();');
      const { runner, ds } = runnerFor((sql) => (sql.includes('SELECT filename') ? [] : []));

      await expect(service.runMigrations(ds, 'db_lock')).resolves.toEqual(['20260201000001_core.sql']);

      const sqls = runner.query.mock.calls.map((c: any[]) => String(c[0]));
      const lock = sqls.findIndex((q) => q.includes('pg_advisory_lock'));
      const read = sqls.findIndex((q) => q.includes('SELECT filename FROM schema_migrations'));
      expect(lock).toBeGreaterThan(-1);
      expect(read).toBeGreaterThan(lock); // the applied list is read after the lock
      expect(sqls.some((q) => q.includes('pg_advisory_unlock'))).toBe(true);
      expect(runner.release).toHaveBeenCalled();
      expect(ds.query).not.toHaveBeenCalled(); // BEGIN/COMMIT never go through the pool
    });

    it('lets callers that arrive during a run wait for it instead of applying the files twice', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['20260201000001_core.sql']);
      (fs.readFileSync as jest.Mock).mockReturnValue('CREATE TABLE t ();');
      const { runner, ds } = runnerFor(() => []);

      const [a, b] = await Promise.all([service.runMigrations(ds, 'db_once'), service.runMigrations(ds, 'db_once')]);

      expect(a).toEqual(['20260201000001_core.sql']);
      expect(b).toBe(a);
      expect(ds.createQueryRunner).toHaveBeenCalledTimes(1);
      const inserts = runner.query.mock.calls.filter((c: any[]) => String(c[0]).startsWith('INSERT INTO schema_migrations'));
      expect(inserts).toHaveLength(1);
    });

    it('never lets an AI knowledge file stop the tenant from opening, and leaves it pending for the next sweep', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['20260201000001_ai_knowledge_x.sql', '20260201000002_core.sql']);
      (fs.readFileSync as jest.Mock).mockImplementation((p: string) => (String(p).includes('ai_knowledge') ? 'BROKEN KB' : 'CREATE TABLE t ();'));
      const { runner, ds } = runnerFor((sql) => {
        if (sql === 'BROKEN KB') throw new Error('column "title" of relation "ai_knowledge_entries" does not exist');
        return [];
      });

      await expect(service.runMigrations(ds, 'db_kb')).resolves.toEqual(['20260201000002_core.sql']);

      const recorded = runner.query.mock.calls
        .filter((c: any[]) => String(c[0]).startsWith('INSERT INTO schema_migrations'))
        .map((c: any[]) => (c[1] as string[])[0]);
      expect(recorded).toEqual(['20260201000002_core.sql']);
      expect(runner.query.mock.calls.some((c: any[]) => c[0] === 'ROLLBACK')).toBe(true);
    });

    it('still stops on a failing schema migration, and releases the lock and the connection', async () => {
      (fs.existsSync as jest.Mock).mockReturnValue(true);
      (fs.readdirSync as jest.Mock).mockReturnValue(['20260201000001_core.sql']);
      (fs.readFileSync as jest.Mock).mockReturnValue('BROKEN DDL');
      const { runner, ds } = runnerFor((sql) => {
        if (sql === 'BROKEN DDL') throw new Error('syntax error');
        return [];
      });

      await expect(service.runMigrations(ds, 'db_hard')).rejects.toThrow('Migration failed for db_hard on file 20260201000001_core.sql');
      expect(runner.query.mock.calls.some((c: any[]) => String(c[0]).includes('pg_advisory_unlock'))).toBe(true);
      expect(runner.release).toHaveBeenCalled();
    });
  });
});
