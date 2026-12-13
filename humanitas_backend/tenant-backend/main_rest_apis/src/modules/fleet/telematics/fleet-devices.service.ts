import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DatabaseService } from '../../database/database.service';
import { FleetGateway } from './fleet.gateway';
import { FleetRegistryService, maskDeviceId } from './fleet-registry.service';
import { requestScope, scopeWhere } from '../../company-scope/request-scope';
import { errorMessage } from '../../../common/errors';

/**
 * Rows of an UPDATE/DELETE ... RETURNING. TypeORM's Postgres driver answers those with
 * [rows, affectedCount] (SELECT and INSERT answer with the rows alone), so reading result[0]
 * gave the whole row list.
 */
function returnedRows(result: unknown): Record<string, unknown>[] {
  if (
    Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
  )
    return result[0];
  return Array.isArray(result) ? result : [];
}

// ---------------------------------------------------------------------------
// IMEI validation
// ---------------------------------------------------------------------------

/**
 * Clean scanned text (strip "IMEI:" prefix, whitespace), extract 15-digit number,
 * validate Luhn check digit. Returns the cleaned 15-digit IMEI or null.
 */
export function validateImei(raw: string): string | null {
  if (!raw) return null;
  // Strip common prefixes and whitespace
  let cleaned = raw.replace(/^imei[:\s]*/i, '').replace(/[\s\-]/g, '');
  // Extract first run of 15+ digits
  const match = cleaned.match(/(\d{15,})/);
  if (!match) return null;
  cleaned = match[1].slice(0, 15);
  if (cleaned.length !== 15) return null;

  // Luhn check on the first 14 digits; the 15th is the check digit
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let digit = parseInt(cleaned[i], 10);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  if (checkDigit !== parseInt(cleaned[14], 10)) return null;

  return cleaned;
}

/**
 * A device id a company may claim: a valid 15-digit IMEI (Luhn), or the id a phone or an OsmAnd
 * client sends (letters, digits and . _ : -, 4 to 64 characters, not only digits).
 */
export function validateDeviceId(raw: string): string | null {
  const s = String(raw ?? '').trim();
  // Only digits (with an optional "IMEI:" label, spaces or dashes): it must be a valid IMEI.
  if (/^(imei[:\s]*)?[\d\s-]+$/i.test(s)) return validateImei(s);
  if (/^[A-Za-z0-9][A-Za-z0-9._:-]{3,63}$/.test(s)) return s;
  return null;
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

interface ListFilters {
  tab?: 'all' | 'pending' | 'authorized' | 'unbound' | 'revoked';
  status?: string;
  unbound?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

@Injectable()
export class FleetDevicesService {
  private readonly logger = new Logger(FleetDevicesService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    @InjectDataSource() private readonly masterDataSource: DataSource,
    @Inject(forwardRef(() => FleetGateway))
    private readonly fleetGateway: FleetGateway,
    private readonly registry: FleetRegistryService,
  ) {}

  // ---------------------------------------------------------------------------
  // Scheduled cron: mark devices offline across all tenants
  // ---------------------------------------------------------------------------

  @Cron(CronExpression.EVERY_MINUTE)
  async cronUpdateOnlineStatus(): Promise<void> {
    try {
      // Only tenants that use fleet tracking (rule 16: no work, and no connection, for the others).
      const tenantIds = await this.registry.fleetTenantIds();
      for (const tenantId of tenantIds) {
        try {
          await this.updateOnlineStatus(tenantId);
        } catch (err: unknown) {
          this.logger.debug(
            `Online status check skipped for tenant ${tenantId}: ${errorMessage(err)}`,
          );
        }
      }
    } catch (err: unknown) {
      this.logger.error(`Fleet online status cron error: ${errorMessage(err)}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Auto-register (called from ingestion controllers — no JWT context)
  // ---------------------------------------------------------------------------

  /**
   * Called when a position arrives from an IMEI. If the IMEI is unknown, insert
   * a pending device. If known, update last_message_at and mark online.
   * Returns { device, tenantId, isNew }.
   */
  async autoRegister(
    conn: DataSource,
    tenantId: string,
    imei: string,
    protocol: string,
    model?: string,
    firmware?: string,
    ip?: string,
  ): Promise<{ device: Record<string, unknown>; isNew: boolean }> {
    // Check if device already exists
    const existing = await conn.query(
      `SELECT * FROM fleet_gps_devices WHERE imei = $1 LIMIT 1`,
      [imei],
    );

    if (existing && existing.length > 0) {
      const dev = existing[0];
      const updated = returnedRows(
        await conn.query(
          `UPDATE fleet_gps_devices
           SET last_message_at = NOW(),
               online = true,
               last_ip = COALESCE($2, last_ip),
               firmware_version = COALESCE($3, firmware_version),
               updated_at = NOW()
           WHERE id = $1
           RETURNING *`,
          [dev.id, ip || null, firmware || null],
        ),
      );
      const updatedDev = updated[0] || dev;
      this.fleetGateway.emitToTenant(tenantId, 'gps_device_status', {
        id: updatedDev.id,
        imei: updatedDev.imei,
        online: true,
        last_message_at: updatedDev.last_message_at,
      });
      return { device: updatedDev, isNew: false };
    }

    // Auto-register new device as pending (no company/branch yet — unclaimed)
    const result = await conn.query(
      `INSERT INTO fleet_gps_devices (
         imei, protocol, model, firmware_version, last_ip,
         status, online, last_message_at
       )
       VALUES ($1, $2, $3, $4, $5, 'pending', true, NOW())
       RETURNING *`,
      [imei, protocol, model || null, firmware || null, ip || null],
    );

    const newDevice = result[0];
    this.fleetGateway.emitUnclaimed({
      id: newDevice.id,
      imei_masked: imei.slice(0, 4) + '***' + imei.slice(-4),
      protocol,
      first_seen: newDevice.created_at,
      last_seen: newDevice.last_message_at,
      online: true,
    });
    this.logger.log(`Auto-registered new GPS device IMEI=${imei} as pending`);

    return { device: newDevice, isNew: true };
  }

  // ---------------------------------------------------------------------------
  // List devices (paginated, company/branch scoped)
  // ---------------------------------------------------------------------------

  async listDevices(
    tenantId: string,
    req: unknown,
    filters: ListFilters,
  ): Promise<{
    data: Record<string, unknown>[];
    meta: { total: number; page: number; limit: number };
  }> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const scope = requestScope(req);

    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 40));
    const offset = (page - 1) * limit;

    const params: unknown[] = [];
    const conditions: string[] = [];

    // Tab / status filter (controller may pass tab or status + unbound)
    const effectiveTab = filters.tab || (filters.unbound ? 'unbound' : filters.status as ListFilters['tab']);
    switch (effectiveTab) {
      case 'pending':
        conditions.push(`d.status = 'pending'`);
        break;
      case 'authorized':
        if (filters.unbound) {
          conditions.push(`d.status = 'authorized' AND d.vehicle_id IS NULL`);
        } else {
          conditions.push(`d.status = 'authorized'`);
        }
        break;
      case 'unbound':
        conditions.push(`d.status = 'authorized' AND d.vehicle_id IS NULL`);
        break;
      case 'revoked':
        conditions.push(`d.status = 'revoked'`);
        break;
      // 'all' or undefined: no status filter
    }

    // Search
    if (filters.search) {
      params.push(`%${filters.search}%`);
      conditions.push(
        `(d.imei ILIKE $${params.length} OR d.model ILIKE $${params.length} OR d.serial_number ILIKE $${params.length})`,
      );
    }

    // Company/branch scope
    const scopeSql = scopeWhere(scope, 'd', params);

    const where =
      conditions.length > 0
        ? `WHERE ${conditions.join(' AND ')}${scopeSql}`
        : scopeSql
          ? `WHERE 1=1${scopeSql}`
          : '';

    const countResult = await conn.query(
      `SELECT COUNT(*) AS total FROM fleet_gps_devices d ${where}`,
      params,
    );
    const total = parseInt(countResult[0]?.total || '0', 10);

    // Clone params for the data query (scopeWhere already pushed into params)
    const dataParams = [...params];
    dataParams.push(limit);
    dataParams.push(offset);

    const data = await conn.query(
      `SELECT d.*, v.plate AS plate_number, v.make, v.model AS vehicle_model
       FROM fleet_gps_devices d
       LEFT JOIN fleet_vehicles v ON d.vehicle_id = v.id
       ${where}
       ORDER BY d.created_at DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams,
    );

    return { data, meta: { total, page, limit } };
  }

  // ---------------------------------------------------------------------------
  // Get single device
  // ---------------------------------------------------------------------------

  async getDeviceById(
    tenantId: string,
    deviceId: string,
  ): Promise<Record<string, unknown> | null> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const result = await conn.query(
      `SELECT d.*, v.plate AS plate_number, v.make, v.model AS vehicle_model
       FROM fleet_gps_devices d
       LEFT JOIN fleet_vehicles v ON d.vehicle_id = v.id
       WHERE d.id = $1`,
      [deviceId],
    );
    return result[0] || null;
  }

  // ---------------------------------------------------------------------------
  // Authorize
  // ---------------------------------------------------------------------------

  async authorize(
    tenantId: string,
    deviceId: string,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const result = returnedRows(
      await conn.query(
        `UPDATE fleet_gps_devices
         SET status = 'authorized',
             authorized_at = NOW(),
             authorized_by = $3,
             updated_at = NOW()
         WHERE id = $1 AND status <> 'authorized'
         RETURNING *`,
        [deviceId, tenantId, userId],
      ),
    );

    if (!result.length) {
      throw new NotFoundException('Device not found or already authorized');
    }

    const device = result[0];
    this.fleetGateway.emitToTenant(tenantId, 'gps_device_authorized', device);
    return device;
  }

  // ---------------------------------------------------------------------------
  // Revoke
  // ---------------------------------------------------------------------------

  async revoke(
    tenantId: string,
    deviceId: string,
  ): Promise<Record<string, unknown>> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const result = returnedRows(
      await conn.query(
        `UPDATE fleet_gps_devices
         SET status = 'revoked',
             online = false,
             vehicle_id = NULL,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [deviceId],
      ),
    );

    if (!result.length) {
      throw new NotFoundException('Device not found');
    }

    const device = result[0];
    this.fleetGateway.emitToTenant(tenantId, 'gps_device_revoked', device);
    return device;
  }

  // ---------------------------------------------------------------------------
  // Bind / unbind vehicle
  // ---------------------------------------------------------------------------

  async bindToVehicle(
    tenantId: string,
    deviceId: string,
    vehicleId: string,
    userId: string,
  ): Promise<Record<string, unknown>> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);

    // Verify device exists and is authorized
    const deviceRows = await conn.query(
      `SELECT * FROM fleet_gps_devices WHERE id = $1`,
      [deviceId],
    );
    if (!deviceRows.length) throw new NotFoundException('Device not found');
    const device = deviceRows[0];
    if (device.status !== 'authorized') {
      throw new BadRequestException('Device must be authorized before binding to a vehicle');
    }

    // Verify vehicle exists
    const vehicleRows = await conn.query(
      `SELECT * FROM fleet_vehicles WHERE id = $1`,
      [vehicleId],
    );
    if (!vehicleRows.length) throw new NotFoundException('Vehicle not found');

    // Check no other active device is bound to this vehicle
    const existingBinding = await conn.query(
      `SELECT id, imei FROM fleet_gps_devices
       WHERE vehicle_id = $1 AND id <> $2 AND status = 'authorized'`,
      [vehicleId, deviceId],
    );
    if (existingBinding.length > 0) {
      throw new BadRequestException(
        `Vehicle already has an active GPS device (IMEI: ${existingBinding[0].imei}). Unbind it first.`,
      );
    }

    // Check this device is not already bound to another vehicle
    if (device.vehicle_id && device.vehicle_id !== vehicleId) {
      throw new BadRequestException(
        'Device is already bound to another vehicle. Unbind it first.',
      );
    }

    const result = returnedRows(
      await conn.query(
        `UPDATE fleet_gps_devices
         SET vehicle_id = $2,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [deviceId, vehicleId],
      ),
    );

    const updated = result[0];
    this.fleetGateway.emitToTenant(tenantId, 'gps_device_bound', {
      device: updated,
      vehicle_id: vehicleId,
      bound_by: userId,
    });
    return updated;
  }

  async unbind(
    tenantId: string,
    deviceId: string,
  ): Promise<Record<string, unknown>> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);

    const result = returnedRows(
      await conn.query(
        `UPDATE fleet_gps_devices
         SET vehicle_id = NULL,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [deviceId],
      ),
    );

    if (!result.length) throw new NotFoundException('Device not found');

    const device = result[0];
    this.fleetGateway.emitToTenant(tenantId, 'gps_device_bound', {
      device,
      vehicle_id: null,
      unbound: true,
    });
    return device;
  }

  // ---------------------------------------------------------------------------
  // Claim device (move an unclaimed device into this company)
  // ---------------------------------------------------------------------------

  async claimDevice(
    tenantId: string,
    imei: string,
    companyId: string | null,
    branchId: string | null,
  ): Promise<Record<string, unknown>> {
    const id = validateDeviceId(imei);
    if (!id) {
      throw new BadRequestException('Enter the full 15-digit IMEI (or the device id the phone app shows)');
    }
    const conn = await this.databaseService.getTenantConnectionById(tenantId);

    // At most 10 claims per company per hour (guessing IMEIs is not a way in).
    const recent = await conn.query(
      `SELECT COUNT(*) AS cnt FROM fleet_gps_devices WHERE created_at > NOW() - INTERVAL '1 hour' AND ($1::uuid IS NULL OR company_id = $1)`,
      [companyId],
    );
    if (parseInt(recent[0]?.cnt || '0', 10) >= 10) {
      throw new BadRequestException('Too many claims in the last hour; try again later');
    }

    const owner = await this.registry.resolve(id);
    if (owner) {
      throw new BadRequestException(owner.tenantId === tenantId ? 'This device is already in your devices' : 'This device belongs to another company');
    }
    const pending = await this.registry.pending(id);
    if (!pending) {
      throw new NotFoundException('No unclaimed device with this IMEI has sent data in the last 24 hours. Switch it on and check its server address.');
    }

    const [created] = await conn.query(
      `INSERT INTO fleet_gps_devices (imei, protocol, status, online, last_message_at, company_id, branch_id)
       VALUES ($1, $2, 'pending', true, NOW(), $3, $4)
       ON CONFLICT (imei) DO UPDATE SET company_id = EXCLUDED.company_id, branch_id = EXCLUDED.branch_id, status = 'pending', updated_at = NOW()
       RETURNING *`,
      [id, pending.protocol, companyId, branchId],
    );
    const registered = await this.registry.register(id, tenantId, String(created.id), pending.protocol);
    if (!registered) {
      await conn.query(`DELETE FROM fleet_gps_devices WHERE id = $1`, [created.id]);
      throw new BadRequestException('Another company claimed this device a moment ago');
    }

    // Gone from every company's Unclaimed list; waiting for authorization in this one.
    this.fleetGateway.emitUnclaimed({ claimed: true, imei_masked: maskDeviceId(id) });
    this.fleetGateway.emitToTenant(tenantId, 'gps_device_claimed', created);
    this.logger.log(`Device ${maskDeviceId(id)} claimed (tenant ${tenantId})`);
    return created;
  }

  /** Devices nobody claimed yet (masked), for the Unclaimed tab of every fleet company. */
  listUnclaimed() {
    return this.registry.listUnclaimed();
  }

  /** Delete a device: its data stays with the vehicle, and it can be claimed again. */
  async removeDevice(tenantId: string, deviceId: string): Promise<{ id: string; deleted: true }> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const [dev] = await conn.query(`SELECT id, imei FROM fleet_gps_devices WHERE id = $1`, [deviceId]);
    if (!dev) throw new NotFoundException('Device not found');
    await conn.query(`DELETE FROM fleet_gps_devices WHERE id = $1`, [deviceId]);
    await this.registry.release(String(dev.imei), tenantId);
    this.fleetGateway.emitToTenant(tenantId, 'gps_device_deleted', { id: deviceId });
    return { id: deviceId, deleted: true };
  }


  // ---------------------------------------------------------------------------
  // Online status update (scheduled job)
  // ---------------------------------------------------------------------------

  /**
   * Mark devices offline whose last_message_at is older than 2x their
   * reporting_interval_seconds. Called by the scheduled cron every 60s.
   */
  async updateOnlineStatus(tenantId: string): Promise<number> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const result = returnedRows(
      await conn.query(
        `UPDATE fleet_gps_devices
         SET online = false, updated_at = NOW()
         WHERE online = true
           AND last_message_at < NOW() - (reporting_interval_seconds * 2 || ' seconds')::INTERVAL
         RETURNING id, imei`,
      ),
    );

    for (const dev of result) {
      this.fleetGateway.emitToTenant(tenantId, 'gps_device_status', {
        id: dev.id,
        imei: dev.imei,
        online: false,
      });
    }

    return result.length;
  }

  // ---------------------------------------------------------------------------
  // Lookup helpers (used by ingestion controllers)
  // ---------------------------------------------------------------------------

  /**
   * Find a device by IMEI across a specific tenant's database.
   * Returns the device row or null.
   */
  async findByImei(
    conn: DataSource,
    imei: string,
  ): Promise<Record<string, unknown> | null> {
    const result = await conn.query(
      `SELECT * FROM fleet_gps_devices WHERE imei = $1 LIMIT 1`,
      [imei],
    );
    return result[0] || null;
  }

  /**
   * Find a device by its Traccar-assigned internal device ID. This requires a
   * mapping stored in the device's metadata or a lookup by IMEI (uniqueId).
   */
  async findByTraccarUniqueId(
    conn: DataSource,
    uniqueId: string,
  ): Promise<Record<string, unknown> | null> {
    // Traccar's uniqueId is typically the IMEI
    return this.findByImei(conn, uniqueId);
  }

  // ---------------------------------------------------------------------------
  // Update device metadata
  // ---------------------------------------------------------------------------

  async updateDevice(
    tenantId: string,
    deviceId: string,
    data: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);

    const allowedFields = [
      'name', 'serial_number', 'sim_number', 'sim_iccid', 'sim_provider',
      'phone_number', 'model', 'reporting_interval_seconds', 'notes',
    ];

    const updates: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    for (const key of Object.keys(data)) {
      if (allowedFields.includes(key)) {
        updates.push(`${key} = $${idx}`);
        values.push(data[key]);
        idx++;
      }
    }

    if (updates.length === 0) {
      const device = await this.getDeviceById(tenantId, deviceId);
      if (!device) throw new NotFoundException('Device not found');
      return device;
    }

    values.push(deviceId);

    const result = returnedRows(
      await conn.query(
        `UPDATE fleet_gps_devices
         SET ${updates.join(', ')}, updated_at = NOW()
         WHERE id = $${idx}
         RETURNING *`,
        values,
      ),
    );

    if (!result.length) throw new NotFoundException('Device not found');

    const updated = result[0];
    this.fleetGateway.emitToTenant(tenantId, 'gps_device_status', updated);
    return updated;
  }
}
