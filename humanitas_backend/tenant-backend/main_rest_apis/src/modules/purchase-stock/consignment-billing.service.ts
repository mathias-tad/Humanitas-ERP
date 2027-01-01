import { Injectable, Logger, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { HookConnection, HookEvents } from '../../common/modules/module-hooks.service';
import type { CatalogContext } from '../../common/records/record-context';
import { VendorBillsService } from '../invoicing/vendor-bills.service';
import type { BillDraftFromSource } from '../invoicing/vendor-bills.dto';
import { defaultPurchaseTax, lineAmounts } from '../purchasing/purchasing.rules';

type Row = Record<string, any>;

/**
 * Consignment → vendor bill bridge (featureslist §3): when consignment stock is consumed, add the
 * consumed quantity to a draft vendor bill for the owner (vendor), priced at the consignment cost.
 *
 * Rules:
 *  - One draft bill per owner / company / branch; add lines to an existing one.
 *  - Never bill the same consumption twice.
 *  - Reversing a consumption removes the line if the bill is still a draft; if the bill is posted,
 *    the reversal notes that a vendor credit note is needed.
 *  - Posting goes through the existing bill-posting flow.
 */
@Injectable()
export class ConsignmentBillingService {
  private readonly logger = new Logger(ConsignmentBillingService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    @Optional() private readonly bills?: VendorBillsService,
  ) {}

  async onConsumed(payload: HookEvents['inventory.consignment.consumed']): Promise<void> {
    if (!this.bills) return;
    const { tenantId, ctx, conn, consumption: c } = payload;

    try {
      const [already] = await conn.query(
        `SELECT bill_line_id FROM inventory_consignment_consumptions WHERE id = $1 AND bill_line_id IS NOT NULL`,
        [c.id],
      );
      if (already) return;

      const [draftBill] = await conn.query(
        `SELECT id, vendor_id FROM vendor_bills
          WHERE vendor_id = $1 AND state = 'draft' AND source_model = 'consignment'
            AND company_id IS NOT DISTINCT FROM $2::uuid
            AND branch_id IS NOT DISTINCT FROM $3::uuid
          ORDER BY created_at DESC LIMIT 1`,
        [c.owner_id, c.company_id, c.branch_id],
      );

      // Taxed like any purchase from this vendor: VAT when the vendor is VAT-registered, else TOT.
      const [vendor] = await conn.query(`SELECT vat_number FROM contacts WHERE id = $1`, [c.owner_id]);
      const [product] = await conn.query(`SELECT product_type FROM products WHERE id = $1`, [c.product_id]);
      const taxCode = defaultPurchaseTax(vendor?.vat_number, product?.product_type);
      const amounts = lineAmounts(c.quantity, c.unit_cost, 0, taxCode);

      if (draftBill) {
        const [{ maxSeq }] = await conn.query(
          `SELECT COALESCE(max(sequence), 0)::int AS "maxSeq" FROM vendor_bill_lines WHERE bill_id = $1`, [draftBill.id],
        );
        const [billLine] = await conn.query(
          `INSERT INTO vendor_bill_lines
             (bill_id, sequence, product_id, name, quantity, unit_price, discount_percent, tax_code,
              pre_tax_value, tax_amount, total, source_line_id, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, 0, $7, $8, $9, $10, $11, $12, $13)
           RETURNING id`,
          [draftBill.id, Number(maxSeq) + 10, c.product_id, `${c.product_name} (consignment)`,
            c.quantity, c.unit_cost, taxCode, amounts.pre_tax_value, amounts.tax_amount, amounts.total, c.id, c.company_id, c.branch_id],
        );
        await this.refreshBillTotals(conn, draftBill.id);
        await conn.query(
          `UPDATE inventory_consignment_consumptions SET bill_line_id = $1 WHERE id = $2`,
          [billLine.id, c.id],
        );
      } else {
        const bill = await this.bills.createFromSource(ctx, {
          vendor_id: c.owner_id,
          company_id: c.company_id,
          branch_id: c.branch_id,
          source_model: 'consignment',
          source_id: c.id,
          origin: 'Consignment consumption',
          lines: [{
            product_id: c.product_id, name: `${c.product_name} (consignment)`,
            quantity: c.quantity, unit_price: c.unit_cost, discount_percent: 0,
            tax_code: taxCode, source_line_id: c.id,
          }],
        } as BillDraftFromSource);
        const billLines: Row[] = await conn.query(
          `SELECT id FROM vendor_bill_lines WHERE bill_id = $1 AND source_line_id = $2 LIMIT 1`,
          [bill.id, c.id],
        );
        if (billLines[0]) {
          await conn.query(
            `UPDATE inventory_consignment_consumptions SET bill_line_id = $1 WHERE id = $2`,
            [billLines[0].id, c.id],
          );
        }
      }
    } catch (e) {
      this.logger.error(`Consignment billing failed for consumption ${c.id}: ${(e as Error).message}`);
    }
  }

  async onReversed(payload: HookEvents['inventory.consignment.reversed']): Promise<void> {
    const { tenantId, ctx, conn, consumption_id, bill_line_id } = payload;
    if (!bill_line_id) return;

    try {
      const [billLine] = await conn.query(
        `SELECT bl.id, bl.bill_id, b.state, b.name FROM vendor_bill_lines bl
           JOIN vendor_bills b ON b.id = bl.bill_id
          WHERE bl.id = $1`,
        [bill_line_id],
      );
      if (!billLine) return;

      if (billLine.state === 'draft') {
        await conn.query(`DELETE FROM vendor_bill_lines WHERE id = $1`, [bill_line_id]);
        await this.refreshBillTotals(conn, billLine.bill_id);
        const remaining = await conn.query(
          `SELECT id FROM vendor_bill_lines WHERE bill_id = $1 AND display_type IS NULL LIMIT 1`, [billLine.bill_id],
        );
        if (!remaining.length) {
          await conn.query(`DELETE FROM vendor_bills WHERE id = $1 AND state = 'draft'`, [billLine.bill_id]);
        }
      } else {
        this.timeline.record(tenantId, {
          entityType: 'vendor_bill', entityId: billLine.bill_id, eventType: 'note', moduleKey: 'invoicing',
          summary: `Consignment consumption reversed but bill ${billLine.name ?? 'Draft'} is ${billLine.state}; a vendor credit note is needed`,
          actorId: ctx.user?.sub, client: ctx.client,
        }).catch(() => {});
      }
    } catch (e) {
      this.logger.warn(`Consignment billing reversal failed for line ${bill_line_id}: ${(e as Error).message}`);
    }
  }

  private async refreshBillTotals(conn: HookConnection, billId: string) {
    const lines: Row[] = await conn.query(
      `SELECT display_type, pre_tax_value, tax_amount FROM vendor_bill_lines WHERE bill_id = $1`, [billId],
    );
    let untaxed = 0;
    let tax = 0;
    for (const l of lines) {
      if (l.display_type) continue;
      untaxed += Number(l.pre_tax_value);
      tax += Number(l.tax_amount);
    }
    const total = round2(untaxed + tax);
    await conn.query(
      `UPDATE vendor_bills SET amount_untaxed = $2, amount_tax = $3, amount_total = $4, amount_due = $4, amount_residual = $4, updated_at = now()
        WHERE id = $1`,
      [billId, round2(untaxed), round2(tax), total],
    );
  }
}

function round2(v: number): number {
  return Math.round((v + (v >= 0 ? 1e-9 : -1e-9)) * 100) / 100;
}
