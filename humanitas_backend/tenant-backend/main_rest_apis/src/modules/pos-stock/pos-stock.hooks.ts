import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { PosStockBridgeService } from './pos-stock.service';

export function registerPosStockHooks(hooks: ModuleHooksService, bridge: PosStockBridgeService): void {
  hooks.on('pos.paid', 'pos-stock', (payload) => bridge.onPaid(payload));
  hooks.on('pos.refunded', 'pos-stock', (payload) => bridge.onRefunded(payload));
}
