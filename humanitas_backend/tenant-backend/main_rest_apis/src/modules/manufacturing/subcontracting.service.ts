import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import {
  companyFilter,
  resolveCompanyScope,
} from '../../common/records/record-scope';
import type { CatalogContext } from '../../common/records/record-context';
import type {
  CreateSubcontractingOrderDto,
  ListSubcontractingOrdersQueryDto,
  ReceiveSubcontractingDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

const roundQty = (v: number, decimals = 4) => {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
};

@Injectable()
export class SubcontractingService {
  private readonly logger = new Logger(SubcontractingService.name);

  constructor(private readonly db: DatabaseService) {}

  async list(ctx: CatalogContext, query: ListSubcontractingOrdersQueryDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 40, 200);
    const offset = (page - 1) * limit;

    const f = companyFilter(scope, 'so', 1);
    const params: unknown[] = [];
    const where: string[] = [];

    if (f?.sql) { where.push(f.sql); params.push(f.param); }
    if (query.state) { params.push(query.state); where.push(`so.state = $${params.length}`); }
    if (query.vendor_id) { params.push(query.vendor_id); where.push(`so.vendor_id = $${params.length}`); }
    if (query.product_id) { params.push(query.product_id); where.push(`so.product_id = $${params.length}`); }
    if (query.search) { params.push(`%${query.search}%`); where.push(`(so.name ILIKE $${params.length} OR p.name ILIKE $${params.length})`); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(limit, offset);

    const [rows, [{ total }]] = await Promise.all([
      conn.query(
        `SELECT so.*, p.name AS product_name, p.sku AS product_sku,
                c.name AS vendor_name
           FROM mrp_subcontracting_orders so
           JOIN products p ON p.id = so.product_id
           JOIN contacts c ON c.id = so.vendor_id
         ${w}
         ORDER BY so.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      ),
      conn.query(`SELECT count(*)::int AS total FROM mrp_subcontracting_orders so JOIN products p ON p.id = so.product_id ${w}`, params.slice(0, -2)),
    ]);

    return { data: rows, meta: { total, page, limit } };
  }

  async get(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [order] = await conn.query(
      `SELECT so.*, p.name AS product_name, p.sku AS product_sku,
              c.name AS vendor_name
         FROM mrp_subcontracting_orders so
         JOIN products p ON p.id = so.product_id
         JOIN contacts c ON c.id = so.vendor_id
        WHERE so.id = $1`,
      [id],
    );
    if (!order) throw new BadRequestException('Subcontracting order not found');

    const lines = await conn.query(
      `SELECT sl.*, p.name AS product_name, p.sku AS product_sku
         FROM mrp_subcontracting_lines sl
         JOIN products p ON p.id = sl.product_id
        WHERE sl.order_id = $1 ORDER BY sl.created_at`,
      [id],
    );

    return { ...order, lines };
  }

  async create(ctx: CatalogContext, dto: CreateSubcontractingOrderDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const companyId = scope.companyIds?.[0] ?? null;
    const branchId = scope.branchIds?.[0] ?? null;

    const [bom] = await conn.query(
      `SELECT id, product_id, bom_type, quantity FROM mrp_boms WHERE id = $1 AND active = true`,
      [dto.bom_id],
    );
    if (!bom) throw new BadRequestException('BoM not found or not active');
    if (bom.bom_type !== 'subcontracting') {
      throw new BadRequestException('BoM must be of type subcontracting');
    }
    if (bom.product_id !== dto.product_id) {
      throw new BadRequestException('BoM does not belong to this product');
    }

    const name = await this.nextNumber(conn, companyId);

    const [order] = await conn.query(
      `INSERT INTO mrp_subcontracting_orders
         (name, bom_id, product_id, vendor_id, quantity, unit_cost, date_planned,
          mo_id, origin, notes, company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)
       RETURNING *`,
      [
        name, dto.bom_id, dto.product_id, dto.vendor_id, dto.quantity,
        dto.unit_cost ?? 0, dto.date_planned ?? null,
        dto.mo_id ?? null, dto.origin ?? null, dto.notes ?? null,
        companyId, branchId, ctx.user?.sub ?? null,
      ],
    );

    const bomLines: Row[] = await conn.query(
      `SELECT product_id, quantity FROM mrp_bom_lines WHERE bom_id = $1 AND line_type = 'component'`,
      [dto.bom_id],
    );
    const ratio = dto.quantity / (Number(bom.quantity) || 1);

    for (const line of bomLines) {
      const qty = roundQty(Number(line.quantity) * ratio);
      await conn.query(
        `INSERT INTO mrp_subcontracting_lines (order_id, product_id, quantity_planned, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [order.id, line.product_id, qty, companyId, branchId],
      );
    }

    this.logger.log(`Subcontracting order ${name} created for ${dto.quantity} units`);
    return this.get(ctx, order.id as string);
  }

  async send(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [order] = await conn.query(`SELECT * FROM mrp_subcontracting_orders WHERE id = $1`, [id]);
    if (!order) throw new BadRequestException('Order not found');
    if (order.state !== 'draft') throw new BadRequestException('Only draft orders can be sent');

    await conn.query(
      `UPDATE mrp_subcontracting_orders SET state = 'sent', date_sent = now(), updated_at = now(), updated_by = $2
       WHERE id = $1`,
      [id, ctx.user?.sub ?? null],
    );

    await conn.query(
      `UPDATE mrp_subcontracting_lines SET quantity_sent = quantity_planned WHERE order_id = $1`,
      [id],
    );

    this.logger.log(`Subcontracting order ${order.name} sent to vendor`);
    return this.get(ctx, id);
  }

  async receive(ctx: CatalogContext, id: string, dto: ReceiveSubcontractingDto) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [order] = await conn.query(`SELECT * FROM mrp_subcontracting_orders WHERE id = $1`, [id]);
    if (!order) throw new BadRequestException('Order not found');
    if (order.state !== 'sent' && order.state !== 'received') {
      throw new BadRequestException('Order must be in sent or partially received state');
    }

    const newReceived = roundQty(Number(order.quantity_received) + dto.quantity);
    const newState = newReceived >= Number(order.quantity) ? 'done' : 'received';

    await conn.query(
      `UPDATE mrp_subcontracting_orders
         SET quantity_received = $2, state = $3, date_received = now(), updated_at = now(), updated_by = $4
       WHERE id = $1`,
      [id, newReceived, newState, ctx.user?.sub ?? null],
    );

    this.logger.log(`Received ${dto.quantity} of subcontracting order ${order.name} (total: ${newReceived}/${order.quantity})`);
    return this.get(ctx, id);
  }

  async cancel(ctx: CatalogContext, id: string) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const [result] = await conn.query(
      `UPDATE mrp_subcontracting_orders SET state = 'cancelled', updated_at = now(), updated_by = $2
       WHERE id = $1 AND state NOT IN ('done', 'cancelled') RETURNING id`,
      [id, ctx.user?.sub ?? null],
    );
    if (!result) throw new BadRequestException('Order not found or cannot be cancelled');
    return this.get(ctx, id);
  }

  private async nextNumber(conn: { query: (sql: string, params?: unknown[]) => Promise<Row[]> }, companyId: string | null): Promise<string> {
    const [maxRow] = await conn.query(
      `SELECT name FROM mrp_subcontracting_orders ORDER BY created_at DESC LIMIT 1`,
    );
    if (maxRow?.name) {
      const num = parseInt(String(maxRow.name).replace(/\D/g, ''), 10);
      return `SC${String((num || 0) + 1).padStart(5, '0')}`;
    }
    return 'SC00001';
  }
}
