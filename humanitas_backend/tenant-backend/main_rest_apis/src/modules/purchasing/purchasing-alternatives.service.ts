import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { PurchaseOrdersService, ENTITY } from './purchasing.service';
import { compareAlternatives, isOpenRfq, type AlternativeOrder } from './purchasing-alternatives.rules';
import type { CreateAlternativeDto } from './purchasing.dto';

type Row = Record<string, any>;

/**
 * Alternative requests for quotation (featureslist §3; Odoo Purchase "Alternatives"): ask several
 * vendors for the same products, compare their prices and dates line by line, choose one (it is
 * confirmed) and the others are cancelled. Requests that are alternatives of each other share
 * purchase_orders.alternative_group_id. Everything goes through PurchaseOrdersService, so scope,
 * pricing, approval and the module hooks stay as for any request.
 */
@Injectable()
export class PurchaseAlternativesService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly orders: PurchaseOrdersService,
    private readonly timeline: ActivityTimelineService,
  ) {}

  private record(ctx: CatalogContext, id: string, summary: string) {
    return this.timeline.record(ctx.tenantId, {
      entityType: ENTITY.order, entityId: id, eventType: 'note', moduleKey: 'purchasing', summary, actorId: ctx.user?.sub, client: ctx.client,
    });
  }

  /** The visible requests of the order's group (the order itself first), cancelled ones last. */
  private async group(ctx: CatalogContext, id: string): Promise<{ order: Row; members: Row[] }> {
    const order = await this.orders.get(ctx, id);
    if (!order.alternative_group_id) return { order, members: [order] };
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const ids: Row[] = await conn.query(
      `SELECT id FROM purchase_orders WHERE alternative_group_id = $1 AND id <> $2 ORDER BY created_at`,
      [order.alternative_group_id, id],
    );
    const members: Row[] = [order];
    for (const r of ids) {
      try {
        members.push(await this.orders.get(ctx, String(r.id)));
      } catch (e) {
        if (!(e instanceof NotFoundException)) throw e; // another branch or buyer: not shown
      }
    }
    members.sort((a, b) => Number(a.state === 'cancel') - Number(b.state === 'cancel'));
    return { order, members };
  }

  async list(ctx: CatalogContext, id: string) {
    const { members } = await this.group(ctx, id);
    return members.map((o) => ({
      id: o.id, name: o.name, vendor_id: o.vendor_id, vendor_name: o.vendor_name, state: o.state, state_label: o.state_label,
      amount_untaxed: Number(o.amount_untaxed), amount_total: Number(o.amount_total), currency: o.currency, date_planned: o.date_planned ?? null,
    }));
  }

  /** A request for the same products to another vendor, priced from that vendor's price list. */
  async create(ctx: CatalogContext, id: string, dto: CreateAlternativeDto) {
    const src = await this.orders.get(ctx, id);
    if (!isOpenRfq(src.state)) throw new BadRequestException(`${src.name} is not a request for quotation; alternatives are asked before ordering`);
    if (dto.vendor_id === src.vendor_id) throw new BadRequestException(`${src.name} is already for ${src.vendor_name}; choose another vendor`);
    const lines = dto.copy_lines === false ? [] : (src.lines as Row[]).map((l) => (l.display_type
      ? { display_type: l.display_type, name: l.name }
      : { product_id: l.product_id, quantity: Number(l.quantity), discount_percent: 0 }));
    const created = await this.orders.create(ctx, {
      vendor_id: dto.vendor_id, buyer_id: src.buyer_id ?? undefined, warehouse_id: src.warehouse_id ?? undefined, origin: src.name,
      notes: src.notes ?? undefined, terms: src.terms ?? undefined, company_id: src.company_id ?? undefined, branch_id: src.branch_id ?? undefined,
      lines,
    } as Parameters<PurchaseOrdersService['create']>[1]);
    const group = src.alternative_group_id ?? src.id;
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    await conn.query(`UPDATE purchase_orders SET alternative_group_id = $1 WHERE id = ANY($2::uuid[])`, [group, [src.id, created.id]]);
    await this.record(ctx, src.id, `Alternative ${created.name} asked from ${created.vendor_name}`);
    await this.record(ctx, created.id, `Alternative of ${src.name} (${src.vendor_name})`);
    return this.orders.get(ctx, created.id);
  }

  /** The group's requests side by side: price and date per product, best price and cheapest request marked. */
  async compare(ctx: CatalogContext, id: string) {
    const { members } = await this.group(ctx, id);
    const open = members.filter((o) => o.state !== 'cancel');
    return compareAlternatives(open as unknown as AlternativeOrder[]);
  }

  /**
   * Choose this request: it is confirmed (or sent for approval, as Confirm does) and the group's
   * other open requests are cancelled with the reason.
   */
  async choose(ctx: CatalogContext, id: string) {
    const { order, members } = await this.group(ctx, id);
    if (!isOpenRfq(order.state)) throw new BadRequestException(`${order.name} is not a request for quotation`);
    if (members.length < 2) throw new BadRequestException(`${order.name} has no alternatives; confirm it instead`);
    const confirmed = await this.orders.confirm(ctx, id);
    const cancelled: string[] = [];
    for (const other of members) {
      if (other.id === id || !isOpenRfq(other.state)) continue;
      await this.orders.cancel(ctx, other.id, { reason: `Another vendor's offer was chosen: ${order.name} (${order.vendor_name})` });
      cancelled.push(other.name);
    }
    await this.record(ctx, id, `Chosen among the alternatives${cancelled.length ? `; cancelled ${cancelled.join(', ')}` : ''}`);
    return { order: confirmed, cancelled };
  }

  /** Take a request out of its group (the last one left loses the group too). */
  async unlink(ctx: CatalogContext, id: string) {
    const order = await this.orders.get(ctx, id);
    if (!order.alternative_group_id) return this.orders.get(ctx, id);
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const group = order.alternative_group_id;
    await conn.query(`UPDATE purchase_orders SET alternative_group_id = NULL WHERE id = $1`, [id]);
    const [left] = await conn.query(`SELECT count(*)::int AS n FROM purchase_orders WHERE alternative_group_id = $1`, [group]);
    if (Number(left?.n ?? 0) <= 1) await conn.query(`UPDATE purchase_orders SET alternative_group_id = NULL WHERE alternative_group_id = $1`, [group]);
    await this.record(ctx, id, `${order.name} is no longer an alternative`);
    return this.orders.get(ctx, id);
  }
}
