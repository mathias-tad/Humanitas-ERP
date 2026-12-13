import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** The tenant a GPS device (IMEI or phone id) belongs to. */
export interface RegisteredDevice {
  tenantId: string;
  deviceId: string;
  databaseName: string;
}

/** A device that sent data but no company has claimed (the IMEI is never shown whole). */
export interface UnclaimedDevice {
  imei_masked: string;
  protocol: string;
  first_seen: string;
  last_seen: string;
  online: boolean;
  messages: number;
}

/** First 4 and last 4 characters; the rest hidden. */
export function maskDeviceId(imei: string): string {
  const s = String(imei ?? '');
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}${'•'.repeat(Math.min(7, s.length - 8))}${s.slice(-4)}`;
}

/**
 * The master (platform) registry of GPS devices (rule 16: tenants never see each other's data):
 *
 *  - `gps_device_registry`: IMEI -> tenant and the tenant's device row. Filled when a company
 *    claims a device by typing or scanning its full IMEI; the primary key makes the first claim win.
 *  - `pending_gps_devices`: devices that sent data but nobody claimed, shown masked in every fleet
 *    company's Unclaimed list until one claims it (then it disappears for everyone).
 *
 * Ingestion (Traccar forward, HTTP, OsmAnd) resolves the tenant here; an unknown device is only
 * recorded as pending, its positions are not stored anywhere.
 */
@Injectable()
export class FleetRegistryService {
  private readonly logger = new Logger(FleetRegistryService.name);
  private ready: Promise<void> | null = null;

  constructor(@InjectDataSource() private readonly master: DataSource) {}

  ensure(): Promise<void> {
    if (!this.ready) {
      this.ready = (async () => {
        await this.master.query(`
          CREATE TABLE IF NOT EXISTS gps_device_registry (
            imei        VARCHAR(64) PRIMARY KEY,
            tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
            device_id   UUID NOT NULL,
            protocol    VARCHAR(50) DEFAULT 'unknown',
            created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )`);
        await this.master.query(`
          CREATE TABLE IF NOT EXISTS pending_gps_devices (
            imei          VARCHAR(64) PRIMARY KEY,
            protocol      VARCHAR(50) DEFAULT 'unknown',
            first_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            last_seen_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            last_ip       VARCHAR(45),
            message_count INT DEFAULT 1
          )`);
        // Older builds created the columns as VARCHAR(20); phone ids are longer.
        await this.master.query(`ALTER TABLE gps_device_registry ALTER COLUMN imei TYPE VARCHAR(64)`).catch(() => undefined);
        await this.master.query(`ALTER TABLE pending_gps_devices ALTER COLUMN imei TYPE VARCHAR(64)`).catch(() => undefined);
      })().catch((e) => {
        this.ready = null;
        throw e;
      });
    }
    return this.ready;
  }

  /**
   * Tenants that use fleet tracking: they own a registered GPS device, or their package lists fleet (or '*').
   * The minute and month crons visit only these, never every tenant on the platform.
   */
  async fleetTenantIds(): Promise<string[]> {
    await this.ensure();
    const rows: Array<{ id: string }> = await this.master.query(
      `SELECT t.id FROM tenants t
        WHERE t.is_active = true
          AND (EXISTS (SELECT 1 FROM gps_device_registry r WHERE r.tenant_id = t.id)
               OR (',' || lower(replace(COALESCE(t.enabled_features::text, ''), ' ', '')) || ',') ~ ',(fleet|\\*),')`,
    );
    return (rows ?? []).map((r) => String(r.id));
  }

  async resolve(imei: string): Promise<RegisteredDevice | null> {
    await this.ensure();
    const rows = await this.master.query(
      `SELECT dr.tenant_id, dr.device_id, t.database_name
         FROM gps_device_registry dr JOIN tenants t ON t.id = dr.tenant_id
        WHERE dr.imei = $1 AND t.is_active = true`,
      [imei],
    );
    const r = rows?.[0];
    return r ? { tenantId: String(r.tenant_id), deviceId: String(r.device_id), databaseName: String(r.database_name) } : null;
  }

  async recordPending(imei: string, protocol: string, ip: string | null): Promise<void> {
    await this.ensure();
    await this.master.query(
      `INSERT INTO pending_gps_devices (imei, protocol, last_ip) VALUES ($1, $2, $3)
       ON CONFLICT (imei) DO UPDATE SET last_seen_at = CURRENT_TIMESTAMP, last_ip = EXCLUDED.last_ip,
         protocol = EXCLUDED.protocol, message_count = pending_gps_devices.message_count + 1`,
      [imei, protocol, ip],
    );
  }

  /** Devices seen in the last 24 hours that nobody claimed, newest first, masked. */
  async listUnclaimed(limit = 200): Promise<UnclaimedDevice[]> {
    await this.ensure();
    const rows = await this.master.query(
      `SELECT p.imei, p.protocol, p.first_seen_at, p.last_seen_at, p.message_count,
              (p.last_seen_at > CURRENT_TIMESTAMP - INTERVAL '10 minutes') AS online
         FROM pending_gps_devices p
        WHERE p.last_seen_at > CURRENT_TIMESTAMP - INTERVAL '24 hours'
          AND NOT EXISTS (SELECT 1 FROM gps_device_registry r WHERE r.imei = p.imei)
        ORDER BY p.last_seen_at DESC LIMIT $1`,
      [limit],
    );
    return (rows ?? []).map((r: Record<string, unknown>) => ({
      imei_masked: maskDeviceId(String(r.imei)), protocol: String(r.protocol ?? 'unknown'),
      first_seen: new Date(String(r.first_seen_at)).toISOString(), last_seen: new Date(String(r.last_seen_at)).toISOString(),
      online: r.online === true, messages: Number(r.message_count ?? 0),
    }));
  }

  /** The pending record of a device seen in the last 24 hours, or null. */
  async pending(imei: string): Promise<{ protocol: string; last_ip: string | null } | null> {
    await this.ensure();
    const rows = await this.master.query(
      `SELECT protocol, last_ip FROM pending_gps_devices WHERE imei = $1 AND last_seen_at > CURRENT_TIMESTAMP - INTERVAL '24 hours'`,
      [imei],
    );
    return rows?.[0] ? { protocol: String(rows[0].protocol ?? 'unknown'), last_ip: rows[0].last_ip ?? null } : null;
  }

  /** Record the claim; false when another company claimed the device first. */
  async register(imei: string, tenantId: string, deviceId: string, protocol: string): Promise<boolean> {
    await this.ensure();
    const rows = await this.master.query(
      `INSERT INTO gps_device_registry (imei, tenant_id, device_id, protocol) VALUES ($1, $2, $3, $4)
       ON CONFLICT (imei) DO NOTHING RETURNING imei`,
      [imei, tenantId, deviceId, protocol],
    );
    const inserted = Array.isArray(rows) && rows.length > 0 && !(rows.length === 2 && Array.isArray(rows[0]) && rows[0].length === 0);
    if (inserted) await this.master.query(`DELETE FROM pending_gps_devices WHERE imei = $1`, [imei]);
    return inserted;
  }

  /** A company deleted the device: it can be claimed again. */
  async release(imei: string, tenantId: string): Promise<void> {
    await this.ensure();
    await this.master.query(`DELETE FROM gps_device_registry WHERE imei = $1 AND tenant_id = $2`, [imei, tenantId]);
  }
}
