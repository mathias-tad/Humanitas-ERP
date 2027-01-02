import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';

type Row = Record<string, unknown>;

interface ExciseStampDto {
  product_id: string;
  stamp_number: string;
  stamp_type?: string;
  mo_id?: string;
  batch_lot?: string;
  excise_amount?: number;
}

@Injectable()
export class ExciseStampsService {
  private readonly logger = new Logger(ExciseStampsService.name);

  constructor(private readonly db: DatabaseService) {}

  // ── Excise Stamps ─────────────────────────────────────────────────────

  async listStamps(
    ctx: CatalogContext,
    query: Record<string, unknown>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'es', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.product_id) { params.push(query.product_id); where.push(`es.product_id = $${params.length}`); }
    if (query.mo_id) { params.push(query.mo_id); where.push(`es.mo_id = $${params.length}`); }
    if (query.status) { params.push(query.status); where.push(`es.status = $${params.length}`); }
    if (query.stamp_type) { params.push(query.stamp_type); where.push(`es.stamp_type = $${params.length}`); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`es.stamp_number ILIKE $${params.length}`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_excise_stamps es ${w}`, params,
    );
    const rows: Row[] = await conn.query(
      `SELECT es.*, p.name AS product_name
         FROM mrp_excise_stamps es
         LEFT JOIN products p ON p.id = es.product_id
         ${w} ORDER BY es.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createStamp(ctx: CatalogContext, dto: ExciseStampDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;
    const userId = ctx.user?.sub ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_excise_stamps
         (product_id, stamp_number, stamp_type, mo_id, batch_lot, excise_amount,
          company_id, branch_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [dto.product_id, dto.stamp_number,
       dto.stamp_type ?? 'standard', dto.mo_id ?? null,
       dto.batch_lot ?? null, dto.excise_amount ?? null,
       companyId, branchId, userId],
    );
    this.logger.log(`Excise stamp ${dto.stamp_number} created`);
    return row;
  }

  async updateStamp(
    ctx: CatalogContext,
    id: string,
    dto: Partial<ExciseStampDto & { status: string }>,
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [id];

    const fields = ['stamp_number', 'stamp_type', 'batch_lot', 'excise_amount', 'status'] as const;
    for (const fld of fields) {
      if (dto[fld] !== undefined) { params.push(dto[fld] as unknown); sets.push(`${fld} = $${params.length}`); }
    }

    const cf = companyFilter(scope, 'mrp_excise_stamps', params.length + 1);
    if (cf) params.push(cf.param);
    const [row] = await conn.query(
      `UPDATE mrp_excise_stamps SET ${sets.join(', ')} WHERE id = $1${cf ? ` AND ${cf.sql}` : ''} RETURNING *`, params,
    );
    if (!row) throw new BadRequestException('Excise stamp not found');
    return row;
  }

  async applyStamp(
    ctx: CatalogContext,
    id: string,
    dto: { delivery_transfer_id?: string },
  ) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const userId = ctx.user?.sub ?? null;
    const params: unknown[] = [id, userId, dto.delivery_transfer_id ?? null];
    const f = companyFilter(scope, 'mrp_excise_stamps', params.length + 1);
    const scopeWhere = f ? ` AND ${f.sql}` : '';
    if (f) params.push(f.param);

    const [row] = await conn.query(
      `UPDATE mrp_excise_stamps
         SET status = 'applied', applied_at = now(), applied_by = $2,
             delivery_transfer_id = $3, updated_at = now()
       WHERE id = $1 AND status = 'available'${scopeWhere} RETURNING *`,
      params,
    );
    if (!row) throw new BadRequestException('Excise stamp not found or not available');
    this.logger.log(`Excise stamp ${id} applied`);
    return row;
  }

  async voidStamp(ctx: CatalogContext, id: string, reason: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const userId = ctx.user?.sub ?? null;
    const params: unknown[] = [id, reason, userId];
    const f = companyFilter(scope, 'mrp_excise_stamps', params.length + 1);
    const scopeWhere = f ? ` AND ${f.sql}` : '';
    if (f) params.push(f.param);

    const [row] = await conn.query(
      `UPDATE mrp_excise_stamps
         SET status = 'void', void_reason = $2, voided_by = $3, updated_at = now()
       WHERE id = $1 AND status != 'void'${scopeWhere} RETURNING *`,
      params,
    );
    if (!row) throw new BadRequestException('Excise stamp not found or already void');
    this.logger.log(`Excise stamp ${id} voided`);
    return row;
  }

  async deleteStamp(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [id];
    const cf = companyFilter(scope, 'mrp_excise_stamps', 2);
    if (cf) params.push(cf.param);
    const [stamp] = await conn.query(
      `SELECT id, status FROM mrp_excise_stamps WHERE id = $1${cf ? ` AND ${cf.sql}` : ''}`, params,
    );
    if (!stamp) throw new BadRequestException('Excise stamp not found');
    if (stamp.status === 'applied' || stamp.status === 'used') {
      throw new BadRequestException('Cannot delete an applied or used stamp');
    }
    await conn.query(`DELETE FROM mrp_excise_stamps WHERE id = $1`, [id]);
  }

  async listRemovals(ctx: CatalogContext, query: Record<string, unknown>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = (query.page as number) ?? 1;
    const limit = Math.min((query.limit as number) ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'er', 1);
    const params: unknown[] = [];
    const where: string[] = [];
    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.search) { params.push(`%${query.search as string}%`); where.push(`(er.destination ILIKE $${params.length} OR er.stamp_serial ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total FROM mrp_excise_removals er ${w}`, params);
    const rows: Row[] = await conn.query(
      `SELECT er.*, p.name AS product_name
         FROM mrp_excise_removals er
         LEFT JOIN products p ON p.id = er.product_id
         ${w} ORDER BY er.removal_date DESC NULLS LAST, er.created_at DESC LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { data: rows, meta: { total, page, limit } };
  }

  async createRemoval(ctx: CatalogContext, dto: Record<string, unknown>) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [row] = await conn.query(
      `INSERT INTO mrp_excise_removals
         (product_id, quantity, stamp_serial, destination, removal_date, company_id, branch_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [dto.product_id ?? null, dto.quantity ?? 1, dto.stamp_serial ?? null,
       dto.destination ?? null, dto.removal_date ?? null, companyId, branchId],
    );
    this.logger.log('Excise removal recorded');
    return row;
  }
}
