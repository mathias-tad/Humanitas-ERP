import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter, defaultRecordCompany, defaultRecordBranch,
  resolveCompanyScope, type Queryable,
} from '../../common/records/record-scope';
import type { ListExchangeRatesDto, SetExchangeRateDto } from './sales-fx.dto';

type Row = Record<string, any>;

@Injectable()
export class SalesFxService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  async getRate(conn: Queryable, from: string, to: string, date?: string): Promise<{ rate: number; rate_date: string }> {
    if (from === to) return { rate: 1, rate_date: date ?? new Date().toISOString().slice(0, 10) };

    const params: any[] = [from.toUpperCase(), to.toUpperCase()];
    let dateFilter = '';
    if (date) {
      params.push(date);
      dateFilter = `AND rate_date <= $${params.length}::date`;
    }

    const [row] = await conn.query(
      `SELECT rate, rate_date FROM currency_exchange_rates
       WHERE from_currency = $1 AND to_currency = $2 ${dateFilter}
       ORDER BY rate_date DESC LIMIT 1`,
      params,
    );

    if (!row) {
      const [inverse] = await conn.query(
        `SELECT rate, rate_date FROM currency_exchange_rates
         WHERE from_currency = $2 AND to_currency = $1 ${dateFilter}
         ORDER BY rate_date DESC LIMIT 1`,
        params,
      );
      if (!inverse) throw new NotFoundException(`No exchange rate found for ${from}/${to}`);
      return { rate: Math.round((1 / Number(inverse.rate)) * 10_000_000_000) / 10_000_000_000, rate_date: inverse.rate_date };
    }
    return { rate: Number(row.rate), rate_date: row.rate_date };
  }

  async setRate(ctx: CatalogContext, dto: SetExchangeRateDto) {
    const { conn, scope } = await this.open(ctx);
    const companyId = defaultRecordCompany(scope);
    const branchId = defaultRecordBranch(scope);
    const from = dto.from_currency.toUpperCase();
    const to = dto.to_currency.toUpperCase();

    const [existing] = await conn.query(
      `SELECT id FROM currency_exchange_rates WHERE from_currency = $1 AND to_currency = $2 AND rate_date = $3::date LIMIT 1`,
      [from, to, dto.rate_date],
    );

    if (existing) {
      await conn.query(
        `UPDATE currency_exchange_rates SET rate = $2, updated_at = now() WHERE id = $1`,
        [existing.id, dto.rate],
      );
      return { id: existing.id, updated: true };
    }

    const [row] = await conn.query(
      `INSERT INTO currency_exchange_rates (from_currency, to_currency, rate, rate_date, source, company_id, branch_id)
       VALUES ($1, $2, $3, $4::date, 'manual', $5, $6) RETURNING *`,
      [from, to, dto.rate, dto.rate_date, companyId, branchId],
    );
    return row;
  }

  async listRates(ctx: CatalogContext, q: ListExchangeRatesDto) {
    const { conn, scope } = await this.open(ctx);
    const page = Math.max(1, q.page ?? 1);
    const limit = Math.min(100, Math.max(1, q.limit ?? 40));
    const offset = (page - 1) * limit;

    const params: any[] = [];
    const where: string[] = [];
    const f = companyFilter(scope, 'r', params.length + 1);
    if (f) { params.push(f.param); where.push(f.sql); }

    if (q.from_currency) { params.push(q.from_currency.toUpperCase()); where.push(`r.from_currency = $${params.length}`); }
    if (q.to_currency) { params.push(q.to_currency.toUpperCase()); where.push(`r.to_currency = $${params.length}`); }
    if (q.date_from) { params.push(q.date_from); where.push(`r.rate_date >= $${params.length}::date`); }
    if (q.date_to) { params.push(q.date_to); where.push(`r.rate_date <= $${params.length}::date`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [{ count }] = await conn.query(`SELECT count(*)::int AS count FROM currency_exchange_rates r ${w}`, params);
    params.push(limit, offset);
    const data: Row[] = await conn.query(
      `SELECT * FROM currency_exchange_rates r ${w} ORDER BY r.rate_date DESC, r.from_currency LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return { data, meta: { total: count, page, limit } };
  }

  async convert(conn: Queryable, amount: number, from: string, to: string, date?: string): Promise<{ converted_amount: number; rate: number; rate_date: string }> {
    if (from === to) return { converted_amount: amount, rate: 1, rate_date: date ?? new Date().toISOString().slice(0, 10) };
    const { rate, rate_date } = await this.getRate(conn, from, to, date);
    const converted_amount = Math.round(amount * rate * 100) / 100;
    return { converted_amount, rate, rate_date };
  }

  async fxGainLoss(
    conn: Queryable,
    originalAmount: number,
    originalCurrency: string,
    paymentAmount: number,
    paymentCurrency: string,
    baseCurrency: string,
    invoiceDate: string,
    paymentDate: string,
  ): Promise<{ gain_loss: number; invoice_rate: number; payment_rate: number }> {
    const invoiceInBase = await this.convert(conn, originalAmount, originalCurrency, baseCurrency, invoiceDate);
    const paymentInBase = await this.convert(conn, paymentAmount, paymentCurrency, baseCurrency, paymentDate);
    const gain_loss = Math.round((paymentInBase.converted_amount - invoiceInBase.converted_amount) * 100) / 100;
    return { gain_loss, invoice_rate: invoiceInBase.rate, payment_rate: paymentInBase.rate };
  }
}
