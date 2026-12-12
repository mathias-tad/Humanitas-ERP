import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { SaleStockService } from './sale-stock.service';

/** How the Sales <-> Inventory bridge answers the two modules' events (rule 30). */
export function registerSaleStockHooks(hooks: ModuleHooksService, saleStock: SaleStockService): void {
  hooks.on('sale.confirmed', 'sale_stock', ({ ctx, conn, order }) => saleStock.onConfirmed(ctx, conn, order).then(() => undefined));
  hooks.onVeto('sale.cancel', 'sale_stock', ({ conn, orderId }) => saleStock.cancelRefusal(conn, orderId));
  hooks.on('sale.cancelled', 'sale_stock', ({ ctx, conn, orderId }) => saleStock.onCancelled(ctx, conn, orderId));
  hooks.on('inventory.transfer.done', 'sale_stock', ({ ctx, conn, transferId }) => saleStock.onTransferDone(ctx, conn, transferId));
  hooks.onVeto('inventory.transfer.validate', 'sale_stock', ({ ctx, conn, transferId, transferType, step }) =>
    saleStock.dispatchRefusal(ctx, conn, transferId, transferType, step));
  hooks.on('sale.return_approved', 'sale_stock', ({ ctx, conn, rma, lines }) =>
    saleStock.onReturnApproved(ctx, conn, rma, lines).then(() => undefined));
  hooks.onVeto('sale.return_inspected', 'sale_stock', ({ ctx, conn, rma, lines, reason }) =>
    saleStock.onReturnInspected(ctx, conn, rma, lines, reason));
  hooks.on('sale.return_resolved', 'sale_stock', ({ ctx, conn, rma, lines }) =>
    saleStock.onReturnResolved(ctx, conn, rma, lines).then(() => undefined));
  hooks.onVeto('sale.return_cancelled', 'sale_stock', ({ ctx, conn, rma }) =>
    saleStock.onReturnCancelled(ctx, conn, rma));
}
