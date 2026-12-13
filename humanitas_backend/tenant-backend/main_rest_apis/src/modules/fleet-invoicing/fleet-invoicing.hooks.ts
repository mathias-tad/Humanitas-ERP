import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { FleetInvoicingBridgeService } from './fleet-invoicing.service';

/**
 * How the Fleet <-> Invoicing bridge answers invoicing events (rule 30).
 * When an invoice linked to a fleet rental changes, the bridge updates the booking's payment status.
 */
export function registerFleetInvoicingHooks(hooks: ModuleHooksService, bridge: FleetInvoicingBridgeService): void {
  hooks.on('invoice.changed', 'fleet_invoicing', async ({ ctx, conn, invoiceId, change, sourceModel, sourceId }) => {
    await bridge.onInvoiceChanged(ctx, conn, invoiceId, change, sourceModel, sourceId);
  });
}
