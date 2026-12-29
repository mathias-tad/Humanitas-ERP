import { Injectable, Logger } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { InvoicesService } from '../invoicing/invoices.service';
import type { DraftFromSource } from '../invoicing/invoicing.dto';
import type { CatalogContext } from '../../common/records/record-context';
import type { HookConnection, HookEvents } from '../../common/modules/module-hooks.service';

type Row = Record<string, any>;

/**
 * POS payment methods as Invoicing payment modes (PAYMENT_MODES), which MoR's receipt and invoice
 * payment details are built from. They were 'CARD', 'Bank Transfer' and 'OTHER', which are not
 * payment modes, so card and bank payments reached MoR as CASH.
 */
export const POS_PAYMENT_TO_INVOICING: Record<string, string> = {
  cash: 'CASH',
  card: 'Card',
  telebirr: 'Telebirr',
  bank_transfer: 'Local Bank Transfer',
  customer_account: 'Store Credit',
  other: 'CASH',
};

/** The invoice's payment mode (MoR PaymentDetails.Mode): the method that paid most of the order. */
export function posInvoicePaymentMode(payments: { type: string; amount: number | string }[]): string {
  const paid = payments.filter((p) => Number(p.amount) > 0 && p.type !== 'customer_account');
  if (!paid.length) return 'CASH';
  const top = paid.reduce((a, b) => (Number(b.amount) > Number(a.amount) ? b : a));
  return POS_PAYMENT_TO_INVOICING[top.type] ?? 'CASH';
}

@Injectable()
export class PosInvoicingBridgeService {
  private readonly logger = new Logger(PosInvoicingBridgeService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly invoices: InvoicesService,
  ) {}

  async onPaid(payload: HookEvents['pos.paid']): Promise<void> {
    const { ctx, conn, order, lines, payments, config } = payload;

    // Idempotent: skip if an invoice already exists for this POS order.
    const [existing] = await conn.query(
      `SELECT id FROM invoices WHERE source_model = 'pos_order' AND source_id = $1 LIMIT 1`,
      [order.id],
    );
    if (existing) {
      await conn.query(
        `UPDATE pos_order SET invoice_id = $1, invoice_status = 'done', invoice_error = NULL WHERE id = $2`,
        [existing.id, order.id],
      );
      this.logger.log(`POS order ${order.name} already has invoice ${existing.id}; skipped`);
      return;
    }

    if (!order.customer_id && order.transaction_type === 'B2C') {
      const walkIn = await this.walkInCustomer(conn, order.company_id);
      if (!walkIn) {
        await conn.query(
          `UPDATE pos_order SET invoice_status = 'failed', invoice_error = $1 WHERE id = $2`,
          ['No walk-in customer could be created', order.id],
        );
        this.logger.warn(`No walk-in customer for POS order ${order.name}; invoice failed`);
        return;
      }
      (order as { customer_id: string | null }).customer_id = walkIn;
    }
    if (!order.customer_id) {
      await conn.query(
        `UPDATE pos_order SET invoice_status = 'failed', invoice_error = $1 WHERE id = $2`,
        ['Order has no customer and is not B2C', order.id],
      );
      this.logger.warn(`POS order ${order.name} has no customer; invoice failed`);
      return;
    }

    try {
      const invoiceLines: DraftFromSource['lines'] = lines.map((l) => ({
        display_type: null,
        product_id: l.product_id,
        name: l.product_name,
        item_code: l.item_code,
        invoice_description: l.invoice_description,
        uom_id: null,
        unit_code: l.uom_mor_code,
        nature_of_supply: null,
        harmonization_code: l.harmonization_code,
        tax_code: l.tax_code,
        excise_rate: l.excise_rate,
        quantity: l.quantity,
        unit_price: l.unit_price,
        discount_percent: l.discount_percent,
        source_line_id: l.id,
      }));

      const src: DraftFromSource = {
        customer_id: order.customer_id,
        transaction_type: order.transaction_type as 'B2C' | 'B2B' | 'B2G',
        currency: 'ETB',
        payment_terms_days: 0,
        customer_reference: null,
        salesperson_id: null,
        notes: null,
        terms: null,
        company_id: order.company_id,
        branch_id: order.branch_id,
        source_model: 'pos_order',
        source_id: order.id,
        origin: order.name,
        payment_mode: posInvoicePaymentMode(payments),
        lines: invoiceLines,
      };

      const invoice = await this.invoices.createFromSource(ctx, src);
      const invoiceId = String(invoice.id);

      await this.invoices.post(ctx, invoiceId);

      await conn.query(
        `UPDATE pos_order SET invoice_id = $1, invoice_status = 'done', invoice_error = NULL WHERE id = $2`,
        [invoiceId, order.id],
      );

      for (const p of payments) {
        const mode = POS_PAYMENT_TO_INVOICING[p.type] ?? 'CASH';
        await this.invoices.registerPayment(ctx, invoiceId, {
          amount: p.amount,
          payment_mode: mode,
          memo: p.type === 'other' ? `POS ${order.name} (other method)` : `POS ${order.name}`,
        });
      }

      this.logger.log(`POS order ${order.name} → invoice ${invoice.name ?? invoiceId} posted and paid`);
    } catch (e) {
      const msg = (e as Error).message?.slice(0, 500) ?? 'Unknown error';
      await conn.query(
        `UPDATE pos_order SET invoice_status = 'failed', invoice_error = $1 WHERE id = $2`,
        [msg, order.id],
      ).catch(() => {});
      this.logger.error(`POS order ${order.name} invoice creation failed: ${msg}`);
    }
  }

  async onRefunded(payload: HookEvents['pos.refunded']): Promise<void> {
    const { ctx, conn, refundOrder, originalOrder, lines } = payload;
    if (!originalOrder.invoice_id) {
      await conn.query(
        `UPDATE pos_order SET invoice_status = 'failed', invoice_error = $1 WHERE id = $2`,
        ['Original order has no invoice', refundOrder.id],
      ).catch(() => {});
      this.logger.warn(`Original POS order ${originalOrder.name} has no invoice; credit note skipped`);
      return;
    }

    try {
      // Map POS line IDs to invoice line IDs for partial refunds.
      const invoiceLineRows: Row[] = await conn.query(
        `SELECT id, source_line_id FROM invoice_lines WHERE invoice_id = $1 AND source_line_id IS NOT NULL`,
        [originalOrder.invoice_id],
      );
      const posToInvoiceLine = new Map<string, string>();
      for (const row of invoiceLineRows) {
        posToInvoiceLine.set(String(row.source_line_id), String(row.id));
      }

      // Build credit note lines for partial refund (only the refunded lines/quantities).
      const creditLines = lines
        .filter((l) => l.quantity > 0 && posToInvoiceLine.has(l.id))
        .map((l) => ({ line_id: posToInvoiceLine.get(l.id)!, quantity: l.quantity }));

      const creditNote = await this.invoices.creditNote(ctx, originalOrder.invoice_id, {
        reason: `POS refund ${refundOrder.name}`,
        lines: creditLines.length > 0 ? creditLines : undefined,
      });
      const noteId = String(creditNote.id);

      await this.invoices.post(ctx, noteId);

      await conn.query(
        `UPDATE pos_order SET invoice_id = $1, invoice_status = 'done', invoice_error = NULL WHERE id = $2`,
        [noteId, refundOrder.id],
      );

      // Use the original order's payment methods for the refund (not always CASH).
      const { payments } = payload;
      let remaining = refundOrder.amount_total;

      for (const op of payments) {
        if (remaining <= 0) break;
        const refundAmt = Math.min(remaining, Number(op.amount));
        const mode = POS_PAYMENT_TO_INVOICING[op.type] ?? 'CASH';
        await this.invoices.registerPayment(ctx, noteId, {
          amount: refundAmt,
          payment_mode: mode,
          memo: `POS refund ${refundOrder.name}`,
        });
        remaining -= refundAmt;
      }

      this.logger.log(`POS refund ${refundOrder.name} → credit note ${creditNote.name ?? noteId}`);
    } catch (e) {
      const msg = (e as Error).message?.slice(0, 500) ?? 'Unknown error';
      await conn.query(
        `UPDATE pos_order SET invoice_status = 'failed', invoice_error = $1 WHERE id = $2`,
        [msg, refundOrder.id],
      ).catch(() => {});
      this.logger.error(`POS refund ${refundOrder.name} credit note failed: ${msg}`);
    }
  }

  private async walkInCustomer(conn: HookConnection, companyId: string | null): Promise<string | null> {
    const [existing] = await conn.query(
      `SELECT id FROM contacts WHERE 'pos_walk_in' = ANY(tags) AND is_customer = true AND company_id IS NOT DISTINCT FROM $1 LIMIT 1`,
      [companyId],
    );
    if (existing) return String(existing.id);

    const [created] = await conn.query(
      `INSERT INTO contacts (name, contact_type, is_customer, tags, company_id)
       VALUES ('Walk-in Customer', 'company', true, '{pos_walk_in}', $1)
       RETURNING id`,
      [companyId],
    );
    return created ? String(created.id) : null;
  }
}
