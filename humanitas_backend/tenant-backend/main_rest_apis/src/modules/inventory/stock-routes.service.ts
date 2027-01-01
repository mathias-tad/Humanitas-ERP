import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { csvCell } from '../../common/records/csv';
import { companyFilter, type Queryable } from '../../common/records/record-scope';
import { InventoryBase, ENTITY, blankToNull } from './inventory.base';
import type { CreateStockRouteDto, UpdateStockRouteDto, ConsumeConsignmentDto } from './stock-routes.dto';

type Row = Record<string, unknown>;

export interface ListRoutesQuery {
  product_id?: string;
  warehouse_id?: string;
  route_type?: string;
  search?: string;
  page?: number;
  limit?: number;
}

const ROUTE_COLUMNS = ['vendor_contact_id', 'vendor_name', 'source_warehouse_id', 'lead_days', 'notes', 'is_active'] as const;

@Injectable()
export class StockRoutesService extends InventoryBase {
  private readonly logger = new Logger(StockRoutesService.name);

  constructor(
    protected readonly databaseService: DatabaseService,
    protected readonly timeline: ActivityTimelineService,
    private readonly hooks: ModuleHooksService,
  ) {
    super();
  }

  async list(ctx: CatalogContext, q: ListRoutesQuery) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.product_id ?? null, q.warehouse_id ?? null, q.route_type ?? null,
      q.search ? `%${q.search.trim()}%` : null];
    const where = [
      '($1::uuid IS NULL OR sr.product_id = $1)',
      '($2::uuid IS NULL OR sr.warehouse_id = $2)',
      '($3::text IS NULL OR sr.route_type = $3)',
      '($4::text IS NULL OR p.name ILIKE $4 OR p.sku ILIKE $4)',
    ];
    const f = this.scopeFilter(scope, 'sr', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const limit = Math.min(Math.max(Number.isFinite(q.limit) ? Number(q.limit) : 50, 1), 200);
    const page = Math.max(Number.isFinite(q.page) ? Math.floor(Number(q.page)) : 1, 1);
    const from = `FROM inventory_stock_routes sr
      JOIN products p ON p.id = sr.product_id
      LEFT JOIN inventory_warehouses w ON w.id = sr.warehouse_id
      LEFT JOIN inventory_warehouses sw ON sw.id = sr.source_warehouse_id
      WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total ${from}`, params);
    const rows = await conn.query(
      `SELECT sr.*, p.name AS product_name, p.sku, w.name AS warehouse_name, sw.name AS source_warehouse_name
         ${from}
        ORDER BY p.name, sr.route_type
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data: rows, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    await this.findVisible(conn, scope, 'inventory_stock_routes', id, 'stock route');
    return this.one(conn, id);
  }

  async routesForProduct(ctx: CatalogContext, productId: string) {
    const { conn, scope } = await this.open(ctx);
    await this.visibleProduct(conn, scope, productId);
    const params: unknown[] = [productId];
    const where = ['sr.product_id = $1', 'sr.is_active'];
    const f = this.scopeFilter(scope, 'sr', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const rows = await conn.query(
      `SELECT sr.*, p.name AS product_name, p.sku, w.name AS warehouse_name, sw.name AS source_warehouse_name
         FROM inventory_stock_routes sr
         JOIN products p ON p.id = sr.product_id
         LEFT JOIN inventory_warehouses w ON w.id = sr.warehouse_id
         LEFT JOIN inventory_warehouses sw ON sw.id = sr.source_warehouse_id
        WHERE ${where.join(' AND ')}
        ORDER BY sr.route_type, w.name`,
      params,
    );
    return { data: rows };
  }

  async create(ctx: CatalogContext, dto: CreateStockRouteDto) {
    const { conn, scope } = await this.open(ctx);
    const product = await this.visibleProduct(conn, scope, dto.product_id);
    let whCompany: string | null = null;
    let whBranch: string | null = null;
    if (dto.warehouse_id) {
      const wh = await this.findVisible<Row>(conn, scope, 'inventory_warehouses', dto.warehouse_id, 'warehouse');
      whCompany = (wh.company_id as string | null) ?? null;
      whBranch = (wh.branch_id as string | null) ?? null;
    }
    const place = this.placement(scope, whCompany ?? undefined, whBranch ?? undefined);
    let created: Row;
    try {
      [created] = await conn.query(
        `INSERT INTO inventory_stock_routes
           (product_id, warehouse_id, route_type, vendor_contact_id, vendor_name, source_warehouse_id,
            lead_days, notes, is_active, company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)
         RETURNING id`,
        [dto.product_id, dto.warehouse_id ?? null, dto.route_type,
          dto.vendor_contact_id ?? null, blankToNull(dto.vendor_name) ?? null, dto.source_warehouse_id ?? null,
          dto.lead_days ?? null, blankToNull(dto.notes) ?? null, dto.is_active ?? true,
          place.company_id, place.branch_id ?? null, ctx.user?.sub ?? null],
      );
    } catch (e) {
      this.rethrow(e);
    }
    const label = dto.route_type === 'make_to_order' ? 'Make to order' : dto.route_type === 'dropship' ? 'Dropship' : dto.route_type === 'consignment' ? 'Consignment' : 'Buy';
    await this.record(ctx, ENTITY.stockRoute, created.id as string, 'created',
      `${label} route for ${product.name}${dto.warehouse_id ? '' : ' (all warehouses)'}`);
    return this.one(conn, created.id as string);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateStockRouteDto) {
    const { conn, scope } = await this.open(ctx);
    const before = await this.findVisible<Row>(conn, scope, 'inventory_stock_routes', id, 'stock route');
    const row: Row = { ...dto };
    if (row.vendor_name !== undefined) row.vendor_name = blankToNull(row.vendor_name);
    if (row.notes !== undefined) row.notes = blankToNull(row.notes);
    const cols = ROUTE_COLUMNS.filter((c) => row[c] !== undefined);
    if (cols.length) {
      await conn.query(
        `UPDATE inventory_stock_routes SET ${cols.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_by = $${cols.length + 1}, updated_at = now()
          WHERE id = $${cols.length + 2}`,
        [...cols.map((c) => row[c] ?? null), ctx.user?.sub ?? null, id],
      );
      const after = (await conn.query(`SELECT * FROM inventory_stock_routes WHERE id = $1`, [id]))[0] as Row;
      await this.timeline.recordChanges(ctx.tenantId, {
        entityType: ENTITY.stockRoute, entityId: id, moduleKey: 'inventory', before, after,
        fields: { vendor_name: 'Vendor', lead_days: 'Lead time (days)', is_active: 'Active', notes: 'Notes',
          source_warehouse_id: 'Source warehouse' },
        actorId: ctx.user?.sub, client: ctx.client,
      });
    }
    return this.one(conn, id);
  }

  async remove(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const route = await this.findVisible<Row>(conn, scope, 'inventory_stock_routes', id, 'stock route');
    await conn.query(`DELETE FROM inventory_stock_routes WHERE id = $1`, [id]);
    await this.record(ctx, ENTITY.stockRoute, id, 'deleted', 'Stock route removed',
      { product_id: route.product_id, route_type: route.route_type });
    return { id, deleted: true };
  }

  // ── Consignment ───────────────────────────────────────────────────────────────

  async consignmentStock(ctx: CatalogContext, q: { warehouse_id?: string; search?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [q.warehouse_id ?? null, q.search ? `%${q.search.trim()}%` : null];
    const where = [
      'q.owner_id IS NOT NULL',
      'q.quantity > 0',
      "loc.usage = 'internal'",
      '($1::uuid IS NULL OR loc.warehouse_id = $1)',
      '($2::text IS NULL OR p.name ILIKE $2 OR p.sku ILIKE $2)',
    ];
    const f = this.scopeFilter(scope, 'q', params);
    if (f) { params.push(...f.param); where.push(f.sql); }
    const limit = Math.min(Math.max(Number.isFinite(q.limit) ? Number(q.limit) : 50, 1), 200);
    const page = Math.max(Number.isFinite(q.page) ? Math.floor(Number(q.page)) : 1, 1);
    const from = `FROM inventory_quants q
      JOIN products p ON p.id = q.product_id
      JOIN inventory_locations loc ON loc.id = q.location_id
      LEFT JOIN inventory_warehouses w ON w.id = loc.warehouse_id
      LEFT JOIN inventory_lots l ON l.id = q.lot_id
      WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(`SELECT count(*)::int AS total ${from}`, params);
    const rows = await conn.query(
      `SELECT q.product_id, p.name AS product_name, p.sku, q.lot_id, l.name AS lot_name,
              loc.warehouse_id, w.name AS warehouse_name, loc.code AS location_name,
              q.owner_id, q.quantity, q.unit_cost
         ${from}
        ORDER BY p.name, w.name
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return {
      data: (rows as Row[]).map((r) => ({
        ...r, quantity: Number(r.quantity), unit_cost: Number(r.unit_cost),
      })),
      meta: { page, limit, total },
    };
  }

  async consumeConsignment(ctx: CatalogContext, dto: ConsumeConsignmentDto) {
    const { conn, scope } = await this.open(ctx);
    const product = await this.visibleProduct(conn, scope, dto.product_id);
    const wh = await this.findVisible<Row>(conn, scope, 'inventory_warehouses', dto.warehouse_id, 'warehouse');
    const lotFilter = dto.lot_id ? 'AND q.lot_id = $3' : 'AND q.lot_id IS NULL';
    const params: unknown[] = [dto.product_id, dto.owner_id];
    if (dto.lot_id) params.push(dto.lot_id);
    const [quant] = await conn.query(
      `SELECT q.id, q.quantity, q.unit_cost, q.location_id FROM inventory_quants q
         JOIN inventory_locations loc ON loc.id = q.location_id
        WHERE q.product_id = $1 AND q.owner_id = $2 ${lotFilter}
          AND loc.warehouse_id = $${dto.lot_id ? 4 : 3} AND loc.usage = 'internal' AND q.quantity > 0
        ORDER BY q.quantity DESC LIMIT 1`,
      [...params, dto.warehouse_id],
    );
    if (!quant) throw new BadRequestException('No consignment stock found for this product, owner and warehouse');
    const available = Number(quant.quantity);
    if (dto.quantity > available) throw new BadRequestException(`Only ${available} available; requested ${dto.quantity}`);
    await (conn as { transaction<T>(fn: (m: Queryable) => Promise<T>): Promise<T> }).transaction(async (m: Queryable) => {
      await m.query(
        `UPDATE inventory_quants SET quantity = quantity - $1, updated_at = now() WHERE id = $2`,
        [dto.quantity, quant.id],
      );
      const [existing] = await m.query(
        `SELECT id FROM inventory_quants
          WHERE product_id = $1 AND location_id = $2 ${dto.lot_id ? 'AND lot_id = $5' : 'AND lot_id IS NULL'} AND owner_id IS NULL`,
        dto.lot_id ? [dto.product_id, quant.location_id, dto.owner_id, dto.quantity, dto.lot_id] : [dto.product_id, quant.location_id],
      );
      if (existing) {
        await m.query(
          `UPDATE inventory_quants SET quantity = quantity + $1, updated_at = now() WHERE id = $2`,
          [dto.quantity, existing.id],
        );
      } else {
        await m.query(
          `INSERT INTO inventory_quants (product_id, location_id, lot_id, quantity, unit_cost, owner_id, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, NULL, $6, $7)`,
          [dto.product_id, quant.location_id, dto.lot_id ?? null, dto.quantity, Number(quant.unit_cost),
            (wh.company_id as string | null) ?? null, (wh.branch_id as string | null) ?? null],
        );
      }
      await m.query(
        `INSERT INTO inventory_consignment_consumptions
           (product_id, lot_id, warehouse_id, location_id, owner_id, owner_name, quantity, unit_cost, reason, source_document, notes,
            company_id, branch_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [dto.product_id, dto.lot_id ?? null, dto.warehouse_id, quant.location_id, dto.owner_id, null,
          dto.quantity, Number(quant.unit_cost), dto.reason ?? 'manual', blankToNull(dto.source_document) ?? null,
          blankToNull(dto.notes) ?? null, (wh.company_id as string | null) ?? null,
          (wh.branch_id as string | null) ?? null, ctx.user?.sub ?? null],
      );
    });
    const [consumption] = await (conn as { query(sql: string, params?: unknown[]): Promise<Row[]> }).query(
      `SELECT id FROM inventory_consignment_consumptions WHERE product_id = $1 AND owner_id = $2 AND warehouse_id = $3 AND quantity = $4
         ORDER BY created_at DESC LIMIT 1`,
      [dto.product_id, dto.owner_id, dto.warehouse_id, dto.quantity],
    );
    await this.record(ctx, ENTITY.consignment, quant.id as string, 'activity',
      `${dto.quantity} of ${product.name} consumed from consignment (${dto.reason ?? 'manual'})`);
    await this.hooks.notify('inventory.consignment.consumed', {
      tenantId: ctx.tenantId, ctx, conn: conn as any,
      consumption: {
        id: String(consumption?.id ?? ''), product_id: dto.product_id, product_name: product.name as string,
        lot_id: dto.lot_id ?? null, warehouse_id: dto.warehouse_id, owner_id: dto.owner_id,
        owner_name: null, quantity: dto.quantity, unit_cost: Number(quant.unit_cost),
        reason: dto.reason ?? 'manual', source_document: (blankToNull(dto.source_document) as string | null) ?? null,
        company_id: (wh.company_id as string | null) ?? null, branch_id: (wh.branch_id as string | null) ?? null,
      },
    });
    return { consumed: dto.quantity, product_name: product.name };
  }

  async reverseConsignment(ctx: CatalogContext, consumptionId: string) {
    const { conn, scope } = await this.open(ctx);
    const [c] = await (conn as { query(sql: string, params?: unknown[]): Promise<Row[]> }).query(
      `SELECT * FROM inventory_consignment_consumptions WHERE id = $1`, [consumptionId],
    );
    if (!c) throw new BadRequestException('That consignment consumption was not found');
    if (c.reversed) throw new BadRequestException('This consumption is already reversed');
    const product = await this.visibleProduct(conn, scope, c.product_id as string);
    await (conn as { transaction<T>(fn: (m: Queryable) => Promise<T>): Promise<T> }).transaction(async (m: Queryable) => {
      const lotFilter = c.lot_id ? 'AND lot_id = $3' : 'AND lot_id IS NULL';
      const params: unknown[] = [c.product_id, c.location_id];
      if (c.lot_id) params.push(c.lot_id);
      // The consumed goods must still be here (own stock) to hand them back to the vendor.
      const [free] = await m.query(
        `SELECT COALESCE(sum(quantity), 0) AS q FROM inventory_quants WHERE product_id = $1 AND location_id = $2 ${lotFilter} AND owner_id IS NULL`,
        params,
      );
      if (Number(free?.q ?? 0) < Number(c.quantity)) {
        throw new BadRequestException(`Only ${Number(free?.q ?? 0)} of ${product.name} is left in that location; the consumed goods were already used`);
      }
      const [ownedQuant] = await m.query(
        `SELECT id FROM inventory_quants WHERE product_id = $1 AND location_id = $2 ${lotFilter} AND owner_id = $${params.length + 1}`,
        [...params, c.owner_id],
      );
      if (ownedQuant) {
        await m.query(`UPDATE inventory_quants SET quantity = quantity + $1, updated_at = now() WHERE id = $2`, [c.quantity, ownedQuant.id]);
      } else {
        await m.query(
          `INSERT INTO inventory_quants (product_id, location_id, lot_id, quantity, unit_cost, owner_id, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [c.product_id, c.location_id, c.lot_id ?? null, c.quantity, c.unit_cost, c.owner_id, c.company_id ?? null, c.branch_id ?? null],
        );
      }
      const [freeQuant] = await m.query(
        `SELECT id, quantity FROM inventory_quants WHERE product_id = $1 AND location_id = $2 ${lotFilter} AND owner_id IS NULL`,
        params,
      );
      if (freeQuant) {
        const newQty = Number(freeQuant.quantity) - Number(c.quantity);
        if (newQty <= 0) await m.query(`DELETE FROM inventory_quants WHERE id = $1`, [freeQuant.id]);
        else await m.query(`UPDATE inventory_quants SET quantity = $1, updated_at = now() WHERE id = $2`, [newQty, freeQuant.id]);
      }
      await m.query(`UPDATE inventory_consignment_consumptions SET reversed = true, reversed_at = now() WHERE id = $1`, [consumptionId]);
    });
    await this.record(ctx, ENTITY.consignment, consumptionId, 'activity',
      `${c.quantity} of ${product.name} consignment consumption reversed`);
    await this.hooks.notify('inventory.consignment.reversed', {
      tenantId: ctx.tenantId, ctx, conn: conn as any,
      consumption_id: consumptionId, bill_line_id: (c.bill_line_id as string | null) ?? null,
      company_id: (c.company_id as string | null) ?? null, branch_id: (c.branch_id as string | null) ?? null,
    });
    return { reversed: true, product_name: product.name };
  }

  async consignmentToBill(ctx: CatalogContext, q: { search?: string; page?: number; limit?: number }) {
    const { conn, scope } = await this.open(ctx);
    const page = q.page ?? 1;
    const limit = Math.min(q.limit ?? 40, 200);
    const params: unknown[] = [];
    const where: string[] = ['NOT c.reversed', 'c.bill_line_id IS NULL'];
    const f = companyFilter(scope, 'c', params.length + 1);
    if (f) { where.push(f.sql); params.push(f.param); }
    if (q.search) {
      params.push(`%${q.search}%`);
      where.push(`(p.name ILIKE $${params.length} OR co.name ILIKE $${params.length})`);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM inventory_consignment_consumptions c
         JOIN products p ON p.id = c.product_id LEFT JOIN contacts co ON co.id = c.owner_id ${w}`, params,
    );
    const offset = (page - 1) * limit;
    const rows = await conn.query(
      `SELECT c.id, c.product_id, p.name AS product_name, p.sku, c.owner_id, co.name AS owner_name,
              c.quantity, c.unit_cost, c.reason, c.source_document, c.created_at,
              c.company_id, c.branch_id
         FROM inventory_consignment_consumptions c
         JOIN products p ON p.id = c.product_id LEFT JOIN contacts co ON co.id = c.owner_id
        ${w} ORDER BY c.created_at DESC OFFSET $${params.length + 1} LIMIT $${params.length + 2}`,
      [...params, offset, limit],
    );
    return { data: rows, meta: { total, page, limit } };
  }

  /** Sends each visible unbilled consumption to the billing bridge again (it never bills one twice). */
  async billPendingConsignment(ctx: CatalogContext) {
    const u = ctx.user as { role?: string; permissions?: string[] } | undefined;
    const perms = u?.permissions ?? [];
    if (!(u?.role === 'owner' || u?.role === 'admin' || perms.includes('*') || perms.includes('create_vendor_bills'))) {
      throw new ForbiddenException('You need "Create Vendor Bills" to put consumed stock on vendor bills');
    }
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [];
    const f = companyFilter(scope, 'c', 1);
    if (f) params.push(f.param);
    const rows: Row[] = await conn.query(
      `SELECT c.*, p.name AS product_name FROM inventory_consignment_consumptions c JOIN products p ON p.id = c.product_id
        WHERE NOT c.reversed AND c.bill_line_id IS NULL ${f ? `AND ${f.sql}` : ''}
        ORDER BY c.created_at LIMIT 500`,
      params,
    );
    for (const c of rows) {
      await this.hooks.notify('inventory.consignment.consumed', {
        tenantId: ctx.tenantId, ctx, conn: conn as any,
        consumption: {
          id: String(c.id), product_id: String(c.product_id), product_name: String(c.product_name), lot_id: c.lot_id ? String(c.lot_id) : null,
          warehouse_id: String(c.warehouse_id), owner_id: String(c.owner_id), owner_name: c.owner_name ? String(c.owner_name) : null,
          quantity: Number(c.quantity), unit_cost: Number(c.unit_cost), reason: c.reason ? String(c.reason) : 'manual', source_document: c.source_document ? String(c.source_document) : null,
          company_id: c.company_id ? String(c.company_id) : null, branch_id: c.branch_id ? String(c.branch_id) : null,
        },
      });
    }
    const [{ n }] = await conn.query(
      `SELECT count(*)::int AS n FROM inventory_consignment_consumptions WHERE id = ANY($1::uuid[]) AND bill_line_id IS NOT NULL`,
      [rows.map((r) => r.id)],
    );
    return { billed: n, left: rows.length - n };
  }

  async consignmentCsv(ctx: CatalogContext, q: { warehouse_id?: string; search?: string }): Promise<string> {
    const { data } = await this.consignmentStock(ctx, { ...q, page: 1, limit: 200 });
    const head = ['Product', 'SKU', 'Lot', 'Warehouse', 'Location', 'Owner', 'Quantity', 'Unit cost'];
    const body = (data as Row[]).map((r) => [
      r.product_name, r.sku, r.lot_name ?? '', r.warehouse_name, r.location_name,
      r.owner_id, r.quantity, r.unit_cost,
    ].map(csvCell).join(','));
    return [head.map(csvCell).join(','), ...body].join('\n');
  }

  // ── Helpers ───────────────────────────────────────────────────────────────────

  private async one(conn: Queryable, id: string): Promise<Row> {
    const [r] = await conn.query(
      `SELECT sr.*, p.name AS product_name, p.sku, w.name AS warehouse_name, sw.name AS source_warehouse_name
         FROM inventory_stock_routes sr
         JOIN products p ON p.id = sr.product_id
         LEFT JOIN inventory_warehouses w ON w.id = sr.warehouse_id
         LEFT JOIN inventory_warehouses sw ON sw.id = sr.source_warehouse_id
        WHERE sr.id = $1`,
      [id],
    );
    if (!r) throw new BadRequestException('That stock route no longer exists');
    return r;
  }
}
