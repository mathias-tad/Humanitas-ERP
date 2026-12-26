import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { HookConnection } from '../../common/modules/module-hooks.service';
import type { Queryable } from '../../common/records/record-scope';
import { InvoicesService } from '../invoicing/invoices.service';
import type { DraftFromSource } from '../invoicing/invoicing.dto';

type Row = Record<string, any>;

/**
 * Fleet <-> Invoicing bridge (featureslist §28). When Invoicing is subscribed, rental charges
 * become proper invoices through the Invoicing module's `createFromSource`. When Invoicing is
 * NOT subscribed, the fleet module keeps its own charges and can generate a printable statement
 * (HTML/PDF) without MoR e-invoicing.
 *
 * The bridge also listens for `invoice.changed` to update the booking's payment status.
 */
@Injectable()
export class FleetInvoicingBridgeService {
  private readonly logger = new Logger(FleetInvoicingBridgeService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly timeline: ActivityTimelineService,
    @Optional() private readonly invoicesService?: InvoicesService,
  ) {}

  // ── Subscription check ──────────────────────────────────────────────────────

  /**
   * Check whether the Invoicing module is subscribed for a given tenant.
   */
  async isInvoicingAvailable(tenantId: string): Promise<boolean> {
    try {
      const conn = await this.databaseService.getTenantConnectionById(tenantId);
      const rows: Row[] = await conn.query(
        `SELECT is_active FROM tenant_modules WHERE module_key = 'invoicing' AND is_active = true LIMIT 1`,
      );
      return rows.length > 0;
    } catch {
      return false;
    }
  }

  // ── Create rental invoice ───────────────────────────────────────────────────

  /**
   * Create a draft invoice from rental charges using the Invoicing module's `createFromSource`.
   * When Invoicing is not subscribed, returns null (the fleet module handles its own statements).
   */
  async createRentalInvoice(
    ctx: CatalogContext,
    bookingId: string,
    charges: { charge_type: string; amount: number; description: string }[],
  ): Promise<Row | null> {
    if (!this.invoicesService) return null;
    if (!(await this.isInvoicingAvailable(ctx.tenantId))) return null;

    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const [booking] = await conn.query(`SELECT * FROM fleet_rental_bookings WHERE id = $1`, [bookingId]);
    if (!booking) throw new NotFoundException('Booking not found');

    // Get customer info for the invoice
    const [customer] = await conn.query(`SELECT * FROM contacts WHERE id = $1`, [booking.customer_id]);
    if (!customer) throw new NotFoundException('Customer not found');

    // Filter out deposit_refund lines (they're applied as an internal offset, not an invoice line)
    const invoiceCharges = charges.filter((c) => c.charge_type !== 'deposit_refund' && c.amount > 0);
    if (!invoiceCharges.length) {
      throw new BadRequestException('No charges to invoice');
    }

    // Build the invoice draft using DraftFromSource
    const src: DraftFromSource = {
      customer_id: booking.customer_id,
      // A customer with a TIN buys B2B (MoR needs the TIN); else B2C.
      transaction_type: String(customer.tin ?? '').trim() ? 'B2B' : 'B2C',
      currency: 'ETB',
      payment_terms_days: Number(customer.payment_terms_days ?? 30),
      customer_reference: null,
      salesperson_id: ctx.user?.sub ?? null,
      notes: `Fleet rental charges for booking ${bookingId}`,
      terms: null,
      company_id: booking.company_id ?? null,
      branch_id: booking.branch_id ?? null,
      source_model: 'fleet_rental',
      source_id: bookingId,
      origin: `Fleet Rental ${bookingId.slice(0, 8)}`,
      lines: invoiceCharges.map((c) => ({
        display_type: null,
        product_id: null, // Service charges, no product
        name: c.description,
        item_code: null,
        invoice_description: c.description,
        uom_id: null,
        unit_code: null,
        nature_of_supply: 'service',
        harmonization_code: null,
        tax_code: 'VAT15', // Default; the tax calculator will apply proper rules
        excise_rate: 0,
        quantity: 1,
        unit_price: c.amount,
        discount_percent: 0,
        source_line_id: null,
      })),
    };

    const invoice = await this.invoicesService.createFromSource(ctx, src);

    // Link invoice to booking
    await conn.query(
      `UPDATE fleet_rental_bookings SET invoice_id = $1, updated_at = now() WHERE id = $2`,
      [invoice.id, bookingId],
    );

    await this.timeline.record(ctx.tenantId, {
      entityType: 'fleet_rental_booking', entityId: bookingId, eventType: 'note',
      moduleKey: 'fleet', summary: `Invoice ${invoice.name ?? '(draft)'} created for rental charges`,
      payload: { invoice_id: invoice.id }, actorId: ctx.user?.sub, client: ctx.client,
    });

    return invoice;
  }

  // ── Deposit invoice ─────────────────────────────────────────────────────────

  /**
   * Create a deposit invoice for a rental contract.
   */
  async createDepositInvoice(
    ctx: CatalogContext,
    contractId: string,
    amount: number,
  ): Promise<Row | null> {
    if (!this.invoicesService) return null;
    if (!(await this.isInvoicingAvailable(ctx.tenantId))) return null;

    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const [contract] = await conn.query(
      `SELECT c.*, b.customer_id, b.company_id, b.branch_id, b.id AS booking_id
         FROM fleet_rental_contracts c
         JOIN fleet_rental_bookings b ON b.id = c.booking_id
        WHERE c.id = $1`,
      [contractId],
    );
    if (!contract) throw new NotFoundException('Contract not found');

    const [customer] = await conn.query(`SELECT * FROM contacts WHERE id = $1`, [contract.customer_id]);
    if (!customer) throw new NotFoundException('Customer not found');

    const src: DraftFromSource = {
      customer_id: contract.customer_id,
      transaction_type: String(customer.tin ?? '').trim() ? 'B2B' : 'B2C',
      currency: 'ETB',
      payment_terms_days: 0, // Deposit is due immediately
      customer_reference: contract.contract_number ?? null,
      salesperson_id: ctx.user?.sub ?? null,
      notes: `Security deposit for rental contract ${contract.contract_number}`,
      terms: null,
      company_id: contract.company_id ?? null,
      branch_id: contract.branch_id ?? null,
      source_model: 'fleet_rental_deposit',
      source_id: contract.booking_id,
      origin: `Deposit ${contract.contract_number}`,
      lines: [{
        display_type: null,
        product_id: null,
        name: `Security deposit for rental contract ${contract.contract_number}`,
        item_code: null,
        invoice_description: 'Rental security deposit',
        uom_id: null,
        unit_code: null,
        nature_of_supply: 'service',
        harmonization_code: null,
        tax_code: 'EX', // Deposits are typically exempt
        excise_rate: 0,
        quantity: 1,
        unit_price: amount,
        discount_percent: 0,
        source_line_id: null,
      }],
    };

    const invoice = await this.invoicesService.createFromSource(ctx, src);

    // Store the deposit invoice reference
    await conn.query(
      `UPDATE fleet_rental_contracts SET deposit_invoice_id = $1, updated_at = now() WHERE id = $2`,
      [invoice.id, contractId],
    );

    await this.timeline.record(ctx.tenantId, {
      entityType: 'fleet_rental_booking', entityId: contract.booking_id, eventType: 'note',
      moduleKey: 'fleet', summary: `Deposit invoice ${invoice.name ?? '(draft)'} created for ${amount} ETB`,
      payload: { invoice_id: invoice.id, amount }, actorId: ctx.user?.sub, client: ctx.client,
    });

    return invoice;
  }

  // ── Deposit refund (credit note) ──────────────────────────────────────────

  /**
   * Create a credit note for a deposit refund when a rental is completed or cancelled.
   */
  async processDepositRefund(
    ctx: CatalogContext,
    contractId: string,
    refundAmount: number,
  ): Promise<Row | null> {
    if (!this.invoicesService) return null;
    if (!(await this.isInvoicingAvailable(ctx.tenantId))) return null;

    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const [contract] = await conn.query(
      `SELECT c.*, b.customer_id, b.company_id, b.branch_id, b.id AS booking_id
         FROM fleet_rental_contracts c
         JOIN fleet_rental_bookings b ON b.id = c.booking_id
        WHERE c.id = $1`,
      [contractId],
    );
    if (!contract) throw new NotFoundException('Contract not found');

    if (!contract.deposit_invoice_id) {
      this.logger.warn(`No deposit invoice to refund for contract ${contractId}`);
      return null;
    }

    // Create a credit note against the deposit invoice
    const creditNote = await this.invoicesService.creditNote(ctx, contract.deposit_invoice_id, {
      reason: `Deposit refund for rental contract ${contract.contract_number}`,
    });

    await this.timeline.record(ctx.tenantId, {
      entityType: 'fleet_rental_booking', entityId: contract.booking_id, eventType: 'note',
      moduleKey: 'fleet', summary: `Deposit refund credit note created for ${refundAmount} ETB`,
      payload: { credit_note_id: creditNote?.id, amount: refundAmount },
      actorId: ctx.user?.sub, client: ctx.client,
    });

    return creditNote;
  }

  // ── Hook handler: invoice changed ─────────────────────────────────────────

  /**
   * When an invoice linked to a fleet rental changes (posted, paid, cancelled),
   * update the booking's payment status.
   */
  async onInvoiceChanged(
    ctx: CatalogContext,
    conn: HookConnection,
    invoiceId: string,
    change: string,
    sourceModel: string | null,
    sourceId: string | null,
  ): Promise<void> {
    // Only handle fleet_rental and fleet_rental_deposit sources
    if (!sourceModel || !sourceModel.startsWith('fleet_rental')) return;

    const bookingId = sourceId;
    if (!bookingId) return;

    try {
      // Get the invoice details
      const [invoice] = await conn.query(`SELECT * FROM invoices WHERE id = $1`, [invoiceId]);
      if (!invoice) return;
      // Only the rental invoice drives the booking's payment status: a credit or debit note on it
      // (posted after the invoice was paid) must not set the booking back to "invoiced".
      if (invoice.document_type && invoice.document_type !== 'INV') return;

      // Update booking payment status based on invoice state
      let paymentStatus: string;
      if (change === 'paid') {
        paymentStatus = 'paid';
      } else if (change === 'posted') {
        paymentStatus = 'invoiced';
      } else if (change === 'cancelled') {
        paymentStatus = 'pending';
      } else {
        return; // Other changes don't affect booking payment status
      }

      await conn.query(
        `UPDATE fleet_rental_bookings SET payment_status = $1, updated_at = now() WHERE id = $2`,
        [paymentStatus, bookingId],
      );

      // If a deposit is fully paid, update the deposit_paid field
      if (sourceModel === 'fleet_rental_deposit' && change === 'paid') {
        await conn.query(
          `UPDATE fleet_rental_bookings SET deposit_paid = deposit_amount, updated_at = now() WHERE id = $1`,
          [bookingId],
        );
      }

      this.logger.log(`Fleet booking ${bookingId} payment status updated to '${paymentStatus}' (invoice ${change})`);
    } catch (e) {
      this.logger.warn(`Fleet-Invoicing bridge: failed to update booking ${bookingId} on invoice change: ${(e as Error).message}`);
    }
  }
}
