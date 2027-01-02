import { Global, Injectable, Logger, Module } from '@nestjs/common';
import type { CatalogContext } from '../records/record-context';

/** The tenant connection a hook gets: queries, and a transaction for several writes. */
export interface HookConnection {
  query(sql: string, params?: unknown[]): Promise<any>;
  transaction<T>(fn: (m: { query(sql: string, params?: unknown[]): Promise<any> }) => Promise<T>): Promise<T>;
}

/**
 * Extension points between modules (AGENTS.md rule 30). A base module announces what it is about
 * to do; the modules built on it answer, without the base module importing them:
 *
 *   products:  const refusal = await hooks.veto('product.archive', { tenantId, conn, productIds });
 *   inventory: hooks.onVeto('product.archive', 'inventory', async ({ conn, productIds }) => ...);
 *
 * A veto handler returns a message to refuse (shown to the person) or null to let it go ahead.
 * `notify` handlers react after the fact (and never break the action that triggered them).
 */
export interface HookEvents {
  /** Products about to be archived. */
  'product.archive': { tenantId: string; conn: { query(sql: string, params?: unknown[]): Promise<any> }; productIds: string[] };
  /**
   * A product's cost price changed (Products). Inventory revalues the stock of a product it values
   * at standard cost and records the revaluation.
   */
  'product.cost_changed': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection; productId: string; productName: string; oldCost: number; newCost: number;
  };
  /** A quotation was confirmed as a sales order (Sales). The Sales-Inventory bridge creates its delivery. */
  'sale.confirmed': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    order: { id: string; name: string; customer_id: string; customer_name: string; commitment_date: string | null; company_id: string | null; branch_id: string | null };
    lines: { id: string; product_id: string; name: string; quantity: number; qty_delivered: number; product_type: string | null }[];
  };
  /** A sales order is about to be cancelled (veto: e.g. its goods already left). */
  'sale.cancel': { tenantId: string; conn: HookConnection; orderId: string; orderName: string };
  /** A sales order was cancelled. */
  'sale.cancelled': { tenantId: string; ctx: CatalogContext; conn: HookConnection; orderId: string; orderName: string };
  /** A request for quotation was confirmed as a purchase order (Purchasing). The Purchasing-Inventory bridge creates its receipt. */
  'purchase.confirmed': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    order: { id: string; name: string; vendor_id: string; vendor_name: string; date_planned: string | null; warehouse_id: string | null;
      company_id: string | null; branch_id: string | null };
    lines: { id: string; product_id: string; name: string; quantity: number; qty_received: number; unit_price: number; discount_percent: number;
      product_type: string | null }[];
  };
  /**
   * A purchase return is sent back to the vendor (Purchasing). The Purchasing-Inventory bridge makes
   * its return transfer (goods out of stock) and stores it on the return (transfer_id).
   */
  'purchase.return.send': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    ret: { id: string; name: string; vendor_id: string; vendor_name: string; order_id: string | null; company_id: string | null; branch_id: string | null };
    lines: { product_id: string; name: string; quantity: number }[];
  };
  /**
   * A purchase return is completed (Purchasing). The Purchasing-Invoicing bridge drafts the vendor
   * credit note from the order's posted bill and stores it on the return (credit_note_id).
   */
  'purchase.return.completed': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    ret: { id: string; name: string; vendor_id: string; order_id: string | null; reason: string | null };
    lines: { product_id: string | null; quantity: number }[];
  };
  /** A purchase order is about to be cancelled (veto: e.g. its goods already arrived). */
  'purchase.cancel': { tenantId: string; conn: HookConnection; orderId: string; orderName: string };
  /** A purchase order was cancelled. */
  'purchase.cancelled': { tenantId: string; ctx: CatalogContext; conn: HookConnection; orderId: string; orderName: string };
  /**
   * An invoice or credit note was created, changed, posted, reset, cancelled, deleted, paid or
   * credited (Invoicing). sourceModel/sourceId name the document it was made from (Sales: an
   * order), so the module that made it can follow it (invoiced and paid amounts).
   */
  'invoice.changed': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection; invoiceId: string; documentType: string;
    change: 'created' | 'updated' | 'posted' | 'reset' | 'cancelled' | 'deleted' | 'paid' | 'payment_cancelled' | 'credited';
    sourceModel: string | null; sourceId: string | null;
  };
  /**
   * A vendor bill was created, changed, posted, reset, cancelled, deleted or paid (Invoicing).
   * sourceModel/sourceId name the document it was made from (Purchasing: an order), so the module
   * that made it can follow it (billed quantities).
   */
  'vendor_bill.changed': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection; billId: string;
    change: 'created' | 'updated' | 'posted' | 'reset' | 'cancelled' | 'deleted' | 'paid' | 'payment_cancelled';
    sourceModel: string | null; sourceId: string | null;
  };
  /**
   * A vendor bill is about to be posted (veto; Invoicing). The module that made it checks it against
   * its document (Purchasing: the 3-way match with the order and its receipts), adds what differs to
   * `differences`, and refuses unless the person accepted the differences.
   */
  'vendor_bill.post': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection; billId: string; sourceModel: string | null; sourceId: string | null;
    lines: { id: string; name: string; product_id: string | null; source_line_id: string | null; quantity: number; unit_price: number; discount_percent: number }[];
    acceptDifferences: boolean; differences: string[];
  };
  /**
   * A transfer is about to be marked done (veto; Inventory). The Sales <-> Inventory bridge refuses
   * to ship an order's goods when the customer has overdue invoices and the company blocks it.
   */
  'inventory.transfer.validate': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection; transferId: string; transferType: string; step: string | null; name: string;
  };
  /** A transfer was marked done and its stock moved (Inventory). */
  'inventory.transfer.done': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection; transferId: string; transferType: string; step: string | null; name: string;
  };
  /** An RMA was approved (Sales). The Sales-Inventory bridge creates the return_in transfer. */
  'sale.return_approved': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    rma: { id: string; name: string; customer_id: string; customer_name: string; sale_order_id: string | null; company_id: string | null; branch_id: string | null };
    lines: { id: string; product_id: string; quantity: number }[];
  };
  /** An RMA was inspected (Sales). The Sales-Inventory bridge scraps damaged goods (must succeed). */
  'sale.return_inspected': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    rma: { id: string; name: string; customer_id: string; customer_name: string; sale_order_id: string | null; return_transfer_id: string | null; company_id: string | null; branch_id: string | null };
    lines: { id: string; product_id: string; restock_qty: number; scrap_qty: number; replace_qty: number }[];
    reason: string;
  };
  /** An RMA was resolved with replacement (Sales). The Sales-Inventory bridge creates a replacement delivery. */
  'sale.return_resolved': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    rma: { id: string; name: string; customer_id: string; customer_name: string; sale_order_id: string | null; company_id: string | null; branch_id: string | null };
    lines: { id: string; product_id: string; replace_qty: number }[];
  };
  /** An RMA is about to be cancelled (Sales). The Sales-Inventory bridge cancels open return transfers or refuses if done. */
  'sale.return_cancelled': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    rma: { id: string; name: string; return_transfer_id: string | null };
  };
  /** A POS order was paid (POS). The POS-Invoicing bridge creates the invoice and registers the payments; the POS-Inventory bridge creates the delivery. */
  'pos.paid': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    order: {
      id: string; name: string; config_id: string; session_id: string; customer_id: string | null; customer_name: string | null;
      transaction_type: string; amount_total: number; company_id: string | null; branch_id: string | null;
    };
    lines: {
      id: string; product_id: string; product_name: string; quantity: number; unit_price: number; discount_percent: number;
      tax_code: string | null; excise_rate: number; item_code: string | null; invoice_description: string | null;
      uom_mor_code: string | null; harmonization_code: string | null;
    }[];
    payments: { payment_method_id: string; payment_method_name: string; amount: number; type: string }[];
    config: { warehouse_id: string | null };
  };
  /**
   * A sales order line needs a make-to-order procurement (Sales-Inventory bridge). Manufacturing
   * listens and creates a manufacturing order; if nobody handles it, the bridge creates a draft
   * receipt from the route's vendor instead.
   */
  'sale.mto_line': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    order: { id: string; name: string; customer_id: string; customer_name: string; company_id: string | null; branch_id: string | null };
    line: { id: string; product_id: string; product_name: string; quantity: number };
    route: { vendor_contact_id: string | null; vendor_name: string | null; mto_receipt_id?: string | null };
  };
  /**
   * Consignment stock was consumed (Inventory). The consignment billing bridge creates or extends a
   * vendor bill for the owner.
   */
  'inventory.consignment.consumed': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    consumption: {
      id: string; product_id: string; product_name: string; lot_id: string | null;
      owner_id: string; owner_name: string | null; quantity: number; unit_cost: number;
      warehouse_id: string; reason: string | null; source_document: string | null;
      company_id: string | null; branch_id: string | null;
    };
  };
  /**
   * A consignment consumption was reversed (Inventory). The billing bridge removes the line from a
   * draft bill, or notes that a credit note is needed when the bill is posted.
   */
  'inventory.consignment.reversed': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    consumption_id: string; bill_line_id: string | null;
    company_id: string | null; branch_id: string | null;
  };
  /** A manufacturing order was confirmed (Manufacturing). */
  'manufacturing.order.confirmed': { orderId: string; tenantId: string };
  /** Partial production recorded on a manufacturing order (Manufacturing). */
  'manufacturing.order.produced': { orderId: string; tenantId: string; quantity: number; exciseRate: number; exciseAmount: number; produceLineId: string };
  /** A manufacturing order was completed (Manufacturing). */
  'manufacturing.order.done': { orderId: string; tenantId: string; backorderId?: string };
  /** A manufacturing order was cancelled (Manufacturing). */
  'manufacturing.order.cancelled': { orderId: string; tenantId: string };
  /** Excise tax computed at a production step (Manufacturing); the mrp_account bridge books it. */
  'manufacturing.excise.posted': {
    tenantId: string; moId: string; moName: string; produceLineId: string;
    exciseAmount: number; companyId: string | null; branchId: string | null; userId: string | null;
  };
  /** A machine went down (Manufacturing). VoIP listens and auto-dials the maintenance contact. */
  'manufacturing.machine_down': {
    tenantId: string; equipmentId: string; equipmentName: string; workCenterName: string | null;
    eventId: string; description: string; contactId: string | null; contactPhone: string | null;
    companyId: string | null; branchId: string | null; reportedBy: string | null;
  };
  /** Excise tax computed on a delivery of excisable goods leaving the factory (Manufacturing). */
  'manufacturing.excise.removal': {
    tenantId: string; transferId: string; transferName: string;
    exciseAmount: number; companyId: string | null; branchId: string | null; userId: string | null;
  };
  /** A scrap order was confirmed (Manufacturing). */
  'manufacturing.scrap.confirmed': { scrapId: string; tenantId: string };
  /** An unbuild order was confirmed (Manufacturing). */
  'manufacturing.unbuild.confirmed': { unbuildId: string; tenantId: string };
  /** A POS order was refunded (POS). The POS-Invoicing bridge creates the credit note; the POS-Inventory bridge creates the return. */
  'pos.refunded': {
    tenantId: string; ctx: CatalogContext; conn: HookConnection;
    refundOrder: {
      id: string; name: string; config_id: string; session_id: string; customer_id: string | null; customer_name: string | null;
      transaction_type: string; amount_total: number; company_id: string | null; branch_id: string | null;
    };
    originalOrder: { id: string; name: string; invoice_id: string | null };
    lines: { id: string; product_id: string; product_name: string; quantity: number; unit_price: number }[];
    payments: { type: string; amount: number }[];
    config: { warehouse_id: string | null };
  };
  /** A VoIP or Phone Companion call ended (VoIP). Extension point for AI transcription and CRM/Sales bridges. */
  'voip.call.ended': {
    tenantId: string;
    conn: HookConnection;
    actorId: string | null;
    callId: string;
    contactId: string | null;
    sourceModel: string | null;
    sourceId: string | null;
    direction: string;
    status: string;
    outcome: string | null;
    durationSeconds: number;
    recordingId: string | null;
    notes: string | null;
  };
}

type VetoHandler<E extends keyof HookEvents> = (payload: HookEvents[E]) => Promise<string | null>;
type NotifyHandler<E extends keyof HookEvents> = (payload: HookEvents[E]) => Promise<void>;

@Injectable()
export class ModuleHooksService {
  private readonly logger = new Logger(ModuleHooksService.name);
  private readonly vetoes = new Map<string, { module: string; fn: VetoHandler<any> }[]>();
  private readonly listeners = new Map<string, { module: string; fn: NotifyHandler<any> }[]>();

  onVeto<E extends keyof HookEvents>(event: E, module: string, fn: VetoHandler<E>): void {
    const list = this.vetoes.get(event) ?? [];
    if (!list.some((h) => h.module === module)) list.push({ module, fn });
    this.vetoes.set(event, list);
  }

  on<E extends keyof HookEvents>(event: E, module: string, fn: NotifyHandler<E>): void {
    const list = this.listeners.get(event) ?? [];
    if (!list.some((h) => h.module === module)) list.push({ module, fn });
    this.listeners.set(event, list);
  }

  /** The first refusal any module gives, or null when every module agrees. */
  async veto<E extends keyof HookEvents>(event: E, payload: HookEvents[E]): Promise<string | null> {
    for (const h of this.vetoes.get(event) ?? []) {
      const refusal = await h.fn(payload);
      if (refusal) return refusal;
    }
    return null;
  }

  async notify<E extends keyof HookEvents>(event: E, payload: HookEvents[E]): Promise<void> {
    for (const h of this.listeners.get(event) ?? []) {
      try {
        await h.fn(payload);
      } catch (e) {
        this.logger.warn(`${h.module} failed on ${event}: ${(e as Error).message}`);
      }
    }
  }

  /** Which modules plug into an event (for tests and the module map). */
  handlers(event: keyof HookEvents): string[] {
    return [...(this.vetoes.get(event) ?? []), ...(this.listeners.get(event) ?? [])].map((h) => h.module);
  }
}

@Global()
@Module({ providers: [ModuleHooksService], exports: [ModuleHooksService] })
export class ModuleHooksModule {}
