import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { CatalogContext } from '../../common/records/record-context';
import { isVisible, resolveCompanyScope } from '../../common/records/record-scope';

type Row = Record<string, any>;

/** Telebirr H5 / In-App Payment API gateway integration for POS. */
@Injectable()
export class PosGatewayService {
  constructor(private readonly databaseService: DatabaseService) {}

  private async open(ctx: CatalogContext) {
    const conn = await this.databaseService.getTenantConnectionById(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    return { conn, scope };
  }

  /**
   * Initiate a Telebirr QR payment for a POS order.
   * Creates a pos_payment_transaction record and, when gateway credentials are configured,
   * calls the Telebirr H5 API to get a checkout URL / QR data.
   */
  async initiateTelebirrPayment(
    ctx: CatalogContext,
    orderId: string | undefined,
    paymentMethodId: string,
    amount: number,
  ): Promise<Row> {
    const { conn, scope } = await this.open(ctx);

    let orderCompanyId: string | null = null;
    let orderBranchId: string | null = null;
    let orderName = 'PRE';

    if (orderId) {
      const [order] = await conn.query(
        `SELECT id, name, state, company_id, branch_id FROM pos_order WHERE id = $1`,
        [orderId],
      );
      if (!order || !isVisible(scope, order.company_id, order.branch_id)) {
        throw new NotFoundException('Order not found');
      }
      if (order.state !== 'draft') {
        throw new BadRequestException('Order is already paid');
      }
      orderCompanyId = order.company_id;
      orderBranchId = order.branch_id;
      orderName = order.name;
    } else {
      orderCompanyId = scope.companyIds?.[0] ?? null;
      orderBranchId = scope.branchIds?.[0] ?? null;
    }

    const [method] = await conn.query(
      `SELECT id, name, type, gateway_config FROM pos_payment_method WHERE id = $1`,
      [paymentMethodId],
    );
    if (!method) throw new NotFoundException('Payment method not found');
    if (method.type !== 'telebirr') {
      throw new BadRequestException('This payment method is not a Telebirr method');
    }

    const outTradeNo = `POS-${orderName}-${Date.now()}`;
    const gatewayConfig = method.gateway_config;

    // There is no Telebirr merchant API connection yet: the customer pays the merchant short code in
    // the Telebirr app and the cashier records the Telebirr transaction ID from the confirmation.
    const qrData: string | null = null;
    const checkoutUrl: string | null = null;
    const status = 'pending';

    const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();

    const [txn] = await conn.query(
      `INSERT INTO pos_payment_transaction
         (order_id, payment_method_id, out_trade_no, amount, currency, status,
          qr_data, checkout_url, expires_at, company_id, branch_id)
       VALUES ($1, $2, $3, $4, 'ETB', $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [orderId ?? null, paymentMethodId, outTradeNo, amount, status,
       qrData, checkoutUrl, expiresAt, orderCompanyId, orderBranchId],
    );

    return txn;
  }

  /** Check the status of a gateway payment transaction. */
  async checkTransactionStatus(ctx: CatalogContext, transactionId: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);

    const [txn] = await conn.query(
      `SELECT t.*, m.gateway_config
         FROM pos_payment_transaction t
         LEFT JOIN pos_payment_method m ON m.id = t.payment_method_id
        WHERE t.id = $1`,
      [transactionId],
    );
    if (!txn || !isVisible(scope, txn.company_id, txn.branch_id)) {
      throw new NotFoundException('Transaction not found');
    }

    if (txn.status === 'pending' && txn.expires_at && new Date(txn.expires_at) < new Date()) {
      await conn.query(
        `UPDATE pos_payment_transaction SET status = 'expired', updated_at = now() WHERE id = $1`,
        [transactionId],
      );
      txn.status = 'expired';
    }

    delete txn.gateway_config;
    return txn;
  }

  /** Cancel a pending gateway payment. */
  async cancelTransaction(ctx: CatalogContext, transactionId: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);

    const [txn] = await conn.query(
      `SELECT * FROM pos_payment_transaction WHERE id = $1`,
      [transactionId],
    );
    if (!txn || !isVisible(scope, txn.company_id, txn.branch_id)) {
      throw new NotFoundException('Transaction not found');
    }
    if (txn.status !== 'initiated' && txn.status !== 'pending') {
      throw new BadRequestException('Only initiated or pending transactions can be cancelled');
    }

    await conn.query(
      `UPDATE pos_payment_transaction SET status = 'cancelled', updated_at = now() WHERE id = $1`,
      [transactionId],
    );

    return { ...txn, status: 'cancelled' };
  }

  /** Confirm a payment manually (for manual Telebirr mode without gateway API). */
  async confirmManually(ctx: CatalogContext, transactionId: string, gatewayRef?: string): Promise<Row> {
    const { conn, scope } = await this.open(ctx);

    const [txn] = await conn.query(
      `SELECT * FROM pos_payment_transaction WHERE id = $1`,
      [transactionId],
    );
    if (!txn || !isVisible(scope, txn.company_id, txn.branch_id)) {
      throw new NotFoundException('Transaction not found');
    }
    if (txn.status !== 'initiated' && txn.status !== 'pending') {
      throw new BadRequestException('Only initiated or pending transactions can be confirmed');
    }
    const ref = String(gatewayRef ?? '').trim();
    if (ref.length < 4) {
      throw new BadRequestException('Type the Telebirr transaction ID or the card approval code from the confirmation');
    }
    gatewayRef = ref.slice(0, 128);

    await conn.query(
      `UPDATE pos_payment_transaction
          SET status = 'confirmed', confirmed_at = now(), gateway_ref = COALESCE($2, gateway_ref), updated_at = now()
        WHERE id = $1`,
      [transactionId, gatewayRef ?? null],
    );

    return { ...txn, status: 'confirmed', confirmed_at: new Date().toISOString() };
  }

  /**
   * Send a payment request to a card terminal (Ingenico, PAX, Verifone).
   * The terminal is addressed by IP:port from the payment method's gateway_config.
   */
  async initiateCardTerminalPayment(
    ctx: CatalogContext,
    orderId: string | undefined,
    paymentMethodId: string,
    amount: number,
  ): Promise<Row> {
    const { conn, scope } = await this.open(ctx);

    let orderCompanyId: string | null = null;
    let orderBranchId: string | null = null;
    let orderName = 'PRE';

    if (orderId) {
      const [order] = await conn.query(
        `SELECT id, name, state, company_id, branch_id FROM pos_order WHERE id = $1`,
        [orderId],
      );
      if (!order || !isVisible(scope, order.company_id, order.branch_id)) {
        throw new NotFoundException('Order not found');
      }
      if (order.state !== 'draft') {
        throw new BadRequestException('Order is already paid');
      }
      orderCompanyId = order.company_id;
      orderBranchId = order.branch_id;
      orderName = order.name;
    } else {
      orderCompanyId = scope.companyIds?.[0] ?? null;
      orderBranchId = scope.branchIds?.[0] ?? null;
    }

    const [method] = await conn.query(
      `SELECT id, name, type, gateway_config FROM pos_payment_method WHERE id = $1`,
      [paymentMethodId],
    );
    if (!method) throw new NotFoundException('Payment method not found');
    if (method.type !== 'card') {
      throw new BadRequestException('This payment method is not a card method');
    }

    const outTradeNo = `POS-${orderName}-${Date.now()}`;
    const gatewayConfig = method.gateway_config;
    // The amount is charged on the card terminal itself; the cashier records its approval code.
    // (The server never opens connections to addresses typed into settings.)
    void gatewayConfig;
    const status = 'pending';

    const expiresAt = new Date(Date.now() + 3 * 60_000).toISOString();

    const [txn] = await conn.query(
      `INSERT INTO pos_payment_transaction
         (order_id, payment_method_id, out_trade_no, amount, currency, status,
          expires_at, company_id, branch_id)
       VALUES ($1, $2, $3, $4, 'ETB', $5, $6, $7, $8)
       RETURNING *`,
      [orderId ?? null, paymentMethodId, outTradeNo, amount, status,
       expiresAt, orderCompanyId, orderBranchId],
    );

    return txn;
  }
}
