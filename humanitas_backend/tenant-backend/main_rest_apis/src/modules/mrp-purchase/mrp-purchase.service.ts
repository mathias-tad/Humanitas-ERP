import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { errorMessage } from '../../common/errors';
import { withDependencies } from '../../common/modules/module-manifest';
import type { HookConnection, HookEvents } from '../../common/modules/module-hooks.service';
import { Tenant } from '../auth/entities/tenant.entity';
import { DatabaseService } from '../database/database.service';

type Row = Record<string, unknown>;

@Injectable()
export class MrpPurchaseBridgeService {
  private readonly logger = new Logger(MrpPurchaseBridgeService.name);

  constructor(
    private readonly db: DatabaseService,
    @Optional() @InjectRepository(Tenant) private readonly tenants?: Repository<Tenant>,
  ) {}

  async bridgeActive(tenantId: string): Promise<boolean> {
    if (!this.tenants) return true;
    const t = await this.tenants.findOne({ where: { id: tenantId } as any }).catch(() => null);
    const feats = (t?.enabled_features ?? []).map((f) => String(f).toLowerCase().trim()).filter(Boolean);
    if (!feats.length || feats.includes('*')) return true;
    const open = withDependencies(feats);
    return open.has('purchasing') && open.has('manufacturing');
  }

  async onOrderConfirmed(payload: HookEvents['manufacturing.order.confirmed']): Promise<void> {
    const { orderId, tenantId } = payload;
    if (!(await this.bridgeActive(tenantId))) return;

    try {
      const conn = (await this.db.getTenantConnectionById(tenantId)) as unknown as HookConnection;

      const [mo] = await conn.query(
        `SELECT mo.id, mo.name, mo.product_id, mo.quantity, mo.company_id, mo.branch_id
           FROM mrp_manufacturing_orders mo WHERE mo.id = $1`,
        [orderId],
      );
      if (!mo) return;

      const shortages = await this.checkMaterialAvailability(conn, orderId, mo.company_id as string | null);

      if (shortages.length === 0) {
        this.logger.log(`MO ${mo.name}: all materials available`);
        return;
      }

      for (const shortage of shortages) {
        await conn.query(
          `INSERT INTO mrp_purchase_suggestions
             (mo_id, product_id, product_name, quantity_needed, quantity_available, quantity_short,
              company_id, branch_id, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending')
           ON CONFLICT (mo_id, product_id) WHERE status = 'pending'
           DO UPDATE SET quantity_needed = $4, quantity_available = $5, quantity_short = $6, updated_at = now()`,
          [
            orderId, shortage.product_id, shortage.product_name,
            shortage.needed, shortage.available, shortage.short,
            mo.company_id ?? null, mo.branch_id ?? null,
          ],
        );
      }

      this.logger.log(
        `MO ${mo.name}: ${shortages.length} material shortage(s) recorded as purchase suggestions`,
      );
    } catch (e) {
      this.logger.error(`MRP-Purchase bridge failed for MO ${orderId}: ${errorMessage(e)}`);
    }
  }

  private async checkMaterialAvailability(
    conn: HookConnection, moId: string, companyId: string | null,
  ): Promise<{ product_id: string; product_name: string; needed: number; available: number; short: number }[]> {
    const consumeLines: Row[] = await conn.query(
      `SELECT cl.product_id, p.name AS product_name, cl.quantity_planned
         FROM mrp_consume_lines cl
         JOIN products p ON p.id = cl.product_id
        WHERE cl.mo_id = $1`,
      [moId],
    );

    const shortages: { product_id: string; product_name: string; needed: number; available: number; short: number }[] = [];

    for (const line of consumeLines) {
      const needed = Number(line.quantity_planned ?? 0);
      if (needed <= 0) continue;

      const companyWhere = companyId ? `AND il.company_id = $2` : '';
      const params: unknown[] = [line.product_id];
      if (companyId) params.push(companyId);

      const [stock] = await conn.query(
        `SELECT COALESCE(SUM(il.on_hand), 0)::numeric AS available
           FROM inventory_levels il
           JOIN inventory_locations loc ON loc.id = il.location_id AND loc.usage = 'internal'
          WHERE il.product_id = $1 ${companyWhere}`,
        params,
      );

      const available = Number(stock?.available ?? 0);
      if (available < needed) {
        shortages.push({
          product_id: line.product_id as string,
          product_name: line.product_name as string,
          needed,
          available,
          short: needed - available,
        });
      }
    }

    return shortages;
  }
}
