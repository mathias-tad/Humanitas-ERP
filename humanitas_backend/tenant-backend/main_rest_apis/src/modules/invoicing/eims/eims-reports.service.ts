import { BadRequestException, Injectable } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { DatabaseService } from '../../database/database.service';
import type { CatalogContext } from '../../../common/records/record-context';
import { companyFilter, resolveCompanyScope } from '../../../common/records/record-scope';
import { csvCell } from '../../../common/records/csv';
import type { EimsDailyQueryDto, EimsRegisterQueryDto } from './eims.dto';

type Row = Record<string, any>;

/** MoR's day: documents are dated in Ethiopian time (UTC+3), so days are counted there. */
export const MOR_TIME_ZONE = 'Africa/Addis_Ababa';

/** The day a document belongs to: the date it was sent to MoR with, else when it was posted. */
const DOC_DAY = `((COALESCE(i.eims_document_date, i.posted_at) AT TIME ZONE '${MOR_TIME_ZONE}')::date)`;
const RCT_DAY = `((COALESCE(p.eims_registered_at, p.created_at) AT TIME ZONE '${MOR_TIME_ZONE}')::date)`;

export const REGISTER_STATUSES = ['registered', 'ready', 'pending', 'queued', 'refused', 'cancelled'] as const;
const DOC_LABEL: Record<string, string> = { INV: 'Invoice', CRE: 'Credit note', DEB: 'Debit note' };
const STATUS_LABEL: Record<string, string> = {
  registered: 'Registered', ready: 'Waiting to be sent', pending: 'Sending', queued: 'In the WORM queue', refused: 'Refused by MoR', cancelled: 'Cancelled at MoR',
};

/** A bigint column (node-postgres gives text) as a number. */
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const n2 = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;

/** Today in Ethiopian time, as YYYY-MM-DD. */
export function morToday(now = new Date()): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

/**
 * The e-invoice register and the daily X/Z summary per source system (featureslist §39 "Audit,
 * Reporting & Data Access"; accreditation 5.1.2.3): every document sent to MoR with its IRN,
 * status and QR, and for a day the counts and amounts per document type, the tax per tax code,
 * the receipts per payment mode, the first and last counter and IRN, and what still waits.
 * A day that has ended is a Z report (closed); today is an X report (running).
 */
@Injectable()
export class EimsReportsService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /** WHERE clause and parameters of the register (shared by the list and the export). */
  private registerWhere(scope: Parameters<typeof companyFilter>[0], q: EimsRegisterQueryDto) {
    const f = companyFilter(scope, 'i', 1);
    if (q.from && q.to && q.from > q.to) throw new BadRequestException('The start date is after the end date');
    const status = q.status === 'cancelled' ? null : q.status ?? null;
    const params: unknown[] = [f?.param ?? null, q.from ?? null, q.to ?? null, status, q.document_type ?? null, q.system_number ?? null,
      q.search ? `%${q.search.trim()}%` : null, q.status === 'cancelled'];
    const where = `WHERE ${f ? f.sql : '$1::uuid[] IS NULL'}
        AND i.state IN ('posted', 'cancel') AND i.eims_status IS NOT NULL AND i.eims_status <> 'not_required'
        AND ($2::date IS NULL OR ${DOC_DAY} >= $2::date)
        AND ($3::date IS NULL OR ${DOC_DAY} <= $3::date)
        AND ($4::text IS NULL OR (i.eims_status = $4 AND i.eims_cancelled_at IS NULL))
        AND ($5::text IS NULL OR i.document_type = $5)
        AND ($6::text IS NULL OR i.eims_system_number = $6)
        AND ($7::text IS NULL OR i.name ILIKE $7 OR i.irn ILIKE $7 OR i.customer_name ILIKE $7 OR i.customer_tin ILIKE $7 OR i.eims_document_number ILIKE $7)
        AND (NOT $8::boolean OR i.eims_cancelled_at IS NOT NULL)`;
    return { where, params };
  }

  async register(ctx: CatalogContext, q: EimsRegisterQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const { where, params } = this.registerWhere(scope, q);
    const limit = Math.min(q.limit ?? 50, 200);
    const page = q.page ?? 1;
    const [sum] = await conn.query(
      `SELECT count(*)::int AS documents,
              COALESCE(SUM(CASE WHEN i.document_type = 'CRE' THEN -i.amount_untaxed ELSE i.amount_untaxed END) FILTER (WHERE i.irn IS NOT NULL AND i.eims_cancelled_at IS NULL), 0) AS untaxed,
              COALESCE(SUM(CASE WHEN i.document_type = 'CRE' THEN -i.amount_tax ELSE i.amount_tax END) FILTER (WHERE i.irn IS NOT NULL AND i.eims_cancelled_at IS NULL), 0) AS tax,
              COALESCE(SUM(CASE WHEN i.document_type = 'CRE' THEN -i.amount_total ELSE i.amount_total END) FILTER (WHERE i.irn IS NOT NULL AND i.eims_cancelled_at IS NULL), 0) AS total
         FROM invoices i ${where}`,
      params,
    );
    const data: Row[] = await conn.query(
      `SELECT i.id, i.name, i.document_type, i.transaction_type, i.customer_name, i.customer_tin, i.currency,
              i.amount_untaxed, i.amount_tax, i.amount_total, i.irn, i.invoice_counter::int AS invoice_counter, i.eims_document_number, i.eims_system_number,
              i.eims_document_date, i.eims_ack_date, i.posted_at, i.eims_error_code, i.eims_error_message, i.eims_cancelled_at,
              CASE WHEN i.eims_cancelled_at IS NOT NULL THEN 'cancelled' ELSE i.eims_status END AS status,
              (i.eims_signed_qr IS NOT NULL) AS has_qr, ${DOC_DAY} AS mor_day
         FROM invoices i ${where}
        ORDER BY COALESCE(i.eims_document_date, i.posted_at) DESC, i.invoice_counter DESC NULLS LAST
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      data: data.map((r) => ({ ...r, mor_day: r.mor_day ? dayOf(r.mor_day) : null })),
      meta: { page, limit, total: Number(sum.documents) },
      totals: { untaxed: n2(sum.untaxed), tax: n2(sum.tax), total: n2(sum.total) },
    };
  }

  /** The register as CSV or Excel (the same filters, at most 10,000 documents, formulas neutralised). */
  async registerExport(ctx: CatalogContext, q: EimsRegisterQueryDto, format: 'csv' | 'xlsx') {
    const { conn, scope } = await this.open(ctx);
    const { where, params } = this.registerWhere(scope, q);
    const rows: Row[] = await conn.query(
      `SELECT i.name, i.document_type, i.transaction_type, i.customer_name, i.customer_tin, i.currency, i.amount_untaxed, i.amount_tax, i.amount_total,
              i.irn, i.invoice_counter, i.eims_document_number, i.eims_system_number, i.eims_document_date, i.eims_ack_date, i.eims_error_code,
              i.eims_error_message, CASE WHEN i.eims_cancelled_at IS NOT NULL THEN 'cancelled' ELSE i.eims_status END AS status, ${DOC_DAY} AS mor_day
         FROM invoices i ${where}
        ORDER BY COALESCE(i.eims_document_date, i.posted_at), i.invoice_counter NULLS LAST LIMIT 10000`,
      params,
    );
    const head = ['MoR date', 'Document', 'Type', 'Transaction type', 'Buyer', 'Buyer TIN', 'Currency', 'Before tax', 'Tax', 'Total',
      'Status', 'IRN', 'Invoice counter', 'MoR document number', 'Source system', 'Sent at', 'Acknowledged at', 'MoR code', 'MoR message'];
    const time = (v: unknown) => (v ? new Date(v as string).toISOString().replace('T', ' ').slice(0, 19) : '');
    const lines = rows.map((r) => [dayOf(r.mor_day), r.name, DOC_LABEL[r.document_type] ?? r.document_type, r.transaction_type, r.customer_name, r.customer_tin,
      r.currency, n2(r.amount_untaxed), n2(r.amount_tax), n2(r.amount_total), STATUS_LABEL[r.status] ?? r.status, r.irn, r.invoice_counter,
      r.eims_document_number, r.eims_system_number, time(r.eims_document_date), time(r.eims_ack_date), r.eims_error_code, r.eims_error_message]);
    return tableFile(head, lines, `e-invoice-register-${q.from ?? 'start'}-${q.to ?? morToday()}`, 'E-invoice register', format);
  }

  /**
   * The X (today, running) or Z (a past day, closed) summary of one MoR day, per source system.
   * Credit notes reduce the net; cancelled documents are counted apart and not in the net.
   */
  async daily(ctx: CatalogContext, q: EimsDailyQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const day = q.date ?? morToday();
    const today = morToday();
    if (day > today) throw new BadRequestException('That day has not started yet');
    const fi = companyFilter(scope, 'i', 1);
    const fp = companyFilter(scope, 'p', 1);
    const sys = q.system_number ?? null;
    const docs: Row[] = await conn.query(
      `SELECT COALESCE(i.eims_system_number, '—') AS system_number, i.document_type,
              count(*) FILTER (WHERE i.irn IS NOT NULL AND i.eims_cancelled_at IS NULL)::int AS registered,
              COALESCE(SUM(i.amount_untaxed) FILTER (WHERE i.irn IS NOT NULL AND i.eims_cancelled_at IS NULL), 0) AS untaxed,
              COALESCE(SUM(i.amount_tax) FILTER (WHERE i.irn IS NOT NULL AND i.eims_cancelled_at IS NULL), 0) AS tax,
              COALESCE(SUM(i.amount_total) FILTER (WHERE i.irn IS NOT NULL AND i.eims_cancelled_at IS NULL), 0) AS total,
              count(*) FILTER (WHERE i.eims_cancelled_at IS NOT NULL)::int AS cancelled,
              COALESCE(SUM(i.amount_total) FILTER (WHERE i.eims_cancelled_at IS NOT NULL), 0) AS cancelled_total,
              count(*) FILTER (WHERE i.irn IS NULL AND i.eims_status = 'ready')::int AS ready,
              count(*) FILTER (WHERE i.irn IS NULL AND i.eims_status IN ('queued', 'pending'))::int AS queued,
              count(*) FILTER (WHERE i.irn IS NULL AND i.eims_status = 'refused')::int AS refused,
              MIN(i.invoice_counter) FILTER (WHERE i.irn IS NOT NULL) AS first_counter,
              MAX(i.invoice_counter) FILTER (WHERE i.irn IS NOT NULL) AS last_counter
         FROM invoices i
        WHERE ${fi ? fi.sql : '$1::uuid[] IS NULL'} AND i.state IN ('posted', 'cancel')
          AND i.eims_status IS NOT NULL AND i.eims_status <> 'not_required'
          AND ${DOC_DAY} = $2::date AND ($3::text IS NULL OR i.eims_system_number = $3)
        GROUP BY 1, 2 ORDER BY 1, 2`,
      [fi?.param ?? null, day, sys],
    );
    const chainEnds: Row[] = await conn.query(
      `SELECT DISTINCT ON (COALESCE(i.eims_system_number, '—'), first) COALESCE(i.eims_system_number, '—') AS system_number, first, i.irn, i.name, i.invoice_counter
         FROM invoices i, (VALUES (true), (false)) AS e(first)
        WHERE ${fi ? fi.sql : '$1::uuid[] IS NULL'} AND i.irn IS NOT NULL AND ${DOC_DAY} = $2::date AND ($3::text IS NULL OR i.eims_system_number = $3)
        ORDER BY COALESCE(i.eims_system_number, '—'), first,
                 CASE WHEN first THEN i.invoice_counter END ASC NULLS LAST, CASE WHEN NOT first THEN i.invoice_counter END DESC NULLS LAST`,
      [fi?.param ?? null, day, sys],
    );
    const taxes: Row[] = await conn.query(
      `SELECT COALESCE(i.eims_system_number, '—') AS system_number, COALESCE(l.tax_code, 'none') AS tax_code,
              COALESCE(SUM(CASE WHEN i.document_type = 'CRE' THEN -l.pre_tax_value ELSE l.pre_tax_value END), 0) AS base,
              COALESCE(SUM(CASE WHEN i.document_type = 'CRE' THEN -l.tax_amount ELSE l.tax_amount END), 0) AS tax
         FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id AND l.display_type IS NULL
        WHERE ${fi ? fi.sql : '$1::uuid[] IS NULL'} AND i.irn IS NOT NULL AND i.eims_cancelled_at IS NULL
          AND ${DOC_DAY} = $2::date AND ($3::text IS NULL OR i.eims_system_number = $3)
        GROUP BY 1, 2 ORDER BY 1, 2`,
      [fi?.param ?? null, day, sys],
    );
    const receipts: Row[] = await conn.query(
      `SELECT COALESCE(i.eims_system_number, '—') AS system_number, p.payment_mode,
              count(*) FILTER (WHERE p.rrn IS NOT NULL)::int AS registered,
              COALESCE(SUM(p.amount) FILTER (WHERE p.rrn IS NOT NULL), 0) AS collected,
              count(*) FILTER (WHERE p.rrn IS NULL AND p.eims_status IN ('ready', 'pending', 'queued'))::int AS waiting,
              count(*) FILTER (WHERE p.rrn IS NULL AND p.eims_status = 'refused')::int AS refused
         FROM invoice_payments p JOIN invoices i ON i.id = p.invoice_id
        WHERE ${fp ? fp.sql : '$1::uuid[] IS NULL'} AND p.state = 'posted' AND p.eims_status IS NOT NULL AND p.eims_status <> 'not_required'
          AND ${RCT_DAY} = $2::date AND ($3::text IS NULL OR i.eims_system_number = $3)
        GROUP BY 1, 2 ORDER BY 1, 2`,
      [fp?.param ?? null, day, sys],
    );
    const systems = new Map<string, Row>();
    const sysRow = (s: string) => {
      if (!systems.has(s)) {
        systems.set(s, { system_number: s === '—' ? null : s, documents: [], taxes: [], receipts: [],
          totals: { registered: 0, net_untaxed: 0, net_tax: 0, net_total: 0, cancelled: 0, ready: 0, queued: 0, refused: 0, collected: 0 },
          first: null, last: null });
      }
      return systems.get(s)!;
    };
    for (const d of docs) {
      const s = sysRow(d.system_number);
      const sign = d.document_type === 'CRE' ? -1 : 1;
      s.documents.push({ document_type: d.document_type, label: DOC_LABEL[d.document_type] ?? d.document_type, registered: d.registered,
        untaxed: n2(d.untaxed), tax: n2(d.tax), total: n2(d.total), cancelled: d.cancelled, cancelled_total: n2(d.cancelled_total),
        ready: d.ready, queued: d.queued, refused: d.refused, first_counter: numOrNull(d.first_counter), last_counter: numOrNull(d.last_counter) });
      s.totals.registered += d.registered;
      s.totals.net_untaxed = n2(s.totals.net_untaxed + sign * n2(d.untaxed));
      s.totals.net_tax = n2(s.totals.net_tax + sign * n2(d.tax));
      s.totals.net_total = n2(s.totals.net_total + sign * n2(d.total));
      s.totals.cancelled += d.cancelled;
      s.totals.ready += d.ready;
      s.totals.queued += d.queued;
      s.totals.refused += d.refused;
    }
    for (const e of chainEnds) {
      sysRow(e.system_number)[e.first ? 'first' : 'last'] = { name: e.name, irn: e.irn, counter: numOrNull(e.invoice_counter) };
    }
    for (const t of taxes) sysRow(t.system_number).taxes.push({ tax_code: t.tax_code, base: n2(t.base), tax: n2(t.tax) });
    for (const r of receipts) {
      const s = sysRow(r.system_number);
      s.receipts.push({ payment_mode: r.payment_mode, registered: r.registered, collected: n2(r.collected), waiting: r.waiting, refused: r.refused });
      s.totals.collected = n2(s.totals.collected + n2(r.collected));
    }
    return {
      date: day,
      kind: day < today ? 'Z' : 'X',
      closed: day < today,
      generated_at: new Date().toISOString(),
      systems: [...systems.values()],
    };
  }
}

/** YYYY-MM-DD of a DATE column (node-postgres gives a Date at local midnight). */
export function dayOf(v: unknown): string {
  if (!v) return '';
  if (v instanceof Date) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())}`;
  }
  return String(v).slice(0, 10);
}

/** A table as a CSV (UTF-8 with BOM, formula-safe) or an Excel file. */
export async function tableFile(head: string[], lines: unknown[][], base: string, sheet: string, format: 'csv' | 'xlsx') {
  if (format === 'csv') {
    const csv = [head, ...lines].map((l) => l.map(csvCell).join(',')).join('\r\n');
    return { body: `\uFEFF${csv}\r\n`, name: `${base}.csv`, type: 'text/csv; charset=utf-8' };
  }
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheet.slice(0, 31));
  ws.addRow(head).font = { bold: true };
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return v;
    const t = String(v);
    return (/^[=+\-@]/.test(t) ? `'${t}` : t).slice(0, 32000);
  };
  for (const l of lines) ws.addRow(l.map(cell));
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: head.length } };
  head.forEach((h, i) => { ws.getColumn(i + 1).width = Math.max(10, Math.min(40, h.length + 6)); });
  return { body: Buffer.from(await wb.xlsx.writeBuffer()), name: `${base}.xlsx`, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}
