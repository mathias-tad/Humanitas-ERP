import type { ModuleHooksService } from '../../common/modules/module-hooks.service';
import type { FleetHrBridgeService } from './fleet-hr.service';

/**
 * How the Fleet <-> HR bridge reacts to core platform events (rule 30).
 *
 * Note: `employee.deactivated` is not yet in HookEvents — we listen for the `user.deactivated`
 * event which is emitted by the users module (a core/common module). If a fleet-specific hook
 * event is defined later, this file is updated to use it.
 */
export function registerFleetHrHooks(hooks: ModuleHooksService, bridge: FleetHrBridgeService): void {
  // Listen for user/employee deactivation events when available.
  // The hook event 'user.deactivated' is emitted by the Users module when a user's status changes.
  // If not yet defined in HookEvents, we register it defensively — once the event exists, it fires.
  try {
    (hooks as any).on('user.deactivated', 'fleet_hr', async (payload: { tenantId: string; userId: string }) => {
      await bridge.onEmployeeDeactivated(payload.tenantId, payload.userId);
    });
  } catch {
    // Hook event not yet registered; the bridge will handle deactivation through other means
    // (e.g., periodic checks or when the driver picker is opened).
  }
}
