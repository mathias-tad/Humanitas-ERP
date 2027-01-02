import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import type { CatalogContext } from '../../../common/records/record-context';
import { companyFilter, resolveCompanyScope, type CompanyScope } from '../../../common/records/record-scope';
import { csvCell } from '../../../common/records/csv';
import { ZipWriter } from '../../../common/files/zip';

type Row = Record<string, any>;
type Queryable = { query: (sql: string, params?: unknown[]) => Promise<any> };

/** Columns never exported: secrets, password and PIN hashes, tokens, encrypted keys. */
export const SECRET_COLUMN = /(password|passphrase|secret|token|api_?key|private_key|_enc$|encrypted|(^|_)pin($|_)|pin_hash|code_hash|(^|_)otp($|_)|refresh|(^|_)salt($|_)|totp|mfa|credential|signing_key|webhook_key|access_key|(^|_)hash$|auth_header|authorization|(^|_)pass($|_))/i;
/** Tables left out of the taxpayer export: sessions and one-time codes, migration bookkeeping. */
export const SKIPPED_TABLES = /^(migrations|tenant_migrations|typeorm_metadata|user_sessions|refresh_tokens|password_resets|eims_credential_codes|otp_codes|.*_tokens)$/;

/** The documents MoR registers, with the date each is filtered on. */
const AUDIT_DOCUMENTS: Array<{ file: string; table: string; date: string; where: string }> = [
  { file: 'invoices.csv', table: 'invoices', date: 'invoice_date', where: `(t.irn IS NOT NULL OR t.eims_status IS NOT NULL)` },
  { file: 'receipts.csv', table: 'invoice_payments', date: 'payment_date', where: `(t.rrn IS NOT NULL OR t.eims_status IS NOT NULL)` },
  { file: 'pos_orders.csv', table: 'pos_order', date: 'date_order', where: `(t.irn IS NOT NULL OR t.eims_status IS NOT NULL)` },
  { file: 'withholding_certificates.csv', table: 'withholding_certificates', date: 'certificate_date', where: `(t.rrn IS NOT NULL OR t.eims_status IS NOT NULL)` },
];

const MAX_PERIOD_DAYS = 3700; // about ten years
const PAGE = 5000;

function csv(rows: Row[], columns: string[]): string {
  return [columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))].join('\r\n') + '\r\n';
}

/**
 * Exports for MoR auditors (accreditation 5.1.2.3, with the retention period 5.1.2.4) and the
 * taxpayer's full data export (SaaS 5.2.3). Both are ZIP files with a manifest listing every file's
 * SHA-256, and both are recorded in the e-invoicing audit log.
 */
@Injectable()
export class EimsExportsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn: conn as unknown as Queryable, scope };
  }

  private async columns(conn: Queryable, table: string): Promise<string[]> {
    const rows: Row[] = await conn.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`,
      [table],
    );
    return rows.map((r) => String(r.column_name)).filter((c) => !SECRET_COLUMN.test(c));
  }

  private async log(conn: Queryable, ctx: CatalogContext, action: string, message: string, companyId: string | null) {
    await conn.query(
      `INSERT INTO eims_audit_log (action, success, message, user_id, company_id) VALUES ($1, true, $2, $3, $4)`,
      [action, message.slice(0, 500), ctx.user?.sub ?? null, companyId],
    ).catch(() => undefined);
  }

  /** Rows of one table in pages, with the company filter when the table has company_id. */
  private async rowsOf(conn: Queryable, table: string, cols: string[], scope: CompanyScope, extra = '', extraParams: unknown[] = []): Promise<Row[]> {
    const params: unknown[] = [...extraParams];
    const conds: string[] = [];
    if (extra) conds.push(extra);
    if (cols.includes('company_id')) {
      const f = companyFilter(scope, 't', params.length + 1);
      if (f) { conds.push(f.sql); params.push(f.param); }
    }
    // A stable order for paging: created_at then id where both exist, else id, else the row's place.
    const order = cols.includes('created_at') && cols.includes('id') ? 't.created_at, t.id' : cols.includes('id') ? 't.id' : 't.ctid';
    const select = cols.map((c) => `t."${c.replace(/"/g, '""')}"`).join(', ');
    const out: Row[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const page: Row[] = await conn.query(
        `SELECT ${select} FROM "${table}" t ${conds.length ? `WHERE ${conds.join(' AND ')}` : ''} ORDER BY ${order} LIMIT ${PAGE} OFFSET ${offset}`,
        params,
      );
      out.push(...page);
      if (page.length < PAGE) break;
    }
    return out;
  }

  async settingsFor(conn: Queryable, scope: CompanyScope): Promise<Row | null> {
    const params: unknown[] = [];
    const f = companyFilter(scope, 's', 1);
    if (f) params.push(f.param);
    const [s] = await conn.query(
      `SELECT s.seller_tin, s.seller_legal_name, s.system_number, s.retention_years, s.company_id FROM eims_settings s
        ${f ? `WHERE ${f.sql}` : ''} ORDER BY (s.company_id IS NULL) LIMIT 1`,
      params,
    ).catch(() => []);
    return s ?? null;
  }

  /**
   * Everything an MoR auditor asks for over a period: the registered documents, every exchange
   * with MoR (requests and answers, secrets never stored), cancellations and the counter chains.
   */
  async auditorExport(ctx: CatalogContext, q: { from: string; to: string }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(q.from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(q.to ?? '')) throw new BadRequestException('Give the period as from and to dates (YYYY-MM-DD)');
    if (q.from > q.to) throw new BadRequestException('The start of the period is after its end');
    const days = (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000;
    if (days > MAX_PERIOD_DAYS) throw new BadRequestException('Export at most ten years at a time');
    const { conn, scope } = await this.open(ctx);
    const s = await this.settingsFor(conn, scope);
    const zip = new ZipWriter();
    const counts: Record<string, number> = {};
    for (const d of AUDIT_DOCUMENTS) {
      const cols = await this.columns(conn, d.table);
      if (!cols.length || !cols.includes(d.date)) continue;
      const rows = await this.rowsOf(conn, d.table, cols, scope, `${d.where} AND t."${d.date}"::date BETWEEN $1::date AND $2::date`, [q.from, q.to]);
      zip.add(d.file, csv(rows, cols));
      counts[d.file] = rows.length;
    }
    // Every exchange with MoR, one JSON object per line (request and response as MoR saw them).
    const logCols = await this.columns(conn, 'eims_audit_log');
    const log = await this.rowsOf(conn, 'eims_audit_log', logCols, scope, `t.created_at::date BETWEEN $1::date AND $2::date`, [q.from, q.to]);
    zip.add('mor_exchange_log.jsonl', log.map((r) => JSON.stringify(r)).join('\n') + (log.length ? '\n' : ''));
    counts['mor_exchange_log.jsonl'] = log.length;
    for (const t of ['eims_cancel_requests', 'eims_chain_state', 'eims_source_systems']) {
      const cols = await this.columns(conn, t);
      if (!cols.length) continue;
      const where = t === 'eims_cancel_requests' ? `t.created_at::date BETWEEN $1::date AND $2::date` : '';
      const rows = await this.rowsOf(conn, t, cols, scope, where, where ? [q.from, q.to] : []);
      zip.add(`${t.replace(/^eims_/, '')}.csv`, csv(rows, cols));
      counts[`${t.replace(/^eims_/, '')}.csv`] = rows.length;
    }
    const retention = Number(s?.retention_years ?? 10);
    const manifest = {
      export: 'MoR e-invoicing audit export',
      taxpayer: { tin: s?.seller_tin ?? null, legal_name: s?.seller_legal_name ?? null, system_number: s?.system_number ?? null },
      period: { from: q.from, to: q.to },
      generated_at: new Date().toISOString(),
      generated_by: ctx.user?.sub ?? null,
      retention: `Registered documents and the MoR exchange log are kept unchanged for at least ${retention} years and cannot be deleted (the database refuses it).`,
      rows: counts,
      files: zip.hashes,
    };
    zip.add('manifest.json', JSON.stringify(manifest, null, 2));
    await this.log(conn, ctx, 'audit_export', `Audit export ${q.from} to ${q.to}: ${Object.values(counts).reduce((a, b) => a + b, 0)} rows`, s?.company_id ?? null);
    const tin = String(s?.seller_tin ?? 'taxpayer').replace(/[^0-9A-Za-z]/g, '');
    return { name: `mor-audit-${tin}-${q.from}-to-${q.to}.zip`, body: zip.finish() };
  }

  /**
   * The taxpayer's whole data set, every table as CSV, so they can leave (SaaS 5.2.3). Only someone
   * who sees every company of the account may export it; secrets are never included.
   */
  async taxpayerExport(ctx: CatalogContext) {
    const { conn, scope } = await this.open(ctx);
    if (scope.companyIds !== null || scope.branchIds) {
      throw new ForbiddenException('The full data export covers every company and branch; ask someone who sees them all (an administrator) to run it');
    }
    const tables: Row[] = await conn.query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
    );
    const zip = new ZipWriter();
    const counts: Record<string, number> = {};
    for (const { table_name } of tables) {
      const t = String(table_name);
      if (SKIPPED_TABLES.test(t)) continue;
      const cols = await this.columns(conn, t);
      if (!cols.length) continue;
      const rows = await this.rowsOf(conn, t, cols, scope);
      zip.add(`tables/${t}.csv`, csv(rows, cols));
      counts[t] = rows.length;
    }
    const manifest = {
      export: 'Full taxpayer data export',
      generated_at: new Date().toISOString(),
      generated_by: ctx.user?.sub ?? null,
      note: 'Every table of the account as CSV (UTF-8). Passwords, keys, tokens and other secrets are left out. Uploaded files are not included; download them from their records.',
      rows: counts,
      files: zip.hashes,
    };
    zip.add('manifest.json', JSON.stringify(manifest, null, 2));
    await this.log(conn, ctx, 'taxpayer_export', `Full data export: ${Object.keys(counts).length} tables`, null);
    return { name: `data-export-${new Date().toISOString().slice(0, 10)}.zip`, body: zip.finish() };
  }
}
