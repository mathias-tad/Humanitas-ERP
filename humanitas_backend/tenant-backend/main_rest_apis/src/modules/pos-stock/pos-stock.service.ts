import { Injectable, Logger } from '@nestjs/common';
import { TransfersService } from '../inventory/transfers.service';
import type { HookEvents } from '../../common/modules/module-hooks.service';

type Row = Record<string, any>;

@Injectable()
export class PosStockBridgeService {
  private readonly logger = new Logger(PosStockBridgeService.name);

  constructor(private readonly transfers: TransfersService) {}

  async onPaid(payload: HookEvents['pos.paid']): Promise<void> {
    const { ctx, conn, order, lines, config } = payload;
    if (!config.warehouse_id) {
      await conn.query(
        `UPDATE pos_order SET stock_status = 'na', stock_error = NULL WHERE id = $1`,
        [order.id],
      );
      this.logger.log(`POS terminal for ${order.name} has no warehouse; stock_status = na`);
      return;
    }

    // Idempotent: skip if delivery already exists for this order.
    const [existing] = await conn.query(
      `SELECT delivery_id FROM pos_order WHERE id = $1 AND delivery_id IS NOT NULL`, [order.id],
    );
    if (existing) {
      await conn.query(
        `UPDATE pos_order SET stock_status = 'done', stock_error = NULL WHERE id = $1`,
        [order.id],
      );
      return;
    }

    try {
      const moves = lines
        .filter((l) => l.quantity > 0)
        .map((l) => ({ product_id: l.product_id, quantity: l.quantity }));
      if (!moves.length) {
        await conn.query(
          `UPDATE pos_order SET stock_status = 'na', stock_error = NULL WHERE id = $1`,
          [order.id],
        );
        return;
      }

      const delivery = await this.transfers.create(ctx, {
        transfer_type: 'delivery',
        origin: order.name,
        partner_contact_id: order.customer_id ?? undefined,
        partner_name: order.customer_name ?? undefined,
        from_warehouse_id: config.warehouse_id,
        moves,
        company_id: order.company_id ?? undefined,
        branch_id: order.branch_id ?? undefined,
      } as never) as Row;

      await this.transfers.validate(ctx, String(delivery.id));

      await conn.query(
        `UPDATE pos_order SET delivery_id = $1, stock_status = 'done', stock_error = NULL WHERE id = $2`,
        [delivery.id, order.id],
      );

      this.logger.log(`POS order ${order.name} → delivery ${delivery.name ?? delivery.id} done`);
    } catch (e) {
      const msg = (e as Error).message?.slice(0, 500) ?? 'Unknown error';
      await conn.query(
        `UPDATE pos_order SET stock_status = 'failed', stock_error = $1 WHERE id = $2`,
        [msg, order.id],
      ).catch(() => {});
      this.logger.error(`POS order ${order.name} stock delivery failed: ${msg}`);
    }
  }

  async onRefunded(payload: HookEvents['pos.refunded']): Promise<void> {
    const { ctx, conn, refundOrder, lines, config } = payload;
    if (!config.warehouse_id) {
      await conn.query(
        `UPDATE pos_order SET stock_status = 'na', stock_error = NULL WHERE id = $1`,
        [refundOrder.id],
      );
      return;
    }

    const [existingReturn] = await conn.query(
      `SELECT delivery_id FROM pos_order WHERE id = $1 AND delivery_id IS NOT NULL`, [refundOrder.id],
    );
    if (existingReturn) {
      await conn.query(
        `UPDATE pos_order SET stock_status = 'done', stock_error = NULL WHERE id = $1`,
        [refundOrder.id],
      );
      return;
    }

    try {
      const moves = lines
        .filter((l) => l.quantity > 0)
        .map((l) => ({ product_id: l.product_id, quantity: l.quantity }));
      if (!moves.length) {
        await conn.query(
          `UPDATE pos_order SET stock_status = 'na', stock_error = NULL WHERE id = $1`,
          [refundOrder.id],
        );
        return;
      }

      const returnTransfer = await this.transfers.create(ctx, {
        transfer_type: 'return_in',
        origin: refundOrder.name,
        partner_contact_id: refundOrder.customer_id ?? undefined,
        partner_name: refundOrder.customer_name ?? undefined,
        to_warehouse_id: config.warehouse_id,
        moves,
        company_id: refundOrder.company_id ?? undefined,
        branch_id: refundOrder.branch_id ?? undefined,
      } as never) as Row;

      await this.transfers.validate(ctx, String(returnTransfer.id));

      await conn.query(
        `UPDATE pos_order SET delivery_id = $1, stock_status = 'done', stock_error = NULL WHERE id = $2`,
        [returnTransfer.id, refundOrder.id],
      );

      this.logger.log(`POS refund ${refundOrder.name} → return ${returnTransfer.name ?? returnTransfer.id} done`);
    } catch (e) {
      const msg = (e as Error).message?.slice(0, 500) ?? 'Unknown error';
      await conn.query(
        `UPDATE pos_order SET stock_status = 'failed', stock_error = $1 WHERE id = $2`,
        [msg, refundOrder.id],
      ).catch(() => {});
      this.logger.error(`POS refund ${refundOrder.name} stock return failed: ${msg}`);
    }
  }
}
