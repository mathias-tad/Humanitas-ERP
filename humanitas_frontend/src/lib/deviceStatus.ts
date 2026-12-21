/** A terminal that pushes to us (ADMS) and has not checked in for this long is offline (same rule as the server). */
export const DEVICE_OFFLINE_AFTER_MS = 5 * 60 * 1000;

/**
 * The status to show for a biometric terminal. The server already applies this rule when the list
 * loads; the page applies it again every half minute, so a terminal that goes quiet turns Offline
 * without reloading.
 */
export function liveDeviceStatus(
  d: { status?: string | null; protocol?: string | null; is_authorized?: boolean | null; last_heartbeat_at?: string | null },
  now = Date.now(),
): string {
  const status = String(d.status ?? '');
  if (!d.is_authorized || status.toLowerCase() !== 'online') return status;
  if (String(d.protocol ?? 'adms').toLowerCase() !== 'adms') return status;
  const seen = d.last_heartbeat_at ? Date.parse(d.last_heartbeat_at) : 0;
  return seen && now - seen <= DEVICE_OFFLINE_AFTER_MS ? status : 'Offline';
}
