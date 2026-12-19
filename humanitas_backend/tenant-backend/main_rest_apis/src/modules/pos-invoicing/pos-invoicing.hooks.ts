import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { PosInvoicingBridgeService } from './pos-invoicing.service';

export function registerPosInvoicingHooks(hooks: ModuleHooksService, bridge: PosInvoicingBridgeService): void {
  hooks.on('pos.paid', 'pos-invoicing', (payload) => bridge.onPaid(payload));
  hooks.on('pos.refunded', 'pos-invoicing', (payload) => bridge.onRefunded(payload));
}
