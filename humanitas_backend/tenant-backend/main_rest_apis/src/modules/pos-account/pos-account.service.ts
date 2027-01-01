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
import { posOrderLines, type PosAccounts, type PosPayment } from './pos-account.rules';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

interface Source {
  model: 'pos_order' | 'pos_refund';
  label: string;
  sql: string;
}

/**
 * "Without double revenue": a paid POS order always becomes an invoice through the pos_invoicing
 * bridge (a session cannot close while an order's invoice is pending or failed), and the invoice and
 * its payments reach the ledger through invoicing_account. So this bridge posts only orders that are
 * never invoiced (invoice_status 'na') and have no invoice; if an invoice appears later, the entry is
 * reversed on the next sync. Posting a 'pending' order here would book its revenue twice.
 */
const SOURCES: Source[] = [
  {
    model: 'pos_order',
    label: 'POS orders (not invoiced)',
    sql: `SELECT o.id, o.name, o.date_order::date::text AS date,
                 CASE WHEN o.state IN ('paid', 'done')
                      THEN 'v1|' || o.amount_total::text || '|' || o.amount_tax::text
                 END AS version,
                 o.company_id, o.branch_id, o.customer_id AS partner_id,
                 o.amount_total, o.amount_tax, o.amount_vat, o.amount_tot, o.amount_excise, o.amount_return, o.is_refund
            FROM pos_order o
           WHERE NOT o.is_refund
             AND o.invoice_status = 'na' AND o.invoice_id IS NULL
             AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.source_model = 'pos_order' AND i.source_id = o.id AND i.state <> 'cancel')`,
  },
  {
    model: 'pos_refund',
    label: 'POS refunds (not invoiced)',
    sql: `SELECT o.id, o.name, o.date_order::date::text AS date,
                 CASE WHEN o.state IN ('paid', 'done', 'refunded')
                      THEN 'v1|' || o.amount_total::text || '|' || o.amount_tax::text
                 END AS version,
                 o.company_id, o.branch_id, o.customer_id AS partner_id,
                 o.amount_total, o.amount_tax, o.amount_vat, o.amount_tot, o.amount_excise, o.amount_return, o.is_refund
            FROM pos_order o
           WHERE o.is_refund
             AND o.invoice_status = 'na' AND o.invoice_id IS NULL
             AND NOT EXISTS (SELECT 1 FROM invoices i WHERE i.source_model = 'pos_order' AND i.source_id = o.id AND i.state <> 'cancel')`,
  },
];

export const POS_ACCOUNT_SOURCES = SOURCES.map((s) => ({ model: s.model, label: s.label }));

export interface PosSyncResult {
  posted: number;
  reversed: number;
  pending: Record<string, { to_post: number; to_reverse: number }>;
  problems: { model: string; id: string; name: string | null; problem: string }[];
}

@Injectable()
export class PosAccountService {
  private readonly logger = new Logger(PosAccountService.name);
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
    return open.has('accounting') && open.has('pos');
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
            `SELECT to_regclass('public.account_settings') IS NOT NULL AND to_regclass('public.pos_order') IS NOT NULL AS ok`,
          );
          if (!ready?.ok) continue;
          const r = await this.sync(conn, { auto: true });
          if (r.problems.length) this.logger.warn(`${t.slug}: ${r.problems.length} POS entr(ies) not posted, e.g. ${r.problems[0].problem}`);
        } catch (e: unknown) {
          this.logger.warn(`POS accounting skipped for ${t.slug}: ${errorMessage(e)}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  async syncNow(ctx: CatalogContext, dryRun = false): Promise<PosSyncResult> {
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as unknown as HookConnection;
    return this.sync(conn, { auto: false, dryRun, userId: ctx.user?.sub ?? null });
  }

  async sync(conn: HookConnection, opts: { auto: boolean; dryRun?: boolean; userId?: string | null }): Promise<PosSyncResult> {
    const result: PosSyncResult = { posted: 0, reversed: 0, pending: {}, problems: [] };
    const settingsRows: Row[] = await conn.query(`SELECT start_date::text AS start_date FROM account_settings`);
    if (!settingsRows.length) return result;
    const minStart = settingsRows.map((s) => day(s.start_date)!).sort()[0];
    const settingsCache = new Map<string, AccountingSettingsRow | null>();
    const settingsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!settingsCache.has(k)) settingsCache.set(k, await this.ledger.settings(conn, companyId));
      return settingsCache.get(k)!;
    };
    const accountsCache = new Map<string, PosAccounts | Error>();
    const accountsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!accountsCache.has(k)) {
        try { accountsCache.set(k, await this.ledger.defaults(conn, companyId)); } catch (e) { accountsCache.set(k, e as Error); }
      }
      return accountsCache.get(k)!;
    };

    for (const src of SOURCES) {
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
          await conn.transaction((m) => this.ledger.reverse(m, r.id, today(), 'POS order changed or cancelled', opts.userId ?? null));
          result.reversed += 1;
        } catch (e: unknown) {
          result.problems.push({ model: src.model, id: r.id, name: r.name ?? null, problem: errorMessage(e) });
        }
      }
      for (const row of due) {
        try {
          const accounts = await accountsFor(row.company_id ?? null);
          if (accounts instanceof Error) throw accounts;
          const payments: PosPayment[] = await conn.query(
            `SELECT pm.type, pp.amount FROM pos_payment pp
               JOIN pos_payment_method pm ON pm.id = pp.payment_method_id
              WHERE pp.order_id = $1`,
            [row.id],
          );
          const lines = posOrderLines(
            { name: row.name, amount_total: row.amount_total, amount_tax: row.amount_tax, amount_vat: row.amount_vat,
              amount_tot: row.amount_tot, amount_excise: row.amount_excise, amount_return: row.amount_return, is_refund: !!row.is_refund },
            payments, accounts,
          );
          if (!lines.length) continue;
          await conn.transaction((m) => this.ledger.record(m, {
            journalCode: 'POS',
            date: day(row.date)!,
            ref: row.name,
            partnerId: row.partner_id ?? null,
            companyId: row.company_id ?? null,
            branchId: row.branch_id ?? null,
            lines: lines.map((l) => (l.partner_id === undefined || l.partner_id === null ? { ...l, partner_id: row.partner_id ?? null } : l)),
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
