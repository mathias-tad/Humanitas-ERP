import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { PurchaseStockService } from './purchase-stock.service';
import type { MtoPurchaseService } from './mto-purchase.service';
import type { ConsignmentBillingService } from './consignment-billing.service';

/** How the Purchasing <-> Inventory bridge answers the two modules' events (rule 30). */
export function registerPurchaseStockHooks(
  hooks: ModuleHooksService, bridge: PurchaseStockService,
  mto: MtoPurchaseService, billing: ConsignmentBillingService,
): void {
  hooks.on('purchase.confirmed', 'purchase_stock', ({ ctx, conn, order }) => bridge.onConfirmed(ctx, conn, order).then(() => undefined));
  hooks.onVeto('purchase.cancel', 'purchase_stock', ({ conn, orderId }) => bridge.cancelRefusal(conn, orderId));
  hooks.on('purchase.cancelled', 'purchase_stock', ({ ctx, conn, orderId }) => bridge.onCancelled(ctx, conn, orderId));
  hooks.on('inventory.transfer.done', 'purchase_stock', ({ ctx, conn, transferId }) => bridge.onTransferDone(ctx, conn, transferId));
  hooks.on('purchase.return.send', 'purchase_stock', (p) => bridge.onReturnSend(p));

  hooks.on('sale.mto_line', 'purchase_mto', (p) => mto.onMtoLine(p));
  hooks.on('sale.cancelled', 'purchase_mto', (p) => mto.onSaleCancelled(p));

  hooks.on('inventory.consignment.consumed', 'consignment_billing', (p) => billing.onConsumed(p));
  hooks.on('inventory.consignment.reversed', 'consignment_billing', (p) => billing.onReversed(p));
}
