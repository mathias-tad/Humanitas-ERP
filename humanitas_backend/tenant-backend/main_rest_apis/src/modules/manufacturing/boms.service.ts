import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  assertBranchAssignable,
  assertCompanyAssignable,
  companyFilter,
  defaultRecordBranch,
  defaultRecordCompany,
  isVisible,
  resolveCompanyScope,
  type CompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import { errorCode } from '../../common/errors';
import type { CreateBomDto, ListBomsQueryDto, UpdateBomDto, BomLineDto, BomOperationDto } from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class BomsService {
  constructor(private readonly db: DatabaseService) {}

  async list(ctx: CatalogContext, q: ListBomsQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.search ? `%${q.search}%` : null,
      q.product_id ?? null,
      q.bom_type ?? null,
      q.active_only ?? false,
    ];
    const where = [
      '($1::text IS NULL OR b.reference ILIKE $1 OR p.name ILIKE $1)',
      '($2::uuid IS NULL OR b.product_id = $2)',
      '($3::text IS NULL OR b.bom_type = $3)',
      '($4::boolean = false OR b.active = true)',
    ];
    const f = this.scopeFilter(scope, 'b', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 100, 500);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_boms b JOIN products p ON p.id = b.product_id ${w}`,
      params,
    );
    const data = await conn.query(
      `SELECT b.*, p.name AS product_name, p.sku AS product_sku,
              (SELECT um.name FROM uoms um WHERE um.id = COALESCE(b.uom_id, p.uom_id)) AS uom_name,
              (SELECT count(*)::int FROM mrp_bom_lines bl WHERE bl.bom_id = b.id) AS line_count
         FROM mrp_boms b JOIN products p ON p.id = b.product_id ${w}
         ORDER BY p.name, b.version DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const bom = await this.findVisible(conn, scope, id);
    const lines = await conn.query(
      `SELECT bl.*, p.name AS product_name, p.sku AS product_sku, p.cost_price AS product_cost,
              (SELECT um.name FROM uoms um WHERE um.id = COALESCE(bl.uom_id, p.uom_id)) AS uom_name
         FROM mrp_bom_lines bl JOIN products p ON p.id = bl.product_id
        WHERE bl.bom_id = $1 ORDER BY bl.sequence, bl.created_at`,
      [id],
    );
    const operations = await conn.query(
      `SELECT bo.*, wc.name AS work_center_name, wc.cost_per_hour AS work_center_cost_per_hour
         FROM mrp_bom_operations bo JOIN mrp_work_centers wc ON wc.id = bo.work_center_id
        WHERE bo.bom_id = $1 ORDER BY bo.sequence, bo.created_at`,
      [id],
    );
    const [product] = await conn.query(
      `SELECT p.name, p.sku, (SELECT um.name FROM uoms um WHERE um.id = COALESCE($2::uuid, p.uom_id)) AS uom_name FROM products p WHERE p.id = $1`,
      [bom.product_id, bom.uom_id ?? null],
    );
    return { ...bom, product_name: product?.name, product_sku: product?.sku, uom_name: product?.uom_name ?? null, lines, operations };
  }

  async create(ctx: CatalogContext, dto: CreateBomDto) {
    const { conn, scope } = await this.open(ctx);
    const company = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, company);
    const branch = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branch);
    const [product] = await conn.query(`SELECT id, name FROM products WHERE id = $1`, [dto.product_id]);
    if (!product) throw new NotFoundException('Product not found');

    const [row] = await conn.query(
      `INSERT INTO mrp_boms
         (product_id, reference, bom_type, quantity, uom_id, effective_from, effective_to, notes,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
       RETURNING *`,
      [
        dto.product_id, dto.reference ?? null, dto.bom_type ?? 'normal',
        dto.quantity ?? 1, dto.uom_id ?? null, dto.effective_from ?? null,
        dto.effective_to ?? null, dto.notes ?? null,
        company ?? null, branch ?? null, ctx.user?.sub ?? null,
      ],
    );

    if (dto.lines?.length) {
      await this.insertLines(conn, row.id as string, dto.lines, company, branch);
    }
    if (dto.operations?.length) {
      await this.insertOperations(conn, row.id as string, dto.operations, company, branch);
    }
    return this.get(ctx, row.id as string);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateBomDto) {
    const { conn, scope } = await this.open(ctx);
    const bom = await this.findVisible(conn, scope, id);
    if (bom.active === false && dto.active !== true) {
      throw new BadRequestException('Reactivate this BoM before making changes');
    }

    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => {
      if (val === undefined) return;
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    push('reference', dto.reference);
    push('bom_type', dto.bom_type);
    push('quantity', dto.quantity);
    push('uom_id', dto.uom_id);
    push('active', dto.active);
    push('is_current', dto.is_current);
    push('effective_from', dto.effective_from);
    push('effective_to', dto.effective_to);
    push('notes', dto.notes);

    if (sets.length) {
      params.push(ctx.user?.sub ?? null);
      sets.push(`updated_by = $${params.length}`);
      sets.push('updated_at = now()');
      await conn.query(`UPDATE mrp_boms SET ${sets.join(', ')} WHERE id = $1`, params);
    }

    if (dto.lines !== undefined) {
      await conn.query(`DELETE FROM mrp_bom_lines WHERE bom_id = $1`, [id]);
      if (dto.lines.length) {
        await this.insertLines(conn, id, dto.lines, bom.company_id as string | null, bom.branch_id as string | null);
      }
    }

    if (dto.operations !== undefined) {
      await conn.query(`DELETE FROM mrp_bom_operations WHERE bom_id = $1`, [id]);
      if (dto.operations.length) {
        await this.insertOperations(conn, id, dto.operations, bom.company_id as string | null, bom.branch_id as string | null);
      }
    }

    return this.get(ctx, id);
  }

  async archive(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, id);
    const [active] = await conn.query(
      `SELECT count(*)::int AS n FROM mrp_manufacturing_orders WHERE bom_id = $1 AND state NOT IN ('done', 'cancelled')`,
      [id],
    );
    if (Number(active?.n ?? 0) > 0) {
      throw new BadRequestException('This BoM is used by active manufacturing orders; finish or cancel them first');
    }
    await conn.query(
      `UPDATE mrp_boms SET active = false, updated_by = $2, updated_at = now() WHERE id = $1`,
      [id, ctx.user?.sub ?? null],
    );
    return { success: true };
  }

  private async insertLines(conn: Queryable, bomId: string, lines: BomLineDto[], companyId: string | null, branchId: string | null) {
    for (const line of lines) {
      await conn.query(
        `INSERT INTO mrp_bom_lines
           (bom_id, product_id, quantity, uom_id, line_type, scrap_rate, cost_share, sequence, operation_id, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          bomId, line.product_id, line.quantity, line.uom_id ?? null,
          line.line_type ?? 'component', line.scrap_rate ?? 0, line.cost_share ?? 0,
          line.sequence ?? 10, line.operation_id ?? null,
          companyId, branchId,
        ],
      );
    }
  }

  private async insertOperations(conn: Queryable, bomId: string, operations: BomOperationDto[], companyId: string | null, branchId: string | null) {
    for (const op of operations) {
      await conn.query(
        `INSERT INTO mrp_bom_operations
           (bom_id, work_center_id, name, sequence, duration, duration_per_unit, description, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          bomId, op.work_center_id, op.name, op.sequence ?? 10,
          op.duration ?? 0, op.duration_per_unit ?? 0, op.description ?? null,
          companyId, branchId,
        ],
      );
    }
  }

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findVisible(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [row] = await conn.query(`SELECT * FROM mrp_boms WHERE id = $1`, [id]);
    if (!row || !isVisible(scope, row.company_id as string | null, row.branch_id as string | null)) {
      throw new NotFoundException('That bill of materials was not found');
    }
    return row;
  }

  private scopeFilter(scope: CompanyScope, alias: string, params: unknown[]): { sql: string; param: string[] } | null {
    const f = companyFilter(scope, alias, params.length + 1);
    return f ? { sql: f.sql, param: f.param } : null;
  }
}
