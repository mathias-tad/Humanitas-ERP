import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { TransfersService } from '../inventory/transfers.service';
import { ExciseService } from './excise.service';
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
  CreateManufacturingOrderDto,
  ListManufacturingOrdersQueryDto,
  MarkDoneDto,
  MergeManufacturingOrdersDto,
  ProduceDto,
  SplitManufacturingOrderDto,
  UpdateManufacturingOrderDto,
} from './manufacturing.dto';

type Row = Record<string, unknown>;

const roundQty = (v: number, decimals = 4) => {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
};

/** A quantity for a message: up to 4 decimals, no trailing zeros. */
const fmtQty = (n: number) => String(Math.round(n * 10_000) / 10_000);

@Injectable()

export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly hooks: ModuleHooksService,
    private readonly transfers: TransfersService,
    private readonly excise: ExciseService,
  ) {}

  async list(ctx: CatalogContext, q: ListManufacturingOrdersQueryDto) {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [
      q.search ? `%${q.search}%` : null,
      q.state ?? null,
      q.product_id ?? null,
      q.priority ?? null,
      q.date_from ?? null,
      q.date_to ?? null,
    ];
    const where = [
      '($1::text IS NULL OR mo.name ILIKE $1 OR p.name ILIKE $1 OR mo.origin ILIKE $1)',
      '($2::text IS NULL OR mo.state = $2)',
      '($3::uuid IS NULL OR mo.product_id = $3)',
      '($4::text IS NULL OR mo.priority = $4)',
      '($5::timestamptz IS NULL OR mo.date_planned >= $5)',
      '($6::timestamptz IS NULL OR mo.date_planned <= $6)',
    ];
    const f = this.scopeFilter(scope, 'mo', params);
    if (f) { params.push(f.param); where.push(f.sql); }
    const limit = Math.min(q.limit ?? 100, 500);
    const page = q.page ?? 1;
    const w = `WHERE ${where.join(' AND ')}`;
    const [{ total }] = await conn.query(
      `SELECT count(*)::int AS total FROM mrp_manufacturing_orders mo JOIN products p ON p.id = mo.product_id ${w}`,
      params,
    );
    const data = await conn.query(
      `SELECT mo.*, p.name AS product_name, p.sku AS product_sku,
              (SELECT um.name FROM uoms um WHERE um.id = COALESCE(mo.uom_id, p.uom_id)) AS uom_name,
              b.reference AS bom_reference
         FROM mrp_manufacturing_orders mo
         JOIN products p ON p.id = mo.product_id
         LEFT JOIN mrp_boms b ON b.id = mo.bom_id
         ${w}
         ORDER BY mo.date_planned DESC NULLS LAST, mo.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, (page - 1) * limit],
    );
    return { data, meta: { page, limit, total } };
  }

  async get(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const mo = await this.findVisible(conn, scope, id);
    const [product] = await conn.query(
      `SELECT p.name, p.sku, (SELECT um.name FROM uoms um WHERE um.id = COALESCE($2::uuid, p.uom_id)) AS uom_name,
              (SELECT b.reference FROM mrp_boms b WHERE b.id = $3::uuid) AS bom_reference,
              (SELECT COALESCE(l.code, l.name) FROM inventory_locations l WHERE l.id = $4::uuid) AS location_src_name,
              (SELECT COALESCE(l.code, l.name) FROM inventory_locations l WHERE l.id = $5::uuid) AS location_dest_name
         FROM products p WHERE p.id = $1`,
      [mo.product_id, mo.uom_id ?? null, mo.bom_id ?? null, mo.location_src_id ?? null, mo.location_dest_id ?? null],
    );
    const consumeLines = await conn.query(
      `SELECT cl.*, p.name AS product_name, p.sku AS product_sku,
              (SELECT um.name FROM uoms um WHERE um.id = COALESCE(cl.uom_id, p.uom_id)) AS uom_name
         FROM mrp_consume_lines cl JOIN products p ON p.id = cl.product_id
        WHERE cl.mo_id = $1 ORDER BY cl.created_at`,
      [id],
    );
    const produceLines = await conn.query(
      `SELECT pl.*, p.name AS product_name, p.sku AS product_sku,
              (SELECT um.name FROM uoms um WHERE um.id = COALESCE(pl.uom_id, p.uom_id)) AS uom_name
         FROM mrp_produce_lines pl JOIN products p ON p.id = pl.product_id
        WHERE pl.mo_id = $1 ORDER BY pl.created_at`,
      [id],
    );
    const workOrders = await conn.query(
      `SELECT wo.*, wc.name AS work_center_name
         FROM mrp_work_orders wo JOIN mrp_work_centers wc ON wc.id = wo.work_center_id
        WHERE wo.mo_id = $1 ORDER BY wo.sequence, wo.created_at`,
      [id],
    );
    const [backorderOf] = mo.backorder_of
      ? await conn.query(`SELECT name FROM mrp_manufacturing_orders WHERE id = $1`, [mo.backorder_of])
      : [null];
    const [splitFrom] = mo.split_from
      ? await conn.query(`SELECT name FROM mrp_manufacturing_orders WHERE id = $1`, [mo.split_from])
      : [null];
    const backorders: Row[] = await conn.query(
      `SELECT id, name, state, quantity FROM mrp_manufacturing_orders WHERE backorder_of = $1 ORDER BY created_at`,
      [id],
    );

    return {
      ...mo,
      product_name: product?.name,
      product_sku: product?.sku,
      uom_name: product?.uom_name ?? null,
      bom_reference: product?.bom_reference ?? null,
      location_src_name: product?.location_src_name ?? null,
      location_dest_name: product?.location_dest_name ?? null,
      backorder_of_name: backorderOf?.name ?? null,
      split_from_name: splitFrom?.name ?? null,
      backorders,
      consume_lines: consumeLines,
      produce_lines: produceLines,
      work_orders: workOrders,
    };
  }

  async create(ctx: CatalogContext, dto: CreateManufacturingOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const company = dto.company_id !== undefined ? dto.company_id : defaultRecordCompany(scope);
    assertCompanyAssignable(scope, company);
    const branch = dto.branch_id !== undefined ? dto.branch_id : defaultRecordBranch(scope);
    assertBranchAssignable(scope, branch);

    const [product] = await conn.query(
      `SELECT id, name, company_id, branch_id FROM products WHERE id = $1`,
      [dto.product_id],
    );
    if (!product || !isVisible(scope, product.company_id, product.branch_id)) {
      throw new NotFoundException('Product not found');
    }

    if (dto.bom_id) {
      const [bom] = await conn.query(
        `SELECT id, product_id, active, company_id, branch_id FROM mrp_boms WHERE id = $1`,
        [dto.bom_id],
      );
      if (!bom || !isVisible(scope, bom.company_id, bom.branch_id)) {
        throw new NotFoundException('Bill of Materials not found');
      }
      if (!bom.active) throw new BadRequestException('That Bill of Materials is not active');
      if (String(bom.product_id) !== String(dto.product_id)) {
        throw new BadRequestException('The Bill of Materials does not belong to this product');
      }
    }

    if (dto.lot_id) {
      const [lot] = await conn.query(
        `SELECT id, product_id, company_id, branch_id FROM inventory_lots WHERE id = $1`,
        [dto.lot_id],
      );
      if (!lot || !isVisible(scope, lot.company_id, lot.branch_id)) {
        throw new NotFoundException('Lot/serial not found');
      }
      if (String(lot.product_id) !== String(dto.product_id)) {
        throw new BadRequestException('The lot does not belong to this product');
      }
    }

    await this.checkLocations(conn, scope, dto.location_src_id, dto.location_dest_id);

    // The source/destination default to Manufacturing Settings, as in Odoo's operation type.
    const mrpSettings = await this.settingsFor(conn, company ?? null);
    const locationSrc = dto.location_src_id ?? (mrpSettings.default_location_src as string | null) ?? null;
    const locationDest = dto.location_dest_id ?? (mrpSettings.default_location_dest as string | null) ?? null;

    const name = await this.nextMoNumber(conn, company);

    const [mo] = await conn.query(
      `INSERT INTO mrp_manufacturing_orders
         (name, product_id, bom_id, quantity, uom_id, date_planned, date_deadline, priority,
          origin, source_model, source_id, lot_id, location_src_id, location_dest_id, notes,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18)
       RETURNING *`,
      [
        name, dto.product_id, dto.bom_id ?? null, dto.quantity,
        dto.uom_id ?? null, dto.date_planned ?? null, dto.date_deadline ?? null,
        dto.priority ?? 'normal', dto.origin ?? null, dto.source_model ?? null,
        dto.source_id ?? null, dto.lot_id ?? null, locationSrc,
        locationDest, dto.notes ?? null,
        company ?? null, branch ?? null, ctx.user?.sub ?? null,
      ],
    );

    if (dto.bom_id) {
      await this.createConsumeLinesFromBom(conn, mo.id as string, dto.bom_id, dto.quantity, company, branch);
    }

    return this.get(ctx, mo.id as string);
  }

  async update(ctx: CatalogContext, id: string, dto: UpdateManufacturingOrderDto) {
    const { conn, scope } = await this.open(ctx);
    const mo = await this.findVisible(conn, scope, id);
    if (mo.state !== 'draft') {
      throw new BadRequestException('Only draft manufacturing orders can be edited');
    }

    const sets: string[] = [];
    const params: unknown[] = [id];
    const push = (col: string, val: unknown) => {
      if (val === undefined) return;
      params.push(val);
      sets.push(`${col} = $${params.length}`);
    };
    await this.checkLocations(conn, scope, dto.location_src_id, dto.location_dest_id);
    push('quantity', dto.quantity);
    push('uom_id', dto.uom_id);
    push('date_planned', dto.date_planned);
    push('date_deadline', dto.date_deadline);
    push('priority', dto.priority);
    push('origin', dto.origin);
    push('lot_id', dto.lot_id);
    push('location_src_id', dto.location_src_id);
    push('location_dest_id', dto.location_dest_id);
    push('notes', dto.notes);
    if (!sets.length) return this.get(ctx, id);
    params.push(ctx.user?.sub ?? null);
    sets.push(`updated_by = $${params.length}`);
    sets.push('updated_at = now()');
    const quantityChanged = dto.quantity !== undefined && Number(dto.quantity) !== Number(mo.quantity);
    await conn.transaction(async (tx: Queryable) => {
      // Still a draft when saved (a confirm in between wins).
      const [row] = await tx.query(
        `UPDATE mrp_manufacturing_orders SET ${sets.join(', ')} WHERE id = $1 AND state = 'draft'
         RETURNING bom_id, company_id, branch_id`,
        params,
      );
      if (!row) throw new BadRequestException('Only draft manufacturing orders can be edited');
      // The components to consume follow the quantity to produce.
      if (quantityChanged && row.bom_id) {
        await tx.query(`DELETE FROM mrp_consume_lines WHERE mo_id = $1`, [id]);
        await this.createConsumeLinesFromBom(
          tx, id, row.bom_id as string, Number(dto.quantity), row.company_id as string | null, row.branch_id as string | null,
        );
      }
    });
    return this.get(ctx, id);
  }

  async confirm(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const mo = await this.findVisible(conn, scope, id);
    const [updated] = await conn.query(
      `UPDATE mrp_manufacturing_orders SET state = 'confirmed', updated_by = $2, updated_at = now()
       WHERE id = $1 AND state = 'draft' RETURNING id`,
      [id, ctx.user?.sub ?? null],
    );
    if (!updated) throw new BadRequestException('Only draft orders can be confirmed, or the order was modified concurrently');
    // Work orders are planned when the order is confirmed, as in Odoo (start also makes them for
    // orders confirmed before this; making them is idempotent).
    if (mo.bom_id) {
      const settings = await this.settingsFor(conn, mo.company_id as string | null);
      if (settings.auto_create_work_orders) {
        await this.createWorkOrdersFromBom(conn, id, mo.bom_id as string, Number(mo.quantity), mo.company_id as string | null, mo.branch_id as string | null);
      }
    }
    await this.hooks.notify('manufacturing.order.confirmed', { orderId: id, tenantId: ctx.tenantId });
    return this.get(ctx, id);
  }

  async start(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const mo = await this.findVisible(conn, scope, id);
    const [updated] = await conn.query(
      `UPDATE mrp_manufacturing_orders SET state = 'progress', date_start = now(), updated_by = $2, updated_at = now()
       WHERE id = $1 AND state = 'confirmed' RETURNING id`,
      [id, ctx.user?.sub ?? null],
    );
    if (!updated) throw new BadRequestException('Only confirmed orders can be started, or the order was modified concurrently');

    if (mo.bom_id) {
      const settings = await this.settingsFor(conn, mo.company_id as string | null);
      if (settings.auto_create_work_orders) {
        await this.createWorkOrdersFromBom(conn, id, mo.bom_id as string, Number(mo.quantity), mo.company_id as string | null, mo.branch_id as string | null);
      }
    }

    return this.get(ctx, id);
  }

  async produce(ctx: CatalogContext, id: string, dto: ProduceDto) {
    if (dto.quantity <= 0) throw new BadRequestException('Production quantity must be positive');

    const { conn, scope } = await this.open(ctx);
    // Inventory validates the transfers on its own connection, so the warehouse's production
    // location must already be committed: create it (once) before the transaction.
    const current = await this.findVisible(conn, scope, id);
    const whId = await this.resolveWarehouse(conn, current);
    if (whId) await this.productionLocation(conn, whId);

    const hookPayload = await conn.transaction(async (tx: Queryable) => {
      const [mo] = await tx.query(
        `SELECT * FROM mrp_manufacturing_orders WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!mo || !isVisible(scope, mo.company_id as string | null, mo.branch_id as string | null)) {
        throw new NotFoundException('That manufacturing order was not found');
      }
      if (mo.state !== 'progress' && mo.state !== 'confirmed') {
        throw new BadRequestException('Order must be in progress or confirmed to record production');
      }

      const settings = await this.settingsFor(tx, mo.company_id as string | null);
      const newProduced = Number(mo.quantity_produced) + dto.quantity;
      if (!settings.allow_overproduction && newProduced > Number(mo.quantity)) {
        throw new BadRequestException(
          'Production exceeds the planned quantity. Enable overproduction in settings or reduce the quantity.',
        );
      }

      if (mo.state === 'confirmed') {
        const [moved] = await tx.query(
          `UPDATE mrp_manufacturing_orders SET state = 'progress', date_start = COALESCE(date_start, now()), updated_at = now()
           WHERE id = $1 AND state = 'confirmed' RETURNING id`,
          [id],
        );
        if (!moved) throw new BadRequestException('Order was modified concurrently');
      }

      const [produceLine] = await tx.query(
        `INSERT INTO mrp_produce_lines (mo_id, product_id, quantity, uom_id, lot_id, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [id, mo.product_id, dto.quantity, mo.uom_id ?? null, dto.lot_id ?? null, mo.company_id ?? null, mo.branch_id ?? null],
      );

      const ratio = dto.quantity / Math.max(Number(mo.quantity), 1);
      const consumeLines: Row[] = await tx.query(
        `SELECT cl.id, cl.product_id, cl.quantity_planned, cl.quantity_consumed, cl.cost_per_unit, cl.uom_id,
                (SELECT p.name FROM products p WHERE p.id = cl.product_id) AS product_name
           FROM mrp_consume_lines cl WHERE cl.mo_id = $1 AND cl.state <> 'done' FOR UPDATE OF cl`,
        [id],
      );

      let materialCostCents = 0;
      for (const cl of consumeLines) {
        const portion = roundQty(Number(cl.quantity_planned) * ratio);
        const newConsumed = roundQty(Number(cl.quantity_consumed) + portion);
        const cost = await this.componentCost(tx, cl.product_id as string, mo.company_id as string | null);
        materialCostCents += Math.round(portion * cost * 100);
        await tx.query(
          `UPDATE mrp_consume_lines SET quantity_consumed = $2, cost_per_unit = $3, updated_at = now() WHERE id = $1`,
          [cl.id, newConsumed, cost],
        );
      }

      await tx.query(
        `UPDATE mrp_manufacturing_orders SET quantity_produced = $2, updated_by = $3, updated_at = now() WHERE id = $1`,
        [id, newProduced, ctx.user?.sub ?? null],
      );

      const totalLabour = await this.labourCost(tx, id);
      const labourThisStep = newProduced > 0 ? totalLabour * (dto.quantity / newProduced) : 0;
      const unitCost = roundQty((materialCostCents / 100 + labourThisStep) / dto.quantity, 2);

      const { consumeTransferId, produceTransferId } =
        await this.moveStock(ctx, tx, mo, dto.quantity, consumeLines, ratio, unitCost);

      await tx.query(
        `UPDATE mrp_produce_lines SET transfer_id = $2 WHERE id = $1`,
        [produceLine.id, produceTransferId],
      );
      if (consumeTransferId) {
        await tx.query(
          `UPDATE mrp_consume_lines SET transfer_id = $2, updated_at = now() WHERE mo_id = $1 AND transfer_id IS NULL AND state <> 'done'`,
          [id, consumeTransferId],
        );
      }

      const exciseRate = await this.excise.effectiveExciseRate(tx, mo.product_id as string);
      const exciseAmount = this.excise.computeExcise(dto.quantity, unitCost, exciseRate);
      if (exciseAmount > 0) {
        await this.excise.recordProduceLineExcise(tx, produceLine.id as string, exciseRate, exciseAmount, mo.company_id as string | null);
        await this.excise.updateMoExciseTotal(tx, id, mo.company_id as string | null);
      }

      return { orderId: id, tenantId: ctx.tenantId, quantity: dto.quantity, exciseRate, exciseAmount, produceLineId: produceLine.id as string };
    });

    await this.hooks.notify('manufacturing.order.produced', hookPayload);
    if (hookPayload.exciseAmount > 0) {
      const { conn: c2, scope: s2 } = await this.open(ctx);
      const moForExcise = await this.findVisible(c2, s2, id);
      await this.excise.postExciseJournal(ctx, moForExcise, hookPayload.exciseAmount, hookPayload.produceLineId);
    }
    return this.get(ctx, id);
  }

  async markDone(ctx: CatalogContext, id: string, dto?: MarkDoneDto) {
    const { conn, scope } = await this.open(ctx);

    const hookPayload = await conn.transaction(async (tx: Queryable) => {
      const [mo] = await tx.query(
        `SELECT * FROM mrp_manufacturing_orders WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!mo || !isVisible(scope, mo.company_id as string | null, mo.branch_id as string | null)) {
        throw new NotFoundException('That manufacturing order was not found');
      }
      if (mo.state !== 'progress') {
        throw new BadRequestException('Only in-progress orders can be marked done');
      }
      const produced = Number(mo.quantity_produced);
      const planned = Number(mo.quantity);
      if (produced <= 0) {
        throw new BadRequestException('Cannot mark done: no production has been recorded yet');
      }
      if (produced < planned && dto?.create_backorder == null) {
        throw new BadRequestException(
          `Produced ${mo.quantity_produced} of ${mo.quantity}; record more production, reduce the planned quantity, ` +
          'or pass create_backorder: true to create a backorder for the remaining quantity',
        );
      }

      let backorderId: string | undefined;
      if (produced < planned && dto?.create_backorder) {
        backorderId = await this.createBackorder(tx, mo, planned - produced, ctx.user?.sub ?? null);
      }

      await tx.query(
        `UPDATE mrp_consume_lines SET state = 'done', quantity_consumed = quantity_planned, updated_at = now() WHERE mo_id = $1 AND state <> 'done'`,
        [id],
      );
      await tx.query(
        `UPDATE mrp_work_orders SET state = 'done', date_finished = COALESCE(date_finished, now()), updated_at = now() WHERE mo_id = $1 AND state NOT IN ('done', 'cancelled')`,
        [id],
      );
      const [updated] = await tx.query(
        `UPDATE mrp_manufacturing_orders SET state = 'done', date_finished = now(), updated_by = $2, updated_at = now()
         WHERE id = $1 AND state = 'progress' RETURNING id`,
        [id, ctx.user?.sub ?? null],
      );
      if (!updated) throw new BadRequestException('Order was modified concurrently');

      return { orderId: id, tenantId: ctx.tenantId, backorderId };
    });

    await this.hooks.notify('manufacturing.order.done', hookPayload);
    return this.get(ctx, id);
  }

  async cancel(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);

    const hookPayload = await conn.transaction(async (tx: Queryable) => {
      const [mo] = await tx.query(
        `SELECT * FROM mrp_manufacturing_orders WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!mo || !isVisible(scope, mo.company_id as string | null, mo.branch_id as string | null)) {
        throw new NotFoundException('That manufacturing order was not found');
      }
      const [updated] = await tx.query(
        `UPDATE mrp_manufacturing_orders SET state = 'cancelled', updated_by = $2, updated_at = now()
         WHERE id = $1 AND state NOT IN ('done', 'cancelled') RETURNING id`,
        [id, ctx.user?.sub ?? null],
      );
      if (!updated) throw new BadRequestException('Completed or already-cancelled orders cannot be cancelled, or the order was modified concurrently');

      await tx.query(
        `UPDATE mrp_work_orders SET state = 'cancelled', updated_at = now() WHERE mo_id = $1 AND state NOT IN ('done', 'cancelled')`,
        [id],
      );

      return { orderId: id, tenantId: ctx.tenantId };
    });

    await this.hooks.notify('manufacturing.order.cancelled', hookPayload);
    return this.get(ctx, id);
  }

  async delete(ctx: CatalogContext, id: string) {
    const { conn, scope } = await this.open(ctx);
    const mo = await this.findVisible(conn, scope, id);
    if (mo.state !== 'draft' && mo.state !== 'cancelled') {
      throw new BadRequestException('Only draft or cancelled orders can be deleted');
    }
    await conn.query(`DELETE FROM mrp_manufacturing_orders WHERE id = $1`, [id]);
    return { success: true };
  }

  async split(ctx: CatalogContext, id: string, dto: SplitManufacturingOrderDto) {
    const { conn, scope } = await this.open(ctx);

    const newMoId = await conn.transaction(async (tx: Queryable) => {
      const [mo] = await tx.query(
        `SELECT * FROM mrp_manufacturing_orders WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!mo || !isVisible(scope, mo.company_id as string | null, mo.branch_id as string | null)) {
        throw new NotFoundException('That manufacturing order was not found');
      }
      if (mo.state !== 'confirmed' && mo.state !== 'progress') {
        throw new BadRequestException('Only confirmed or in-progress orders can be split');
      }
      const remaining = roundQty(Number(mo.quantity) - Number(mo.quantity_produced));
      if (dto.quantity <= 0 || dto.quantity >= remaining) {
        throw new BadRequestException(
          `Split quantity must be between 0 and ${fmtQty(remaining)} (the remaining unproduced quantity)`,
        );
      }

      const keepQty = roundQty(remaining - dto.quantity);
      const newName = await this.nextMoNumber(tx, mo.company_id as string | null);

      const [newMo] = await tx.query(
        `INSERT INTO mrp_manufacturing_orders
           (name, state, product_id, bom_id, quantity, uom_id, date_planned, date_deadline, priority,
            origin, lot_id, location_src_id, location_dest_id, notes, split_from,
            company_id, branch_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18)
         RETURNING id`,
        [
          newName, mo.state, mo.product_id, mo.bom_id ?? null,
          dto.quantity, mo.uom_id ?? null,
          mo.date_planned ?? null, mo.date_deadline ?? null, mo.priority,
          mo.origin ?? null, mo.lot_id ?? null,
          mo.location_src_id ?? null, mo.location_dest_id ?? null,
          mo.notes ?? null, id,
          mo.company_id ?? null, mo.branch_id ?? null, ctx.user?.sub ?? null,
        ],
      );

      await tx.query(
        `UPDATE mrp_manufacturing_orders SET quantity = $2, updated_by = $3, updated_at = now() WHERE id = $1`,
        [id, roundQty(Number(mo.quantity_produced) + keepQty), ctx.user?.sub ?? null],
      );

      if (mo.bom_id) {
        await this.createConsumeLinesFromBom(
          tx, newMo.id as string, mo.bom_id as string, dto.quantity,
          mo.company_id as string | null, mo.branch_id as string | null,
        );
        await tx.query(`DELETE FROM mrp_consume_lines WHERE mo_id = $1 AND state <> 'done'`, [id]);
        await this.createConsumeLinesFromBom(
          tx, id, mo.bom_id as string, keepQty,
          mo.company_id as string | null, mo.branch_id as string | null,
        );
      }

      if (mo.state === 'confirmed') {
        const settings = await this.settingsFor(tx, mo.company_id as string | null);
        if (settings.auto_create_work_orders) {
          await this.createWorkOrdersFromBom(
            tx, newMo.id as string, mo.bom_id as string, dto.quantity,
            mo.company_id as string | null, mo.branch_id as string | null,
          );
        }
      }

      return newMo.id as string;
    });

    return { original: await this.get(ctx, id), split: await this.get(ctx, newMoId) };
  }

  async merge(ctx: CatalogContext, dto: MergeManufacturingOrdersDto) {
    if (dto.order_ids.length < 2) {
      throw new BadRequestException('At least two orders are required to merge');
    }

    const { conn, scope } = await this.open(ctx);

    const result = await conn.transaction(async (tx: Queryable) => {
      const orders: Row[] = await tx.query(
        `SELECT * FROM mrp_manufacturing_orders WHERE id = ANY($1::uuid[]) ORDER BY created_at FOR UPDATE`,
        [dto.order_ids],
      );

      if (orders.length !== dto.order_ids.length) {
        throw new NotFoundException('One or more manufacturing orders were not found');
      }

      for (const mo of orders) {
        if (!isVisible(scope, mo.company_id as string | null, mo.branch_id as string | null)) {
          throw new NotFoundException('One or more manufacturing orders were not found');
        }
        if (mo.state !== 'draft' && mo.state !== 'confirmed') {
          throw new BadRequestException(`Order ${mo.name} is ${mo.state}; only draft or confirmed orders can be merged`);
        }
        if (Number(mo.quantity_produced) > 0) {
          throw new BadRequestException(`Order ${mo.name} already has production recorded and cannot be merged`);
        }
      }

      const productIds = new Set(orders.map((mo) => String(mo.product_id)));
      if (productIds.size > 1) {
        throw new BadRequestException('All orders must be for the same product to merge');
      }

      const companyIds = new Set(orders.map((mo) => String(mo.company_id ?? '')));
      if (companyIds.size > 1) {
        throw new BadRequestException('All orders must belong to the same company to merge');
      }

      const survivor = orders[0];
      const absorbed = orders.slice(1);
      const totalQty = roundQty(orders.reduce((s, mo) => s + Number(mo.quantity), 0));

      await tx.query(
        `UPDATE mrp_manufacturing_orders SET quantity = $2, updated_by = $3, updated_at = now() WHERE id = $1`,
        [survivor.id, totalQty, ctx.user?.sub ?? null],
      );

      for (const mo of absorbed) {
        await tx.query(`DELETE FROM mrp_consume_lines WHERE mo_id = $1`, [mo.id]);
        await tx.query(`DELETE FROM mrp_work_orders WHERE mo_id = $1`, [mo.id]);
        await tx.query(`DELETE FROM mrp_manufacturing_orders WHERE id = $1`, [mo.id]);
      }

      if (survivor.bom_id) {
        await tx.query(`DELETE FROM mrp_consume_lines WHERE mo_id = $1`, [survivor.id]);
        await this.createConsumeLinesFromBom(
          tx, survivor.id as string, survivor.bom_id as string, totalQty,
          survivor.company_id as string | null, survivor.branch_id as string | null,
        );
      }

      return survivor.id as string;
    });

    return this.get(ctx, result);
  }

  // ── Stock integration ───────────────────────────────────────────────────

  private async moveStock(
    ctx: CatalogContext, conn: Queryable, mo: Row,
    producedQty: number, consumeLines: Row[], ratio: number, unitCost: number,
  ): Promise<{ consumeTransferId?: string; produceTransferId: string }> {
    const warehouseId = await this.resolveWarehouse(conn, mo);
    if (!warehouseId) {
      throw new BadRequestException(`MO ${mo.name}: no warehouse found; set a source or destination location`);
    }

    const productionLoc = await this.productionLocation(conn, warehouseId);
    const stockLoc = await this.stockLocation(conn, warehouseId);
    if (!productionLoc || !stockLoc) {
      throw new BadRequestException(`MO ${mo.name}: warehouse is missing stock or production locations`);
    }

    // Components come from the source location and every storage location inside it (shelves,
    // bins), from any lot, oldest stock first — as Odoo reserves from WH/Stock and its children.
    const sourceLoc = (mo.location_src_id as string | null) ?? stockLoc;
    const consumptionMoves: {
      product_id: string; quantity: number; from_location_id: string; to_location_id: string;
      lot_id?: string; move_type: 'consumption';
    }[] = [];
    const shortages: string[] = [];
    for (const cl of consumeLines) {
      const need = roundQty(Number(cl.quantity_planned) * ratio);
      if (need <= 0) continue;
      let left = need;
      for (const pick of await this.availableStock(conn, cl.product_id as string, sourceLoc)) {
        if (left <= 0) break;
        const take = roundQty(Math.min(left, pick.quantity));
        consumptionMoves.push({
          product_id: cl.product_id as string, quantity: take, from_location_id: pick.location_id,
          to_location_id: productionLoc, ...(pick.lot_id ? { lot_id: pick.lot_id } : {}), move_type: 'consumption',
        });
        left = roundQty(left - take);
      }
      if (left <= 0) continue;
      if (await this.mayGoNegative(conn, cl.product_id as string, (mo.company_id as string | null) ?? null)) {
        consumptionMoves.push({
          product_id: cl.product_id as string, quantity: left, from_location_id: sourceLoc,
          to_location_id: productionLoc, move_type: 'consumption',
        });
      } else {
        shortages.push(`${cl.product_name ?? 'a component'} needs ${fmtQty(need)}, ${fmtQty(roundQty(need - left))} available`);
      }
    }
    if (shortages.length) {
      const [loc] = await conn.query(`SELECT code, name FROM inventory_locations WHERE id = $1`, [sourceLoc]);
      throw new BadRequestException(
        `Not enough components in ${loc?.code ?? loc?.name ?? 'the source location'} to produce ${fmtQty(producedQty)}: ${shortages.join('; ')}. ` +
        'Receive or move the components into that warehouse first, choose another source location in Manufacturing Settings, ' +
        'or turn on negative stock in Inventory Settings.',
      );
    }

    let consumeTransferId: string | undefined;
    if (consumptionMoves.length) {
      const consumeTransfer = await this.transfers.create(ctx, {
        transfer_type: 'internal',
        origin: `${mo.name} consumption`,
        from_warehouse_id: warehouseId,
        to_warehouse_id: warehouseId,
        moves: consumptionMoves,
        company_id: (mo.company_id as string | null) ?? undefined,
        branch_id: (mo.branch_id as string | null) ?? undefined,
      } as CreateTransferDto);
      consumeTransferId = String((consumeTransfer as Row).id);
      await this.transfers.validate(ctx, consumeTransferId);
    }

    const productionTransfer = await this.transfers.create(ctx, {
      transfer_type: 'internal',
      origin: `${mo.name} production`,
      from_warehouse_id: warehouseId,
      to_warehouse_id: warehouseId,
      moves: [{
        product_id: mo.product_id as string,
        quantity: producedQty,
        from_location_id: productionLoc,
        to_location_id: (mo.location_dest_id as string | null) ?? stockLoc,
        lot_id: (mo.lot_id as string | null) ?? undefined,
        unit_cost: unitCost,
        move_type: 'production' as const,
      }],
      company_id: (mo.company_id as string | null) ?? undefined,
      branch_id: (mo.branch_id as string | null) ?? undefined,
    } as CreateTransferDto);
    const produceTransferId = String((productionTransfer as Row).id);
    await this.transfers.validate(ctx, produceTransferId);

    return { consumeTransferId, produceTransferId };
  }

  /** The components and finished-products locations of an order: active, internal stock locations the user can see. */
  private async checkLocations(conn: Queryable, scope: CompanyScope, src?: string | null, dest?: string | null) {
    for (const [id, label] of [[src, 'Components location'], [dest, 'Finished products location']] as const) {
      if (!id) continue;
      const [loc] = await conn.query(
        `SELECT id, usage, company_id, branch_id FROM inventory_locations WHERE id = $1 AND is_active`,
        [id],
      );
      if (!loc || !isVisible(scope, loc.company_id, loc.branch_id)) throw new NotFoundException(`${label} not found`);
      if (loc.usage !== 'internal') throw new BadRequestException(`${label} must be a stock location of a warehouse`);
    }
  }

  /** Stock on hand of a product in a location and the storage locations inside it, oldest first. */
  private async availableStock(
    conn: Queryable, productId: string, rootLocationId: string,
  ): Promise<{ location_id: string; lot_id: string | null; quantity: number }[]> {
    const rows: Row[] = await conn.query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM inventory_locations WHERE id = $2
         UNION ALL
         SELECT c.id FROM inventory_locations c JOIN tree ON c.parent_id = tree.id
          WHERE c.usage IN ('internal', 'view') AND c.is_active
       )
       SELECT q.location_id, q.lot_id, SUM(q.quantity) AS quantity
         FROM inventory_quants q
        WHERE q.product_id = $1 AND q.location_id IN (SELECT id FROM tree) AND q.owner_id IS NULL
        GROUP BY q.location_id, q.lot_id
       HAVING SUM(q.quantity) > 0
        ORDER BY (q.location_id = $2) DESC, MIN(q.created_at)`,
      [productId, rootLocationId],
    );
    return rows.map((r) => ({
      location_id: String(r.location_id), lot_id: r.lot_id ? String(r.lot_id) : null, quantity: Number(r.quantity),
    }));
  }

  /** Whether a component may go below zero: allowed on the product, or by the company's Inventory Settings. */
  private async mayGoNegative(conn: Queryable, productId: string, companyId: string | null): Promise<boolean> {
    const [cfg] = await conn.query(`SELECT allow_negative FROM inventory_product_config WHERE product_id = $1`, [productId]);
    if (cfg?.allow_negative) return true;
    const [st] = await conn.query(
      `SELECT allow_negative_stock FROM inventory_settings
        WHERE company_id IS NOT DISTINCT FROM $1::uuid OR company_id IS NULL
        ORDER BY (company_id IS NULL) LIMIT 1`,
      [companyId],
    );
    return Boolean(st?.allow_negative_stock);
  }

  private async resolveWarehouse(conn: Queryable, mo: Row): Promise<string | null> {
    if (mo.location_src_id) {
      const [loc] = await conn.query(`SELECT warehouse_id FROM inventory_locations WHERE id = $1`, [mo.location_src_id]);
      if (loc?.warehouse_id) return String(loc.warehouse_id);
    }
    if (mo.location_dest_id) {
      const [loc] = await conn.query(`SELECT warehouse_id FROM inventory_locations WHERE id = $1`, [mo.location_dest_id]);
      if (loc?.warehouse_id) return String(loc.warehouse_id);
    }
    const [wh] = await conn.query(
      // The order's branch warehouse first, then the company's oldest.
      `SELECT id FROM inventory_warehouses WHERE is_active
         AND ($1::uuid IS NULL OR company_id IS NOT DISTINCT FROM $1)
       ORDER BY (branch_id IS NOT DISTINCT FROM $2::uuid) DESC, created_at LIMIT 1`,
      [mo.company_id ?? null, mo.branch_id ?? null],
    );
    return wh ? String(wh.id) : null;
  }

  private async productionLocation(conn: Queryable, warehouseId: string): Promise<string | null> {
    const [found] = await conn.query(
      `SELECT id FROM inventory_locations WHERE warehouse_id = $1 AND usage = 'production' AND is_active ORDER BY created_at LIMIT 1`,
      [warehouseId],
    );
    if (found) return String(found.id);
    const [wh] = await conn.query(`SELECT id, code, name, view_location_id, company_id, branch_id FROM inventory_warehouses WHERE id = $1`, [warehouseId]);
    if (!wh) return null;
    const [created] = await conn.query(
      `INSERT INTO inventory_locations (warehouse_id, parent_id, code, name, usage, company_id, branch_id)
       VALUES ($1, $2, $3, $4, 'production', $5, $6)
       ON CONFLICT DO NOTHING RETURNING id`,
      [warehouseId, wh.view_location_id ?? null, `${wh.code}/PROD`, `${wh.name} production`, wh.company_id ?? null, wh.branch_id ?? null],
    );
    if (created) return String(created.id);
    const [again] = await conn.query(`SELECT id FROM inventory_locations WHERE warehouse_id = $1 AND usage = 'production' LIMIT 1`, [warehouseId]);
    return again ? String(again.id) : null;
  }

  private async stockLocation(conn: Queryable, warehouseId: string): Promise<string | null> {
    const [found] = await conn.query(
      `SELECT stock_location_id FROM inventory_warehouses WHERE id = $1`,
      [warehouseId],
    );
    return found?.stock_location_id ? String(found.stock_location_id) : null;
  }

  private async componentCost(conn: Queryable, productId: string, companyId: string | null): Promise<number> {
    const [p] = await conn.query(`SELECT cost_price FROM products WHERE id = $1`, [productId]);
    return Number(p?.cost_price ?? 0);
  }

  private async labourCost(conn: Queryable, moId: string): Promise<number> {
    const [row] = await conn.query(
      `SELECT COALESCE(SUM((wo.duration_actual / 60.0) * wc.cost_per_hour), 0) AS total
         FROM mrp_work_orders wo
         JOIN mrp_work_centers wc ON wc.id = wo.work_center_id
        WHERE wo.mo_id = $1 AND wo.state = 'done'`,
      [moId],
    );
    return Number(row?.total ?? 0);
  }

  // ── BoM expansion ─────────────────────────────────────────────────────

  private async createConsumeLinesFromBom(
    conn: Queryable, moId: string, bomId: string, moQuantity: number,
    companyId: string | null, branchId: string | null,
  ) {
    const lines = await conn.query(
      `SELECT * FROM mrp_bom_lines WHERE bom_id = $1 AND line_type = 'component' ORDER BY sequence`,
      [bomId],
    );
    const [bom] = await conn.query(`SELECT quantity FROM mrp_boms WHERE id = $1`, [bomId]);
    const bomQty = Number(bom?.quantity ?? 1);
    const ratio = moQuantity / bomQty;

    for (const line of lines as Row[]) {
      const planned = Number(line.quantity) * ratio * (1 + Number(line.scrap_rate ?? 0) / 100);
      await conn.query(
        `INSERT INTO mrp_consume_lines
           (mo_id, product_id, bom_line_id, quantity_planned, uom_id, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [moId, line.product_id, line.id, planned, line.uom_id ?? null, companyId, branchId],
      );
    }
  }

  private async createWorkOrdersFromBom(
    conn: Queryable, moId: string, bomId: string, moQuantity: number,
    companyId: string | null, branchId: string | null,
  ) {
    const existing = await conn.query(
      `SELECT count(*)::int AS n FROM mrp_work_orders WHERE mo_id = $1`,
      [moId],
    );
    if (Number((existing as Row[])[0]?.n ?? 0) > 0) return;

    const operations = await conn.query(
      `SELECT * FROM mrp_bom_operations WHERE bom_id = $1 ORDER BY sequence`,
      [bomId],
    );
    for (const op of operations as Row[]) {
      const expected = Number(op.duration ?? 0) + Number(op.duration_per_unit ?? 0) * moQuantity;
      await conn.query(
        `INSERT INTO mrp_work_orders
           (mo_id, operation_id, work_center_id, name, sequence, state, duration_expected, company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8)`,
        [moId, op.id, op.work_center_id, op.name, op.sequence, expected, companyId, branchId],
      );
    }
  }

  // ── Atomic numbering ──────────────────────────────────────────────────

  private async nextMoNumber(conn: Queryable, companyId: string | null): Promise<string> {
    const settings = await this.settingsFor(conn, companyId);
    const prefix = String(settings.mo_numbering_prefix ?? 'MO');
    const [row] = await conn.query(
      `UPDATE mrp_settings SET next_mo_number = next_mo_number + 1, updated_at = now()
       WHERE company_id IS NOT DISTINCT FROM $1
       RETURNING next_mo_number - 1 AS n`,
      [companyId],
    );
    if (row) return `${prefix}${String(Number(row.n)).padStart(5, '0')}`;
    await conn.query(
      `INSERT INTO mrp_settings (company_id, next_mo_number) VALUES ($1, 1)
       ON CONFLICT DO NOTHING`,
      [companyId],
    );
    const [s] = await conn.query(
      `UPDATE mrp_settings SET next_mo_number = next_mo_number + 1, updated_at = now()
       WHERE company_id IS NOT DISTINCT FROM $1
       RETURNING next_mo_number - 1 AS n`,
      [companyId],
    );
    return `${prefix}${String(Number(s?.n ?? 1)).padStart(5, '0')}`;
  }

  // ── Backorder ─────────────────────────────────────────────────────────

  private async createBackorder(
    conn: Queryable, mo: Row, remainingQty: number, userId: string | null,
  ): Promise<string> {
    const name = await this.nextMoNumber(conn, mo.company_id as string | null);
    const [newMo] = await conn.query(
      `INSERT INTO mrp_manufacturing_orders
         (name, state, product_id, bom_id, quantity, uom_id, date_planned, date_deadline, priority,
          origin, lot_id, location_src_id, location_dest_id, notes, backorder_of,
          company_id, branch_id, created_by, updated_by)
       VALUES ($1, 'confirmed', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $17)
       RETURNING id`,
      [
        name, mo.product_id, mo.bom_id ?? null,
        remainingQty, mo.uom_id ?? null,
        mo.date_planned ?? null, mo.date_deadline ?? null, mo.priority,
        `Backorder of ${mo.name}`, mo.lot_id ?? null,
        mo.location_src_id ?? null, mo.location_dest_id ?? null,
        mo.notes ?? null, mo.id,
        mo.company_id ?? null, mo.branch_id ?? null, userId,
      ],
    );

    if (mo.bom_id) {
      await this.createConsumeLinesFromBom(
        conn, newMo.id as string, mo.bom_id as string, remainingQty,
        mo.company_id as string | null, mo.branch_id as string | null,
      );
    }

    const settings = await this.settingsFor(conn, mo.company_id as string | null);
    if (mo.bom_id && settings.auto_create_work_orders) {
      await this.createWorkOrdersFromBom(
        conn, newMo.id as string, mo.bom_id as string, remainingQty,
        mo.company_id as string | null, mo.branch_id as string | null,
      );
    }

    return newMo.id as string;
  }

  // ── Helpers ───────────────────────────────────────────────────────────

  private async settingsFor(conn: Queryable, companyId: string | null): Promise<Row> {
    if (companyId) {
      const [s] = await conn.query(`SELECT * FROM mrp_settings WHERE company_id = $1 LIMIT 1`, [companyId]);
      if (s) return s;
    }
    const [s] = await conn.query(`SELECT * FROM mrp_settings WHERE company_id IS NULL LIMIT 1`);
    return s ?? {
      auto_reserve_materials: true, auto_create_work_orders: true,
      mo_numbering_prefix: 'MO', next_mo_number: 1,
      allow_overproduction: false,
    };
  }

  private async open(ctx: CatalogContext) {
    const conn = await this.db.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  private async findVisible(conn: Queryable, scope: CompanyScope, id: string): Promise<Row> {
    const [row] = await conn.query(`SELECT * FROM mrp_manufacturing_orders WHERE id = $1`, [id]);
    if (!row || !isVisible(scope, row.company_id as string | null, row.branch_id as string | null)) {
      throw new NotFoundException('That manufacturing order was not found');
    }
    return row;
  }

  private scopeFilter(scope: CompanyScope, alias: string, params: unknown[]): { sql: string; param: string[] } | null {
    const f = companyFilter(scope, alias, params.length + 1);
    return f ? { sql: f.sql, param: f.param } : null;
  }
}
