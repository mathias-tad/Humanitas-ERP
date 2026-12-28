import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { TransfersService } from '../inventory/transfers.service';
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
import type { CreateTransferDto } from '../inventory/dto/inventory.dto';
import type {
  CreateScrapOrderDto,
  CreateUnbuildOrderDto,
  ListScrapOrdersQueryDto,
  ListUnbuildOrdersQueryDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

@Injectable()
export class ScrapService {
  private readonly logger = new Logger(ScrapService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly hooks: ModuleHooksService,
    private readonly transfers: TransfersService,
  ) {}

  // ── Scrap Orders ──────────────────────────────────────────────────────────

  async listScrap(ctx: CatalogContext, q: ListScrapOrdersQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.search ? `%${q.search}%` : null,
      q.mo_id ?? null,
      q.state ?? null,
    ];
    const where = [
      '($1::text IS NULL OR p.name ILIKE $1)',
      '($2::uuid IS NULL OR s.mo_id = $2)',
      '($3::text IS NULL OR s.state = $3)',
    ];
    const f = this.scopeFilter(scope, 's', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 100, 500);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_scrap_orders s JOIN products p ON p.id = s.product_id ${w}`,
      params,
    );
    const data = await conn.query(
      `SELECT s.*, p.name AS product_name, p.sku AS product_sku,
              (SELECT um.name FROM uoms um WHERE um.id = COALESCE(s.uom_id, p.uom_id)) AS uom_name, mo.name AS mo_name
         FROM mrp_scrap_orders s
         JOIN products p ON p.id = s.product_id
         LEFT JOIN mrp_manufacturing_orders mo ON mo.id = s.mo_id
         ${w}
         ORDER BY s.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async getScrap(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    return this.findVisibleScrap(conn, scope, id);
  }

  async createScrap(ctx: CatalogContext, dto: CreateScrapOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const company = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, company);
    const branch = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branch);

    const [product] = await conn.query(`SELECT id, name FROM products WHERE id = $1`, [dto.product_id]);
    if (!product) throw new NotFoundException('Product not found');

    const [row] = await conn.query(
      `INSERT INTO mrp_scrap_orders
         (mo_id, product_id, quantity, uom_id, lot_id, reason, location_id, scrap_location_id,
          company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        dto.mo_id ?? null, dto.product_id, dto.quantity, dto.uom_id ?? null,
        dto.lot_id ?? null, dto.reason ?? null, dto.location_id ?? null,
        dto.scrap_location_id ?? null, company ?? null, branch ?? null,
        ctx.user?.sub ?? null,
      ],
    );
    return row;
  }

  async confirmScrap(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const scrap = await this.findVisibleScrap(conn, scope, id);
    if (scrap.state !== 'draft') {
      throw new BadRequestException('Only draft scrap orders can be confirmed');
    }
    const warehouseId = await this.warehouseForLocation(conn, scrap.location_id as string | null, scrap.company_id as string | null);
    if (!warehouseId) throw new BadRequestException('Set up a warehouse first: scrap takes the stock out of one');
    const source = (scrap.location_id as string | null) ?? (await this.stockLocation(conn, warehouseId));
    const target = (scrap.scrap_location_id as string | null) ?? (await this.virtualLocation(conn, warehouseId, 'scrap', 'SCRAP', 'scrap'));
    if (!source || !target) throw new BadRequestException('The warehouse is missing its stock or scrap location');

    // Claim the order first so two people cannot scrap it twice; give it back if the stock move fails.
    const [claimed] = await conn.query(
      `UPDATE mrp_scrap_orders SET state = 'done', updated_at = now() WHERE id = $1 AND state = 'draft' RETURNING id`,
      [id],
    );
    if (!claimed) throw new BadRequestException('Scrap order was already confirmed by another user');
    try {
      const transfer = await this.transfers.create(ctx, {
        transfer_type: 'internal',
        origin: `Scrap ${id}`,
        from_warehouse_id: warehouseId,
        to_warehouse_id: warehouseId,
        moves: [{
          product_id: scrap.product_id as string,
          quantity: Number(scrap.quantity),
          lot_id: (scrap.lot_id as string | null) ?? undefined,
          from_location_id: source,
          to_location_id: target,
          move_type: 'scrap' as const,
        }],
        company_id: (scrap.company_id as string | null) ?? undefined,
        branch_id: (scrap.branch_id as string | null) ?? undefined,
      } as CreateTransferDto);
      await this.transfers.validate(ctx, String((transfer as Row).id));
      await conn.query(`UPDATE mrp_scrap_orders SET transfer_id = $1 WHERE id = $2`, [(transfer as Row).id, id]);
    } catch (e) {
      await conn.query(`UPDATE mrp_scrap_orders SET state = 'draft', updated_at = now() WHERE id = $1`, [id]);
      throw e;
    }

    await this.hooks.notify('manufacturing.scrap.confirmed', { scrapId: id, tenantId: ctx.tenantId });
    return this.getScrap(ctx, id);
  }

  // ── Unbuild Orders ────────────────────────────────────────────────────────

  async listUnbuild(ctx: CatalogContext, q: ListUnbuildOrdersQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.search ? `%${q.search}%` : null,
      q.state ?? null,
    ];
    const where = [
      '($1::text IS NULL OR p.name ILIKE $1)',
      '($2::text IS NULL OR u.state = $2)',
    ];
    const f = this.scopeFilter(scope, 'u', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 100, 500);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_unbuild_orders u JOIN products p ON p.id = u.product_id ${w}`,
      params,
    );
    const data = await conn.query(
      `SELECT u.*, p.name AS product_name, p.sku AS product_sku,
              (SELECT um.name FROM uoms um WHERE um.id = COALESCE(u.uom_id, p.uom_id)) AS uom_name, mo.name AS mo_name, b.reference AS bom_reference
         FROM mrp_unbuild_orders u
         JOIN products p ON p.id = u.product_id
         LEFT JOIN mrp_manufacturing_orders mo ON mo.id = u.mo_id
         LEFT JOIN mrp_boms b ON b.id = u.bom_id
         ${w}
         ORDER BY u.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async getUnbuild(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    return this.findVisibleUnbuild(conn, scope, id);
  }

  async createUnbuild(ctx: CatalogContext, dto: CreateUnbuildOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const company = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, company);
    const branch = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branch);

    const [product] = await conn.query(`SELECT id, name FROM products WHERE id = $1`, [dto.product_id]);
    if (!product) throw new NotFoundException('Product not found');

    const [row] = await conn.query(
      `INSERT INTO mrp_unbuild_orders
         (mo_id, product_id, bom_id, quantity, uom_id, lot_id, location_id,
          company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        dto.mo_id ?? null, dto.product_id, dto.bom_id ?? null, dto.quantity,
        dto.uom_id ?? null, dto.lot_id ?? null, dto.location_id ?? null,
        company ?? null, branch ?? null, ctx.user?.sub ?? null,
      ],
    );
    return row;
  }

  async confirmUnbuild(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const unbuild = await this.findVisibleUnbuild(conn, scope, id);
    if (unbuild.state !== 'draft') {
      throw new BadRequestException('Only draft unbuild orders can be confirmed');
    }
    const warehouseId = await this.warehouseForLocation(conn, unbuild.location_id as string | null, unbuild.company_id as string | null);
    if (!warehouseId) throw new BadRequestException('Set up a warehouse first: unbuild moves stock in one');
    const stock = (unbuild.location_id as string | null) ?? (await this.stockLocation(conn, warehouseId));
    const production = await this.virtualLocation(conn, warehouseId, 'production', 'PROD', 'production');
    if (!stock || !production) throw new BadRequestException('The warehouse is missing its stock or production location');
    const qty = Number(unbuild.quantity);
    const bomId = unbuild.bom_id as string | null;
    const bomLines: Row[] = bomId
      ? await conn.query(
        `SELECT bl.product_id, bl.quantity FROM mrp_bom_lines bl
          WHERE bl.bom_id = $1 AND bl.line_type = 'component' ORDER BY bl.sequence`,
        [bomId],
      )
      : [];
    const [bom] = bomId ? await conn.query(`SELECT quantity FROM mrp_boms WHERE id = $1`, [bomId]) : [];
    const ratio = qty / Number(bom?.quantity ?? 1);

    const [claimed] = await conn.query(
      `UPDATE mrp_unbuild_orders SET state = 'done', updated_at = now() WHERE id = $1 AND state = 'draft' RETURNING id`,
      [id],
    );
    if (!claimed) throw new BadRequestException('Unbuild order was already confirmed by another user');
    try {
      const place = {
        from_warehouse_id: warehouseId,
        to_warehouse_id: warehouseId,
        company_id: (unbuild.company_id as string | null) ?? undefined,
        branch_id: (unbuild.branch_id as string | null) ?? undefined,
      };
      // The finished product goes back into production, and its components come out of it.
      const outTransfer = await this.transfers.create(ctx, {
        transfer_type: 'internal',
        origin: `Unbuild ${id}: finished goods out`,
        ...place,
        moves: [{
          product_id: unbuild.product_id as string,
          quantity: qty,
          lot_id: (unbuild.lot_id as string | null) ?? undefined,
          from_location_id: stock,
          to_location_id: production,
          move_type: 'consumption' as const,
        }],
      } as CreateTransferDto);
      await this.transfers.validate(ctx, String((outTransfer as Row).id));
      const componentMoves = bomLines
        .map((line) => ({
          product_id: line.product_id as string,
          quantity: Math.round(Number(line.quantity) * ratio * 10000) / 10000,
          from_location_id: production,
          to_location_id: stock,
          move_type: 'production' as const,
        }))
        .filter((m) => m.quantity > 0);
      if (componentMoves.length) {
        const inTransfer = await this.transfers.create(ctx, {
          transfer_type: 'internal',
          origin: `Unbuild ${id}: components returned`,
          ...place,
          moves: componentMoves,
        } as CreateTransferDto);
        await this.transfers.validate(ctx, String((inTransfer as Row).id));
      }
      await conn.query(`UPDATE mrp_unbuild_orders SET transfer_id = $1 WHERE id = $2`, [(outTransfer as Row).id, id]);
    } catch (e) {
      await conn.query(`UPDATE mrp_unbuild_orders SET state = 'draft', updated_at = now() WHERE id = $1`, [id]);
      throw e;
    }

    await this.hooks.notify('manufacturing.unbuild.confirmed', { unbuildId: id, tenantId: ctx.tenantId });
    return this.getUnbuild(ctx, id);
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async stockLocation(conn: Queryable, warehouseId: string): Promise<string | null> {
    const [w] = await conn.query(`SELECT stock_location_id FROM inventory_warehouses WHERE id = $1`, [warehouseId]);
    return w?.stock_location_id ? String(w.stock_location_id) : null;
  }

  /** The warehouse's scrap or production location, created once when it has none. */
  private async virtualLocation(conn: Queryable, warehouseId: string, usage: 'scrap' | 'production', suffix: string, label: string): Promise<string | null> {
    const find = async () => (await conn.query(
      `SELECT id FROM inventory_locations WHERE warehouse_id = $1 AND usage = $2 AND is_active ORDER BY created_at LIMIT 1`,
      [warehouseId, usage],
    ))[0];
    const found = await find();
    if (found) return String(found.id);
    const [wh] = await conn.query(`SELECT code, name, view_location_id, company_id, branch_id FROM inventory_warehouses WHERE id = $1`, [warehouseId]);
    if (!wh) return null;
    await conn.query(
      `INSERT INTO inventory_locations (warehouse_id, parent_id, code, name, usage, company_id, branch_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
      [warehouseId, wh.view_location_id ?? null, `${wh.code}/${suffix}`, `${wh.name} ${label}`, usage, wh.company_id ?? null, wh.branch_id ?? null],
    );
    const again = await find();
    return again ? String(again.id) : null;
  }

  private async warehouseForLocation(conn: Queryable, locationId: string | null, companyId: string | null): Promise<string | null> {
    if (locationId) {
      const [loc] = await conn.query(
        `SELECT warehouse_id FROM inventory_locations WHERE id = $1`, [locationId],
      );
      if (loc?.warehouse_id) return loc.warehouse_id as string;
    }
    const [wh] = await conn.query(
      `SELECT id FROM inventory_warehouses WHERE ($1::uuid IS NULL OR company_id = $1) ORDER BY created_at LIMIT 1`,
      [companyId],
    );
    return (wh?.id as string) ?? null;
  }

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findVisibleScrap(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [row] = await conn.query(
      `SELECT s.*, p.name AS product_name, p.sku AS product_sku,
              (SELECT um.name FROM uoms um WHERE um.id = COALESCE(s.uom_id, p.uom_id)) AS uom_name, mo.name AS mo_name
         FROM mrp_scrap_orders s
         JOIN products p ON p.id = s.product_id
         LEFT JOIN mrp_manufacturing_orders mo ON mo.id = s.mo_id
        WHERE s.id = $1`,
      [id],
    );
    if (!row || !isVisible(scope, row.company_id as string | null, row.branch_id as string | null)) {
      throw new NotFoundException('That scrap order was not found');
    }
    return row;
  }

  private async findVisibleUnbuild(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [row] = await conn.query(
      `SELECT u.*, p.name AS product_name, p.sku AS product_sku,
              (SELECT um.name FROM uoms um WHERE um.id = COALESCE(u.uom_id, p.uom_id)) AS uom_name, mo.name AS mo_name, b.reference AS bom_reference
         FROM mrp_unbuild_orders u
         JOIN products p ON p.id = u.product_id
         LEFT JOIN mrp_manufacturing_orders mo ON mo.id = u.mo_id
         LEFT JOIN mrp_boms b ON b.id = u.bom_id
        WHERE u.id = $1`,
      [id],
    );
    if (!row || !isVisible(scope, row.company_id as string | null, row.branch_id as string | null)) {
      throw new NotFoundException('That unbuild order was not found');
    }
    return row;
  }

  private scopeFilter(scope: CompanyScope, alias: string, params: unknown[]): { sql: string; param: string[] } | null {
    const f = companyFilter(scope, alias, params.length + 1);
    return f ? { sql: f.sql, param: f.param } : null;
  }
}
