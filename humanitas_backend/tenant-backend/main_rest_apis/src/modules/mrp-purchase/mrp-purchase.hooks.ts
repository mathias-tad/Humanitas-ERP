import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { MrpPurchaseBridgeService } from './mrp-purchase.service';

export function registerMrpPurchaseHooks(hooks: ModuleHooksService, bridge: MrpPurchaseBridgeService): void {
  hooks.on('manufacturing.order.confirmed', 'mrp-purchase', (payload) => bridge.onOrderConfirmed(payload));
}
