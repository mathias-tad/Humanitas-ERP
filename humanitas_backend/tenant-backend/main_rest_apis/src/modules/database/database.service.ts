import {
  Injectable,
  OnModuleDestroy,
  OnApplicationBootstrap,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, DataSourceOptions } from 'typeorm';
import { TenantMigrationService, TenantMigrationStatus } from './tenant-migration.service';
import { installReturningRows } from '../../common/database/returning-rows';
import { MODULE_FAMILIES } from '../../common/modules/module-manifest';

// TypeORM entities (used by the tenant connection pool for type-safe queries in
// modules that opt in to repository injection via getTenantConnection())
import { TenantUser } from '../auth/entities/tenant-user.entity';
import { EmployeeCategory } from '../users/entities/employee-category.entity';
import { AuditLog } from '../audit/entities/audit-log.entity';
import { Project } from '../pms/entities/project.entity';
import { Sprint } from '../pms/entities/sprint.entity';
import { Task } from '../pms/entities/task.entity';
import { PMSSettings } from '../pms/entities/pms-settings.entity';
import { ProjectMember } from '../pms/entities/project-member.entity';
import { Team } from '../pms/entities/team.entity';
import { TeamMember } from '../pms/entities/team-member.entity';
import { ProjectTeam } from '../pms/entities/project-team.entity';
import { TaskComment } from '../pms/entities/task-comment.entity';
import { TaskAttachment } from '../pms/entities/task-attachment.entity';
import { TaskTimeLog } from '../pms/entities/task-time-log.entity';
import { TaskDependency } from '../pms/entities/task-dependency.entity';
import { TaskActivityLog } from '../pms/entities/task-activity-log.entity';
import { Shift } from '../scheduling/entities/shift.entity';
import { Schedule } from '../scheduling/entities/schedule.entity';
import { ShiftPattern } from '../scheduling/entities/shift-pattern.entity';
import { UserShiftPattern } from '../scheduling/entities/user-shift-pattern.entity';
import { ManualKPIMetric } from '../pms/entities/manual-kpi-metric.entity';
import { ManualKPIScore } from '../pms/entities/manual-kpi-score.entity';
import { Conversation } from '../messaging/entities/conversation.entity';
import { ConversationParticipant } from '../messaging/entities/conversation-participant.entity';
import { Message } from '../messaging/entities/message.entity';
import { MessageAttachment } from '../messaging/entities/message-attachment.entity';
import { MessageReaction } from '../messaging/entities/message-reaction.entity';
import { MessageReadReceipt } from '../messaging/entities/message-read-receipt.entity';
import { BlockedUser } from '../messaging/entities/blocked-user.entity';
import { MessageSettings } from '../messaging/entities/message-settings.entity';
// Phase 2.3 — New entities
import { PayrollRun } from '../payroll/entities/payroll-run.entity';
import { PayrollItem } from '../payroll/entities/payroll-item.entity';
import { Loan } from '../payroll/entities/loan.entity';
import { IncomeType } from '../payroll/entities/income-type.entity';
import { UserIncome } from '../payroll/entities/user-income.entity';
import { ActingAssignment } from '../payroll/entities/acting-assignment.entity';
import { Role } from '../roles/entities/role.entity';
import { Department } from '../users/entities/department.entity';
import { AttendanceRecord } from '../attendance/entities/attendance-record.entity';
import { LeaveRequest } from '../leave/entities/leave-request.entity';
import { OvertimeEntry } from '../overtime/entities/overtime-entry.entity';

/** All tenant entities registered with every tenant DataSource */
const TENANT_ENTITIES = [
  TenantUser, EmployeeCategory, AuditLog,
  Project, Sprint, Task, PMSSettings, ProjectMember,
  Team, TeamMember, ProjectTeam, TaskComment, TaskAttachment,
  TaskTimeLog, TaskDependency, TaskActivityLog,
  Shift, Schedule, ShiftPattern, UserShiftPattern,
  ManualKPIMetric, ManualKPIScore,
  Conversation, ConversationParticipant, Message, MessageAttachment,
  MessageReaction, MessageReadReceipt, BlockedUser, MessageSettings,
  // Phase 2.3 additions
  PayrollRun, PayrollItem, Loan, IncomeType, UserIncome, ActingAssignment,
  Role, Department, AttendanceRecord, LeaveRequest, OvertimeEntry,
];

// Raw UPDATE/DELETE ... RETURNING answer with their rows in every module (see returning-rows.ts).
installReturningRows();

@Injectable()
export class DatabaseService implements OnModuleDestroy, OnApplicationBootstrap {
  private readonly logger = new Logger(DatabaseService.name);

  /** Live tenant DataSource pool — keyed by database name */
  private readonly connections = new Map<string, DataSource>();

  /** Last access timestamp (ms) per tenant database for LRU/idle eviction */
  private readonly connectionLastAccessed = new Map<string, number>();

  /** In-flight initialization promises to coalesce concurrent cold-start requests */
  private readonly initializingConnections = new Map<string, Promise<DataSource>>();

  /** Cache of tenantId → database_name to avoid master DB lookups */
  private readonly tenantDbNames = new Map<string, string>();

  /** Periodic idle connection reaper timer */
  private reaperInterval?: NodeJS.Timeout;

  constructor(
    private readonly configService: ConfigService,
    private readonly migrationService: TenantMigrationService,
    @InjectDataSource() private readonly masterDataSource: DataSource,
  ) {}

  /**
   * Automatically sweeps all registered tenants upon application startup
   * to ensure all pending migrations and seeds are eagerly applied.
   */
  async onApplicationBootstrap() {
    const autoMigrate = this.configService.get<string>('AUTO_MIGRATE_TENANTS_ON_BOOT', 'true') !== 'false';
    if (!autoMigrate) {
      this.logger.log('AUTO_MIGRATE_TENANTS_ON_BOOT disabled — skipping startup migration sweep');
      return;
    }

    this.logger.log('Executing automated on-boot tenant migration sweep...');
    setTimeout(() => {
      this.runManualMigration()
        .then((result) => {
          this.logger.log(
            `Boot migration sweep finished: ${result.migrated.length} tenant(s) verified, ${result.errors.length} error(s).`,
          );
        })
        .catch((err) => {
          this.logger.error(`Boot migration sweep encountered error: ${err.message}`);
        });
    }, 2000); // 2-second deferral so HTTP server port binds first
  }

  // ─────────────────────────────────────────────────────────
  // PUBLIC API
  // ─────────────────────────────────────────────────────────

  /**
   * Returns an initialised DataSource for the given tenant database name.
   * Migrations are run automatically on first connection (lazy).
   */
  async getTenantConnection(databaseName: string): Promise<DataSource> {
    // Return cached connection if still alive and update LRU timestamp
    const cached = this.connections.get(databaseName);
    if (cached?.isInitialized) {
      this.connectionLastAccessed.set(databaseName, Date.now());
      return cached;
    }

    // Coalesce concurrent cold-start requests for the same tenant DB
    const inFlight = this.initializingConnections.get(databaseName);
    if (inFlight) {
      return inFlight;
    }

    const initPromise = (async () => {
      try {
        await this.evictIfPoolFull();
        this.ensureIdleReaperStarted();

        this.logger.log(`Opening connection to tenant DB: ${databaseName}`);

        const dataSource = new DataSource(this.buildConnectionOptions(databaseName));
        await dataSource.initialize();

        // Run any pending migrations before returning the connection. If they fail, close this
        // pool: the next request opens a new one, and a failing tenant must not leak a pool of
        // connections on every request (a terminal polling every 15 seconds would exhaust Postgres).
        try {
          await this.migrationService.runMigrations(dataSource, databaseName);
        } catch (err) {
          await dataSource.destroy().catch(() => undefined);
          throw err;
        }
        await this.setupEmployeesOnce(dataSource, databaseName);

        // Remove from pool if the underlying pool emits an error (e.g. DB restart)
        const driver = dataSource.driver as any;
        if (driver?.master) {
          driver.master.on('error', (err: Error) => {
            this.logger.error(`Connection pool error for ${databaseName}: ${err.message}`);
            this.connections.delete(databaseName);
            this.connectionLastAccessed.delete(databaseName);
          });
        }

        this.connections.set(databaseName, dataSource);
        this.connectionLastAccessed.set(databaseName, Date.now());
        this.logger.log(`Connected to tenant DB: ${databaseName}`);
        return dataSource;
      } finally {
        this.initializingConnections.delete(databaseName);
      }
    })();

    this.initializingConnections.set(databaseName, initPromise);
    return initPromise;
  }

  /**
   * Whether a tenant (by its database) has a module, by the same rules as ModuleSubscriptionGuard:
   * the master tenant's enabled_features when set ('*' = everything; a base module is on when a
   * module built on it is), else the tenant's tenant_modules. No configuration means no add-on
   * module (only the default core ones, see tenantHasHrms).
   */
  async tenantHasModule(databaseName: string, key: string, connection?: { query(sql: string, params?: unknown[]): Promise<any> }): Promise<boolean> {
    const k = key.toLowerCase();
    const family = [k, ...(MODULE_FAMILIES[k] ?? [])];
    const rows = await this.masterDataSource.query(`SELECT enabled_features FROM tenants WHERE database_name = $1 LIMIT 1`, [databaseName]);
    const raw = rows?.[0]?.enabled_features;
    const feats: string[] = (Array.isArray(raw) ? raw : String(raw ?? '').split(','))
      .map((f: unknown) => String(f).toLowerCase().trim())
      .filter(Boolean);
    if (feats.length > 0) return feats.includes('*') || family.some((f) => feats.includes(f));
    const conn = connection ?? (await this.getTenantConnection(databaseName));
    const mods: Array<{ module_key: string; is_active: boolean }> = await conn.query(`SELECT module_key, is_active FROM tenant_modules`).catch(() => []);
    return (mods ?? []).some((m) => m.is_active && family.includes(String(m.module_key).toLowerCase()));
  }

  /**
   * Adds a module to a tenant's subscription (master enabled_features when the tenant uses it; the
   * tenant's tenant_modules otherwise). Used once, to keep e-invoicing on for tenants that set it up
   * before it became its own module. Idempotent.
   */
  async grantTenantModule(databaseName: string, key: string, connection: { query(sql: string, params?: unknown[]): Promise<any> }): Promise<'master' | 'tenant' | 'already' | 'skipped'> {
    if (await this.tenantHasModule(databaseName, key, connection)) return 'already';
    const rows = await this.masterDataSource.query(`SELECT id, enabled_features FROM tenants WHERE database_name = $1 LIMIT 1`, [databaseName]);
    const raw = rows?.[0]?.enabled_features;
    const feats: string[] = (Array.isArray(raw) ? raw : String(raw ?? '').split(',')).map((f: unknown) => String(f).trim()).filter(Boolean);
    if (rows?.[0] && feats.length > 0) {
      await this.masterDataSource.query(`UPDATE tenants SET enabled_features = $1 WHERE id = $2`, [[...feats, key].join(','), rows[0].id]);
      return 'master';
    }
    // An empty tenant_modules means "the default core modules": one row would switch every other
    // module off, so nothing is added there (such a tenant has no Invoicing to begin with).
    const [{ n }] = await connection.query(`SELECT count(*)::int AS n FROM tenant_modules`).catch(() => [{ n: 0 }]);
    if (!n) return 'skipped';
    await connection.query(
      `INSERT INTO tenant_modules (module_key, is_active) SELECT $1::varchar, true WHERE NOT EXISTS (SELECT 1 FROM tenant_modules WHERE module_key = $1::varchar)`, [key],
    );
    await connection.query(`UPDATE tenant_modules SET is_active = true WHERE module_key = $1`, [key]);
    return 'tenant';
  }

  /**
   * Whether the company has HRMS (employees, attendance, leave, payroll, biometric terminals).
   * Same rules as ModuleSubscriptionGuard: the master tenant's enabled_features when set, else the
   * tenant's tenant_modules, else the default core modules (which include HRMS).
   */
  async tenantHasHrms(databaseName: string, connection?: DataSource): Promise<boolean> {
    const HR_KEYS = ['hrms', 'hr', 'attendance', 'leave', 'payroll'];
    const rows = await this.masterDataSource.query(
      `SELECT enabled_features FROM tenants WHERE database_name = $1 LIMIT 1`,
      [databaseName],
    );
    const raw = rows?.[0]?.enabled_features;
    const feats: string[] = (Array.isArray(raw) ? raw : String(raw ?? '').split(','))
      .map((f: unknown) => String(f).toLowerCase().trim())
      .filter(Boolean);
    if (feats.length > 0) {
      return feats.includes('*') || feats.some((f) => HR_KEYS.includes(f));
    }
    const conn = connection ?? (await this.getTenantConnection(databaseName));
    const modules: Array<{ module_key: string; is_active: boolean }> = await conn
      .query(`SELECT module_key, is_active FROM tenant_modules`)
      .catch(() => []);
    if (!modules || modules.length === 0) return true;
    return modules.some((m) => m.is_active && HR_KEYS.includes(String(m.module_key).toLowerCase()));
  }

  /**
   * Once per tenant database (migration 20261213000100_employees_and_biometric_id): in a company
   * with HRMS every existing user becomes an employee (and gets a Biometric ID, oldest first);
   * without HRMS nobody does. Never stops the tenant from opening.
   */
  private async setupEmployeesOnce(dataSource: DataSource, databaseName: string): Promise<void> {
    try {
      const [state] = await dataSource.query(`SELECT done FROM employee_setup_state WHERE id = 1`);
      if (!state || state.done) return;
      const hasHrms = await this.tenantHasHrms(databaseName, dataSource);
      const [ran] = await dataSource.query(`SELECT setup_employees_once($1) AS ran`, [hasHrms]);
      if (ran?.ran) {
        this.logger.log(`[${databaseName}] Employees set up (${hasHrms ? 'HRMS: existing users are employees' : 'no HRMS: no employees'})`);
      }
    } catch (err) {
      this.logger.warn(`[${databaseName}] Employee set-up skipped: ${(err as Error).message}`);
    }
  }

  /** Evicts least-recently-used tenant connections when pool reaches MAX_TENANT_CONNECTIONS */
  private async evictIfPoolFull(): Promise<void> {
    const maxConnections = Number(this.configService.get<number>('MAX_TENANT_CONNECTIONS', 50)) || 50;
    while (this.connections.size >= maxConnections) {
      let oldestDb: string | null = null;
      let oldestTime = Infinity;
      for (const [dbName, lastTime] of this.connectionLastAccessed.entries()) {
        if (lastTime < oldestTime) {
          oldestTime = lastTime;
          oldestDb = dbName;
        }
      }
      if (!oldestDb) {
        oldestDb = this.connections.keys().next().value || null;
      }
      if (!oldestDb) break;
      this.logger.log(`Evicting LRU tenant DB connection from pool: ${oldestDb}`);
      await this.closeConnection(oldestDb);
    }
  }

  /** Lazily starts an unref'd background timer to reap idle tenant connections */
  private ensureIdleReaperStarted(): void {
    if (this.reaperInterval) return;
    const idleTimeoutMs = Number(this.configService.get<number>('TENANT_IDLE_TIMEOUT_MS', 15 * 60 * 1000)) || 15 * 60 * 1000;
    this.reaperInterval = setInterval(() => {
      const now = Date.now();
      for (const [dbName, lastTime] of this.connectionLastAccessed.entries()) {
        if (now - lastTime > idleTimeoutMs) {
          this.logger.log(`Reaping idle tenant DB connection: ${dbName}`);
          this.closeConnection(dbName).catch((err) =>
            this.logger.warn(`Failed to reap idle connection ${dbName}: ${err.message}`),
          );
        }
      }
    }, Math.min(idleTimeoutMs, 5 * 60 * 1000));
    if (typeof this.reaperInterval.unref === 'function') {
      this.reaperInterval.unref();
    }
  }

  /**
   * Looks up the tenant's database_name from the master DB, then delegates
   * to getTenantConnection(). Result is cached to avoid repeated master queries.
   */
  async getTenantConnectionById(tenantId: string): Promise<DataSource> {
    const cached = this.tenantDbNames.get(tenantId);
    if (cached) return this.getTenantConnection(cached);

    const rows = await this.masterDataSource.query(
      `SELECT database_name FROM tenants WHERE id = $1`,
      [tenantId],
    );
    if (!rows.length) throw new NotFoundException(`Tenant not found: ${tenantId}`);

    const dbName: string = rows[0].database_name;
    this.tenantDbNames.set(tenantId, dbName);
    return this.getTenantConnection(dbName);
  }

  /**
   * Creates a brand-new PostgreSQL database for a tenant, then runs all
   * migrations so the schema is fully initialised before the first request.
   */
  async createTenantDatabase(databaseName: string): Promise<void> {
    this.logger.log(`Checking/creating tenant database: ${databaseName}`);

    // Evict any stale cached connection so fresh migrations are guaranteed
    await this.resetConnection(databaseName);

    // 1. If database already exists and is accessible directly, skip CREATE DATABASE
    try {
      const testDs = new DataSource(this.buildConnectionOptions(databaseName));
      await testDs.initialize();
      await testDs.destroy();
      this.logger.log(`Tenant database "${databaseName}" already exists and is connectable.`);
      await this.getTenantConnection(databaseName);
      this.logger.log(`Tenant database ready: ${databaseName}`);
      return;
    } catch (testErr) {
      this.logger.log(
        `Tenant database "${databaseName}" not directly accessible (${testErr.message}). Attempting database creation...`,
      );
    }

    // 2. If not connectable, attempt creation via postgres administrative connection
    const { host, port, username, password } = this.parseConnectionCredentials();
    const adminDs = new DataSource({
      type: 'postgres',
      host, port, username, password,
      database: 'postgres',
      ssl: this.buildSslConfig(),
    });

    try {
      await adminDs.initialize();

      const exists = await adminDs.query(
        `SELECT 1 FROM pg_database WHERE datname = $1`,
        [databaseName],
      );

      if (exists.length === 0) {
        await adminDs.query(`CREATE DATABASE "${databaseName}"`);
        this.logger.log(`Database created: ${databaseName}`);
      } else {
        this.logger.log(`Database already exists: ${databaseName}`);
      }
    } catch (adminErr) {
      this.logger.warn(
        `Administrative database creation query failed (${adminErr.message}). Proceeding with connection attempt...`,
      );
    } finally {
      if (adminDs.isInitialized) await adminDs.destroy();
    }

    // 3. Open a connection to the DB and run migrations immediately
    // (ensures schema is ready before the first tenant request arrives)
    await this.resetConnection(databaseName);
    await this.getTenantConnection(databaseName);
    this.logger.log(`Tenant database ready: ${databaseName}`);
  }

  /** Destroy and remove a specific connection from the pool */
  async resetConnection(databaseName: string): Promise<void> {
    const ds = this.connections.get(databaseName);
    if (ds?.isInitialized) await ds.destroy();
    this.connections.delete(databaseName);
    this.connectionLastAccessed.delete(databaseName);
    this.logger.log(`Reset connection for: ${databaseName}`);
  }

  /** Returns all tenants from the master database */
  async getAllTenants(): Promise<Array<{ id: string; slug: string; database_name: string }>> {
    return this.masterDataSource.query(`SELECT id, slug, database_name FROM tenants`);
  }

  /**
   * Admin endpoint helper — runs any pending migrations across ALL tenant DBs (or a specific tenant if slug provided).
   */
  async runManualMigration(targetTenantSlug?: string): Promise<{
    migrated: Array<{ slug: string; applied: string[] }>;
    errors: Array<{ tenant: string; error: string }>;
  }> {
    if (targetTenantSlug) {
      this.logger.log(`Starting targeted manual migration for tenant: ${targetTenantSlug}`);
      const rows = await this.masterDataSource.query(
        `SELECT id, slug, database_name FROM tenants WHERE slug = $1`,
        [targetTenantSlug],
      );
      if (!rows.length) {
        throw new NotFoundException(`Tenant not found: ${targetTenantSlug}`);
      }
      return this.migrationService.migrateAllTenants(
        rows,
        (dbName) => this.getTenantConnection(dbName),
      );
    }

    this.logger.log('Starting manual migration sweep across all tenants');
    const tenants = await this.getAllTenants();
    return this.migrationService.migrateAllTenants(
      tenants,
      (dbName) => this.getTenantConnection(dbName),
    );
  }

  /**
   * Retrieves migration status (total, applied, pending) for all tenants or a specific tenant.
   */
  async getMigrationStatus(targetTenantSlug?: string): Promise<TenantMigrationStatus[]> {
    const tenants = targetTenantSlug
      ? await this.masterDataSource.query(
          `SELECT id, slug, database_name FROM tenants WHERE slug = $1`,
          [targetTenantSlug],
        )
      : await this.getAllTenants();

    const statuses: TenantMigrationStatus[] = [];
    for (const tenant of tenants) {
      try {
        const ds = await this.getTenantConnection(tenant.database_name);
        const status = await this.migrationService.getTenantMigrationStatus(ds, tenant.database_name);
        statuses.push(status);
      } catch (err) {
        this.logger.error(`Failed to get migration status for ${tenant.slug}: ${err.message}`);
        statuses.push({
          database: tenant.database_name,
          totalFiles: 0,
          appliedCount: 0,
          pendingCount: 0,
          applied: [],
          pending: [`ERROR: ${err.message}`],
        });
      }
    }
    return statuses;
  }

  async closeConnection(databaseName: string): Promise<void> {
    const ds = this.connections.get(databaseName);
    if (ds?.isInitialized) await ds.destroy();
    this.connections.delete(databaseName);
    this.connectionLastAccessed.delete(databaseName);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.reaperInterval) {
      clearInterval(this.reaperInterval);
      this.reaperInterval = undefined;
    }
    for (const [name, ds] of this.connections) {
      if (ds.isInitialized) {
        await ds.destroy();
        this.logger.log(`Closed connection for: ${name}`);
      }
    }
    this.connections.clear();
    this.connectionLastAccessed.clear();
    this.initializingConnections.clear();
  }

  // ─────────────────────────────────────────────────────────
  // PRIVATE HELPERS
  // ─────────────────────────────────────────────────────────

  private buildConnectionOptions(databaseName: string): DataSourceOptions {
    const { host, port, username, password } = this.parseConnectionCredentials();
    return {
      type: 'postgres',
      host, port, username, password,
      database: databaseName,
      entities: TENANT_ENTITIES,
      synchronize: false,   // Migrations handle all schema changes
      ssl: this.buildSslConfig(),
      extra: {
        max: 20,
        connectionTimeoutMillis: 10_000,
        idleTimeoutMillis: 30_000,
        keepAlive: true,
      },
    };
  }

  private parseConnectionCredentials() {
    const dbUrl = this.configService.get<string>('DATABASE_URL');
    if (dbUrl) {
      try {
        const parsed = new URL(dbUrl);
        let host = parsed.hostname;
        if (host === 'localhost' || host === '127.0.0.1') {
          host = 'host.docker.internal';
        }
        return {
          host,
          port: parseInt(parsed.port || '5432', 10),
          username: decodeURIComponent(parsed.username),
          password: decodeURIComponent(parsed.password),
        };
      } catch {
        this.logger.warn('Invalid DATABASE_URL — falling back to individual env vars');
      }
    }
    let host = this.configService.get<string>('DATABASE_HOST', 'host.docker.internal');
    if (host === 'localhost' || host === '127.0.0.1') {
      host = 'host.docker.internal';
    }
    return {
      host,
      port: this.configService.get<number>('DATABASE_PORT', 5432),
      username: this.configService.get<string>('DATABASE_USERNAME'),
      password: this.configService.get<string>('DATABASE_PASSWORD'),
    };
  }

  private buildSslConfig(): false | { rejectUnauthorized: boolean; ca?: string } {
    const dbUrl = this.configService.get<string>('DATABASE_URL', '');
    const isLocalhost = dbUrl.includes('localhost') || dbUrl.includes('127.0.0.1');
    const sslEnabled = this.configService.get<string>('DATABASE_SSL') === 'true';

    if (isLocalhost || !sslEnabled) return false;

    const ca = this.configService.get<string>('DATABASE_SSL_CA');
    const explicitReject = this.configService.get<string>('DATABASE_SSL_REJECT_UNAUTHORIZED');
    // Default to true for secure TLS against MITM attacks, unless explicitly set to 'false'
    const rejectUnauthorized = explicitReject === 'false' ? false : true;

    return {
      rejectUnauthorized,
      ...(ca ? { ca } : {}),
    };
  }
}
