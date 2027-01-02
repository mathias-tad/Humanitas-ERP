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
import type { EntryLine } from '../accounting/accounting.rules';
import {
  UnbalancedDocument, billLines, customerPaymentLines, discountLines, invoiceLines, paymentTarget, vendorPaymentLines,
  type Accounts, type FxContext, type PaymentFx, type TaxGroup,
} from './invoicing-account.rules';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

function fxForDoc(row: Row): FxContext | null {
  const cur = String(row.currency ?? 'ETB').toUpperCase();
  if (cur === 'ETB') return null;
  const rate = Number(row.exchange_rate);
  if (!(rate > 0)) return null;
  return { currency: cur, rate };
}

function paymentFxForRow(row: Row): PaymentFx | null {
  const cur = String(row.currency ?? 'ETB').toUpperCase();
  if (cur === 'ETB') return null;
  const invoiceRate = Number(row.invoice_rate);
  const paymentRate = Number(row.payment_rate);
  if (!(invoiceRate > 0)) return null;
  return { currency: cur, invoiceRate, paymentRate: paymentRate > 0 ? paymentRate : invoiceRate };
}

/** One kind of Invoicing document and how to read it. */
interface Source {
  model: 'invoice' | 'invoice_payment' | 'vendor_bill' | 'vendor_bill_payment';
  label: string;
  /** Rows: id, name, date, version (NULL = must not be in the ledger), company_id, branch_id, partner_id + what lines() needs. */
  sql: string;
  journal(row: Row): string;
  lines(conn: HookConnection, row: Row, a: Accounts, settings: AccountingSettingsRow): Promise<EntryLine[]>;
}

const VERSION = (alias: string, date: string) =>
  `CASE WHEN ${alias}.state = 'posted' THEN floor(extract(epoch FROM ${alias}.posted_at))::bigint::text || '|' || ${alias}.amount_total::text || '|' || ${alias}.${date}::text END`;

const SOURCES: Source[] = [
  {
    model: 'invoice',
    label: 'Customer invoices and credit notes',
    sql: `SELECT i.id, i.name, i.invoice_date::text AS date, ${VERSION('i', 'invoice_date')} AS version, i.company_id, i.branch_id,
                 i.customer_id AS partner_id, i.document_type, i.customer_id, i.amount_due, i.amount_vat_withheld, i.amount_total,
                 i.currency, i.exchange_rate
            FROM invoices i`,
    journal: () => 'SAL',
    async lines(conn, row, a) {
      const groups: TaxGroup[] = await conn.query(
        `SELECT tax_code, SUM(line_total - discount_amount) AS net, SUM(excise_amount) AS excise, SUM(tax_amount) AS tax
           FROM invoice_lines WHERE invoice_id = $1 AND display_type IS NULL GROUP BY tax_code`,
        [row.id],
      );
      const fx = fxForDoc(row);
      return invoiceLines(row as any, groups, a, fx);
    },
  },
  {
    model: 'invoice_payment',
    label: 'Customer payments',
    sql: `SELECT p.id, COALESCE(p.name, i.name) AS name, p.payment_date::text AS date,
                 CASE WHEN p.state = 'posted' THEN 'v1|' || p.amount::text
                      || CASE WHEN COALESCE(p.discount_amount, 0) > 0 THEN '|d' || p.discount_amount::text ELSE '' END END AS version,
                 COALESCE(p.company_id, i.company_id) AS company_id, COALESCE(p.branch_id, i.branch_id) AS branch_id,
                 i.customer_id AS partner_id, i.customer_id, i.document_type, p.amount, p.payment_mode,
                 COALESCE(p.discount_amount, 0) AS discount_amount,
                 i.currency, i.exchange_rate AS invoice_rate,
                 COALESCE(fx.rate, i.exchange_rate) AS payment_rate
            FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id
            LEFT JOIN LATERAL (
              SELECT r.rate FROM currency_exchange_rates r
               WHERE r.from_currency = i.currency AND r.to_currency = 'ETB'
                 AND r.rate_date <= p.payment_date
               ORDER BY r.rate_date DESC LIMIT 1
            ) fx ON i.currency <> 'ETB'`,
    journal: (row) => paymentTarget(row.payment_mode).journal,
    async lines(_conn, row, a) {
      const fx = paymentFxForRow(row);
      const lines = customerPaymentLines(row as any, a, fx);
      // An early-payment discount the payment settles: Dr Cash discount granted / Cr Receivable,
      // at the invoice's rate (that is how the receivable was booked). VAT is not changed.
      const discount = Number(row.discount_amount ?? 0);
      if (discount > 0 && row.document_type !== 'CRE') {
        const rate = String(row.currency ?? 'ETB') === 'ETB' ? 1 : Number(row.invoice_rate ?? 1);
        lines.push(...discountLines({ amount: Math.round(discount * rate * 100) / 100, isCustomer: true }, a, row.customer_id));
      }
      return lines;
    },
  },
  {
    model: 'vendor_bill',
    label: 'Vendor bills',
    // A bill with lines made into fixed assets gets a different version (the asset lines go to the
    // asset account), so making or removing an asset re-posts the bill; other bills keep theirs.
    sql: `SELECT b.id, b.name, b.bill_date::text AS date,
                 CASE WHEN ${VERSION('b', 'bill_date')} IS NULL THEN NULL
                      WHEN to_regclass('public.account_assets') IS NOT NULL AND EXISTS (
                        SELECT 1 FROM account_assets x WHERE x.vendor_bill_id = b.id AND x.state <> 'cancelled')
                      THEN ${VERSION('b', 'bill_date')} || '|assets:' || (
                        SELECT string_agg(x.vendor_bill_line_id::text || '=' || c.asset_account_id::text, ',' ORDER BY x.vendor_bill_line_id)
                          FROM account_assets x JOIN account_asset_categories c ON c.id = x.category_id
                         WHERE x.vendor_bill_id = b.id AND x.state <> 'cancelled')
                      ELSE ${VERSION('b', 'bill_date')} END AS version,
                 b.company_id, b.branch_id, b.vendor_id AS partner_id, b.vendor_id, b.amount_due, b.amount_withholding, b.amount_total,
                 COALESCE(b.document_type, 'BILL') AS document_type, b.currency,
                 COALESCE(bfx.rate, 1) AS exchange_rate
            FROM vendor_bills b
            LEFT JOIN LATERAL (
              SELECT r.rate FROM currency_exchange_rates r
               WHERE r.from_currency = b.currency AND r.to_currency = 'ETB'
                 AND r.rate_date <= b.bill_date
               ORDER BY r.rate_date DESC LIMIT 1
            ) bfx ON b.currency <> 'ETB'`,
    journal: () => 'PUR',
    async lines(conn, row, a, settings) {
      const perpetual = settings.inventory_valuation === 'perpetual' && !!settings.inventory_valuation_start
        && String(row.date) >= settings.inventory_valuation_start;
      const assets = String(row.version ?? '').includes('|assets:');
      const groups: TaxGroup[] = await conn.query(
        `SELECT l.tax_code, ($2::boolean AND COALESCE(p.product_type = 'storable', false)) AND x.asset_account IS NULL AS stock,
                x.asset_account, SUM(l.pre_tax_value) AS net, 0 AS excise, SUM(l.tax_amount) AS tax
           FROM vendor_bill_lines l LEFT JOIN products p ON p.id = l.product_id
           LEFT JOIN LATERAL (
             SELECT c.asset_account_id AS asset_account FROM account_assets a JOIN account_asset_categories c ON c.id = a.category_id
              WHERE $3::boolean AND a.vendor_bill_line_id = l.id AND a.state <> 'cancelled' LIMIT 1
           ) x ON true
          WHERE l.bill_id = $1 AND l.display_type IS NULL GROUP BY 1, 2, 3`,
        [row.id, perpetual, assets],
      );
      const fx = fxForDoc(row);
      return billLines(row as any, groups, a, fx);
    },
  },
  {
    model: 'vendor_bill_payment',
    label: 'Payments to vendors',
    sql: `SELECT p.id, COALESCE(p.name, b.name) AS name, p.payment_date::text AS date,
                 CASE WHEN p.state = 'posted' THEN 'v1|' || p.amount::text END AS version,
                 COALESCE(p.company_id, b.company_id) AS company_id, COALESCE(p.branch_id, b.branch_id) AS branch_id,
                 b.vendor_id AS partner_id, b.vendor_id, p.amount, p.payment_mode,
                 b.currency,
                 COALESCE(bfx.rate, 1) AS invoice_rate,
                 COALESCE(pfx.rate, bfx.rate, 1) AS payment_rate
            FROM vendor_bill_payments p JOIN vendor_bills b ON b.id = p.bill_id
            LEFT JOIN LATERAL (
              SELECT r.rate FROM currency_exchange_rates r
               WHERE r.from_currency = b.currency AND r.to_currency = 'ETB'
                 AND r.rate_date <= b.bill_date
               ORDER BY r.rate_date DESC LIMIT 1
            ) bfx ON b.currency <> 'ETB'
            LEFT JOIN LATERAL (
              SELECT r.rate FROM currency_exchange_rates r
               WHERE r.from_currency = b.currency AND r.to_currency = 'ETB'
                 AND r.rate_date <= p.payment_date
               ORDER BY r.rate_date DESC LIMIT 1
            ) pfx ON b.currency <> 'ETB'`,
    journal: (row) => paymentTarget(row.payment_mode).journal,
    async lines(_conn, row, a) {
      const fx = paymentFxForRow(row);
      return vendorPaymentLines(row as any, a, fx);
    },
  },
];

export interface SyncResult {
  posted: number;
  reversed: number;
  pending: Record<string, { to_post: number; to_reverse: number }>;
  problems: { model: string; id: string; name: string | null; problem: string }[];
}

/**
 * Invoicing <-> Accounting bridge (featureslist Part B): every posted invoice, credit note, bill
 * and payment from the start date on has one live journal entry; a document that is reset,
 * cancelled or changed gets its entry reversed and, when posted again, a new one. Runs every
 * minute (ENABLE_CRON) when the company has both modules and auto-post is on, and on demand.
 * Reads Invoicing's tables; Invoicing knows nothing about Accounting.
 */
@Injectable()
export class InvoicingAccountService {
  private readonly logger = new Logger(InvoicingAccountService.name);
  private running = false;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly ledger: LedgerService,
    @Optional() @InjectRepository(Tenant) private readonly tenants?: Repository<Tenant>,
  ) {}

  /** Both modules in the tenant's package (as ModuleSubscriptionGuard reads it); no package = allowed. */
  async bridgeActive(tenantId: string): Promise<boolean> {
    if (!this.tenants) return true;
    const t = await this.tenants.findOne({ where: { id: tenantId } as any }).catch(() => null);
    const feats = (t?.enabled_features ?? []).map((f) => String(f).toLowerCase().trim()).filter(Boolean);
    if (!feats.length || feats.includes('*')) return true;
    const open = withDependencies(feats);
    return open.has('accounting') && open.has('invoicing');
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
          const [ready] = await conn.query(`SELECT to_regclass('public.account_settings') IS NOT NULL AS ok`);
          if (!ready?.ok) continue;
          const r = await this.sync(conn, { auto: true });
          if (r.problems.length) this.logger.warn(`${t.slug}: ${r.problems.length} document(s) not posted, e.g. ${r.problems[0].problem}`);
        } catch (e: unknown) {
          this.logger.warn(`Accounting sync skipped for ${t.slug}: ${errorMessage(e)}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** On demand (Accounting -> Settings -> Post now), whatever auto-post says. */
  async syncNow(ctx: CatalogContext, dryRun = false): Promise<SyncResult> {
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as unknown as HookConnection;
    return this.sync(conn, { auto: false, dryRun, userId: ctx.user?.sub ?? null });
  }

  async sync(conn: HookConnection, opts: { auto: boolean; dryRun?: boolean; userId?: string | null }): Promise<SyncResult> {
    const result: SyncResult = { posted: 0, reversed: 0, pending: {}, problems: [] };
    const settingsRows: Row[] = await conn.query(`SELECT start_date::text AS start_date FROM account_settings`);
    if (!settingsRows.length) return result;
    const minStart = settingsRows.map((s) => day(s.start_date)!).sort()[0];
    const settingsCache = new Map<string, AccountingSettingsRow | null>();
    const settingsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!settingsCache.has(k)) settingsCache.set(k, await this.ledger.settings(conn, companyId));
      return settingsCache.get(k)!;
    };
    const accountsCache = new Map<string, Accounts | Error>();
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
      // Entries whose document changed, was reset or cancelled.
      const toReverse: Row[] = await conn.query(
        `WITH d AS (${src.sql}), l AS (${live})
         SELECT l.id, d.name, d.company_id FROM l LEFT JOIN d ON d.id = l.source_id
          WHERE d.id IS NULL OR d.version IS DISTINCT FROM l.source_version`,
      );
      // Documents in the ledger's time without their live entry.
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
          await conn.transaction((m) => this.ledger.reverse(m, r.id, today(), 'document changed or cancelled', opts.userId ?? null));
          result.reversed += 1;
        } catch (e: unknown) {
          result.problems.push({ model: src.model, id: r.id, name: r.name ?? null, problem: errorMessage(e) });
        }
      }
      for (const row of due) {
        try {
          const accounts = await accountsFor(row.company_id ?? null);
          if (accounts instanceof Error) throw accounts;
          const lines = await src.lines(conn, row, accounts, (await settingsFor(row.company_id ?? null))!);
          await conn.transaction((m) => this.ledger.record(m, {
            journalCode: src.journal(row),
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
          const problem = e instanceof UnbalancedDocument ? e.message : errorMessage(e);
          result.problems.push({ model: src.model, id: row.id, name: row.name ?? null, problem });
        }
      }
    }
    return result;
  }
}

export const INVOICING_ACCOUNT_SOURCES = SOURCES.map((s) => ({ model: s.model, label: s.label }));
