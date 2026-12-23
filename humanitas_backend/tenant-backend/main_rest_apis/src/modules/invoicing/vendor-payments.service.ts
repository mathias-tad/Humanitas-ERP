import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { HookConnection } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { companyFilter, isVisible, resolveCompanyScope, type CompanyScope } from '../../common/records/record-scope';
import { VendorBillsService } from './vendor-bills.service';
import {
  BATCH_STATE_LABELS, DUE_GROUP_LABELS, batchProblem, batchState, batchTotal, daysBetween, dueGroup, dueTotals, outflowForecast,
} from './vendor-payments.rules';
import type { BillsToPayQueryDto, CancelPaymentBatchDto, CreatePaymentBatchDto, ListPaymentBatchesQueryDto } from './vendor-payments.dto';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const blank = (v: unknown) => (typeof v === 'string' ? v.trim() || null : v ?? null);
const num = (v: unknown) => Number(v ?? 0) || 0;

/**
 * Paying vendors (featureslist §5; Odoo Accounting -> Vendors -> Payments): the bills to pay by
 * due date with a forecast of the cash going out, and batches that pay several bills at once on one
 * date and in one way, each bill whole or in part. All of a batch's payments are saved in one
 * transaction: either every bill is paid or none is. The payments are ordinary bill payments
 * (BPAY), so the ledger, withholding certificates and vendor statements see them as usual.
 */
@Injectable()
export class VendorPaymentsService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly bills: VendorBillsService,
  ) {}

  private async open(ctx: CatalogContext): Promise<{ conn: HookConnection; scope: CompanyScope }> {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /** The posted bills still owing money, grouped by when they fall due, with the cash-out forecast. */
  async billsToPay(ctx: CatalogContext, q: BillsToPayQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const now = today();
    const params: unknown[] = [q.vendor_id ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      `b.state = 'posted'`, `b.payment_state <> 'paid'`, `b.amount_residual > 0`,
      '($1::uuid IS NULL OR b.vendor_id = $1)',
      '($2::text IS NULL OR b.name ILIKE $2 OR b.vendor_name ILIKE $2 OR b.vendor_reference ILIKE $2)',
    ];
    const f = companyFilter(scope, 'b', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const rows: Row[] = await conn.query(
      `SELECT b.id, b.name, b.vendor_id, b.vendor_name, b.vendor_reference, to_char(b.bill_date, 'YYYY-MM-DD') AS bill_date,
              to_char(b.due_date, 'YYYY-MM-DD') AS due_date, b.currency, b.amount_total, b.amount_withholding, b.amount_due, b.amount_paid,
              b.amount_residual, b.payment_state, b.company_id, b.branch_id,
              lp.bank_name AS last_bank_name, lp.account_number AS last_account_number, lp.payment_mode AS last_payment_mode
         FROM vendor_bills b
         LEFT JOIN LATERAL (
           SELECT p.bank_name, p.account_number, p.payment_mode FROM vendor_bill_payments p JOIN vendor_bills pb ON pb.id = p.bill_id
            WHERE pb.vendor_id = b.vendor_id AND p.state = 'posted' AND (p.bank_name IS NOT NULL OR p.account_number IS NOT NULL)
            ORDER BY p.payment_date DESC, p.created_at DESC LIMIT 1
         ) lp ON true
        WHERE ${where.join(' AND ')}
        ORDER BY b.due_date NULLS LAST, b.bill_date, b.name`,
      params,
    );
    const all: Row[] = rows.map((r: Row) => ({
      ...r,
      group: dueGroup(r.due_date, now),
      group_label: DUE_GROUP_LABELS[dueGroup(r.due_date, now)],
      days_to_due: r.due_date ? daysBetween(now, r.due_date) : null,
    }));
    const shown = q.due_by ? all.filter((r) => !r.due_date || r.due_date <= q.due_by!) : all;
    const vendors = new Map<string, { vendor_id: string; vendor_name: string; amount: number; bills: number; overdue: number }>();
    for (const r of all) {
      const v = vendors.get(r.vendor_id) ?? { vendor_id: r.vendor_id, vendor_name: r.vendor_name, amount: 0, bills: 0, overdue: 0 };
      v.amount = Math.round((v.amount + num(r.amount_residual)) * 100) / 100;
      v.bills += 1;
      if (r.group === 'overdue') v.overdue = Math.round((v.overdue + num(r.amount_residual)) * 100) / 100;
      vendors.set(r.vendor_id, v);
    }
    return {
      today: now,
      due_by: q.due_by ?? null,
      data: shown,
      totals: dueTotals(all as never, now),
      total: Math.round(all.reduce((s, r) => s + num(r.amount_residual), 0) * 100) / 100,
      forecast: outflowForecast(all as never, now, q.weeks ?? 8),
      vendors: [...vendors.values()].sort((a, b) => b.amount - a.amount),
    };
  }

  /** Pays several bills at once: every payment or none. */
  async createBatch(ctx: CatalogContext, dto: CreatePaymentBatchDto) {
    const ids = dto.lines.map((l) => l.bill_id);
    const { conn, bills } = await this.bills.billsForPayment(ctx, [...new Set(ids)]);
    const problem = batchProblem(dto.lines, bills as never);
    if (problem) throw new BadRequestException(problem);
    const first = bills[0];
    const date = dto.payment_date ?? today();
    const mode = dto.payment_mode ?? 'Local Bank Transfer';
    const byId = new Map(bills.map((b) => [String(b.id), b]));
    let batchId = '';
    const paid: { bill: Row; payment: { id: string; name: string }; amount: number }[] = [];
    await conn.transaction(async (m) => {
      const name = await this.bills.nextNumber(m, first.company_id ?? null, 'BBAT', date);
      const [batch] = await m.query(
        `INSERT INTO vendor_payment_batches (name, payment_date, payment_mode, reference, memo, currency, amount_total, bill_count,
                company_id, branch_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [name, date, mode, blank(dto.reference), blank(dto.memo), first.currency ?? 'ETB', batchTotal(dto.lines), dto.lines.length,
          first.company_id ?? null, first.branch_id ?? null, ctx.user?.sub ?? null],
      );
      batchId = batch.id;
      for (const l of dto.lines) {
        const b = byId.get(l.bill_id)!;
        const payment = await this.bills.insertPayment(m, ctx, b, {
          amount: l.amount, payment_date: date, payment_mode: mode, reference: dto.reference,
          bank_name: l.bank_name, account_number: l.account_number, memo: dto.memo ? `${name}: ${dto.memo}` : name,
        }, batchId);
        paid.push({ bill: b, payment, amount: l.amount });
      }
    });
    const warnings: string[] = [];
    for (const p of paid) {
      const w = await this.bills.afterPayment(ctx, conn, p.bill, p.payment, p.amount);
      if (w) warnings.push(`${p.bill.name}: ${w}`);
    }
    const detail = await this.getBatch(ctx, batchId);
    return warnings.length ? { ...detail, warnings } : detail;
  }

  private async findBatch(conn: HookConnection, scope: CompanyScope, id: string): Promise<Row> {
    const [b] = await conn.query(`SELECT * FROM vendor_payment_batches WHERE id = $1`, [id]);
    if (!b || !isVisible(scope, b.company_id, b.branch_id)) throw new NotFoundException('That payment batch was not found');
    return b;
  }

  private async batchPayments(conn: HookConnection, id: string): Promise<Row[]> {
    return conn.query(
      `SELECT p.id, p.name, p.state, to_char(p.payment_date, 'YYYY-MM-DD') AS payment_date, p.amount, p.payment_mode, p.reference,
              p.bank_name, p.account_number, p.cancel_reason, b.id AS bill_id, b.name AS bill_name, b.vendor_id, b.vendor_name,
              b.vendor_reference, b.vendor_tin, to_char(b.due_date, 'YYYY-MM-DD') AS due_date, b.amount_residual AS bill_residual
         FROM vendor_bill_payments p JOIN vendor_bills b ON b.id = p.bill_id
        WHERE p.batch_id = $1 ORDER BY b.vendor_name, b.name`,
      [id],
    );
  }

  async getBatch(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBatch(conn, scope, id);
    const payments = await this.batchPayments(conn, id);
    const state = batchState(payments as { state: string }[]);
    const live = payments.filter((p) => p.state !== 'cancel');
    return {
      ...b,
      payment_date: String(b.payment_date instanceof Date ? b.payment_date.toISOString() : b.payment_date).slice(0, 10),
      state,
      state_label: BATCH_STATE_LABELS[state],
      amount_paid: Math.round(live.reduce((s, p) => s + num(p.amount), 0) * 100) / 100,
      vendors: new Set(payments.map((p) => p.vendor_id)).size,
      payments,
    };
  }

  async listBatches(ctx: CatalogContext, q: ListPaymentBatchesQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.from ?? null, q.to ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      '($1::date IS NULL OR t.payment_date >= $1)',
      '($2::date IS NULL OR t.payment_date <= $2)',
      `($3::text IS NULL OR t.name ILIKE $3 OR t.reference ILIKE $3 OR EXISTS (
          SELECT 1 FROM vendor_bill_payments p JOIN vendor_bills b ON b.id = p.bill_id WHERE p.batch_id = t.id AND b.vendor_name ILIKE $3))`,
    ];
    const f = companyFilter(scope, 't', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }
    const w = `WHERE ${where.join(' AND ')}`;
    const limit = Math.min(q.limit ?? 40, 200);
    const page = q.page ?? 1;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM vendor_payment_batches t ${w}`, params);
    const data: Row[] = await conn.query(
      `SELECT t.id, t.name, to_char(t.payment_date, 'YYYY-MM-DD') AS payment_date, t.payment_mode, t.reference, t.memo, t.currency,
              t.amount_total, t.bill_count, t.cancelled_at, t.created_at,
              (SELECT count(DISTINCT b.vendor_id)::int FROM vendor_bill_payments p JOIN vendor_bills b ON b.id = p.bill_id WHERE p.batch_id = t.id) AS vendors,
              (SELECT count(*)::int FROM vendor_bill_payments p WHERE p.batch_id = t.id AND p.state = 'cancel') AS cancelled_payments
         FROM vendor_payment_batches t ${w}
        ORDER BY t.payment_date DESC, t.created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      data: data.map((r): Row => {
        const state = r.cancelled_payments === 0 ? 'paid' : r.cancelled_payments >= r.bill_count ? 'cancelled' : 'partly_cancelled';
        return { ...r, state, state_label: BATCH_STATE_LABELS[state as keyof typeof BATCH_STATE_LABELS] };
      }),
      meta: { page, limit, total },
    };
  }

  /** Cancels every payment of the batch that is not cancelled yet, in one transaction. */
  async cancelBatch(ctx: CatalogContext, id: string, dto: CancelPaymentBatchDto) {
    const { conn, scope } = await this.open(ctx);
    const b = await this.findBatch(conn, scope, id);
    const payments = (await this.batchPayments(conn, id)).filter((p) => p.state !== 'cancel');
    if (!payments.length) throw new BadRequestException(`${b.name} is already cancelled`);
    const reason = blank(dto.reason) as string | null;
    const why = reason ? `${b.name} cancelled: ${reason}` : `${b.name} cancelled`;
    await conn.transaction(async (m) => {
      for (const p of payments) await this.bills.voidPayment(m, p.id, p.bill_id, why);
      await m.query(`UPDATE vendor_payment_batches SET cancelled_at = now(), cancel_reason = $2, updated_at = now() WHERE id = $1`, [id, reason]);
    });
    for (const p of payments) await this.bills.afterPaymentCancelled(ctx, conn, p.bill_id, p.name, why);
    return this.getBatch(ctx, id);
  }

  /** The batch for the bank: one row per payment with the vendor's bank and account. */
  async batchCsv(ctx: CatalogContext, id: string): Promise<{ name: string; csv: string }> {
    const batch = await this.getBatch(ctx, id);
    const head = ['Batch', 'Payment date', 'Payment', 'Vendor', 'Vendor TIN', 'Bank', 'Account number', 'Amount', 'Currency', 'Bill', 'Vendor invoice', 'Reference', 'Status'];
    const lines = batch.payments.map((p: Row) => [
      batch.name, batch.payment_date, p.name, p.vendor_name, p.vendor_tin ?? '', p.bank_name ?? '', p.account_number ?? '', num(p.amount).toFixed(2),
      batch.currency, p.bill_name ?? '', p.vendor_reference ?? '', batch.reference ?? '', p.state === 'cancel' ? 'Cancelled' : 'Paid',
    ]);
    const csv = [head, ...lines].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
    return { name: String(batch.name).replace(/[^A-Za-z0-9_-]+/g, '_'), csv };
  }
}
