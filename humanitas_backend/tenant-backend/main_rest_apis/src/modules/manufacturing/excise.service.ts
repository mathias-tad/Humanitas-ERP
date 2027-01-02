import { BadRequestException, Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';

type Row = Record<string, unknown>;
interface Queryable { query(sql: string, params?: unknown[]): Promise<any[]> }
interface StampDto { stamp_number: string; stamp_type?: string; excise_amount?: number; product_id?: string; mo_id?: string; batch_lot?: string }
interface ApplyStampDto { mo_id?: string; delivery_id?: string; delivery_transfer_id?: string; product_id?: string; batch_lot?: string; applied_at?: string }

const roundHalfUp = (n: number, decimals: number): number => {
  const f = 10 ** decimals;
  return Math.round(n * f + Number.EPSILON) / f;
};

@Injectable()
export class ExciseService {
  constructor(
    private readonly db: DatabaseService,
    private readonly hooks: ModuleHooksService,
  ) {}

  async effectiveExciseRate(conn: Queryable, productId: string): Promise<number> {
    const [p] = await conn.query(
      `SELECT p.excise_rate AS product_rate, pc.excise_rate AS category_rate
         FROM products p
         LEFT JOIN product_categories pc ON pc.id = p.category_id
        WHERE p.id = $1`,
      [productId],
    );
    if (!p) return 0;
    const rate = p.product_rate ?? p.category_rate ?? 0;
    return Number(rate);
  }

  computeExcise(quantity: number, unitCost: number, exciseRate: number): number {
    if (exciseRate <= 0 || quantity <= 0 || unitCost <= 0) return 0;
    return roundHalfUp(quantity * unitCost * exciseRate / 100, 2);
  }

  async recordProduceLineExcise(
    conn: Queryable, produceLineId: string, exciseRate: number, exciseAmount: number,
    companyId?: string | null,
  ): Promise<void> {
    const params: unknown[] = [produceLineId, exciseRate, exciseAmount];
    const cWhere = companyId ? ` AND company_id = $${params.length + 1}` : '';
    if (companyId) params.push(companyId);
    await conn.query(
      `UPDATE mrp_produce_lines SET excise_rate = $2, excise_amount = $3 WHERE id = $1${cWhere}`,
      params,
    );
  }

  async updateMoExciseTotal(conn: Queryable, moId: string, companyId?: string | null): Promise<number> {
    const [{ total }] = await conn.query(
      `SELECT COALESCE(SUM(excise_amount), 0)::numeric(14,2) AS total FROM mrp_produce_lines WHERE mo_id = $1`,
      [moId],
    );
    const exciseTotal = Number(total);
    const params: unknown[] = [moId, exciseTotal];
    const cWhere = companyId ? ` AND company_id = $${params.length + 1}` : '';
    if (companyId) params.push(companyId);
    await conn.query(
      `UPDATE mrp_manufacturing_orders SET excise_amount = $2 WHERE id = $1${cWhere}`,
      params,
    );
    return exciseTotal;
  }

  /**
   * Tells the Accounting bridge (mrp_account) to book the excise of a production step: Dr Excise
   * tax on production (5190) / Cr Excise tax payable (2220), the company's default accounts.
   * Without Accounting nothing is posted and the order keeps its excise figures.
   */
  async postExciseJournal(
    ctx: CatalogContext,
    mo: Row,
    exciseAmount: number,
    produceLineId: string,
  ): Promise<void> {
    if (exciseAmount <= 0) return;
    await this.hooks.notify('manufacturing.excise.posted', {
      tenantId: ctx.tenantId,
      moId: mo.id as string,
      moName: String(mo.name ?? ''),
      produceLineId,
      exciseAmount,
      companyId: (mo.company_id as string | null) ?? null,
      branchId: (mo.branch_id as string | null) ?? null,
      userId: ctx.user?.sub ?? null,
    });
  }

  // ── Excise Stamps ─────────────────────────────────────────────────────

  async listExciseStamps(ctx: CatalogContext, query: { page?: number; limit?: number; search?: string; status?: string; product_id?: string }) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'es', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f) { where.push(f.sql); params.push(f.param); }
    if (query.status) { params.push(query.status); where.push(`es.status = $${params.length}`); }
    if (query.product_id) { params.push(query.product_id); where.push(`es.product_id = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`es.stamp_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT es.*, p.name AS product_name FROM mrp_excise_stamps es
         LEFT JOIN products p ON p.id = es.product_id
         ${w} ORDER BY es.created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params),
      conn.query(`SELECT count(*)::int AS total FROM mrp_excise_stamps es ${w}`, params.slice(0, -2)),
    ]);
    return { data: rows, meta: { total, page, limit } };
  }

  async createExciseStamp(ctx: CatalogContext, dto: StampDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_excise_stamps
         (stamp_number, stamp_type, excise_amount, product_id, mo_id, batch_lot,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [dto.stamp_number, dto.stamp_type ?? 'band', dto.excise_amount ?? null,
       dto.product_id ?? null, dto.mo_id ?? null, dto.batch_lot ?? null,
       companyId, branchId, ctx.user?.sub ?? null],
    );
    return row;
  }

  async applyStamp(ctx: CatalogContext, stampId: string, dto: ApplyStampDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sParams: unknown[] = [stampId];
    const sf = companyFilter(scope, 'mrp_excise_stamps', 2);
    if (sf) sParams.push(sf.param);
    const [existing] = await conn.query(
      `SELECT * FROM mrp_excise_stamps WHERE id = $1${sf ? ` AND ${sf.sql}` : ''}`, sParams,
    );
    if (!existing) throw new BadRequestException('Excise stamp not found');
    if (existing.status !== 'available') throw new BadRequestException('Stamp must be available to apply');

    const [row] = await conn.query(
      `UPDATE mrp_excise_stamps SET
         status = 'applied', applied_at = COALESCE($2::timestamptz, now()),
         mo_id = COALESCE($3, mo_id), delivery_transfer_id = $4, delivery_id = $5,
         product_id = COALESCE($6, product_id),
         batch_lot = COALESCE($7, batch_lot), applied_by = $8, updated_at = now()
       WHERE id = $1 RETURNING *`,
      [stampId, dto.applied_at ?? null, dto.mo_id ?? null,
       dto.delivery_transfer_id ?? null, dto.delivery_id ?? null,
       dto.product_id ?? null, dto.batch_lot ?? null, ctx.user?.sub ?? null],
    );
    return row;
  }

  async voidStamp(ctx: CatalogContext, stampId: string, reason: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sParams: unknown[] = [stampId];
    const sf = companyFilter(scope, 'mrp_excise_stamps', 2);
    if (sf) sParams.push(sf.param);
    const [existing] = await conn.query(
      `SELECT * FROM mrp_excise_stamps WHERE id = $1${sf ? ` AND ${sf.sql}` : ''}`, sParams,
    );
    if (!existing) throw new BadRequestException('Excise stamp not found');

    const [row] = await conn.query(
      `UPDATE mrp_excise_stamps SET status = 'voided', void_reason = $2, voided_by = $3, voided_at = now(), updated_at = now()
       WHERE id = $1 RETURNING *`,
      [stampId, reason, ctx.user?.sub ?? null]);
    return row;
  }
}
