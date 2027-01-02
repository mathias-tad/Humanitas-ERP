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
import { defaultPayrollMappings, payrollLines, salaryPaymentLines, type PayrollMapping, type PayrollTotals, type SalaryPaymentAccounts } from './payroll-account.rules';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v ? (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10) : null);

const SOURCE_MODEL = 'payroll_run';
const SALARY_PAYMENT_MODEL = 'payroll_salary_payment';
const JOURNAL_CODE = 'PAY';

const SOURCE_SQL = `SELECT r.id,
       'Payroll ' || r.month || '/' || r.year AS name,
       -- Booked on the last day of the payroll month (accrual), not the day it was run.
       (CASE WHEN r.month BETWEEN 1 AND 12 AND r.year BETWEEN 1900 AND 2200
             THEN (make_date(r.year, r.month, 1) + interval '1 month - 1 day')::date
             ELSE COALESCE(r.completed_at, r.run_at)::date END)::text AS date,
       CASE WHEN r.status = 'completed'
            THEN 'v1|' || r.total_gross::text || '|' || r.total_net::text END AS version,
       r.company_id, r.branch_id
  FROM payroll_runs r`;

export interface PayrollSyncResult {
  posted: number;
  reversed: number;
  salary_payments: { posted: number; reversed: number };
  pending: { to_post: number; to_reverse: number };
  problems: { id: string; name: string | null; problem: string }[];
}

/**
 * Payroll <-> Accounting bridge (payroll_account; featureslist §6): every completed payroll run
 * from the accounting start date has one live journal entry, built from the
 * account_payroll_bridge_mappings the accountant configures. When a run is re-processed (totals
 * change → version changes), the old entry is reversed and a new one posted. Runs every minute
 * (ENABLE_CRON) when the tenant has both HRMS and Accounting, and on demand.
 */
@Injectable()
export class PayrollAccountService {
  private readonly logger = new Logger(PayrollAccountService.name);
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
    return open.has('accounting') && open.has('hrms');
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
                AND to_regclass('public.payroll_runs') IS NOT NULL AS ok`,
          );
          if (!ready?.ok) continue;
          const r = await this.sync(conn, { auto: true });
          if (r.problems.length) this.logger.warn(`${t.slug}: ${r.problems.length} payroll posting(s) failed, e.g. ${r.problems[0].problem}`);
        } catch (e: unknown) {
          this.logger.warn(`Payroll accounting skipped for ${t.slug}: ${errorMessage(e)}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  async syncNow(ctx: CatalogContext, dryRun = false): Promise<PayrollSyncResult> {
    const conn = (await this.databaseService.getTenantConnectionById(ctx.tenantId)) as unknown as HookConnection;
    return this.sync(conn, { auto: false, dryRun, userId: ctx.user?.sub ?? null });
  }

  async sync(conn: HookConnection, opts: { auto: boolean; dryRun?: boolean; userId?: string | null }): Promise<PayrollSyncResult> {
    const result: PayrollSyncResult = { posted: 0, reversed: 0, salary_payments: { posted: 0, reversed: 0 }, pending: { to_post: 0, to_reverse: 0 }, problems: [] };
    const settingsRows: Row[] = await conn.query(`SELECT start_date::text AS start_date FROM account_settings`);
    if (!settingsRows.length) return result;
    const minStart = settingsRows.map((s) => day(s.start_date)!).sort()[0];

    const settingsCache = new Map<string, AccountingSettingsRow | null>();
    const settingsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!settingsCache.has(k)) settingsCache.set(k, await this.ledger.settings(conn, companyId));
      return settingsCache.get(k)!;
    };

    const live = `SELECT id, source_id, source_version FROM journal_entries
                   WHERE source_model = '${SOURCE_MODEL}' AND state = 'posted'
                     AND reversed_entry_id IS NULL AND reversed_by_id IS NULL`;

    const toReverse: Row[] = await conn.query(
      `WITH d AS (${SOURCE_SQL}), l AS (${live})
       SELECT l.id, d.name, d.company_id FROM l LEFT JOIN d ON d.id = l.source_id
        WHERE d.id IS NULL OR d.version IS DISTINCT FROM l.source_version`,
    );
    const toPost: Row[] = await conn.query(
      `WITH d AS (${SOURCE_SQL}), l AS (${live})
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
    result.pending = { to_post: due.length, to_reverse: reverseDue.length };
    if (opts.dryRun) return result;

    for (const r of reverseDue) {
      try {
        await conn.transaction((m) => this.ledger.reverse(m, r.id, today(), 'payroll run changed or cancelled', opts.userId ?? null));
        result.reversed += 1;
      } catch (e: unknown) {
        result.problems.push({ id: r.id, name: r.name ?? null, problem: errorMessage(e) });
      }
    }

    const mappingsCache = new Map<string, PayrollMapping[]>();
    const mappingsFor = async (companyId: string | null): Promise<PayrollMapping[]> => {
      const k = companyId ?? '';
      if (!mappingsCache.has(k)) {
        const rows: Row[] = await conn.query(
          `SELECT component_key, debit_account_id, credit_account_id
             FROM account_payroll_bridge_mappings
            WHERE is_active AND company_id IS NOT DISTINCT FROM $1`,
          [companyId],
        );
        mappingsCache.set(k, rows.map((r) => ({
          component_key: r.component_key,
          debit_account_id: r.debit_account_id ?? null,
          credit_account_id: r.credit_account_id ?? null,
        })));
      }
      return mappingsCache.get(k)!;
    };

    for (const row of due) {
      try {
        const mappings = await mappingsFor(row.company_id ?? null);
        if (!mappings.length) {
          // No mappings set up: the chart's payroll defaults (6200/6210 expense, 2300/2310/2320 payables).
          let d: Record<string, string> | null = null;
          let why = '';
          try { d = (await this.ledger.defaults(conn, row.company_id ?? null)) as unknown as Record<string, string>; } catch (e) { why = `: ${errorMessage(e)}`; }
          if (!d?.salary_expense || !d?.salary_payable || !d?.pension_payable || !d?.employee_tax_payable || !d?.pension_employer_expense) {
            result.problems.push({ id: row.id, name: row.name, problem: `No payroll accounts: set the payroll mappings or the payroll default accounts${why}` });
            continue;
          }
          mappings.push(...defaultPayrollMappings(d));
        }
        const totals = await this.aggregateTotals(conn, row.id);
        const lines = payrollLines(totals, mappings);
        if (!lines.length) {
          result.problems.push({ id: row.id, name: row.name, problem: 'Payroll mappings produced no journal lines' });
          continue;
        }
        await conn.transaction((m) => this.ledger.record(m, {
          journalCode: JOURNAL_CODE,
          date: day(row.date)!,
          ref: row.name,
          partnerId: null,
          companyId: row.company_id ?? null,
          branchId: row.branch_id ?? null,
          lines,
          source: { model: SOURCE_MODEL, id: row.id, version: row.version },
          userId: opts.userId ?? null,
        }));
        result.posted += 1;
      } catch (e: any) {
        if (e?.code === '23505') continue;
        result.problems.push({ id: row.id, name: row.name ?? null, problem: errorMessage(e) });
      }
    }

    // Salary bank payments: Dr Salaries payable / Cr Bank when confirmed.
    const [hasSalaryCol] = await conn.query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'payroll_runs' AND column_name = 'salary_payment_status'`,
    );
    if (hasSalaryCol) {
      const sp = await this.syncSalaryPayments(conn, opts);
      result.salary_payments = { posted: sp.posted, reversed: sp.reversed };
      result.problems.push(...sp.problems);
    }
    return result;
  }

  async syncSalaryPayments(conn: HookConnection, opts: { auto: boolean; dryRun?: boolean; userId?: string | null }): Promise<{ posted: number; reversed: number; problems: { id: string; name: string | null; problem: string }[] }> {
    const result = { posted: 0, reversed: 0, problems: [] as { id: string; name: string | null; problem: string }[] };
    const settingsRows: Row[] = await conn.query(`SELECT start_date::text AS start_date FROM account_settings`);
    if (!settingsRows.length) return result;
    const minStart = settingsRows.map((s) => day(s.start_date)!).sort()[0];

    const settingsCache = new Map<string, AccountingSettingsRow | null>();
    const settingsFor = async (companyId: string | null) => {
      const k = companyId ?? '';
      if (!settingsCache.has(k)) settingsCache.set(k, await this.ledger.settings(conn, companyId));
      return settingsCache.get(k)!;
    };

    const salaryPaymentSql = `SELECT r.id,
           'Salary payment ' || r.month || '/' || r.year AS name,
           r.salary_payment_date::text AS date,
           CASE WHEN r.salary_payment_status = 'paid'
                THEN 'v1|' || r.total_net::text END AS version,
           r.company_id, r.branch_id, r.total_net, r.salary_payment_bank_account_id
      FROM payroll_runs r
     WHERE r.salary_payment_status = 'paid' AND r.salary_payment_date IS NOT NULL`;

    const live = `SELECT id, source_id, source_version FROM journal_entries
                   WHERE source_model = '${SALARY_PAYMENT_MODEL}' AND state = 'posted'
                     AND reversed_entry_id IS NULL AND reversed_by_id IS NULL`;

    const toReverse: Row[] = await conn.query(
      `WITH d AS (${salaryPaymentSql}), l AS (${live})
       SELECT l.id, d.name, d.company_id FROM l LEFT JOIN d ON d.id = l.source_id
        WHERE d.id IS NULL OR d.version IS DISTINCT FROM l.source_version`,
    );
    const toPost: Row[] = await conn.query(
      `WITH d AS (${salaryPaymentSql}), l AS (${live})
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
    if (opts.dryRun) return result;

    for (const row of reverseDue) {
      try {
        await conn.transaction((m) => this.ledger.reverse(m, row.id, today(), 'salary payment changed', opts.userId ?? null));
        result.reversed += 1;
      } catch (e: unknown) {
        result.problems.push({ id: row.id, name: row.name ?? null, problem: errorMessage(e) });
      }
    }
    for (const row of due) {
      try {
        let d: Record<string, string> | null = null;
        try { d = (await this.ledger.defaults(conn, row.company_id ?? null)) as unknown as Record<string, string>; } catch { /* */ }
        const salaryPayable = d?.salary_payable;
        const bankAccount = row.salary_payment_bank_account_id ?? d?.bank;
        if (!salaryPayable || !bankAccount) {
          result.problems.push({ id: row.id, name: row.name, problem: 'Missing salary_payable or bank default account' });
          continue;
        }
        const accounts: SalaryPaymentAccounts = { salary_payable: salaryPayable, bank: bankAccount };
        const lines = salaryPaymentLines(Number(row.total_net), accounts);
        if (!lines.length) continue;
        await conn.transaction((m) => this.ledger.record(m, {
          journalCode: 'BNK',
          date: day(row.date)!,
          ref: row.name,
          partnerId: null,
          companyId: row.company_id ?? null,
          branchId: row.branch_id ?? null,
          lines,
          source: { model: SALARY_PAYMENT_MODEL, id: row.id, version: row.version },
          userId: opts.userId ?? null,
        }));
        result.posted += 1;
      } catch (e: any) {
        if (e?.code === '23505') continue;
        result.problems.push({ id: row.id, name: row.name ?? null, problem: errorMessage(e) });
      }
    }
    return result;
  }

  private async aggregateTotals(conn: HookConnection, runId: string): Promise<PayrollTotals> {
    const [row]: Row[] = await conn.query(
      `SELECT COALESCE(SUM(gross_salary), 0)       AS salary_expense,
              COALESCE(SUM(income_tax), 0)          AS income_tax,
              COALESCE(SUM(pension_employee), 0)     AS pension_employee,
              COALESCE(SUM(pension_employer), 0)     AS pension_employer,
              COALESCE(SUM(loan_deduction), 0)       AS loan_deduction,
              -- Everything else withheld from gross (late penalties and other deductions), so the entry balances.
              COALESCE(SUM(total_deductions - income_tax - pension_employee - loan_deduction), 0) AS other_deductions,
              COALESCE(SUM(net_salary), 0)           AS net_salary
         FROM payroll_items WHERE payroll_run_id = $1`,
      [runId],
    );
    return {
      salary_expense: Number(row.salary_expense),
      income_tax: Number(row.income_tax),
      pension_employee: Number(row.pension_employee),
      pension_employer: Number(row.pension_employer),
      loan_deduction: Number(row.loan_deduction),
      other_deductions: Number(row.other_deductions),
      net_salary: Number(row.net_salary),
    };
  }
}
