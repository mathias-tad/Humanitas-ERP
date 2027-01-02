import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { errorMessage } from '../../common/errors';
import { withDependencies } from '../../common/modules/module-manifest';
import type { HookConnection } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { Tenant } from '../auth/entities/tenant.entity';
import { DatabaseService } from '../database/database.service';
import { LedgerService, type AccountingSettingsRow } from '../accounting/ledger.service';
import { fleetCostLines, type FleetDefaults, type FleetMapping } from './fleet-account.rules';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

interface Source {
  model: 'fleet_cost' | 'fleet_fuel' | 'fleet_service';
  label: string;
  sql: string;
  costType: string;
}

const SOURCES: Source[] = [
  {
    model: 'fleet_cost',
    label: 'Fleet costs',
    costType: 'cost',
    sql: `SELECT c.id, 'Fleet: ' || c.description AS name, c.date::text AS date,
                 CASE WHEN c.amount > 0 THEN 'v1|' || c.amount::text END AS version,
                 c.company_id, c.branch_id, c.cost_type, c.amount, c.description,
                 concat_ws(' ', v.plate, v.make, v.model) AS vehicle_name,
                 v.analytic_account_id
            FROM fleet_costs c LEFT JOIN fleet_vehicles v ON v.id = c.vehicle_id`,
  },
  {
    model: 'fleet_fuel',
    label: 'Fleet fuel logs',
    costType: 'fuel',
    sql: `SELECT f.id, 'Fuel: ' || COALESCE(f.station, 'refuel') AS name,
                 f.logged_at::date::text AS date,
                 CASE WHEN f.total_cost > 0 THEN 'v1|' || f.total_cost::text END AS version,
                 f.company_id, f.branch_id, f.total_cost AS amount,
                 concat_ws(' ', v.plate, v.make, v.model) AS vehicle_name,
                 v.analytic_account_id
            FROM fleet_fuel_logs f LEFT JOIN fleet_vehicles v ON v.id = f.vehicle_id`,
  },
  {
    model: 'fleet_service',
    label: 'Fleet service logs',
    costType: 'maintenance',
    sql: `SELECT s.id, 'Service: ' || COALESCE(s.workshop, 'maintenance') AS name,
                 s.service_date::text AS date,
                 CASE WHEN s.cost > 0 THEN 'v1|' || s.cost::text END AS version,
                 s.company_id, s.branch_id, s.cost AS amount,
                 concat_ws(' ', v.plate, v.make, v.model) AS vehicle_name,
                 v.analytic_account_id
            FROM fleet_service_logs s LEFT JOIN fleet_vehicles v ON v.id = s.vehicle_id`,
  },
];

export const FLEET_ACCOUNT_SOURCES = SOURCES.map((s) => ({ model: s.model, label: s.label }));

export interface FleetSyncResult {
  posted: number;
  reversed: number;
  pending: Record<string, { to_post: number; to_reverse: number }>;
  problems: { model: string; id: string; name: string | null; problem: string }[];
}

/**
 * Fleet <-> Accounting bridge (fleet_account; featureslist §6): fleet costs, fuel logs and
 * service logs each get one live journal entry in the FLT journal. Runs every minute (ENABLE_CRON)
 * when the tenant has both modules and auto-post is on, and on demand.
 * Reads Fleet's tables; Fleet knows nothing about Accounting.
 */
@Injectable()
export class FleetAccountService {
  private readonly logger = new Logger(FleetAccountService.name);
  private running = false;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly ledger: LedgerService,
    @Optional() @InjectRepository(Tenant) private readonly tenants?: Repository<Tenant>,
  ) {}

  async bridgeActive(tenantId: string): Promise<boolean> {
    if (!this.tenants) return true;
    const t = await this.tenants.findOne({ where: { id: tenantId } as any }).catch(() => null);
    const feats = (t?.enabled_features ?? []).map((f) => String(f).toLowerCase().trim()).filter(Boolean);
    if (!feats.length || feats.includes('*')) return true;
    const open = withDependencies(feats);
    return open.has('accounting') && open.has('fleet');
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    if (process.env.ENABLE_CRON !== 'true' || this.running) return;
    this.running = true;
    try {
      for (const t of (await this.databaseService.getAllTenants()) ?? []) {
        try {
          if (!(await this.bridgeActive(t.id))) continue;
          const conn = (await this.databaseService.getTenantConnection(t.database_name)) as unknown as HookConnection;
          const [ready] = await conn.query(
            `SELECT to_regclass('public.account_settings') IS NOT NULL
                AND to_regclass('public.fleet_costs') IS NOT NULL AS ok`,
          );
          if (!ready?.ok) continue;
          const r = await this.sync(conn, { auto: true });
          if (r.problems.length) this.logger.warn(`${t.slug}: ${r.problems.length} fleet entr(ies) not posted, e.g. ${r.problems[0].problem}`);
        } catch (e: unknown) {
          this.logger.warn(`Fleet accounting skipped for ${t.slug}: ${errorMessage(e)}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  async syncNow(ctx: CatalogContext, dryRun = false): Promise<FleetSyncResult> {
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as unknown as HookConnection;
    return this.sync(conn, { auto: false, dryRun, userId: ctx.user?.sub ?? null });
  }

  async sync(conn: HookConnection, opts: { auto: boolean; dryRun?: boolean; userId?: string | null }): Promise<FleetSyncResult> {
    const result: FleetSyncResult = { posted: 0, reversed: 0, pending: {}, problems: [] };
    const settingsRows: Row[] = await conn.query(`SELECT start_date::text AS start_date FROM account_settings`);
    if (!settingsRows.length) return result;
    const minStart = settingsRows.map((s) => day(s.start_date)!).sort()[0];
    const settingsCache = new Map<string, AccountingSettingsRow | null>();
    const settingsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!settingsCache.has(k)) settingsCache.set(k, await this.ledger.settings(conn, companyId));
      return settingsCache.get(k)!;
    };
    const accountsCache = new Map<string, FleetDefaults | Error>();
    const accountsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!accountsCache.has(k)) {
        try { accountsCache.set(k, await this.ledger.defaults(conn, companyId)); } catch (e) { accountsCache.set(k, e as Error); }
      }
      return accountsCache.get(k)!;
    };
    const mappingCache = new Map<string, FleetMapping | null>();
    const mappingFor = async (companyId: string | null, costType: string) => {
      const k = `${companyId ?? ''}:${costType}`;
      if (!mappingCache.has(k)) {
        const rows: Row[] = await conn.query(
          `SELECT debit_account_id, credit_account_id FROM account_fleet_bridge_mappings
            WHERE company_id IS NOT DISTINCT FROM $1 AND cost_type = $2 AND is_active`,
          [companyId, costType],
        );
        mappingCache.set(k, (rows[0] as FleetMapping | undefined) ?? null);
      }
      return mappingCache.get(k)!;
    };

    for (const src of SOURCES) {
      const tableCheck = await conn.query(`SELECT to_regclass('public.${src.model === 'fleet_cost' ? 'fleet_costs' : src.model === 'fleet_fuel' ? 'fleet_fuel_logs' : 'fleet_service_logs'}') IS NOT NULL AS ok`);
      if (!tableCheck[0]?.ok) { result.pending[src.model] = { to_post: 0, to_reverse: 0 }; continue; }

      const live = `SELECT id, source_id, source_version FROM journal_entries
                     WHERE source_model = '${src.model}' AND state = 'posted' AND reversed_entry_id IS NULL AND reversed_by_id IS NULL`;
      const toReverse: Row[] = await conn.query(
        `WITH d AS (${src.sql}), l AS (${live})
         SELECT l.id, d.name, d.company_id FROM l LEFT JOIN d ON d.id = l.source_id
          WHERE d.id IS NULL OR d.version IS DISTINCT FROM l.source_version`,
      );
      const toPost: Row[] = await conn.query(
        `WITH d AS (${src.sql}), l AS (${live})
         SELECT d.* FROM d
          WHERE d.version IS NOT NULL AND d.date::date >= $1::date
            AND NOT EXISTS (SELECT 1 FROM l WHERE l.source_id = d.id AND l.source_version = d.version)
          ORDER BY d.date, d.name`,
        [minStart],
      );
      const due: Row[] = [];
      for (const row of toPost) {
        const s = await settingsFor(row.company_id ?? null);
        if (!s || day(row.date)! < s.start_date) continue;
        if (opts.auto && !s.auto_post) continue;
        // Only cost types the accountant mapped are booked: a fleet log is often also paid through a
        // vendor bill or an expense claim, and booking every log by default would count it twice.
        const m = await mappingFor(row.company_id ?? null, row.cost_type ?? src.costType);
        if (!m?.debit_account_id || !m?.credit_account_id) continue;
        due.push(row);
      }
      const reverseDue: Row[] = [];
      for (const row of toReverse) {
        const s = await settingsFor(row.company_id ?? null);
        if (opts.auto && s && !s.auto_post) continue;
        reverseDue.push(row);
      }
      result.pending[src.model] = { to_post: due.length, to_reverse: reverseDue.length };
      if (opts.dryRun) continue;

      for (const r of reverseDue) {
        try {
          await conn.transaction((m) => this.ledger.reverse(m, r.id, today(), 'fleet cost changed or deleted', opts.userId ?? null));
          result.reversed += 1;
        } catch (e: unknown) {
          result.problems.push({ model: src.model, id: r.id, name: r.name ?? null, problem: errorMessage(e) });
        }
      }
      for (const row of due) {
        try {
          const accounts = await accountsFor(row.company_id ?? null);
          if (accounts instanceof Error) throw accounts;
          const costType = row.cost_type ?? src.costType;
          const mapping = await mappingFor(row.company_id ?? null, costType);
          const lines = fleetCostLines(
            { amount: Number(row.amount), description: row.description ?? row.name, vehicle_name: row.vehicle_name ?? null, analytic_account_id: row.analytic_account_id ?? null },
            mapping, accounts as FleetDefaults,
          );
          if (!lines.length) continue;
          await conn.transaction((m) => this.ledger.record(m, {
            journalCode: 'FLT',
            date: day(row.date)!,
            ref: row.name,
            partnerId: null,
            companyId: row.company_id ?? null,
            branchId: row.branch_id ?? null,
            lines,
            source: { model: src.model, id: row.id, version: row.version },
            userId: opts.userId ?? null,
          }));
          result.posted += 1;
        } catch (e: any) {
          if (e?.code === '23505') continue;
          result.problems.push({ model: src.model, id: row.id, name: row.name ?? null, problem: errorMessage(e) });
        }
      }
    }

    return result;
  }
}
