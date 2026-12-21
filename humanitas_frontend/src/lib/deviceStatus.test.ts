import { describe, expect, it } from 'vitest';
import { DEVICE_OFFLINE_AFTER_MS, liveDeviceStatus } from './deviceStatus';

describe('liveDeviceStatus', () => {
  const now = Date.parse('2026-12-21T07:30:00Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it('turns a quiet pushing terminal Offline and keeps a live one Online', () => {
    expect(liveDeviceStatus({ status: 'Online', protocol: 'adms', is_authorized: true, last_heartbeat_at: ago(10_000) }, now)).toBe('Online');
    expect(liveDeviceStatus({ status: 'Online', protocol: 'adms', is_authorized: true, last_heartbeat_at: ago(DEVICE_OFFLINE_AFTER_MS + 1) }, now)).toBe('Offline');
    expect(liveDeviceStatus({ status: 'online', protocol: 'adms', is_authorized: true }, now)).toBe('Offline');
  });

  it('leaves other statuses and terminals we connect to as they are', () => {
    expect(liveDeviceStatus({ status: 'pending_authorization', is_authorized: false }, now)).toBe('pending_authorization');
    expect(liveDeviceStatus({ status: 'Online', protocol: 'tcp', is_authorized: true, last_heartbeat_at: ago(9e6) }, now)).toBe('Online');
  });
});
