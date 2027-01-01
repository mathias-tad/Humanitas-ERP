import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { ModuleHooksService, type HookConnection, type HookEvents } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, resolveCompanyScope, type CompanyScope } from '../../common/records/record-scope';
import { pickVendorPrice, preferredVendor, addDays, defaultPurchaseTax, formatOrderName, lineAmounts, orderTotals, type VendorPrice } from '../purchasing/purchasing.rules';

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);

/**
 * MTO → RFQ bridge (featureslist §3): when a sale's MTO line fires and manufacturing is not
 * available, create an RFQ/PO to the product's preferred vendor.
 *
 * Rules:
 *  - Use the product's preferred vendor (lowest sequence/price). If the same vendor already has an
 *    open draft RFQ for this company and branch, add a line; else create a new one.
 *  - Link the RFQ line to the sale line and the MTO receipt.
 *  - If no vendor, nothing is ordered; the "needs a vendor" detector tells the buyers.
 *  - Cancelling the sale cancels the RFQ line only while it is still a draft.
 *  - Never create a second RFQ when the hook fires twice for the same line (idempotency).
 */
@Injectable()
export class MtoPurchaseService {
  private readonly logger = new Logger(MtoPurchaseService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    private readonly hooks: ModuleHooksService,
  ) {}

  async onMtoLine(payload: HookEvents['sale.mto_line']): Promise<void> {
    if (this.hooks.handlers('sale.mto_line').includes('manufacturing')) return;

    const { tenantId, ctx, conn, order, line, route } = payload;
    const mtoReceiptId = route.mto_receipt_id ?? null;

    try {
      const [existing] = await conn.query(
        `SELECT id FROM purchase_order_lines WHERE sale_line_id = $1`, [line.id],
      );
      if (existing) return;

      const vendorPrices = await this.vendorPrices(conn, ctx, line.product_id);
      const onDay = today();
      // The route's own vendor comes first; else the product's preferred vendor price.
      const vp = route.vendor_contact_id ? { vendor_id: String(route.vendor_contact_id) } : preferredVendor(vendorPrices, line.product_id, onDay);

      // No vendor: the "needs a vendor" detector finds the line (it has no RFQ line) and tells the buyers.
      if (!vp) return;

      const vendorId = vp.vendor_id;
      const price = pickVendorPrice(vendorPrices, vendorId, line.product_id, line.quantity, onDay);
      const unitPrice = price ? Number(price.price) : 0;
      const leadDays = price ? Number(price.lead_days || 7) : 7;

      const [draftRfq] = await conn.query(
        `SELECT id, name FROM purchase_orders
          WHERE vendor_id = $1 AND state = 'draft'
            AND company_id IS NOT DISTINCT FROM $2::uuid
            AND branch_id IS NOT DISTINCT FROM $3::uuid
          ORDER BY created_at DESC LIMIT 1`,
        [vendorId, order.company_id, order.branch_id],
      );

      let orderId: string;
      let orderName: string;

      if (draftRfq) {
        orderId = String(draftRfq.id);
        orderName = String(draftRfq.name);
        const [{ maxSeq }] = await conn.query(
          `SELECT COALESCE(max(sequence), 0)::int AS "maxSeq" FROM purchase_order_lines WHERE order_id = $1`, [orderId],
        );
        const [product] = await conn.query(`SELECT name, purchase_uom_id, uom_id, product_type FROM products WHERE id = $1`, [line.product_id]);
        const [vendor] = await conn.query(`SELECT vat_number FROM contacts WHERE id = $1`, [vendorId]);
        const taxCode = defaultPurchaseTax(vendor?.vat_number, product?.product_type);
        const amounts = lineAmounts(line.quantity, unitPrice, 0, taxCode);
        await conn.query(
          `INSERT INTO purchase_order_lines
             (order_id, sequence, product_id, name, quantity, unit_price, price_source, discount_percent, tax_code,
              pre_tax_value, tax_amount, total, uom_id, date_planned, sale_line_id, mto_transfer_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [orderId, Number(maxSeq) + 10, line.product_id, price?.vendor_product_name || line.product_name,
            line.quantity, unitPrice, price ? 'vendor' : 'cost', taxCode,
            amounts.pre_tax_value, amounts.tax_amount, amounts.total,
            product?.purchase_uom_id ?? product?.uom_id ?? null, addDays(onDay, leadDays),
            line.id, mtoReceiptId],
        );
        await this.refreshTotals(conn, orderId);
        const existing_origin = (await conn.query(`SELECT origin FROM purchase_orders WHERE id = $1`, [orderId]))[0]?.origin ?? '';
        const soRef = `from ${order.name}`;
        if (!String(existing_origin).includes(order.name)) {
          const newOrigin = existing_origin ? `${existing_origin}, ${soRef}` : soRef;
          await conn.query(`UPDATE purchase_orders SET origin = $2, updated_at = now() WHERE id = $1`, [orderId, newOrigin]);
        }
      } else {
        const result = await this.createRfq(ctx, conn, {
          vendorId, companyId: order.company_id, branchId: order.branch_id,
          origin: `from ${order.name}`, productId: line.product_id, productName: line.product_name,
          quantity: line.quantity, unitPrice, leadDays, saleLineId: line.id, mtoReceiptId,
          vendorProductName: price?.vendor_product_name ?? null, vendorProductCode: price?.vendor_product_code ?? null,
          priceSource: price ? 'vendor' : 'cost',
        });
        orderId = result.id;
        orderName = result.name;
      }

      this.timeline.record(tenantId, {
        entityType: 'sale_order', entityId: order.id, eventType: 'note', moduleKey: 'sales',
        summary: `RFQ ${orderName} created for MTO line ${line.product_name} (qty ${line.quantity})`,
        payload: { purchase_order_id: orderId }, actorId: ctx.user?.sub, client: ctx.client,
      }).catch(() => {});
    } catch (e) {
      this.logger.error(`MTO→RFQ failed for SO ${order.name} line ${line.id}: ${(e as Error).message}`);
    }
  }

  async onSaleCancelled(payload: HookEvents['sale.cancelled']): Promise<void> {
    const { tenantId, ctx, conn, orderId } = payload;
    try {
      const lines: Row[] = await conn.query(
        `SELECT pol.id AS pol_id, pol.order_id, po.state, po.name
           FROM purchase_order_lines pol
           JOIN sales_order_lines sol ON sol.id = pol.sale_line_id
           JOIN purchase_orders po ON po.id = pol.order_id
          WHERE sol.order_id = $1 AND pol.sale_line_id IS NOT NULL`,
        [orderId],
      );
      for (const l of lines) {
        if (l.state !== 'draft') continue;
        await conn.query(`DELETE FROM purchase_order_lines WHERE id = $1`, [l.pol_id]);
        await this.refreshTotals(conn, l.order_id);
        const remaining = await conn.query(`SELECT id FROM purchase_order_lines WHERE order_id = $1 AND display_type IS NULL LIMIT 1`, [l.order_id]);
        if (!remaining.length) {
          await conn.query(`UPDATE purchase_orders SET state = 'cancel', cancel_reason = 'Sale order cancelled', updated_at = now() WHERE id = $1`, [l.order_id]);
        }
      }
    } catch (e) {
      this.logger.warn(`MTO→RFQ cancel cleanup failed for SO ${orderId}: ${(e as Error).message}`);
    }
  }

  private async vendorPrices(conn: HookConnection, ctx: CatalogContext, productId: string): Promise<VendorPrice[]> {
    const rows: Row[] = await conn.query(
      `SELECT vp.* FROM product_vendor_prices vp
         JOIN contacts c ON c.id = vp.vendor_id
        WHERE vp.product_id = $1 AND COALESCE(c.is_active, true)
        ORDER BY vp.sequence, vp.min_quantity DESC`,
      [productId],
    );
    return rows.map((r) => ({
      ...r, id: String(r.id), vendor_id: String(r.vendor_id), product_id: String(r.product_id), sequence: Number(r.sequence),
    })) as VendorPrice[];
  }

  private async refreshTotals(conn: HookConnection, orderId: string) {
    const lines: Row[] = await conn.query(
      `SELECT display_type, pre_tax_value, tax_amount FROM purchase_order_lines WHERE order_id = $1`, [orderId],
    );
    const t = orderTotals(lines as { display_type?: string | null; pre_tax_value: number | string; tax_amount: number | string }[]);
    await conn.query(
      `UPDATE purchase_orders SET amount_untaxed = $2, amount_tax = $3, amount_total = $4, updated_at = now() WHERE id = $1`,
      [orderId, t.amount_untaxed, t.amount_tax, t.amount_total],
    );
  }

  private async createRfq(
    ctx: CatalogContext, conn: HookConnection,
    opts: {
      vendorId: string; companyId: string | null; branchId: string | null; origin: string;
      productId: string; productName: string; quantity: number; unitPrice: number; leadDays: number;
      saleLineId: string; mtoReceiptId: string | null;
      vendorProductName: string | null; vendorProductCode: string | null; priceSource: string;
    },
  ): Promise<{ id: string; name: string }> {
    const [vendor] = await conn.query(
      `SELECT id, name, legal_name, tin, vat_number, payment_terms_days FROM contacts WHERE id = $1`, [opts.vendorId],
    );
    const [product] = await conn.query(`SELECT purchase_uom_id, uom_id, product_type FROM products WHERE id = $1`, [opts.productId]);
    const onDay = today();
    const taxCode = defaultPurchaseTax(vendor?.vat_number, product?.product_type);
    const amounts = lineAmounts(opts.quantity, opts.unitPrice, 0, taxCode);
    const name = await this.nextNumber(conn, opts.companyId);
    const [order] = await conn.query(
      `INSERT INTO purchase_orders
         (name, vendor_id, vendor_name, vendor_tin, vendor_vat_number, origin, payment_terms_days,
          company_id, branch_id, created_by, updated_by,
          amount_untaxed, amount_tax, amount_total)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12, $13)
       RETURNING id, name`,
      [name, vendor.id, vendor.legal_name || vendor.name, vendor.tin ?? null, vendor.vat_number ?? null,
        opts.origin, Number(vendor.payment_terms_days ?? 0),
        opts.companyId, opts.branchId, ctx.user?.sub ?? null,
        amounts.pre_tax_value, amounts.tax_amount, amounts.total],
    );
    await conn.query(
      `INSERT INTO purchase_order_lines
         (order_id, sequence, product_id, name, vendor_product_code, quantity, unit_price, price_source, discount_percent,
          tax_code, pre_tax_value, tax_amount, total, uom_id, date_planned, sale_line_id, mto_transfer_id)
       VALUES ($1, 10, $2, $3, $4, $5, $6, $7, 0, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [order.id, opts.productId, opts.vendorProductName || opts.productName, opts.vendorProductCode ?? null,
        opts.quantity, opts.unitPrice, opts.priceSource, taxCode,
        amounts.pre_tax_value, amounts.tax_amount, amounts.total,
        product?.purchase_uom_id ?? product?.uom_id ?? null, addDays(onDay, opts.leadDays),
        opts.saleLineId, opts.mtoReceiptId],
    );
    this.timeline.record(ctx.tenantId, {
      entityType: 'purchase_order', entityId: order.id, eventType: 'created', moduleKey: 'purchasing',
      summary: `RFQ ${order.name} created ${opts.origin} (MTO)`,
      actorId: ctx.user?.sub, client: ctx.client,
    }).catch(() => {});
    return { id: String(order.id), name: String(order.name) };
  }

  private async nextNumber(conn: HookConnection, companyId: string | null): Promise<string> {
    const [row] = await conn.query(
      `INSERT INTO purchase_sequences (kind, prefix, next_number, company_id)
       VALUES ('order', COALESCE((SELECT s.prefix FROM purchase_sequences s WHERE s.kind = 'order' AND s.company_id IS NULL LIMIT 1), 'P'), 2, $1)
       ON CONFLICT (kind, COALESCE(company_id, '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET next_number = purchase_sequences.next_number + 1, updated_at = now()
       RETURNING prefix, next_number - 1 AS n`,
      [companyId],
    );
    return formatOrderName(String(row?.prefix ?? 'P').trim(), Number(row?.n ?? 1));
  }
}
