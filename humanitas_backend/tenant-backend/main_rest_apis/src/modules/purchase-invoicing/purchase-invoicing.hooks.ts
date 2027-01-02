import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { PurchaseInvoicingService } from './purchase-invoicing.service';

/** How the Purchasing <-> Invoicing bridge answers the two modules' events (rule 30). */
export function registerPurchaseInvoicingHooks(hooks: ModuleHooksService, bridge: PurchaseInvoicingService): void {
  hooks.on('vendor_bill.changed', 'purchase_invoicing', ({ conn, sourceModel, sourceId }) => bridge.onBillChanged(conn, sourceModel, sourceId));
  hooks.onVeto('vendor_bill.post', 'purchase_invoicing', (payload) => bridge.matchRefusal(payload));
  hooks.onVeto('purchase.cancel', 'purchase_invoicing', ({ conn, orderId }) => bridge.cancelRefusal(conn, orderId));
  hooks.on('purchase.cancelled', 'purchase_invoicing', ({ ctx, conn, orderId }) => bridge.onCancelled(ctx, conn, orderId));
  hooks.on('purchase.return.completed', 'purchase_invoicing', (p) => bridge.onReturnCompleted(p));
}
