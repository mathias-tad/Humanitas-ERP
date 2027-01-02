import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { errorMessage } from '../../common/errors';
import { withDependencies } from '../../common/modules/module-manifest';
import type { HookConnection } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { assertCompanyAssignable, resolveCompanyScope } from '../../common/records/record-scope';
import { Tenant } from '../auth/entities/tenant.entity';
import { DatabaseService } from '../database/database.service';
import { LedgerService, booksCondition, type AccountingSettingsRow } from '../accounting/ledger.service';
import type { EntryLine } from '../accounting/accounting.rules';
import { ValuationClient, type ValuationMove } from '../inventory/valuation-client';
import {
  STOCK_USAGES, counterpartOf, isValuedMove, moveLines, openingLines, priceDifferenceLines, landedCostLines, valuationCheck,
  transitLines, transitDirection, type StockAccounts, type TransitAccounts,
} from './stock-account.rules';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);
/** Stock moves are dated in the business's time zone (a move at 01:00 in Addis Ababa is that day's). */
const LOCAL_DAY = (col: string) => `(${col} AT TIME ZONE 'Africa/Addis_Ababa')::date`;
const isStock = (usage: unknown) => (STOCK_USAGES as readonly string[]).includes(String(usage ?? ''));
const STOCK = `(${STOCK_USAGES.map((u) => `'${u}'`).join(', ')})`;

interface Source {
  model: 'stock_move' | 'stock_price_difference' | 'stock_transit';
  label: string;
  /** id, name, date, version (NULL = must not be in the ledger), company_id, branch_id, partner_id + what lines() needs. */
  sql: string;
  lines(row: Row, a: StockAccounts): EntryLine[];
}

const SOURCES: Source[] = [
  {
    model: 'stock_move',
    label: 'Stock moves',
    sql: `SELECT m.id, COALESCE(t.name, m.reference, 'Stock move') AS name, ${LOCAL_DAY('m.done_at')}::text AS date,
                 CASE WHEN round(v.value, 2) <> 0 THEN 'v1|' || round(v.value, 2)::text END AS version,
                 m.company_id, m.branch_id, t.partner_contact_id AS partner_id, fl.usage AS from_usage, tl.usage AS to_usage,
                 t.transfer_type, m.move_type, v.value, p.name AS product_name
            FROM inventory_moves m
            JOIN (SELECT move_id, SUM(value) AS value FROM inventory_valuation_layers WHERE move_id IS NOT NULL GROUP BY move_id) v
              ON v.move_id = m.id
            LEFT JOIN inventory_transfers t ON t.id = m.transfer_id
            LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
            LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
            LEFT JOIN products p ON p.id = m.product_id
           WHERE m.state = 'done'`,
    lines(row, a) {
      const counterpart = counterpartOf(row as any);
      if (!counterpart) return [];
      return moveLines(row.value, counterpart, a, `${row.name} ${row.product_name ?? ''}`.trim(), row.partner_id ?? null);
    },
  },
  {
    model: 'stock_price_difference',
    label: 'Purchase price differences (standard cost)',
    sql: `SELECT cv.id, COALESCE(t.name, 'Price difference') AS name, ${LOCAL_DAY('cv.created_at')}::text AS date,
                 CASE WHEN round(cv.amount, 2) <> 0 THEN 'v1|' || round(cv.amount, 2)::text END AS version,
                 cv.company_id, cv.branch_id, t.partner_contact_id AS partner_id, cv.amount, p.name AS product_name
            FROM inventory_cost_variances cv
            LEFT JOIN inventory_transfers t ON t.id = cv.transfer_id
            LEFT JOIN products p ON p.id = cv.product_id
           WHERE cv.kind = 'purchase_price'`,
    lines(row, a) {
      return priceDifferenceLines(row.amount, a, `${row.name} ${row.product_name ?? ''} price difference`.trim(), row.partner_id ?? null);
    },
  },
];

export const STOCK_ACCOUNT_SOURCES = [
  ...SOURCES.map((s) => ({ model: s.model, label: s.label })),
  { model: 'stock_landed_cost' as const, label: 'Landed-cost variances' },
  { model: 'stock_transit' as const, label: 'Goods in transit' },
];

export interface StockSyncResult {
  posted: number;
  reversed: number;
  /** Done moves after the start that change the stock value but have no valuation yet (sent to the engine again). */
  waiting_valuation: number;
  pending: Record<string, { to_post: number; to_reverse: number }>;
  problems: { model: string; id: string; name: string | null; problem: string }[];
}

const perpetualSince = (s: AccountingSettingsRow | null): string | null =>
  s && s.inventory_valuation === 'perpetual' && s.inventory_valuation_start
    ? (s.inventory_valuation_start > s.start_date ? s.inventory_valuation_start : s.start_date)
    : null;

/**
 * Inventory <-> Accounting bridge (stock_account; featureslist Part B). With perpetual valuation on,
 * every valued stock move from the valuation start date has one live journal entry in the STJ
 * journal, and so does each purchase price difference of products at standard cost. Runs every
 * minute (ENABLE_CRON) when the tenant has Inventory and Accounting and auto-post is on, and on
 * demand. Moves the valuation engine missed are sent to it again, so they post on a later run.
 * Reads Inventory's tables; Inventory knows nothing about Accounting.
 */
@Injectable()
export class StockAccountService {
  private readonly logger = new Logger(StockAccountService.name);
  private running = false;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly ledger: LedgerService,
    @Optional() private readonly valuation?: ValuationClient,
    @Optional() @InjectRepository(Tenant) private readonly tenants?: Repository<Tenant>,
  ) {}

  /** Both modules in the tenant's package; no package = allowed. */
  async bridgeActive(tenantId: string): Promise<boolean> {
    if (!this.tenants) return true;
    const t = await this.tenants.findOne({ where: { id: tenantId } as any }).catch(() => null);
    const feats = (t?.enabled_features ?? []).map((f) => String(f).toLowerCase().trim()).filter(Boolean);
    if (!feats.length || feats.includes('*')) return true;
    const open = withDependencies(feats);
    return open.has('accounting') && open.has('inventory');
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
            `SELECT to_regclass('public.account_settings') IS NOT NULL AND to_regclass('public.inventory_moves') IS NOT NULL AS ok`,
          );
          if (!ready?.ok) continue;
          const r = await this.sync(conn, t.id, { auto: true });
          if (r.problems.length) this.logger.warn(`${t.slug}: ${r.problems.length} stock entr(ies) not posted, e.g. ${r.problems[0].problem}`);
        } catch (e: unknown) {
          this.logger.warn(`Stock accounting skipped for ${t.slug}: ${errorMessage(e)}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async open(ctx: CatalogContext) {
    if (!(await this.bridgeActive(ctx.tenantId))) {
      throw new BadRequestException('Stock accounting needs both Inventory and Accounting in your subscription');
    }
    return (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as unknown as HookConnection;
  }

  /** The company asked for (it must be one the user may work in), else the shared chart (null), as Accounting does. */
  private async companyOf(conn: HookConnection, ctx: CatalogContext, requested?: string | null): Promise<string | null> {
    if (requested === undefined || requested === null) return null;
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    assertCompanyAssignable(scope, requested);
    return requested;
  }

  /** On demand (Accounting -> Settings -> Inventory valuation -> Post now), whatever auto-post says. */
  async syncNow(ctx: CatalogContext, dryRun = false): Promise<StockSyncResult> {
    const conn = await this.open(ctx);
    return this.sync(conn, ctx.tenantId, { auto: false, dryRun, userId: ctx.user?.sub ?? null });
  }

  async sync(conn: HookConnection, tenantId: string, opts: { auto: boolean; dryRun?: boolean; userId?: string | null }): Promise<StockSyncResult> {
    const result: StockSyncResult = { posted: 0, reversed: 0, waiting_valuation: 0, pending: {}, problems: [] };
    const settingsRows: Row[] = await conn.query(
      `SELECT start_date::text AS start_date, inventory_valuation_start::text AS inventory_valuation_start
         FROM account_settings WHERE inventory_valuation = 'perpetual' AND inventory_valuation_start IS NOT NULL`,
    );
    if (!settingsRows.length) {
      for (const s of SOURCES) result.pending[s.model] = { to_post: 0, to_reverse: 0 };
      return result;
    }
    const minStart = settingsRows.map((s) => [day(s.start_date)!, day(s.inventory_valuation_start)!].sort()[1]).sort()[0];
    const settingsCache = new Map<string, AccountingSettingsRow | null>();
    const settingsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!settingsCache.has(k)) settingsCache.set(k, await this.ledger.settings(conn, companyId));
      return settingsCache.get(k)!;
    };
    const accountsCache = new Map<string, StockAccounts | Error>();
    const accountsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!accountsCache.has(k)) {
        try { accountsCache.set(k, await this.ledger.defaults(conn, companyId)); } catch (e) { accountsCache.set(k, e as Error); }
      }
      return accountsCache.get(k)!;
    };

    // Moves the engine has not valued yet (it was down or slow): send them again (it skips what it has).
    const unvalued: Row[] = await conn.query(
      `SELECT m.id, m.product_id, m.lot_id, m.quantity, m.unit_cost, m.company_id, m.branch_id, m.from_location_id, m.to_location_id,
              fl.usage AS from_usage, tl.usage AS to_usage, ${LOCAL_DAY('m.done_at')}::text AS date
         FROM inventory_moves m
         JOIN products p ON p.id = m.product_id AND p.product_type = 'storable'
         LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
         LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
        WHERE m.state = 'done' AND ${LOCAL_DAY('m.done_at')} >= $1::date
          AND (COALESCE(fl.usage IN ${STOCK}, false) <> COALESCE(tl.usage IN ${STOCK}, false))
          AND NOT EXISTS (SELECT 1 FROM inventory_valuation_layers l WHERE l.move_id = m.id)
        ORDER BY m.done_at, m.id
        LIMIT 500`,
      [minStart],
    );
    const waiting: Row[] = [];
    for (const m of unvalued) {
      const since = perpetualSince(await settingsFor(m.company_id ?? null));
      if (since && String(m.date) >= since && isValuedMove(m as any)) waiting.push(m);
    }
    result.waiting_valuation = waiting.length;
    if (!opts.dryRun && waiting.length && this.valuation) {
      const moves: ValuationMove[] = waiting.map((m) => ({
        move_id: m.id, product_id: m.product_id, lot_id: m.lot_id ?? null,
        // The engine reads the direction from the empty side: anything outside the stock is sent empty.
        from_location_id: isStock(m.from_usage) ? m.from_location_id : null,
        to_location_id: isStock(m.to_usage) ? m.to_location_id : null,
        quantity: m.quantity, unit_cost: m.unit_cost ?? 0, company_id: m.company_id ?? null, branch_id: m.branch_id ?? null,
      }));
      await this.valuation.notify(tenantId, moves);
    }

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
        const since = perpetualSince(s);
        if (!since || day(row.date)! < since) continue;
        if (opts.auto && !s!.auto_post) continue;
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
          await conn.transaction((m) => this.ledger.reverse(m, r.id, today(), 'stock valuation changed', opts.userId ?? null));
          result.reversed += 1;
        } catch (e: unknown) {
          result.problems.push({ model: src.model, id: r.id, name: r.name ?? null, problem: errorMessage(e) });
        }
      }
      for (const row of due) {
        try {
          const accounts = await accountsFor(row.company_id ?? null);
          if (accounts instanceof Error) throw accounts;
          const lines = src.lines(row, accounts);
          if (!lines.length) continue;
          await conn.transaction((m) => this.ledger.record(m, {
            journalCode: 'STJ',
            date: day(row.date)!,
            ref: row.name,
            partnerId: row.partner_id ?? null,
            companyId: row.company_id ?? null,
            branchId: row.branch_id ?? null,
            lines,
            source: { model: src.model, id: row.id, version: row.version },
            userId: opts.userId ?? null,
          }));
          result.posted += 1;
        } catch (e: any) {
          if (e?.code === '23505') continue; // posted meanwhile by another worker
          result.problems.push({ model: src.model, id: row.id, name: row.name ?? null, problem: errorMessage(e) });
        }
      }
    }

    // Landed-cost variances from Purchasing's landed-cost tables.
    await this.syncLandedCosts(conn, minStart, settingsFor, accountsFor, opts, result);

    // Goods in transit: internal↔transit moves posted to the goods_in_transit account.
    await this.syncTransit(conn, minStart, settingsFor, opts, result);

    return result;
  }

  /**
   * Landed-cost variances from Purchasing's inventory_landed_costs tables.
   * Dr Inventory (stock_valuation), Cr the vendor bill line's account (or stock_input as fallback).
   */
  private async syncLandedCosts(
    conn: HookConnection, minStart: string,
    settingsFor: (companyId: string | null) => Promise<AccountingSettingsRow | null>,
    accountsFor: (companyId: string | null) => Promise<StockAccounts | Error>,
    opts: { auto: boolean; dryRun?: boolean; userId?: string | null },
    result: StockSyncResult,
  ): Promise<void> {
    const [hasTable] = await conn.query(
      `SELECT to_regclass('public.inventory_landed_costs') IS NOT NULL AS ok`,
    );
    if (!hasTable?.ok) { result.pending.stock_landed_cost = { to_post: 0, to_reverse: 0 }; return; }

    const model = 'stock_landed_cost' as const;
    const landedSql = `SELECT lc.id, COALESCE(lc.name, 'Landed cost') AS name, lc.date::text AS date,
           CASE WHEN lc.state = 'posted' THEN 'v1|' || lc.amount_total::text END AS version,
           lc.company_id, lc.branch_id
      FROM inventory_landed_costs lc
     WHERE lc.state = 'posted'`;
    const live = `SELECT id, source_id, source_version FROM journal_entries
                   WHERE source_model = '${model}' AND state = 'posted'
                     AND reversed_entry_id IS NULL AND reversed_by_id IS NULL`;

    const toReverse: Row[] = await conn.query(
      `WITH d AS (${landedSql}), l AS (${live})
       SELECT l.id, d.name, d.company_id FROM l LEFT JOIN d ON d.id = l.source_id
        WHERE d.id IS NULL OR d.version IS DISTINCT FROM l.source_version`,
    );
    const toPost: Row[] = await conn.query(
      `WITH d AS (${landedSql}), l AS (${live})
       SELECT d.* FROM d
        WHERE d.version IS NOT NULL AND d.date::date >= $1::date
          AND NOT EXISTS (SELECT 1 FROM l WHERE l.source_id = d.id AND l.source_version = d.version)
        ORDER BY d.date, d.name`,
      [minStart],
    );
    const due: Row[] = [];
    for (const row of toPost) {
      const s = await settingsFor(row.company_id ?? null);
      const since = perpetualSince(s);
      if (!since || day(row.date)! < since) continue;
      if (opts.auto && !s!.auto_post) continue;
      due.push(row);
    }
    const reverseDue: Row[] = [];
    for (const row of toReverse) {
      const s = await settingsFor(row.company_id ?? null);
      if (opts.auto && s && !s.auto_post) continue;
      reverseDue.push(row);
    }
    result.pending[model] = { to_post: due.length, to_reverse: reverseDue.length };
    if (opts.dryRun) return;

    for (const r of reverseDue) {
      try {
        await conn.transaction((m) => this.ledger.reverse(m, r.id, today(), 'landed cost changed', opts.userId ?? null));
        result.reversed += 1;
      } catch (e: unknown) {
        result.problems.push({ model, id: r.id, name: r.name ?? null, problem: errorMessage(e) });
      }
    }
    for (const row of due) {
      try {
        const accounts = await accountsFor(row.company_id ?? null);
        if (accounts instanceof Error) throw accounts;
        // One credit per account the cost lines were billed to (stock_input when not billed).
        const byAccount: Row[] = await conn.query(
          `SELECT vbl.account_id, SUM(a.additional_cost) AS amount
             FROM inventory_landed_cost_adjustments a
             LEFT JOIN inventory_landed_cost_lines lcl ON lcl.id = a.cost_line_id
             LEFT JOIN vendor_bill_lines vbl ON vbl.id = lcl.vendor_bill_line_id
            WHERE a.landed_cost_id = $1
            GROUP BY vbl.account_id`,
          [row.id],
        );
        const lines: EntryLine[] = [];
        for (const g of byAccount) {
          lines.push(...landedCostLines(g.amount, g.account_id ?? accounts.stock_input, accounts, `${row.name} landed cost`, null));
        }
        if (!lines.length) continue;
        await conn.transaction((m) => this.ledger.record(m, {
          journalCode: 'STJ', date: day(row.date)!, ref: row.name, partnerId: null,
          companyId: row.company_id ?? null, branchId: row.branch_id ?? null,
          lines, source: { model, id: row.id, version: row.version }, userId: opts.userId ?? null,
        }));
        result.posted += 1;
      } catch (e: any) {
        if (e?.code === '23505') continue;
        result.problems.push({ model, id: row.id, name: row.name ?? null, problem: errorMessage(e) });
      }
    }
  }

  private async syncTransit(
    conn: HookConnection, minStart: string,
    settingsFor: (companyId: string | null) => Promise<AccountingSettingsRow | null>,
    opts: { auto: boolean; dryRun?: boolean; userId?: string | null },
    result: StockSyncResult,
  ): Promise<void> {
    const transitAccountsCache = new Map<string, TransitAccounts | Error>();
    const transitAccountsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!transitAccountsCache.has(k)) {
        try {
          const all = await this.ledger.defaults(conn, companyId);
          if (!all.goods_in_transit) throw new Error('goods_in_transit default account not configured');
          transitAccountsCache.set(k, { stock_valuation: all.stock_valuation, goods_in_transit: all.goods_in_transit });
        } catch (e) { transitAccountsCache.set(k, e as Error); }
      }
      return transitAccountsCache.get(k)!;
    };

    const transitSql = `SELECT m.id, COALESCE(t.name, m.reference, 'Transfer') AS name,
                                ${LOCAL_DAY('m.done_at')}::text AS date,
                                CASE WHEN round(m.unit_cost * m.quantity, 2) <> 0
                                     THEN 'v1|' || round(m.unit_cost * m.quantity, 2)::text END AS version,
                                m.company_id, m.branch_id, fl.usage AS from_usage, tl.usage AS to_usage,
                                round(m.unit_cost * m.quantity, 2) AS value,
                                COALESCE(p.name, '') AS product_name
                           FROM inventory_moves m
                           LEFT JOIN inventory_transfers t ON t.id = m.transfer_id
                           LEFT JOIN inventory_locations fl ON fl.id = m.from_location_id
                           LEFT JOIN inventory_locations tl ON tl.id = m.to_location_id
                           LEFT JOIN products p ON p.id = m.product_id
                          WHERE m.state = 'done'
                            AND (fl.usage = 'transit') IS DISTINCT FROM (tl.usage = 'transit')
                            AND (fl.usage = 'transit' OR tl.usage = 'transit')`;
    const model = 'stock_transit' as const;
    const live = `SELECT id, source_id, source_version FROM journal_entries
                   WHERE source_model = '${model}' AND state = 'posted'
                     AND reversed_entry_id IS NULL AND reversed_by_id IS NULL`;
    const toReverse: Row[] = await conn.query(
      `WITH d AS (${transitSql}), l AS (${live})
       SELECT l.id, d.name, d.company_id FROM l LEFT JOIN d ON d.id = l.source_id
        WHERE d.id IS NULL OR d.version IS DISTINCT FROM l.source_version`,
    );
    const toPost: Row[] = await conn.query(
      `WITH d AS (${transitSql}), l AS (${live})
       SELECT d.* FROM d
        WHERE d.version IS NOT NULL AND d.date::date >= $1::date
          AND NOT EXISTS (SELECT 1 FROM l WHERE l.source_id = d.id AND l.source_version = d.version)
        ORDER BY d.date, d.name`,
      [minStart],
    );
    const due: Row[] = [];
    for (const row of toPost) {
      const s = await settingsFor(row.company_id ?? null);
      const since = perpetualSince(s);
      if (!since || day(row.date)! < since) continue;
      if (opts.auto && !s!.auto_post) continue;
      due.push(row);
    }
    const reverseDue: Row[] = [];
    for (const row of toReverse) {
      const s = await settingsFor(row.company_id ?? null);
      if (opts.auto && s && !s.auto_post) continue;
      reverseDue.push(row);
    }
    result.pending[model] = { to_post: due.length, to_reverse: reverseDue.length };
    if (opts.dryRun) return;

    for (const r of reverseDue) {
      try {
        await conn.transaction((m) => this.ledger.reverse(m, r.id, today(), 'transit move changed', opts.userId ?? null));
        result.reversed += 1;
      } catch (e: unknown) {
        result.problems.push({ model, id: r.id, name: r.name ?? null, problem: errorMessage(e) });
      }
    }
    for (const row of due) {
      try {
        const accounts = await transitAccountsFor(row.company_id ?? null);
        if (accounts instanceof Error) throw accounts;
        const dir = transitDirection(row as any);
        if (!dir) continue;
        const label = `${row.name} ${row.product_name ?? ''}`.trim();
        const lines = transitLines(row.value, dir, accounts, label);
        if (!lines.length) continue;
        await conn.transaction((m) => this.ledger.record(m, {
          journalCode: 'STJ', date: day(row.date)!, ref: row.name, partnerId: null,
          companyId: row.company_id ?? null, branchId: row.branch_id ?? null,
          lines, source: { model, id: row.id, version: row.version }, userId: opts.userId ?? null,
        }));
        result.posted += 1;
      } catch (e: any) {
        if (e?.code === '23505') continue;
        result.problems.push({ model, id: row.id, name: row.name ?? null, problem: errorMessage(e) });
      }
    }
  }

  /**
   * What the stock was worth when perpetual valuation started (every valued move done before that
   * day), and whether the opening entry for it is in the ledger.
   */
  private async opening(conn: HookConnection, s: AccountingSettingsRow) {
    const start = perpetualSince(s);
    if (!start) return null;
    const books = booksCondition('l', s.company_id ?? null, 2);
    const [v] = await conn.query(
      `SELECT COALESCE(SUM(l.value), 0) AS value
         FROM inventory_valuation_layers l JOIN inventory_moves m ON m.id = l.move_id
        WHERE m.state = 'done' AND ${LOCAL_DAY('m.done_at')} < $1::date AND ${books.sql}`,
      [start, ...books.params],
    );
    const value = Math.round(Number(v?.value ?? 0) * 100) / 100;
    const [entry] = await conn.query(
      `SELECT id, name, source_version FROM journal_entries
        WHERE source_model = 'stock_opening' AND source_id = $1 AND state = 'posted' AND reversed_entry_id IS NULL AND reversed_by_id IS NULL`,
      [s.id],
    );
    return { start, value: value.toFixed(2), version: `v1|${start}|${value.toFixed(2)}`, entry: entry ?? null };
  }

  /** Mode, start, what waits, the opening stock and whether the inventory account matches the stock value. */
  async status(ctx: CatalogContext, companyId?: string | null) {
    const conn = await this.open(ctx);
    const company = await this.companyOf(conn, ctx, companyId);
    const s = await this.ledger.settings(conn, company);
    if (!s) return { configured: false };
    const r = await this.sync(conn, ctx.tenantId, { auto: false, dryRun: true });
    const opening = await this.opening(conn, s);
    let check: ReturnType<typeof valuationCheck> | null = null;
    if (perpetualSince(s)) {
      const chart = await this.ledger.chartCompany(conn, s.company_id ?? null);
      const [d] = await conn.query(
        `SELECT account_id FROM account_defaults WHERE key = 'stock_valuation' AND company_id IS NOT DISTINCT FROM $1`, [chart],
      );
      const eb = booksCondition('e', s.company_id ?? null, 2);
      const [ledger] = d ? await conn.query(
        `SELECT COALESCE(SUM(i.debit - i.credit), 0) AS balance FROM journal_items i
           JOIN journal_entries e ON e.id = i.entry_id AND e.state = 'posted'
          WHERE i.account_id = $1 AND ${eb.sql}`,
        [d.account_id, ...eb.params],
      ) : [{ balance: 0 }];
      const lb = booksCondition('l', s.company_id ?? null, 1);
      const [stock] = await conn.query(
        `SELECT COALESCE(SUM(l.remaining_value), 0) AS value FROM inventory_valuation_layers l WHERE ${lb.sql}`,
        lb.params,
      );
      check = valuationCheck(ledger?.balance ?? 0, stock?.value ?? 0);
    }
    const books = booksCondition('e', s.company_id ?? null, 1);
    const [live] = await conn.query(
      `SELECT count(*)::int AS n FROM journal_entries e
        WHERE e.source_model IN ('stock_move', 'stock_price_difference', 'stock_opening') AND e.state = 'posted'
          AND e.reversed_entry_id IS NULL AND e.reversed_by_id IS NULL AND ${books.sql}`,
      books.params,
    );
    return {
      configured: true,
      company_id: s.company_id ?? null,
      /** Stock has been posted: the start date can no longer change. */
      start_locked: (live?.n ?? 0) > 0,
      inventory_valuation: s.inventory_valuation ?? 'manual',
      inventory_valuation_start: s.inventory_valuation_start ?? null,
      sources: STOCK_ACCOUNT_SOURCES,
      pending: r.pending,
      waiting_valuation: r.waiting_valuation,
      opening: opening ? { start: opening.start, value: opening.value, entry_id: opening.entry?.id ?? null, entry_name: opening.entry?.name ?? null,
        up_to_date: !!opening.entry && opening.entry.source_version === opening.version } : null,
      check,
    };
  }

  /**
   * Posts the stock on hand when perpetual valuation started: Dr Inventory, Cr the account the
   * accountant picks (the suspense account by default, to be cleared). Posted again (the old one
   * reversed) when the start date or the value has changed since.
   */
  async postOpening(ctx: CatalogContext, dto: { company_id?: string | null; counterpart_account_id?: string | null }) {
    const conn = await this.open(ctx);
    const company = await this.companyOf(conn, ctx, dto.company_id);
    const s = await this.ledger.settings(conn, company);
    if (!s || (s.company_id ?? null) !== company) throw new NotFoundException('Set up Accounting for this company first');
    const o = await this.opening(conn, s);
    if (!o) throw new BadRequestException('Turn on perpetual inventory valuation and set its start date first');
    if (o.entry && o.entry.source_version === o.version) return { entry_id: o.entry.id, name: o.entry.name, value: o.value, posted: false };
    const accounts = await this.ledger.defaults(conn, s.company_id ?? null);
    const chart = await this.ledger.chartCompany(conn, s.company_id ?? null);
    let counterpart = accounts.suspense;
    if (dto.counterpart_account_id) {
      const [a] = await conn.query(
        `SELECT id FROM account_accounts WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2 AND is_active`, [dto.counterpart_account_id, chart],
      );
      if (!a) throw new BadRequestException('That counterpart account is not an active account of this chart');
      if (dto.counterpart_account_id === accounts.stock_valuation) throw new BadRequestException('The counterpart cannot be the inventory account itself');
      counterpart = a.id;
    }
    const lines = openingLines(o.value, accounts.stock_valuation, counterpart, `Opening stock on ${o.start}`);
    const id = await conn.transaction(async (m) => {
      if (o.entry) await this.ledger.reverse(m, o.entry.id, today(), 'opening stock changed', ctx.user?.sub ?? null);
      if (!lines.length) return null;
      return this.ledger.record(m, {
        journalCode: 'STJ', date: o.start, ref: `Opening stock on ${o.start}`, companyId: s.company_id ?? null, branchId: null,
        lines, source: { model: 'stock_opening', id: s.id, version: o.version }, userId: ctx.user?.sub ?? null,
      });
    });
    return { entry_id: id, value: o.value, posted: !!id };
  }
}
