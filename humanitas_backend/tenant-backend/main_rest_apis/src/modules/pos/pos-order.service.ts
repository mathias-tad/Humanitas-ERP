import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { TaxClient, type TaxLineInput } from '../invoicing/tax.client';
import { normalizePhone } from '../notifications/sms/sms.providers';
import { effectiveTaxCode, invoiceAmounts, type TransactionType, type TaxResult } from '../invoicing/invoicing.rules';
import type { CatalogContext } from '../../common/records/record-context';
import { companyFilter, isVisible, resolveCompanyScope, type Queryable } from '../../common/records/record-scope';
import { MOR_WAITING_STATES, attachMor } from './pos-mor';
import type { CreatePosOrderDto, UpdatePosOrderDto, PayOrderDto, RefundOrderDto, ListOrdersQueryDto } from './pos.dto';

type Row = Record<string, any>;

/** Banker's rounding (round half to even) for MoR compliance (rule 24.7). */
function bankerRound(value: number): number {
  const rounded = Math.round(value);
  if (Math.abs(value - rounded) === 0.5) {
    return rounded % 2 === 0 ? rounded : rounded - Math.sign(value);
  }
  return rounded;
}

/** Round a monetary value to 2 decimal places using banker's rounding. */
function roundMoney(value: number): number {
  return bankerRound(value * 100) / 100;
}

@Injectable()
export class PosOrderService {
  private readonly logger = new Logger(PosOrderService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    @Optional() private readonly hooks?: ModuleHooksService,
    @Optional() private readonly taxes?: TaxClient,
  ) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /** Generate next receipt number for the session. */
  private async nextReceiptNumber(conn: Queryable, configId: string, sessionId: string): Promise<string> {
    const [config] = await conn.query(`SELECT receipt_prefix, next_receipt_number FROM pos_config WHERE id = $1`, [configId]);
    const prefix = String(config?.receipt_prefix ?? 'POS');
    const nextNum = Number(config?.next_receipt_number ?? 1);

    const [count] = await conn.query(`SELECT COUNT(*) AS n FROM pos_order WHERE session_id = $1`, [sessionId]);
    const sessionSeq = Number(count?.n ?? 0) + 1;

    await conn.query(`UPDATE pos_config SET next_receipt_number = next_receipt_number + 1 WHERE id = $1`, [configId]);

    return `${prefix}${String(nextNum).padStart(3, '0')}-${String(sessionSeq).padStart(5, '0')}`;
  }

  /**
   * Compute line taxes and totals via the shared Python calculator (rules 8 and 28).
   * POS uses the same engine as Invoicing so totals always match to the cent.
   */
  private async computeTax(tenantId: string, transactionType: string, lines: any[]): Promise<{
    lines: any[];
    totals: { amount_total: number; amount_tax: number; amount_untaxed: number; amount_discount: number;
              amount_excise: number; amount_vat_withheld: number };
    amountVat: number; amountTot: number; amountExcise: number;
  }> {
    if (!this.taxes) {
      throw new ServiceUnavailableException('Tax calculator is not available — the Invoicing module must be loaded');
    }

    const taxLines: TaxLineInput[] = lines.map((l) => ({
      quantity: Number(l.quantity),
      unit_price: Number(l.unit_price),
      discount_percent: Number(l.discount_percent ?? 0),
      excise_rate: Number(l.excise_rate ?? 0),
      tax_code: effectiveTaxCode(l.tax_code, transactionType),
    }));

    let result: TaxResult;
    try {
      result = await this.taxes.calculate(tenantId, transactionType as TransactionType, taxLines);
    } catch (e) {
      if (e instanceof ServiceUnavailableException) {
        throw new ServiceUnavailableException('Cannot complete sale: the tax calculator is not reachable. Try again in a moment.');
      }
      throw e;
    }

    const amounts = invoiceAmounts(result.totals);
    let amountVat = 0, amountTot = 0, amountExcise = 0;

    const computedLines = lines.map((line, i) => {
      const rl = result.lines[i];
      const tc = rl.tax_code;
      const taxAmt = Number(rl.tax_amount);
      if (tc === 'VAT15') amountVat += taxAmt;
      else if (tc === 'TOT2' || tc === 'TOT10') amountTot += taxAmt;
      amountExcise += Number(rl.excise_amount);
      return {
        ...line,
        line_total: Number(rl.line_total),
        discount_amount: Number(rl.discount_amount),
        excise_amount: Number(rl.excise_amount),
        tax_amount: taxAmt,
      };
    });

    return {
      lines: computedLines,
      totals: {
        amount_total: Number(amounts.amount_total),
        amount_tax: Number(amounts.amount_tax),
        amount_untaxed: Number(amounts.amount_untaxed),
        amount_discount: Number(amounts.amount_discount),
        amount_excise: Number(amounts.amount_excise),
        amount_vat_withheld: Number(amounts.amount_vat_withheld),
      },
      amountVat: roundMoney(amountVat),
      amountTot: roundMoney(amountTot),
      amountExcise: roundMoney(amountExcise),
    };
  }

  /** Check that no line discount exceeds the terminal's limit without the override permission. */
  private async checkDiscountLimit(conn: Queryable, config: Row, lines: any[], userPermissions: string[]): Promise<void> {
    const maxPct = Number(config.max_discount_percent ?? 100);
    if (maxPct >= 100) return;
    for (const line of lines) {
      const pct = Number(line.discount_percent ?? 0);
      if (pct > maxPct && !userPermissions.includes('approve_pos_discounts')) {
        throw new ForbiddenException(`Discount ${pct}% exceeds the terminal limit of ${maxPct}% — a manager must approve it`);
      }
    }
  }

  /** Check that no line has a modified price without the override permission. */
  private async checkPriceOverride(conn: Queryable, config: Row, lines: any[], userPermissions: string[]): Promise<void> {
    if (config.allow_price_override === true) return;
    if (userPermissions.includes('approve_pos_price_overrides')) return;
    for (const line of lines) {
      if (line._price_overridden) {
        throw new ForbiddenException('Price overrides are not allowed on this terminal — a manager must approve it');
      }
    }
  }

  /** Create a new POS order. */
  async create(ctx: CatalogContext, dto: CreatePosOrderDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);

    const [session] = await conn.query(`SELECT * FROM pos_session WHERE id = $1`, [dto.session_id]);
    if (!session || !isVisible(scope, session.company_id, session.branch_id)) {
      throw new NotFoundException('That session was not found');
    }
    if (session.state !== 'opened') {
      throw new BadRequestException('That session is not open');
    }

    const [config] = await conn.query(`SELECT * FROM pos_config WHERE id = $1`, [session.config_id]);
    if (!config) throw new NotFoundException('POS terminal configuration not found');

    // Server-side permission checks (discount limit, price override)
    const perms = (ctx.user as any)?.permissions ?? [];
    await this.checkDiscountLimit(conn, config, dto.lines, perms);
    await this.checkPriceOverride(conn, config, dto.lines, perms);

    const name = await this.nextReceiptNumber(conn, config.id, session.id);
    const txType = dto.transaction_type ?? 'B2C';
    const { lines, totals, amountVat, amountTot, amountExcise } = await this.computeTax(ctx.tenantId, txType, dto.lines);

    let customerName = null;
    if (dto.customer_id) {
      const [cust] = await conn.query(`SELECT name FROM contacts WHERE id = $1`, [dto.customer_id]);
      customerName = cust?.name ?? null;
    }

    let tableName = null;
    if (dto.table_id) {
      const [table] = await conn.query(`SELECT name FROM pos_table WHERE id = $1`, [dto.table_id]);
      tableName = table?.name ?? null;
    }

    // Snapshot buyer details for B2B/B2G (EIMS rule 28)
    let buyerTin: string | null = null;
    let buyerRegion: string | null = null;
    let buyerCity: string | null = null;
    if (dto.customer_id) {
      const [buyer] = await conn.query(`SELECT tin, region, city FROM contacts WHERE id = $1`, [dto.customer_id]);
      if (buyer) { buyerTin = buyer.tin; buyerRegion = buyer.region; buyerCity = buyer.city; }
    }

    const [order] = await conn.query(
      `INSERT INTO pos_order (name, session_id, config_id, user_id, customer_id, customer_name, state, order_type,
                               table_id, table_name, amount_total, amount_tax, amount_untaxed, amount_discount,
                               transaction_type, amount_excise, amount_vat, amount_tot, amount_vat_withheld,
                               buyer_tin, buyer_region, buyer_city,
                               notes, company_id, branch_id, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, 'draft', $7, $8, $9, $10, $11, $12, $13,
               $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25) RETURNING *`,
      [
        name, dto.session_id, config.id, ctx.user?.sub, dto.customer_id ?? null, customerName, dto.order_type ?? 'dine_in',
        dto.table_id ?? null, tableName, totals.amount_total, totals.amount_tax, totals.amount_untaxed, totals.amount_discount,
        txType, amountExcise, amountVat, amountTot, totals.amount_vat_withheld,
        buyerTin, buyerRegion, buyerCity,
        dto.notes ?? null, session.company_id, session.branch_id, ctx.user?.sub,
      ],
    );

    for (const line of lines) {
      await conn.query(
        `INSERT INTO pos_order_line (order_id, product_id, product_name, sku, quantity, unit_price, discount_percent,
                                       discount_amount, tax_code, tax_amount, excise_rate, excise_amount, line_total,
                                       note, item_code, invoice_description, uom_mor_code, harmonization_code,
                                       company_id, branch_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)`,
        [
          order.id, line.product_id, line.product_name, line.sku ?? null, line.quantity, line.unit_price,
          line.discount_percent ?? 0, line.discount_amount, line.tax_code ?? null, line.tax_amount,
          line.excise_rate ?? 0, line.excise_amount, line.line_total, line.note ?? null,
          line.item_code ?? null, line.invoice_description ?? null, line.uom_mor_code ?? null, line.harmonization_code ?? null,
          session.company_id, session.branch_id,
        ],
      );
    }

    if (dto.table_id) {
      await conn.query(`UPDATE pos_table SET state = 'occupied', active_order_id = $1 WHERE id = $2`, [order.id, dto.table_id]);
    }

    return this.get(ctx, order.id);
  }

  /** Update a draft order. */
  async update(ctx: CatalogContext, id: string, dto: UpdatePosOrderDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const order = await this.get(ctx, id);

    if (order.state !== 'draft') {
      throw new BadRequestException('Only draft orders can be updated');
    }

    const updates: string[] = [];
    const params: any[] = [];
    let p = 1;

    if (dto.customer_id !== undefined) {
      updates.push(`customer_id = $${p++}`);
      params.push(dto.customer_id);
      if (dto.customer_id) {
        const [cust] = await conn.query(`SELECT name FROM contacts WHERE id = $1`, [dto.customer_id]);
        updates.push(`customer_name = $${p++}`);
        params.push(cust?.name ?? null);
      } else {
        updates.push(`customer_name = NULL`);
      }
    }

    if (dto.order_type !== undefined) {
      updates.push(`order_type = $${p++}`);
      params.push(dto.order_type);
    }

    if (dto.table_id !== undefined) {
      updates.push(`table_id = $${p++}`);
      params.push(dto.table_id);
      if (dto.table_id) {
        const [table] = await conn.query(`SELECT name FROM pos_table WHERE id = $1`, [dto.table_id]);
        updates.push(`table_name = $${p++}`);
        params.push(table?.name ?? null);
      } else {
        updates.push(`table_name = NULL`);
      }
    }

    if (dto.notes !== undefined) {
      updates.push(`notes = $${p++}`);
      params.push(dto.notes);
    }

    if (dto.lines) {
      // Server-side permission checks on updated lines
      const [config] = await conn.query(`SELECT * FROM pos_config WHERE id = $1`, [order.config_id]);
      const perms = (ctx.user as any)?.permissions ?? [];
      if (config) {
        await this.checkDiscountLimit(conn, config, dto.lines, perms);
        await this.checkPriceOverride(conn, config, dto.lines, perms);
      }

      await conn.query(`DELETE FROM pos_order_line WHERE order_id = $1`, [id]);
      const txType = order.transaction_type ?? 'B2C';
      const { lines, totals, amountVat, amountTot, amountExcise } = await this.computeTax(ctx.tenantId, txType, dto.lines);

      updates.push(`amount_total = $${p++}`, `amount_tax = $${p++}`, `amount_untaxed = $${p++}`, `amount_discount = $${p++}`,
        `amount_excise = $${p++}`, `amount_vat = $${p++}`, `amount_tot = $${p++}`, `amount_vat_withheld = $${p++}`);
      params.push(totals.amount_total, totals.amount_tax, totals.amount_untaxed, totals.amount_discount,
        amountExcise, amountVat, amountTot, totals.amount_vat_withheld);

      for (const line of lines) {
        await conn.query(
          `INSERT INTO pos_order_line (order_id, product_id, product_name, sku, quantity, unit_price, discount_percent,
                                         discount_amount, tax_code, tax_amount, excise_rate, excise_amount, line_total,
                                         note, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
          [
            id, line.product_id, line.product_name, line.sku ?? null, line.quantity, line.unit_price,
            line.discount_percent ?? 0, line.discount_amount, line.tax_code ?? null, line.tax_amount,
            line.excise_rate ?? 0, line.excise_amount, line.line_total, line.note ?? null,
            order.company_id, order.branch_id,
          ],
        );
      }
    }

    if (updates.length > 0) {
      updates.push(`updated_by = $${p++}`, `updated_at = now()`);
      params.push(ctx.user?.sub, id);
      await conn.query(`UPDATE pos_order SET ${updates.join(', ')} WHERE id = $${p}`, params);
    }

    return this.get(ctx, id);
  }

  /** Process payment for an order. Writes payments, state and session totals in one transaction,
   *  then fires pos.paid hook for the invoicing and inventory bridges. */
  async pay(ctx: CatalogContext, id: string, dto: PayOrderDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const order = await this.get(ctx, id);

    if (order.state !== 'draft') {
      throw new BadRequestException('Only draft orders can be paid');
    }

    const totalPaid = dto.payments.reduce((sum, p) => sum + Number(p.amount), 0);
    const amountReturn = Math.max(0, totalPaid - Number(order.amount_total));
    const amountPaid = totalPaid - amountReturn;

    if (amountPaid < Number(order.amount_total)) {
      throw new BadRequestException('Insufficient payment amount');
    }

    const phoneTyped = String(dto.customer_phone ?? '').trim();
    const customerPhone = phoneTyped ? normalizePhone(phoneTyped) : null;
    if (phoneTyped && !customerPhone) throw new BadRequestException('That is not a mobile number: type it like 0911 234 567 or +251911234567');

    const [config] = await conn.query(`SELECT warehouse_id FROM pos_config WHERE id = $1`, [order.config_id]);
    const hasWarehouse = !!config?.warehouse_id;

    // Resolve payment methods before the transaction
    const paymentDetails: { payment_method_id: string; payment_method_name: string; amount: number; type: string }[] = [];
    for (const payment of dto.payments) {
      const [method] = await conn.query(`SELECT name, type FROM pos_payment_method WHERE id = $1`, [payment.payment_method_id]);
      if (!method) throw new NotFoundException('Payment method not found');
      paymentDetails.push({ payment_method_id: payment.payment_method_id, payment_method_name: method.name, amount: payment.amount, type: method.type });
    }

    // One transaction: payments, order state, session totals (Item 3)
    await conn.transaction(async (m: Queryable) => {
      for (const p of paymentDetails) {
        await m.query(
          `INSERT INTO pos_payment (order_id, payment_method_id, payment_method_name, amount, company_id, branch_id)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [id, p.payment_method_id, p.payment_method_name, p.amount, order.company_id, order.branch_id],
        );
      }

      await m.query(
        `UPDATE pos_order SET state = 'paid', amount_paid = $1, amount_return = $2,
                invoice_status = 'pending', stock_status = $3, customer_phone = COALESCE($5, customer_phone), updated_at = now() WHERE id = $4`,
        [amountPaid, amountReturn, hasWarehouse ? 'pending' : 'na', id, customerPhone],
      );

      await m.query(
        `UPDATE pos_session SET order_count = order_count + 1, total_revenue = total_revenue + $1, updated_at = now() WHERE id = $2`,
        [order.amount_total, order.session_id],
      );

      if (order.table_id) {
        await m.query(`UPDATE pos_table SET state = 'available', active_order_id = NULL WHERE id = $1`, [order.table_id]);
      }
    });

    // Fire hook so the POS-Invoicing and POS-Inventory bridges create the invoice and delivery.
    if (this.hooks) {
      const lines = (order.lines as Row[]).map((l) => ({
        id: String(l.id), product_id: String(l.product_id), product_name: String(l.product_name),
        quantity: Number(l.quantity), unit_price: Number(l.unit_price), discount_percent: Number(l.discount_percent ?? 0),
        tax_code: (l.tax_code as string | null) ?? null, excise_rate: Number(l.excise_rate ?? 0),
        item_code: (l.item_code as string | null) ?? null, invoice_description: (l.invoice_description as string | null) ?? null,
        uom_mor_code: (l.uom_mor_code as string | null) ?? null, harmonization_code: (l.harmonization_code as string | null) ?? null,
      }));
      await this.hooks.notify('pos.paid', {
        tenantId: ctx.tenantId, ctx, conn,
        order: {
          id: String(order.id), name: String(order.name), config_id: String(order.config_id),
          session_id: String(order.session_id), customer_id: order.customer_id ? String(order.customer_id) : null,
          customer_name: (order.customer_name as string | null) ?? null, transaction_type: String(order.transaction_type ?? 'B2C'),
          amount_total: Number(order.amount_total), company_id: (order.company_id as string | null) ?? null,
          branch_id: (order.branch_id as string | null) ?? null,
        },
        lines,
        payments: paymentDetails,
        config: { warehouse_id: (config?.warehouse_id as string | null) ?? null },
      });
    }

    return this.get(ctx, id);
  }

  /** Refund an order (full or partial). An order can be refunded multiple times until nothing is left. */
  async refund(ctx: CatalogContext, id: string, dto: RefundOrderDto): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const original = await this.get(ctx, id);

    if (original.state !== 'paid' && original.state !== 'done' && original.state !== 'invoiced') {
      throw new BadRequestException('Only paid or completed orders can be refunded');
    }
    if (original.is_refund) {
      throw new BadRequestException('Cannot refund a refund order');
    }

    const [config] = await conn.query(`SELECT allow_refunds, warehouse_id FROM pos_config WHERE id = $1`, [original.config_id]);
    if (config && config.allow_refunds === false) {
      const perms = (ctx.user as any)?.permissions ?? [];
      if (!perms.includes('approve_pos_refunds')) {
        throw new ForbiddenException('Refunds are not allowed on this terminal — a manager must approve it');
      }
    }

    // Build the lines to refund, respecting already-refunded quantities
    const originalLines: Row[] = original.lines ?? await conn.query(`SELECT * FROM pos_order_line WHERE order_id = $1`, [id]);
    const lineById = new Map(originalLines.map((l: Row) => [String(l.id), l]));

    type RefundLine = { original: Row; quantity: number };
    const toRefund: RefundLine[] = [];

    if (dto.lines && dto.lines.length > 0) {
      for (const rl of dto.lines) {
        const orig = lineById.get(rl.line_id);
        if (!orig) throw new BadRequestException(`Line ${rl.line_id} is not on this order`);
        const available = Number(orig.quantity) - Number(orig.refunded_qty ?? 0);
        if (rl.quantity > available + 1e-9) {
          throw new BadRequestException(`Only ${available} of ${orig.product_name} can still be refunded`);
        }
        if (rl.quantity > 0) toRefund.push({ original: orig, quantity: rl.quantity });
      }
    } else {
      for (const l of originalLines) {
        const available = Number(l.quantity) - Number(l.refunded_qty ?? 0);
        if (available > 0) toRefund.push({ original: l, quantity: available });
      }
    }

    if (!toRefund.length) {
      throw new BadRequestException('Nothing left to refund on this order');
    }

    // Count existing refunds for naming
    const [refCount] = await conn.query(`SELECT COUNT(*) AS n FROM pos_order WHERE original_order_id = $1 AND is_refund = true`, [id]);
    const refIdx = Number(refCount?.n ?? 0) + 1;
    const refName = `${original.name}-REF${refIdx > 1 ? refIdx : ''}`;

    // Compute refund totals via tax calculator
    const txType = original.transaction_type ?? 'B2C';
    const refundInput = toRefund.map((r) => ({
      product_id: r.original.product_id, product_name: r.original.product_name, sku: r.original.sku,
      quantity: r.quantity, unit_price: Number(r.original.unit_price), discount_percent: Number(r.original.discount_percent ?? 0),
      tax_code: r.original.tax_code, excise_rate: Number(r.original.excise_rate ?? 0),
    }));
    const { lines: taxedLines, totals } = await this.computeTax(ctx.tenantId, txType, refundInput);

    // Create refund order, lines, refunded quantities and payments in one transaction. The original lines
    // are locked and checked again, so two refunds at the same time cannot give back more than was sold.
    const { refund, originalPayments } = await conn.transaction(async (tx: Queryable) => {
      const locked: Row[] = await tx.query(`SELECT id, quantity, refunded_qty, product_name FROM pos_order_line WHERE order_id = $1 FOR UPDATE`, [id]);
      const lockedById = new Map(locked.map((l) => [String(l.id), l]));
      for (const r of toRefund) {
        const l = lockedById.get(String(r.original.id));
        const available = Number(l?.quantity ?? 0) - Number(l?.refunded_qty ?? 0);
        if (r.quantity > available + 1e-9) {
          throw new BadRequestException(`Only ${available} of ${r.original.product_name} can still be refunded`);
        }
      }
      const [refund] = await tx.query(
        `INSERT INTO pos_order (name, session_id, config_id, user_id, customer_id, customer_name, state, order_type,
                                 amount_total, amount_tax, amount_untaxed, amount_discount, is_refund, refund_reason,
                                 original_order_id, invoice_status, stock_status, company_id, branch_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, 'refunded', $7, -$8, -$9, -$10, -$11, true, $12, $13, 'pending', $14, $15, $16, $17)
         RETURNING *`,
        [
          refName, original.session_id, original.config_id, ctx.user?.sub, original.customer_id, original.customer_name,
          original.order_type, totals.amount_total, totals.amount_tax, totals.amount_untaxed, totals.amount_discount,
          dto.reason, id, config?.warehouse_id ? 'pending' : 'na', original.company_id, original.branch_id, ctx.user?.sub,
        ],
      );

      for (const [i, r] of toRefund.entries()) {
        const tl = taxedLines[i];
        await tx.query(
          `INSERT INTO pos_order_line (order_id, product_id, product_name, sku, quantity, unit_price, discount_percent,
                                         discount_amount, tax_code, tax_amount, excise_rate, excise_amount, line_total,
                                         original_line_id, company_id, branch_id)
           VALUES ($1, $2, $3, $4, -$5, $6, $7, -$8, $9, -$10, $11, -$12, -$13, $14, $15, $16)`,
          [
            refund.id, r.original.product_id, r.original.product_name, r.original.sku,
            r.quantity, Number(r.original.unit_price), Number(r.original.discount_percent ?? 0),
            tl.discount_amount, r.original.tax_code, tl.tax_amount, Number(r.original.excise_rate ?? 0),
            tl.excise_amount, tl.line_total, String(r.original.id),
            original.company_id, original.branch_id,
          ],
        );

        // Track refunded_qty on the original line
        await tx.query(
          `UPDATE pos_order_line SET refunded_qty = refunded_qty + $1 WHERE id = $2`,
          [r.quantity, r.original.id],
        );
      }

      // Create payment records mirroring the original's methods (refund goes back the way it came)
      const originalPayments: Row[] = await tx.query(
        `SELECT pp.payment_method_id, pp.payment_method_name, pp.amount, pm.type
           FROM pos_payment pp JOIN pos_payment_method pm ON pm.id = pp.payment_method_id
          WHERE pp.order_id = $1 ORDER BY pp.created_at`,
        [id],
      );
      let remaining = totals.amount_total;
      for (const op of originalPayments) {
        if (remaining <= 0) break;
        const refundAmt = Math.min(remaining, Number(op.amount));
        await tx.query(
          `INSERT INTO pos_payment (order_id, payment_method_id, payment_method_name, amount, company_id, branch_id)
           VALUES ($1, $2, $3, -$4, $5, $6)`,
          [refund.id, op.payment_method_id, op.payment_method_name, refundAmt, original.company_id, original.branch_id],
        );
        remaining = roundMoney(remaining - refundAmt);
      }
  return { refund, originalPayments };
    });

    // Mark original as fully refunded only when nothing is left
    const allRefunded = originalLines.every((l: Row) => {
      const r = toRefund.find((tr) => String(tr.original.id) === String(l.id));
      const newRefunded = Number(l.refunded_qty ?? 0) + (r ? r.quantity : 0);
      return newRefunded >= Number(l.quantity) - 1e-9;
    });
    if (allRefunded) {
      await conn.query(`UPDATE pos_order SET state = 'refunded', updated_at = now() WHERE id = $1`, [id]);
    }

    // Fire hook so the bridges create credit note and return
    if (this.hooks) {
      const hookLines = toRefund.map((r) => ({
        id: String(r.original.id), product_id: String(r.original.product_id), product_name: String(r.original.product_name),
        quantity: r.quantity, unit_price: Number(r.original.unit_price),
      }));
      await this.hooks.notify('pos.refunded', {
        tenantId: ctx.tenantId, ctx, conn,
        refundOrder: {
          id: String(refund.id), name: String(refund.name), config_id: String(refund.config_id),
          session_id: String(refund.session_id), customer_id: refund.customer_id ? String(refund.customer_id) : null,
          customer_name: (refund.customer_name as string | null) ?? null, transaction_type: txType,
          amount_total: totals.amount_total, company_id: (refund.company_id as string | null) ?? null,
          branch_id: (refund.branch_id as string | null) ?? null,
        },
        originalOrder: {
          id: String(original.id), name: String(original.name),
          invoice_id: (original.invoice_id as string | null) ?? null,
        },
        lines: hookLines,
        payments: originalPayments.map((op) => ({ type: op.type, amount: Number(op.amount) })),
        config: { warehouse_id: (config?.warehouse_id as string | null) ?? null },
      });
    }

    return this.get(ctx, refund.id);
  }

  /** Retry pending or failed bridges for an order (or all paid orders missing invoice/delivery). */
  async retryPendingBridges(ctx: CatalogContext, orderId?: string): Promise<{ retried: string[] }> {
    const { conn, scope } = await this.open(ctx);
    const retried: string[] = [];
    let orders: Row[];
    if (orderId) {
      const o = await this.get(ctx, orderId);
      orders = [o];
    } else {
      orders = await conn.query(
        `SELECT o.* FROM pos_order o WHERE (o.state IN ('paid', 'done') OR (o.is_refund AND o.state = 'refunded'))
           AND (o.invoice_status IN ('pending', 'failed') OR o.stock_status IN ('pending', 'failed'))
         ORDER BY o.date_order LIMIT 100`,
      );
    }

    for (const order of orders) {
      if (!this.hooks) break;
      const needsInvoice = order.invoice_status === 'pending' || order.invoice_status === 'failed';
      const needsStock = order.stock_status === 'pending' || order.stock_status === 'failed';
      if (!needsInvoice && !needsStock) continue;

      const lines: Row[] = await conn.query(`SELECT * FROM pos_order_line WHERE order_id = $1 ORDER BY created_at`, [order.id]);
      const payments: Row[] = await conn.query(
        `SELECT pp.payment_method_id, pp.payment_method_name, pp.amount, pm.type
           FROM pos_payment pp JOIN pos_payment_method pm ON pm.id = pp.payment_method_id
          WHERE pp.order_id = $1 ORDER BY pp.created_at`,
        [order.id],
      );
      const [config] = await conn.query(`SELECT warehouse_id FROM pos_config WHERE id = $1`, [order.config_id]);

      const hookLines = lines.map((l) => ({
        id: String(l.id), product_id: String(l.product_id), product_name: String(l.product_name),
        quantity: Number(l.quantity), unit_price: Number(l.unit_price), discount_percent: Number(l.discount_percent ?? 0),
        tax_code: (l.tax_code as string | null) ?? null, excise_rate: Number(l.excise_rate ?? 0),
        item_code: (l.item_code as string | null) ?? null, invoice_description: (l.invoice_description as string | null) ?? null,
        uom_mor_code: (l.uom_mor_code as string | null) ?? null, harmonization_code: (l.harmonization_code as string | null) ?? null,
      }));

      if (order.is_refund) {
        const [orig] = await conn.query(`SELECT id, name, invoice_id FROM pos_order WHERE id = $1`, [order.original_order_id]);
        await this.hooks.notify('pos.refunded', {
          tenantId: ctx.tenantId, ctx, conn,
          refundOrder: {
            id: String(order.id), name: String(order.name), config_id: String(order.config_id),
            session_id: String(order.session_id), customer_id: order.customer_id ? String(order.customer_id) : null,
            customer_name: (order.customer_name as string | null) ?? null, transaction_type: String(order.transaction_type ?? 'B2C'),
            amount_total: Math.abs(Number(order.amount_total)), company_id: (order.company_id as string | null) ?? null,
            branch_id: (order.branch_id as string | null) ?? null,
          },
          originalOrder: { id: String(orig?.id ?? order.original_order_id), name: String(orig?.name ?? ''), invoice_id: orig?.invoice_id ?? null },
          lines: hookLines.map((l) => ({ ...l, quantity: Math.abs(l.quantity) })),
          payments: payments.map((p) => ({ type: p.type, amount: Math.abs(Number(p.amount)) })),
          config: { warehouse_id: (config?.warehouse_id as string | null) ?? null },
        });
      } else {
        await this.hooks.notify('pos.paid', {
          tenantId: ctx.tenantId, ctx, conn,
          order: {
            id: String(order.id), name: String(order.name), config_id: String(order.config_id),
            session_id: String(order.session_id), customer_id: order.customer_id ? String(order.customer_id) : null,
            customer_name: (order.customer_name as string | null) ?? null, transaction_type: String(order.transaction_type ?? 'B2C'),
            amount_total: Number(order.amount_total), company_id: (order.company_id as string | null) ?? null,
            branch_id: (order.branch_id as string | null) ?? null,
          },
          lines: hookLines, payments: payments.map((p) => ({ payment_method_id: p.payment_method_id, payment_method_name: p.payment_method_name, amount: Number(p.amount), type: p.type })),
          config: { warehouse_id: (config?.warehouse_id as string | null) ?? null },
        });
      }
      retried.push(String(order.id));
    }

    return { retried };
  }

  /** Orders in a session that have pending or failed bridges. */
  async sessionPendingOrders(ctx: CatalogContext, sessionId: string): Promise<Row[]> {
    const { conn } = await this.open(ctx);
    return conn.query(
      `SELECT id, name, state, invoice_status, invoice_error, stock_status, stock_error, amount_total
         FROM pos_order WHERE session_id = $1
           AND (invoice_status IN ('pending', 'failed') OR stock_status IN ('pending', 'failed'))
         ORDER BY date_order`,
      [sessionId],
    );
  }

  /** Delete a draft order. */
  async delete(ctx: CatalogContext, id: string): Promise<void> {
    const { conn } = await this.open(ctx);
    const order = await this.get(ctx, id);

    if (order.state !== 'draft') {
      throw new BadRequestException('Only draft orders can be deleted');
    }

    if (order.table_id) {
      await conn.query(`UPDATE pos_table SET state = 'available', active_order_id = NULL WHERE id = $1`, [order.table_id]);
    }

    await conn.query(`DELETE FROM pos_order WHERE id = $1`, [id]);
  }

  /** List orders with pagination. */
  async list(ctx: CatalogContext, query: ListOrdersQueryDto): Promise<{ orders: Row[]; meta: any }> {
    const { conn, scope } = await this.open(ctx);
    const page = query.page ?? 1;
    const limit = query.limit ?? 40;
    const offset = (page - 1) * limit;

    const params: any[] = [];
    const filters: string[] = [];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }

    if (query.session_id) {
      filters.push(`o.session_id = $${params.length + 1}`);
      params.push(query.session_id);
    }
    if (query.state) {
      filters.push(`o.state = $${params.length + 1}`);
      params.push(query.state);
    }
    if (query.from) {
      filters.push(`o.date_order >= $${params.length + 1}`);
      params.push(query.from);
    }
    if (query.to) {
      filters.push(`o.date_order <= $${params.length + 1}`);
      params.push(query.to);
    }
    if (query.q) {
      filters.push(`(o.name ILIKE $${params.length + 1} OR o.customer_name ILIKE $${params.length + 1})`);
      params.push(`%${query.q}%`);
    }

    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

    const [countRow] = await conn.query(`SELECT COUNT(*) AS total FROM pos_order o ${where}`, params);
    const total = Number(countRow?.total ?? 0);

    params.push(limit, offset);
    const orders = await conn.query(
      `SELECT o.*, c.name AS config_name
         FROM pos_order o
         LEFT JOIN pos_config c ON c.id = o.config_id
        ${where}
        ORDER BY o.date_order DESC
        LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return {
      orders: await attachMor(conn, orders),
      meta: { total, page, limit, pages: Math.ceil(total / limit) },
    };
  }

  /**
   * Sales of a session (or of the registers the user sees) whose final receipt is not printed yet
   * because of MoR: `waiting` has no IRN yet (the invoice is being made, waits to be sent, MoR did
   * not answer or refused it); `ready` was registered after the sale and its receipt still has to
   * be printed. The terminal refreshes this and prints the receipt once the IRN arrives.
   */
  async morPending(ctx: CatalogContext, sessionId?: string): Promise<{ waiting: Row[]; ready: Row[]; count: number }> {
    const { conn, scope } = await this.open(ctx);
    const params: unknown[] = [MOR_WAITING_STATES as unknown as string[]];
    const filters = [
      `o.state IN ('paid', 'done', 'invoiced')`,
      `o.date_order >= now() - interval '30 days'`,
      `(i.id IS NULL OR (i.irn IS NULL AND i.eims_status = ANY($1::text[])) OR (i.irn IS NOT NULL AND o.receipt_printed_at IS NULL))`,
    ];
    const f = companyFilter(scope, 'o', params.length + 1);
    if (f) { params.push(f.param); filters.push(f.sql); }
    if (sessionId) { params.push(sessionId); filters.push(`o.session_id = $${params.length}::uuid`); }
    const rows: Row[] = await conn.query(
      `SELECT o.*, c.name AS config_name
         FROM pos_order o
         LEFT JOIN pos_config c ON c.id = o.config_id
         LEFT JOIN invoices i ON i.id = o.invoice_id
        WHERE ${filters.join(' AND ')}
        ORDER BY o.date_order
        LIMIT 200`,
      params,
    );
    const orders = (await attachMor(conn, rows)).filter((o) => o.mor_required);
    const waiting = orders.filter((o) => !o.irn);
    const ready = orders.filter((o) => o.irn && !o.receipt_printed_at);
    return { waiting, ready, count: waiting.length + ready.length };
  }

  /**
   * Records that the final receipt was printed (the first print, then each reprint, which the
   * receipt marks as a copy). Refused while MoR has not registered the sale: no receipt without an
   * IRN (accreditation 5.1.1.3).
   */
  async receiptPrinted(ctx: CatalogContext, id: string): Promise<{ receipt_print_count: number; copy: boolean }> {
    const { conn } = await this.open(ctx);
    const order = await this.get(ctx, id);
    if (order.state === 'draft') throw new BadRequestException('This sale is not paid yet');
    if (!order.receipt_ready) {
      throw new BadRequestException(`MoR has not registered this sale yet (${order.mor_label ?? 'waiting'}); the receipt is printed once the IRN arrives`);
    }
    const [row] = await conn.query(
      `UPDATE pos_order SET receipt_print_count = receipt_print_count + 1, receipt_printed_at = COALESCE(receipt_printed_at, now())
        WHERE id = $1 RETURNING receipt_print_count`,
      [id],
    );
    const count = Number(row?.receipt_print_count ?? 1);
    return { receipt_print_count: count, copy: count > 1 };
  }

  async get(ctx: CatalogContext, id: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);
    const [o] = await conn.query(
      `SELECT o.*, c.name AS config_name, s.opened_at AS session_opened_at
         FROM pos_order o
         LEFT JOIN pos_config c ON c.id = o.config_id
         LEFT JOIN pos_session s ON s.id = o.session_id
        WHERE o.id = $1`,
      [id],
    );
    if (!o || !isVisible(scope, o.company_id, o.branch_id)) {
      throw new NotFoundException('That order was not found');
    }

    o.lines = await conn.query(`SELECT * FROM pos_order_line WHERE order_id = $1 ORDER BY created_at`, [id]);
    o.payments = await conn.query(`SELECT * FROM pos_payment WHERE order_id = $1 ORDER BY created_at`, [id]);
    await attachMor(conn, [o]);

    return o;
  }
}
