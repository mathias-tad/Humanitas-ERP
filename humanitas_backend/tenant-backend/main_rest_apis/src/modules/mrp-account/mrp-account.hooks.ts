import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { MrpAccountBridgeService } from './mrp-account.service';

export function registerMrpAccountHooks(hooks: ModuleHooksService, bridge: MrpAccountBridgeService): void {
  hooks.on('manufacturing.order.produced', 'mrp-account', (payload) => bridge.onOrderProduced(payload));
  hooks.on('manufacturing.order.done', 'mrp-account', (payload) => bridge.onOrderDone(payload));
  hooks.on('manufacturing.order.cancelled', 'mrp-account', (payload) => bridge.onOrderCancelled(payload));
  hooks.on('manufacturing.excise.posted', 'mrp-account', (payload) => bridge.onExcise(payload));
}
