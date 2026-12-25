import { Injectable, BadRequestException, NotFoundException, Inject, forwardRef, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../database/database.service';
import { BiometricDevicesGateway } from './biometric-devices.gateway';
import {
  ALL_DAY_TIMEZONE_COMMAND, CHECK_USERS_COMMAND, USER_CHECK_INTERVAL_MS, USER_CHECK_MIN_GAP_MS, checkAnswerComplete, missingFromDevice,
  deviceReturnReason, summarizeSyncQueue, userCheckState,
} from './sync-queue';
import { BioSupport, COMMAND_ANSWER_WAIT_MS, COMMAND_MAX_SENDS, READ_ENROLLMENTS_COMMAND, READ_INFO_COMMAND, effectiveDeviceStatus, parseBioSupport, templateCommand, terminalKinds, terminalTakes } from './enrollments';

/**
 * Rows of an UPDATE/DELETE ... RETURNING. TypeORM's Postgres driver answers those with
 * [rows, affectedCount] (SELECT and INSERT answer with the rows alone), so reading result[0]
 * gave the whole row list: a device authorized by an administrator still looked unauthorized to
 * the terminal ("not connected"), and "device not found" was never raised.
 */
export function returnedRows(result: any): any[] {
  if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') return result[0];
  return Array.isArray(result) ? result : [];
}

/** Devices as shown: a pushing terminal silent for 5 minutes is Offline, whatever status was stored last. */
function withLiveStatus<T extends Record<string, any>>(rows: T[], now = Date.now()): T[] {
  return (rows ?? []).map((d) => ({ ...d, status: effectiveDeviceStatus(d, now) }));
}

@Injectable()
export class BiometricDevicesService {
  private readonly logger = new Logger(BiometricDevicesService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    @InjectDataSource() private readonly masterDataSource: DataSource,
    @Inject(forwardRef(() => BiometricDevicesGateway))
    private readonly devicesGateway: BiometricDevicesGateway,
  ) {}

  /** When each terminal (tenant:serial) was last looked at for a due user check: at most once per 10 minutes per terminal. */
  private readonly checkProbes = new Map<string, number>();

  private async ensureGlobalRegistry() {
    await this.masterDataSource.query(`
        CREATE TABLE IF NOT EXISTS device_registry (
            serial_number VARCHAR(255) PRIMARY KEY,
            tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
            device_id UUID NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    `);
  }

  private async ensureBiometricTables(connection: DataSource) {

    // Seed Protocols if empty
    const protocolCount = await connection.query('SELECT count(*) as count FROM device_protocols');
    if (parseInt(protocolCount[0].count) === 0) {
      await connection.query(`
        INSERT INTO device_protocols (protocol_name, display_name, description, connection_params_schema, capabilities, default_port)
        VALUES 
        ('zkteco', 'ZKTeco ADMS & Standalone', 'Integration with ZKTeco devices via Push ADMS / TCP', '{"type":"object","properties":{"ip_address":{"type":"string"},"port":{"type":"integer"}}}', '{"fingerprint":true,"face":true,"card":true}', 4370),
        ('anviz', 'Anviz C3 Protocol', 'Anviz biometric devices via TCP/IP', '{"type":"object","properties":{"ip_address":{"type":"string"},"port":{"type":"integer"},"device_id":{"type":"integer"}}}', '{"fingerprint":true,"face":true,"card":true}', 5010);
      `);
    }
  }

  async getAllDevices(tenantId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    const rows = await connection.query(`
      SELECT * FROM biometric_devices
      WHERE tenant_id = $1
      ORDER BY created_at DESC
    `, [tenantId]);
    return withLiveStatus(rows);
  }

  async getPendingDevices(tenantId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    const rows = await connection.query(`
      SELECT * FROM biometric_devices
      WHERE tenant_id = $1 AND is_authorized = false
      ORDER BY created_at DESC
    `, [tenantId]);
    return withLiveStatus(rows);
  }

  async getDeviceById(tenantId: string, deviceId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    const result = await connection.query(`
      SELECT * FROM biometric_devices
      WHERE tenant_id = $1 AND id = $2
    `, [tenantId, deviceId]);

    return result[0] ? withLiveStatus([result[0]])[0] : result[0];
  }

  async createDevice(tenantId: string, data: any) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);
    await this.ensureGlobalRegistry();

    // Validate if serial already registered globally
    const existing = await this.masterDataSource.query(
      'SELECT 1 FROM device_registry WHERE serial_number = $1',
      [data.serial_number],
    );
    if (existing.length > 0) {
      throw new BadRequestException(
        `Device Serial Number ${data.serial_number} is already registered by another tenant.`,
      );
    }

    const result = await connection.query(`
      INSERT INTO biometric_devices (
        tenant_id, name, model, brand, serial_number, 
        ip_address, registered_ip, last_seen_ip, port, protocol, auth_method, auth_credentials,
        location, timezone, status, is_authorized, authorized_at, authorized_by, created_by
      )
      VALUES ($1, $2, $3, $4, $5, $6, $6, $6, $7, $8, $9, $10, $11, $12, 'offline', true, CURRENT_TIMESTAMP, $13, $13)
      RETURNING *
    `, [
      tenantId,
      data.name,
      data.model || 'ADMS Terminal',
      data.brand || 'ZKTeco',
      data.serial_number,
      data.ip_address || null,
      data.port || 4370,
      data.protocol || 'zkteco',
      data.auth_method || null,
      data.auth_credentials || null,
      data.location || 'Main Office',
      data.timezone || 'UTC',
      data.created_by,
    ]);

    const newDevice = result[0];

    // Register in Global Registry
    await this.masterDataSource.query(`
        INSERT INTO device_registry (serial_number, tenant_id, device_id)
        VALUES ($1, $2, $3)
    `, [newDevice.serial_number, tenantId, newDevice.id]);

    // Emit live WebSocket notification
    this.devicesGateway.emitDeviceRegistered(tenantId, newDevice);

    return newDevice;
  }

  async authorizeDevice(tenantId: string, deviceId: string, authorizedByUserId?: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    const result = returnedRows(await connection.query(`
      UPDATE biometric_devices
      SET is_authorized = true,
          status = 'Online',
          authorized_at = CURRENT_TIMESTAMP,
          authorized_by = $3,
          updated_at = CURRENT_TIMESTAMP
      WHERE tenant_id = $1 AND id = $2
      RETURNING *
    `, [tenantId, deviceId, authorizedByUserId || null]));

    if (!result || result.length === 0) {
      throw new NotFoundException('Device not found or does not belong to this tenant');
    }

    const device = result[0];
    this.devicesGateway.emitDeviceAuthorized(tenantId, device);
    return device;
  }

  async revokeDevice(tenantId: string, deviceId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    const result = returnedRows(await connection.query(`
      UPDATE biometric_devices
      SET is_authorized = false,
          status = 'unauthorized',
          updated_at = CURRENT_TIMESTAMP
      WHERE tenant_id = $1 AND id = $2
      RETURNING *
    `, [tenantId, deviceId]));

    if (!result || result.length === 0) {
      throw new NotFoundException('Device not found or does not belong to this tenant');
    }

    const device = result[0];
    this.devicesGateway.emitDeviceRevoked(tenantId, device);
    return device;
  }

  async updateDevice(tenantId: string, deviceId: string, data: any) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    const updates: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    const allowedFields = [
      'name', 'model', 'brand', 'ip_address', 'port', 'protocol',
      'location', 'timezone', 'auth_method', 'auth_credentials',
      'is_active', 'sync_enabled', 'sync_interval_minutes',
    ];
    // What the terminal takes, chosen by an administrator (null = as the terminal reports it).
    let kindsChanged = false;
    if (Object.prototype.hasOwnProperty.call(data, 'bio_kinds')) {
      const kinds = data.bio_kinds === null ? null : (['fingerprint', 'face', 'palm'] as const).filter((k) => (data.bio_kinds as string[]).includes(k));
      updates.push(`bio_kinds = $${idx}::text[]`);
      values.push(kinds);
      idx++;
      kindsChanged = true;
    }

    for (const key of Object.keys(data)) {
      if (allowedFields.includes(key)) {
        updates.push(`${key} = $${idx}`);
        values.push(data[key]);
        idx++;
      }
    }

    if (updates.length === 0) return this.getDeviceById(tenantId, deviceId);

    values.push(tenantId);
    values.push(deviceId);

    const result = returnedRows(await connection.query(`
      UPDATE biometric_devices
      SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE tenant_id = $${idx} AND id = $${idx + 1}
      RETURNING *
    `, values));

    const updated = result[0];
    if (updated) {
      this.devicesGateway.emitDeviceStatusChanged(tenantId, updated);
      if (kindsChanged && updated.is_authorized) await this.resyncDeviceTemplates(connection, tenantId, updated);
    }
    return updated;
  }

  async deleteDevice(tenantId: string, deviceId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    const device = await this.getDeviceById(tenantId, deviceId);
    if (device) {
      await connection.query(`
        DELETE FROM biometric_devices
        WHERE tenant_id = $1 AND id = $2
      `, [tenantId, deviceId]);

      // Remove from global registry
      await this.masterDataSource.query(
        'DELETE FROM device_registry WHERE serial_number = $1',
        [device.serial_number],
      );

      this.devicesGateway.emitDeviceDeleted(tenantId, deviceId);
    }

    return { success: true };
  }

  async updateDeviceStatus(
    tenantId: string,
    deviceId: string,
    statusUpdates: { status?: string; last_sync_at?: Date; current_users?: number; last_heartbeat_at?: Date; last_seen_ip?: string },
  ) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);

    const updates: string[] = [];
    const values: unknown[] = [];
    let idx = 1;

    if (statusUpdates.status) {
      updates.push(`status = $${idx++}`);
      values.push(statusUpdates.status);
    }
    if (statusUpdates.last_sync_at) {
      updates.push(`last_sync_at = $${idx++}`);
      values.push(statusUpdates.last_sync_at);
    }
    if (statusUpdates.last_heartbeat_at) {
      updates.push(`last_heartbeat_at = $${idx++}`);
      values.push(statusUpdates.last_heartbeat_at);
    }
    if (statusUpdates.last_seen_ip) {
      updates.push(`last_seen_ip = $${idx++}`);
      values.push(statusUpdates.last_seen_ip);
    }
    if (statusUpdates.current_users !== undefined) {
      updates.push(`current_users = $${idx++}`);
      values.push(statusUpdates.current_users);
    }

    if (updates.length === 0) return;

    values.push(tenantId);
    values.push(deviceId);

    const result = returnedRows(await connection.query(`
      UPDATE biometric_devices
      SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP
      WHERE tenant_id = $${idx} AND id = $${idx + 1}
      RETURNING *
    `, values));

    const updated = result[0];
    if (updated) {
      this.devicesGateway.emitDeviceStatusChanged(tenantId, updated);
    }
    return updated;
  }

  async getProtocols(tenantId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);
    return connection.query('SELECT * FROM device_protocols WHERE is_active = true');
  }

  /**
   * Returns ADMS server URL configuration for this tenant.
   * e.g. { server_url: "acme.api.humanitas.ziontech.tech", port: 443 }
   */
  async getServerInfo(tenantId: string) {
    const tenantRows = await this.masterDataSource.query(
      `SELECT slug FROM tenants WHERE id = $1`,
      [tenantId],
    );
    const tenantSlug = tenantRows.length > 0 ? tenantRows[0].slug : 'tenant';

    const baseDomain =
      this.configService.get<string>('TENANT_API_DOMAIN') ||
      'api.humanitas-erp.ziontech.tech';

    return {
      server_url: `${tenantSlug}.${baseDomain}`,
      base_domain: baseDomain,
      tenant_slug: tenantSlug,
      port: 80,
      ssl_port: 443,
      protocol: 'ADMS',
      note: 'Enter this server address in the Cloud/ADMS server setting of your biometric terminal.',
    };
  }

  /**
   * Called during ADMS handshake.
   * If device is unknown for this tenant: auto-registers with is_authorized = false.
   * If device exists: updates heartbeat and last seen IP.
   */
  async registerOrUpdateFromAdms(
    tenantId: string,
    sn: string,
    clientIp: string,
    brand = 'ZKTeco',
    model = 'ADMS Terminal',
  ): Promise<{ device: any; isNew: boolean }> {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);
    await this.ensureGlobalRegistry();

    // Check if device already exists in this tenant DB
    const existing = await connection.query(
      `SELECT * FROM biometric_devices WHERE tenant_id = $1 AND serial_number = $2`,
      [tenantId, sn],
    );

    if (existing && existing.length > 0) {
      const dev = existing[0];
      const newStatus = dev.is_authorized ? 'Online' : 'pending_authorization';

      const updated = returnedRows(await connection.query(`
        UPDATE biometric_devices
        SET last_heartbeat_at = CURRENT_TIMESTAMP,
            last_seen_ip = $3,
            status = $4,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1 AND tenant_id = $2
        RETURNING *
      `, [dev.id, tenantId, clientIp, newStatus]));

      const updatedDev = updated[0];
      this.devicesGateway.emitDeviceStatusChanged(tenantId, updatedDev);
      return { device: updatedDev, isNew: false };
    }

    // Auto-register new device
    const result = await connection.query(`
      INSERT INTO biometric_devices (
        tenant_id, name, model, brand, serial_number,
        ip_address, registered_ip, last_seen_ip, port, protocol,
        status, is_authorized, pending_since, last_heartbeat_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $6, $6, 4370, 'adms', 'pending_authorization', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      RETURNING *
    `, [
      tenantId,
      `ZKTeco Terminal (${sn})`,
      model,
      brand,
      sn,
      clientIp,
    ]);

    const newDevice = result[0];

    // Global Registry entry
    await this.masterDataSource.query(`
      INSERT INTO device_registry (serial_number, tenant_id, device_id)
      VALUES ($1, $2, $3)
      ON CONFLICT (serial_number) DO UPDATE SET tenant_id = $2, device_id = $3, updated_at = CURRENT_TIMESTAMP
    `, [sn, tenantId, newDevice.id]);

    // Live socket notification to /devices dashboard
    this.devicesGateway.emitDeviceRegistered(tenantId, newDevice);

    return { device: newDevice, isNew: true };
  }

  /**
   * Finds a device by serial number across all tenants from Global Registry.
   */
  async getDeviceBySerial(serialNumber: string): Promise<{ device: any; tenantId: string } | null> {
    await this.ensureGlobalRegistry();

    const registry = await this.masterDataSource.query(
      'SELECT tenant_id, device_id FROM device_registry WHERE serial_number = $1',
      [serialNumber],
    );

    if (!registry || registry.length === 0) return null;

    const { tenant_id, device_id } = registry[0];
    const device = await this.getDeviceById(tenant_id, device_id);

    if (!device) return null;

    return { device, tenantId: tenant_id };
  }

  /**
   * Sync all active employees from the web system to a physical biometric terminal.
   * Employees are created on the system first; the device gets them via this sync so
   * employees can enroll their fingerprints, face, or palm directly on the device.
   */
  async syncUsersToDevice(tenantId: string, deviceId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    const device = await this.getDeviceById(tenantId, deviceId);
    if (!device) throw new NotFoundException('Device not found');

    const users = await connection.query(
      // Employees only: a user who is not an employee (an administrator, an accountant) is not on the terminals.
      `SELECT id, full_name, email, phone, biometric_pin FROM users WHERE is_active = true AND is_employee = true ORDER BY created_at ASC`,
    );

    if (!users || users.length === 0) {
      return { success: true, count: 0, message: 'No active employees found to sync' };
    }

    // A new sync replaces what is still waiting for this terminal (no duplicate commands), and
    // starts with the access schedule access-control terminals need before a user can open the door.
    await connection.query(
      `UPDATE device_commands SET status = 'replaced' WHERE device_id = $1 AND status IN ('pending', 'sent')`,
      [deviceId],
    );
    await this.queueCommand(tenantId, deviceId, device.serial_number, 'TIMEZONE', ALL_DAY_TIMEZONE_COMMAND);

    const queuedCount = await this.queueEmployees(connection, tenantId, device, users);
    this.devicesGateway.emitSyncQueueChanged(tenantId, { deviceId, userIds: users.map((u: any) => u.id) });

    this.devicesGateway.emitDeviceSync(tenantId, {
      deviceId,
      device_name: device.name,
      synced_users: queuedCount,
      timestamp: new Date(),
    });

    return {
      success: true,
      count: queuedCount,
      message: `Queued ${queuedCount} employee(s) for hardware synchronization to ${device.name}`,
    };
  }

  /** Queues each employee (user + door permission) on the terminal; returns how many. */
  private async queueEmployees(
    connection: DataSource, tenantId: string, device: any, users: any[], userCommandType: 'SYNC_USER' | 'RESYNC_USER' = 'SYNC_USER',
    withTemplates = true,
  ): Promise<number> {
    let queuedCount = 0;
    const deviceId = device.id;

    for (let i = 0; i < users.length; i++) {
      const user = users[i];
      let pin = user.biometric_pin;

      // Every employee has a Biometric ID from creation (migration 20261213000100). One without
      // gets the next free number, never its position in this list: a position is reused when an
      // employee leaves, which gave two people the same ID on the terminal.
      if (!pin) {
        const [row] = await connection.query(`SELECT next_employee_biometric_id() AS pin`);
        pin = row.pin;
        await connection.query(`UPDATE users SET biometric_pin = $1 WHERE id = $2`, [pin, user.id]);
      }

      // Upsert device_users mapping
      await connection.query(`
        INSERT INTO device_users (tenant_id, device_id, user_id, device_user_id, enrollment_number, sync_status)
        VALUES ($1, $2, $3, $4, $4, 'pending')
        ON CONFLICT (device_id, user_id) DO UPDATE SET
          enrollment_number = $4,
          device_user_id = $4,
          sync_status = 'pending',
          sync_error = NULL,
          is_active = true,
          updated_at = CURRENT_TIMESTAMP
      `, [tenantId, deviceId, user.id, pin]);

      const cleanName = (user.full_name || 'Employee').replace(/[\t\r\n]/g, ' ').slice(0, 24);
      const cmdId = Math.floor(Math.random() * 900000) + 100000;

      // ZKTeco Push ADMS Protocol command: create user on device
      const userCmdContent = `DATA UPDATE user Pin=${pin}\tName=${cleanName}\tPri=0\tPasswd=\tGrp=1\tTZ=0001000100000000`;
      await this.queueCommand(tenantId, deviceId, device.serial_number, userCommandType, userCmdContent, cmdId, user.id);

      const authCmdId = Math.floor(Math.random() * 900000) + 100000;
      const authCmdContent = `DATA UPDATE userauthorize Pin=${pin}\tAuthorizeTimezoneId=1\tAuthorizeDoorId=1`;
      await this.queueCommand(tenantId, deviceId, device.serial_number, 'AUTHORIZE_USER', authCmdContent, authCmdId, user.id);

      // The employee's fingerprints, faces and palms follow them onto the terminal.
      if (withTemplates) {
        await this.shareTemplates(connection, tenantId, { userId: user.id, deviceIds: [deviceId], force: true })
          .catch((e) => this.logger.error(`Could not queue the templates of ${user.id} for ${device.serial_number}: ${(e as Error)?.message ?? e}`));
      }

      queuedCount++;
    }

    return queuedCount;
  }

  /**
   * Returns an employee's comprehensive biometric status across all modalities:
   * Fingerprint, Face, Palm, and Card.
   */
  async getUserBiometricStatus(tenantId: string, userId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    const userRows = await connection.query(
      `SELECT id, full_name, email, has_fingerprint, has_face, has_palm, card_number, biometric_pin FROM users WHERE id = $1`,
      [userId],
    );

    if (!userRows || userRows.length === 0) {
      throw new NotFoundException('User not found');
    }

    const user = userRows[0];

    const deviceRegistrations = await connection.query(`
      SELECT du.*, bd.name as device_name, bd.brand as device_brand, bd.model as device_model, bd.serial_number,
             bd.bio_support, bd.bio_kinds
      FROM device_users du
      JOIN biometric_devices bd ON du.device_id = bd.id
      WHERE du.tenant_id = $1 AND du.user_id = $2
    `, [tenantId, userId]);

    const templates = await connection.query(`
      SELECT id, pin, finger_id, template_type, template_size, source_device_sn, updated_at
      FROM biometric_templates
      WHERE tenant_id = $1 AND user_id = $2
      ORDER BY updated_at DESC
    `, [tenantId, userId]);

    // Per terminal: the fingerprints, faces and palms sent to it, and what it answered.
    const deliveries = await connection.query(`
      SELECT d.device_id, d.status, d.reason, t.template_type
        FROM biometric_template_deliveries d JOIN biometric_templates t ON t.id = d.template_id
       WHERE t.tenant_id = $1 AND t.user_id = $2
    `, [tenantId, userId]).catch(() => []);
    const templatesOn = (deviceId: string) => {
      const mine = (deliveries ?? []).filter((d: any) => d.device_id === deviceId);
      const count = (st: string) => mine.filter((d: any) => d.status === st).length;
      return {
        loaded: count('done'),
        waiting: count('queued'),
        failed: count('failed'),
        skipped: count('skipped'),
        reasons: [...new Set(mine.filter((d: any) => d.status === 'failed' || d.status === 'skipped').map((d: any) => String(d.reason ?? '')))].filter(Boolean),
      };
    };

    return {
      userId: user.id,
      fullName: user.full_name,
      email: user.email,
      biometricPin: user.biometric_pin,
      hasFingerprint: user.has_fingerprint || templates.some((t: any) => t.template_type === 'fingerprint'),
      hasFace: user.has_face || templates.some((t: any) => t.template_type === 'face'),
      hasPalm: user.has_palm || templates.some((t: any) => t.template_type === 'palm'),
      hasCard: Boolean(user.card_number),
      cardNumber: user.card_number || null,
      deviceRegistrations: (deviceRegistrations || []).map(({ bio_support, bio_kinds, ...r }: any) => ({
        ...r,
        templates: templatesOn(r.device_id),
        // What the terminal can store (fingerprint / face / palm); null until it says.
        takes: terminalKinds({ bio_support, bio_kinds }),
      })),
      templatesCount: templates.length,
      templatesSummary: {
        fingerprints: templates.filter((t: any) => t.template_type === 'fingerprint').length,
        faces: templates.filter((t: any) => t.template_type === 'face').length,
        palms: templates.filter((t: any) => t.template_type === 'palm').length,
      },
    };
  }

  /**
   * Queue command for device execution on next getrequest poll
   */
  async queueCommand(
    tenantId: string,
    deviceId: string,
    deviceSn: string,
    commandType: string,
    commandContent: string,
    cmdId?: number,
    userId: string | null = null,
  ) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    const id = cmdId || Math.floor(Math.random() * 900000) + 100000;

    await connection.query(`
      INSERT INTO device_commands (tenant_id, device_id, device_sn, cmd_id, command_type, command_content, status, user_id)
      VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
    `, [tenantId, deviceId, deviceSn, id, commandType, commandContent, userId]);

    return id;
  }

  /** The terminal's answer to a template it was sent: loaded (Return=0) or refused (the reason shows on the employee). */
  private async recordDeliveryAnswer(connection: DataSource, deviceId: string, cmdId: number, returnCode: number | null): Promise<void> {
    const ok = returnCode === 0;
    await connection.query(
      `UPDATE biometric_template_deliveries
          SET status = $3, return_code = $4, reason = $5, updated_at = now()
        WHERE device_id = $1 AND cmd_id = $2`,
      [deviceId, cmdId, ok ? 'done' : 'failed', returnCode, ok ? null : returnCode === null ? 'No answer from the terminal' : `The terminal refused it: ${deviceReturnReason(returnCode)}`],
    );
  }

  /**
   * Commands the terminal took but never answered (its answer lost on the network, or refused by an
   * error on our side) go back to pending after COMMAND_ANSWER_WAIT_MS, so the terminal gets them
   * again; after COMMAND_MAX_SENDS unanswered tries they fail, and the employee shows why.
   */
  private async resendUnanswered(connection: DataSource, tenantId: string, deviceSn: string): Promise<void> {
    const waitSeconds = Math.round(COMMAND_ANSWER_WAIT_MS / 1000);
    const resent = returnedRows(await connection.query(
      `UPDATE device_commands SET status = 'pending'
        WHERE tenant_id = $1 AND device_sn = $2 AND status = 'sent' AND send_attempts < $3
          AND COALESCE(sent_at, created_at) < CURRENT_TIMESTAMP - make_interval(secs => $4)
        RETURNING id`,
      [tenantId, deviceSn, COMMAND_MAX_SENDS, waitSeconds],
    ));
    const failed = returnedRows(await connection.query(
      `UPDATE device_commands SET status = 'failed', response_text = 'No answer from the terminal', executed_at = CURRENT_TIMESTAMP
        WHERE tenant_id = $1 AND device_sn = $2 AND status = 'sent' AND send_attempts >= $3
          AND COALESCE(sent_at, created_at) < CURRENT_TIMESTAMP - make_interval(secs => $4)
        RETURNING device_id, user_id, command_type, cmd_id`,
      [tenantId, deviceSn, COMMAND_MAX_SENDS, waitSeconds],
    ));
    if (resent.length) this.logger.warn(`Terminal ${deviceSn} did not answer ${resent.length} command(s): sending them again`);
    for (const row of failed) {
      if (row.command_type === 'SYNC_TEMPLATE') await this.recordDeliveryAnswer(connection, row.device_id, row.cmd_id, null);
      else if (row.user_id) await this.refreshEmployeeSyncStatus(connection, row.device_id, row.user_id);
    }
  }

  /**
   * Gets pending commands for device polling /iclock/getrequest
   */
  async getPendingCommands(tenantId: string, deviceSn: string): Promise<string> {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);
    await this.resendUnanswered(connection, tenantId, deviceSn);

    const commands = await connection.query(`
      SELECT id, cmd_id, command_content FROM device_commands
      WHERE tenant_id = $1 AND device_sn = $2 AND status = 'pending'
      ORDER BY created_at ASC
      LIMIT 10
    `, [tenantId, deviceSn]);

    if (!commands || commands.length === 0) {
      // Idle terminal: time for its periodic check for employees deleted on it?
      await this.scheduleUserCheckIfDue(tenantId, deviceSn).catch(() => undefined);
      return 'OK';
    }

    const commandLines: string[] = [];
    const commandIds: string[] = [];

    for (const cmd of commands) {
      commandLines.push(`C:${cmd.cmd_id}:${cmd.command_content}`);
      commandIds.push(cmd.id);
    }

    // Mark commands as sent
    await connection.query(
      `UPDATE device_commands SET status = 'sent', sent_at = CURRENT_TIMESTAMP, send_attempts = send_attempts + 1 WHERE id = ANY($1::uuid[])`,
      [commandIds],
    );
    // Live sync queue: these employees are now on their way to the terminal.
    const sent = await connection.query(
      `SELECT DISTINCT device_id, user_id FROM device_commands WHERE id = ANY($1::uuid[])`,
      [commandIds],
    );
    for (const deviceId of new Set<string>((sent ?? []).map((r: any) => r.device_id).filter(Boolean))) {
      this.devicesGateway.emitSyncQueueChanged(tenantId, {
        deviceId,
        userIds: sent.filter((r: any) => r.device_id === deviceId && r.user_id).map((r: any) => r.user_id),
      });
    }

    return commandLines.join('\n');
  }

  /**
   * Handles device response from /iclock/devicecmd
   */
  async markCommandResult(tenantId: string, deviceSn: string, rawBody: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    // An answer to INFO carries the terminal's parameters on the lines after "ID=..&Return=0&CMD=INFO".
    const infoAnswer = /(^|&)\s*CMD=INFO\b/im.test(rawBody);
    if (infoAnswer) await this.recordBioSupport(tenantId, deviceSn, parseBioSupport(rawBody));
    const lines = rawBody.split('\n').filter((l) => l.trim().length > 0 && (!infoAnswer || /^\s*ID=/i.test(l)));
    const answered: Array<{ device_id: string; user_id: string | null }> = [];

    for (const raw of lines) {
      const line = raw.trim();
      const params: Record<string, string> = {};
      line.split('&').forEach((part) => {
        const eq = part.indexOf('=');
        if (eq > 0) params[part.slice(0, eq).trim().toUpperCase()] = part.slice(eq + 1).trim();
      });

      const cmdId = params['ID'];
      const parsedReturn = parseInt(params['RETURN'] || '-1', 10);
      const returnCode = Number.isFinite(parsedReturn) ? parsedReturn : -1;

      // One answer that cannot be read (or fails to save) must not lose the others in the same post.
      if (!cmdId || !/^\d+$/.test(cmdId)) {
        if (line) this.logger.warn(`Terminal ${deviceSn}: unreadable command answer "${line.slice(0, 120)}"`);
        continue;
      }
      try {
        const updated = returnedRows(await connection.query(`
          UPDATE device_commands
          SET status = CASE WHEN command_type IN ('CHECK_USERS', 'READ_ENROLLMENTS', 'READ_INFO') AND $2::int >= 0 THEN 'completed' ELSE $1 END,
              return_code = $2, response_text = $3, executed_at = CURRENT_TIMESTAMP
          WHERE tenant_id = $4 AND device_sn = $5 AND cmd_id = $6 AND status IN ('pending', 'sent')
          RETURNING id, device_id, user_id, command_type, reported_pins, cmd_id
        `, [
          returnCode === 0 ? 'completed' : 'failed',
          returnCode,
          line,
          tenantId,
          deviceSn,
          parseInt(cmdId, 10),
        ]));
        for (const row of updated) {
          // The enrollments came in on /iclock/querydata (saved there); the count needs nothing more.
          if (row.command_type === 'READ_ENROLLMENTS' || row.command_type === 'READ_INFO') continue;
          if (row.command_type === 'SYNC_TEMPLATE') {
            await this.recordDeliveryAnswer(connection, row.device_id, row.cmd_id, returnCode);
            answered.push(row);
            continue;
          }
          if (row.command_type === 'CHECK_USERS') {
            // The terminal's user list is complete: send again the employees deleted on it.
            await this.reconcileDeviceUsers(connection, tenantId, row, returnCode);
            continue;
          }
          if (row.user_id) await this.refreshEmployeeSyncStatus(connection, row.device_id, row.user_id);
          answered.push(row);
        }
      } catch (e) {
        this.logger.error(`Terminal ${deviceSn}: could not record the answer "${line.slice(0, 120)}": ${(e as Error)?.message ?? e}`);
      }
    }

    // Live sync queue: the terminal accepted or refused these employees.
    for (const deviceId of new Set(answered.map((r) => r.device_id))) {
      this.devicesGateway.emitSyncQueueChanged(tenantId, {
        deviceId,
        userIds: answered.flatMap((r) => (r.device_id === deviceId && r.user_id ? [r.user_id] : [])),
      });
    }

    return 'OK';
  }

  /**
   * The employee's state on a terminal (device_users.sync_status) follows the terminal's answers:
   * synced when the user and the door permission were accepted, failed (with the reason) when one
   * was refused, pending while waiting.
   */
  private async refreshEmployeeSyncStatus(connection: DataSource, deviceId: string, userId: string): Promise<void> {
    const commands = await connection.query(
      `SELECT user_id, command_type, status, return_code, created_at, executed_at FROM device_commands
       WHERE device_id = $1 AND user_id = $2 AND status <> 'replaced' ORDER BY created_at DESC LIMIT 10`,
      [deviceId, userId],
    );
    const [item] = summarizeSyncQueue([{ user_id: userId, full_name: '', biometric_pin: null }], commands).items;
    const status = item.state === 'done' ? 'synced' : item.state === 'failed' ? 'failed' : 'pending';
    await connection.query(
      `UPDATE device_users SET sync_status = $1::varchar, sync_error = $2,
         last_synced_at = CASE WHEN $1::varchar = 'synced' THEN CURRENT_TIMESTAMP ELSE last_synced_at END,
         updated_at = CURRENT_TIMESTAMP
       WHERE device_id = $3 AND user_id = $4`,
      [status, item.reason, deviceId, userId],
    );
  }

  /** Sync queue of a terminal: every employee on it and whether the terminal accepted them. */
  async getSyncQueue(tenantId: string, deviceId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);
    const device = await this.getDeviceById(tenantId, deviceId);
    if (!device) throw new NotFoundException('Device not found');

    const employees = await connection.query(
      `SELECT du.user_id, u.full_name, u.biometric_pin
       FROM device_users du JOIN users u ON u.id = du.user_id
       WHERE du.device_id = $1 AND du.is_active = true
       ORDER BY u.full_name`,
      [deviceId],
    );
    const commands = await connection.query(
      `SELECT user_id, command_type, status, return_code, created_at, executed_at FROM device_commands
       WHERE device_id = $1 AND status <> 'replaced'
       ORDER BY created_at DESC LIMIT 2000`,
      [deviceId],
    );
    const [lastCheck] = await connection.query(
      `SELECT status, return_code, missing_count, created_at, executed_at FROM device_commands
       WHERE device_id = $1 AND command_type = 'CHECK_USERS' AND status <> 'replaced'
       ORDER BY created_at DESC LIMIT 1`,
      [deviceId],
    );
    return {
      device: { id: device.id, name: device.name, serialNumber: device.serial_number, status: device.status, lastHeartbeatAt: device.last_heartbeat_at ?? null },
      ...summarizeSyncQueue(employees, commands),
      check: lastCheck && lastCheck.status ? userCheckState(lastCheck) : null,
    };
  }

  /**
   * A device that registered itself talks ZKTeco ADMS (it calls us over HTTP): PUSH 2.x on
   * attendance firmware, Security PUSH 3.x on access-control firmware (DeviceType=acc). "zkteco"
   * is the other way, our server calling the device on TCP port 4370, which ADMS devices behind a
   * router cannot answer. Recorded from each handshake.
   */
  async recordPushProtocol(tenantId: string, deviceId: string | undefined, info?: { pushver?: string; deviceType?: string }) {
    if (!deviceId) return;
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    const pushVersion = info?.pushver ? String(info.pushver).slice(0, 20) : null;
    const deviceType = info?.deviceType ? String(info.deviceType).toLowerCase().slice(0, 10) : null;
    await connection.query(
      `UPDATE biometric_devices
       SET protocol = 'adms',
           push_version = COALESCE($2, push_version),
           push_device_type = COALESCE($3, push_device_type)
       WHERE id = $1
         AND (protocol IS DISTINCT FROM 'adms'
              OR push_version IS DISTINCT FROM COALESCE($2, push_version)
              OR push_device_type IS DISTINCT FROM COALESCE($3, push_device_type))`,
      [deviceId, pushVersion, deviceType],
    );
  }

  /**
   * Asks an attendance terminal for its parameters (fingerprint / face support and versions) while
   * it has not said what it can store; access-control terminals say it on every registry.
   */
  async askBioSupport(tenantId: string, device: any): Promise<void> {
    if (!device?.id || device.bio_support) return;
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    const [waiting] = await connection.query(
      `SELECT 1 FROM device_commands WHERE device_id = $1 AND command_type = 'READ_INFO' AND status IN ('pending', 'sent') LIMIT 1`,
      [device.id],
    );
    if (waiting) return;
    await this.queueCommand(tenantId, device.id, device.serial_number, 'READ_INFO', READ_INFO_COMMAND);
  }

  /** Sync summary of every terminal (Devices list column): counts and the access schedule. */
  async getSyncSummaries(tenantId: string) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);
    const employees = await connection.query(
      `SELECT du.device_id, du.user_id, u.full_name, u.biometric_pin
       FROM device_users du JOIN users u ON u.id = du.user_id
       WHERE du.tenant_id = $1 AND du.is_active = true`,
      [tenantId],
    );
    const commands = await connection.query(
      `SELECT device_id, user_id, command_type, status, return_code, created_at, executed_at FROM device_commands
       WHERE tenant_id = $1 AND status <> 'replaced'
       ORDER BY created_at DESC LIMIT 20000`,
      [tenantId],
    );
    const deviceIds = new Set<string>([...employees, ...commands].map((r: any) => r.device_id).filter(Boolean));
    const result: Record<string, { summary: ReturnType<typeof summarizeSyncQueue>['summary']; schedule: ReturnType<typeof summarizeSyncQueue>['schedule'] }> = {};
    for (const deviceId of deviceIds) {
      const q = summarizeSyncQueue(
        employees.filter((e: any) => e.device_id === deviceId),
        commands.filter((c: any) => c.device_id === deviceId),
      );
      result[deviceId] = { summary: q.summary, schedule: q.schedule };
    }
    return result;
  }

  /** Sends again only the employees the terminal refused. */
  async retryFailedSync(tenantId: string, deviceId: string) {
    const queue = await this.getSyncQueue(tenantId, deviceId);
    const failedIds = queue.items.filter((i) => i.state === 'failed').map((i) => i.userId);
    if (failedIds.length === 0) return { success: true, count: 0, message: 'Nothing failed on this device' };

    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    const device = await this.getDeviceById(tenantId, deviceId);
    const users = await connection.query(
      `SELECT id, full_name, email, phone, biometric_pin FROM users WHERE id = ANY($1::uuid[]) AND is_active = true AND is_employee = true`,
      [failedIds],
    );
    await connection.query(
      `UPDATE device_commands SET status = 'replaced' WHERE device_id = $1 AND user_id = ANY($2::uuid[]) AND status IN ('pending', 'sent', 'failed')`,
      [deviceId, failedIds],
    );
    if (queue.schedule?.state === 'failed') {
      await this.queueCommand(tenantId, deviceId, device.serial_number, 'TIMEZONE', ALL_DAY_TIMEZONE_COMMAND);
    }
    const count = await this.queueEmployees(connection, tenantId, device, users);
    this.devicesGateway.emitSyncQueueChanged(tenantId, { deviceId, userIds: failedIds });
    return { success: true, count, message: `Sending ${count} employee(s) to ${device.name} again` };
  }

  // ── Employees deleted on the terminal ─────────────────────────────────────────

  /**
   * Asks the terminal for its user list (CHECK_USERS); employees we synced that it no longer has
   * are sent again when it answers (markCommandResult -> reconcileDeviceUsers). Access-control
   * terminals (Security PUSH) only: attendance terminals report deletions in their operation log.
   * Skipped when a check is already waiting or ran in the last 10 minutes, unless [force].
   */
  async checkDeviceUsers(tenantId: string, deviceId: string, opts: { force?: boolean } = {}) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);
    const device = await this.getDeviceById(tenantId, deviceId);
    if (!device) throw new NotFoundException('Device not found');
    if (!device.is_authorized) throw new BadRequestException('Authorize the device first');
    if (String(device.push_device_type ?? '').toLowerCase() !== 'acc') {
      return { success: true, queued: false, message: 'This device reports deleted users itself; nothing to check' };
    }
    const [open] = await connection.query(
      `SELECT id, status, created_at FROM device_commands
       WHERE device_id = $1 AND command_type = 'CHECK_USERS' AND status IN ('pending', 'sent') ORDER BY created_at DESC LIMIT 1`,
      [deviceId],
    );
    if (open && open.id) return { success: true, queued: false, message: 'A check is already waiting for the device' };
    if (!opts.force) {
      const [last] = await connection.query(
        `SELECT created_at FROM device_commands WHERE device_id = $1 AND command_type = 'CHECK_USERS' ORDER BY created_at DESC LIMIT 1`,
        [deviceId],
      );
      if (last?.created_at && Date.now() - new Date(last.created_at).getTime() < USER_CHECK_MIN_GAP_MS) {
        return { success: true, queued: false, message: 'The device was checked a few minutes ago' };
      }
    }
    await this.queueCommand(tenantId, deviceId, device.serial_number, 'CHECK_USERS', CHECK_USERS_COMMAND);
    // With the users, the fingerprints, faces and palms enrolled on the terminal are read again, so an
    // enrollment the server missed (or made while it was unreachable) shows on the employee.
    await this.queueCommand(tenantId, deviceId, device.serial_number, 'READ_ENROLLMENTS', READ_ENROLLMENTS_COMMAND);
    this.devicesGateway.emitSyncQueueChanged(tenantId, { deviceId, userIds: [] });
    return { success: true, queued: true, message: `Checking which employees and enrollments are on ${device.name}` };
  }

  /**
   * Called on each idle command poll: a terminal not checked for 6 hours gets a check (looked at
   * at most every 10 minutes per terminal, so the 5-second polls stay one query).
   */
  async scheduleUserCheckIfDue(tenantId: string, deviceSn: string, now = Date.now()): Promise<void> {
    const key = `${tenantId}:${deviceSn}`;
    const probed = this.checkProbes.get(key) ?? 0;
    if (now - probed < USER_CHECK_MIN_GAP_MS) return;
    this.checkProbes.set(key, now);
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    const [device] = await connection.query(
      `SELECT d.id, d.is_authorized, d.push_device_type,
              (SELECT max(c.created_at) FROM device_commands c WHERE c.device_id = d.id AND c.command_type = 'CHECK_USERS') AS last_check,
              (SELECT count(*)::int FROM device_users du WHERE du.device_id = d.id AND du.is_active = true AND du.sync_status = 'synced') AS synced
         FROM biometric_devices d WHERE d.tenant_id = $1 AND d.serial_number = $2`,
      [tenantId, deviceSn],
    );
    if (!device || !device.id || !device.is_authorized || String(device.push_device_type ?? '').toLowerCase() !== 'acc') return;
    if (!Number(device.synced)) return;
    if (device.last_check && now - new Date(device.last_check).getTime() < USER_CHECK_INTERVAL_MS) return;
    await this.checkDeviceUsers(tenantId, device.id);
  }

  /** A terminal that reconnects (restart, power cut, reset) is checked at once. */
  async checkUsersOnReconnect(tenantId: string, deviceId: string | undefined): Promise<void> {
    if (!deviceId) return;
    try {
      await this.checkDeviceUsers(tenantId, deviceId);
    } catch {
      // An unauthorized or unknown device is not checked.
    }
  }

  /**
   * PINs from the terminal's answer to CHECK_USERS (POST /iclock/querydata, one or more packets),
   * kept on the check command until the terminal reports how many users it sent.
   */
  async recordQueriedUsers(tenantId: string, deviceSn: string, cmdId: string | null | undefined, pins: string[]): Promise<void> {
    if (!pins.length) return;
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    const id = cmdId && /^\d+$/.test(cmdId) ? parseInt(cmdId, 10) : null;
    await connection.query(
      `UPDATE device_commands SET reported_pins = ARRAY(SELECT DISTINCT unnest(COALESCE(reported_pins, '{}'::text[]) || $3::text[]))
        WHERE id = (SELECT id FROM device_commands
                     WHERE tenant_id = $1 AND device_sn = $2 AND command_type = 'CHECK_USERS' AND status IN ('pending', 'sent')
                       AND ($4::int IS NULL OR cmd_id = $4::int)
                     ORDER BY created_at DESC LIMIT 1)`,
      [tenantId, deviceSn, pins, id],
    );
  }

  /** The check's answer is in: employees synced to the terminal but missing from it are sent again. */
  private async reconcileDeviceUsers(connection: DataSource, tenantId: string, cmd: any, count: number): Promise<void> {
    const deviceId = cmd.device_id;
    const reported: string[] = Array.isArray(cmd.reported_pins) ? cmd.reported_pins.map(String) : [];
    if (!checkAnswerComplete(reported, count)) {
      // Failed or incomplete answer (a lost packet): nobody is treated as deleted.
      this.devicesGateway.emitSyncQueueChanged(tenantId, { deviceId, userIds: [] });
      return;
    }
    const synced = await connection.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.biometric_pin
         FROM device_users du JOIN users u ON u.id = du.user_id
        WHERE du.device_id = $1 AND du.is_active = true AND du.sync_status = 'synced'
          AND u.is_active = true AND u.is_employee = true`,
      [deviceId],
    );
    const missing = missingFromDevice(synced ?? [], reported);
    await connection.query(`UPDATE device_commands SET missing_count = $2 WHERE id = $1`, [cmd.id, missing.length]);
    if (missing.length) {
      const device = await this.getDeviceById(tenantId, deviceId);
      if (device) await this.queueEmployees(connection, tenantId, device, missing, 'RESYNC_USER');
    }
    this.devicesGateway.emitSyncQueueChanged(tenantId, { deviceId, userIds: missing.map((u: any) => u.id) });
  }

  /** Attendance terminals (PUSH 2.x) log a deleted user (OPLOG 9): that employee is sent again. */
  async resyncDeletedPins(tenantId: string, deviceId: string, pins: string[]): Promise<number> {
    if (!pins.length) return 0;
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    const users = await connection.query(
      `SELECT u.id, u.full_name, u.email, u.phone, u.biometric_pin
         FROM device_users du JOIN users u ON u.id = du.user_id
        WHERE du.device_id = $1 AND du.is_active = true AND u.is_active = true AND u.is_employee = true
          AND u.biometric_pin = ANY($2::text[])`,
      [deviceId, pins],
    );
    if (!users?.length) return 0;
    const device = await this.getDeviceById(tenantId, deviceId);
    if (!device) return 0;
    const count = await this.queueEmployees(connection, tenantId, device, users, 'RESYNC_USER');
    this.devicesGateway.emitSyncQueueChanged(tenantId, { deviceId, userIds: users.map((u: any) => u.id) });
    return count;
  }

  /**
   * Saves biometric template pushed by physical terminal and updates employee flags.
   */
  async saveBiometricTemplate(
    tenantId: string,
    deviceSn: string,
    pin: string,
    fid: string,
    templateType: 'fingerprint' | 'face' | 'palm',
    templateData: string,
    metadata?: TemplateMeta,
  ) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);

    // Find user by biometric PIN or enrollment number
    let userRow = await connection.query(
      `SELECT id, full_name FROM users WHERE biometric_pin = $1 LIMIT 1`,
      [pin],
    );

    if (!userRow || userRow.length === 0) {
      // Fallback check device_users
      const du = await connection.query(
        `SELECT user_id FROM device_users WHERE enrollment_number = $1 LIMIT 1`,
        [pin],
      );
      if (du && du.length > 0) {
        userRow = await connection.query(`SELECT id, full_name FROM users WHERE id = $1`, [du[0].user_id]);
      }
    }

    const userId = userRow && userRow.length > 0 ? userRow[0].id : null;
    const fingerId = parseInt(fid || '0', 10) || 0;
    const meta: TemplateMeta = { ...(metadata ?? {}) };
    const [source] = await connection.query(
      `SELECT id, push_device_type, bio_support FROM biometric_devices WHERE tenant_id = $1 AND serial_number = $2 LIMIT 1`,
      [tenantId, deviceSn],
    );
    // Attendance terminals send fingerprints and faces without their algorithm version: it is the
    // version the terminal reported for that kind (FPVersion, FaceVersion), needed to load it elsewhere.
    if (!meta.majorVer && source?.bio_support?.versions) {
      const type = meta.type ?? (templateType === 'fingerprint' ? 1 : templateType === 'face' ? 2 : 8);
      const v = source.bio_support.versions[String(type)];
      if (v) meta.majorVer = String(v).split('.')[0];
    }
    const [existing] = await connection.query(
      `SELECT id, template_data FROM biometric_templates WHERE tenant_id = $1 AND pin = $2 AND finger_id = $3 AND template_type = $4`,
      [tenantId, pin, fingerId, templateType],
    );
    const changed = !existing || existing.template_data !== templateData;
    // A terminal we sent this template to may report it back in its own encoding: that is not a new
    // enrollment, and sending it on again would bounce it between terminals.
    let echo = false;
    if (existing && changed && source?.id) {
      const [sent] = await connection.query(
        `SELECT 1 FROM biometric_template_deliveries WHERE template_id = $1 AND device_id = $2 AND status IN ('queued', 'done') LIMIT 1`,
        [existing.id, source.id],
      );
      echo = !!sent;
    }

    // Save in biometric_templates
    let templateId: string | null = existing?.id ?? null;
    if (!echo) {
      const saved = await connection.query(`
        INSERT INTO biometric_templates (
          tenant_id, user_id, pin, finger_id, template_type, template_data, template_size, source_device_sn,
          biodata_type, major_ver, minor_ver, template_format, template_index, source_device_type
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        ON CONFLICT (tenant_id, pin, finger_id, template_type) DO UPDATE SET
          user_id = COALESCE(EXCLUDED.user_id, biometric_templates.user_id),
          template_data = $6,
          template_size = $7,
          source_device_sn = $8,
          biodata_type = COALESCE($9, biometric_templates.biodata_type),
          major_ver = COALESCE($10, biometric_templates.major_ver),
          minor_ver = COALESCE($11, biometric_templates.minor_ver),
          template_format = COALESCE($12, biometric_templates.template_format),
          template_index = COALESCE($13, biometric_templates.template_index),
          source_device_type = COALESCE($14, biometric_templates.source_device_type),
          updated_at = CASE WHEN biometric_templates.template_data IS DISTINCT FROM $6 THEN CURRENT_TIMESTAMP ELSE biometric_templates.updated_at END
        RETURNING id
      `, [
        tenantId,
        userId,
        pin,
        fingerId,
        templateType,
        templateData,
        templateData.length,
        deviceSn,
        meta.type ?? null,
        meta.majorVer ?? null,
        meta.minorVer ?? null,
        meta.format ?? null,
        meta.index != null && /^\d+$/.test(String(meta.index)) ? Number(meta.index) : null,
        source?.push_device_type ? String(source.push_device_type).toLowerCase() : null,
      ]);
      templateId = returnedRows(saved)[0]?.id ?? templateId;
    }

    if (userId) {
      // Update flags on users table
      const flagCol = templateType === 'fingerprint'
        ? 'has_fingerprint'
        : templateType === 'face'
        ? 'has_face'
        : 'has_palm';

      await connection.query(`UPDATE users SET ${flagCol} = true WHERE id = $1`, [userId]);

      // Update flags on device_users: the terminal that reported the enrollment has the employee.
      // Only that one: the others get the template (and are marked synced) when they accept it.
      await connection.query(`
        UPDATE device_users
        SET ${flagCol} = true,
            sync_status = 'synced',
            last_synced_at = CURRENT_TIMESTAMP
        WHERE tenant_id = $1 AND user_id = $2 AND ($3::uuid IS NULL OR device_id = $3::uuid)
      `, [tenantId, userId, source?.id ?? null]);

      // Emit live WebSocket notification for employee detail view & /devices
      this.devicesGateway.emitBiometricEnrolled(tenantId, {
        userId,
        fullName: userRow[0].full_name,
        pin,
        templateType,
        deviceSn,
        timestamp: new Date(),
      });

      // Enroll once, punch everywhere: a new enrollment goes to the other terminals of the
      // employee's company and branch. Never fails the enrollment itself.
      if (changed && !echo && templateId) {
        await this.shareTemplates(connection, tenantId, { templateIds: [templateId], excludeDeviceId: source?.id ?? null })
          .catch((e) => this.logger.error(`Could not send the new enrollment of PIN ${pin} to other terminals: ${(e as Error)?.message ?? e}`));
      }
    }

    return true;
  }

  /**
   * Sends stored templates (fingerprints, faces, palms) to terminals, so an employee enrolled on one
   * terminal can punch on the others. Without deviceIds the terminals are the employee's company and
   * branch (a terminal with no company or branch counts as shared); with deviceIds, exactly those
   * (an administrator's choice, any branch). The employee is put on a terminal first when missing.
   * A template already sent to a terminal is sent again only when it changed; one that cannot work
   * there is recorded as skipped with the reason. Returns what was done per terminal.
   */
  async shareTemplates(
    connection: DataSource,
    tenantId: string,
    opts: { templateIds?: string[]; userId?: string; deviceIds?: string[] | null; excludeDeviceId?: string | null; force?: boolean },
  ): Promise<Array<{ deviceId: string; deviceName: string; queued: number; skipped: Array<{ templateType: string; reason: string }> }>> {
    const where = opts.templateIds?.length ? 't.id = ANY($2::uuid[])' : 't.user_id = $2';
    const templates = await connection.query(
      `SELECT t.*, u.id AS employee_id, u.full_name, u.biometric_pin, u.company_id AS user_company_id, u.branch_id AS user_branch_id
         FROM biometric_templates t JOIN users u ON u.id = t.user_id
        WHERE t.tenant_id = $1 AND ${where} AND u.is_active = true
        ORDER BY t.template_type, t.finger_id`,
      [tenantId, opts.templateIds?.length ? opts.templateIds : opts.userId],
    );
    const results: Array<{ deviceId: string; deviceName: string; queued: number; skipped: Array<{ templateType: string; reason: string }> }> = [];
    if (!templates?.length) return results;

    const byUser = new Map<string, any[]>();
    for (const t of templates) byUser.set(t.employee_id, [...(byUser.get(t.employee_id) ?? []), t]);

    for (const [userId, list] of byUser) {
      const first = list[0];
      const devices = opts.deviceIds?.length
        ? await connection.query(
          `SELECT * FROM biometric_devices WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND is_authorized = true AND COALESCE(is_active, true) = true`,
          [tenantId, opts.deviceIds],
        )
        : await connection.query(
          `SELECT * FROM biometric_devices
            WHERE tenant_id = $1 AND is_authorized = true AND COALESCE(is_active, true) = true
              AND ($2::uuid IS NULL OR company_id IS NULL OR company_id = $2::uuid)
              AND ($3::uuid IS NULL OR branch_id IS NULL OR branch_id = $3::uuid)
              AND ($4::uuid IS NULL OR id <> $4::uuid)`,
          [tenantId, first.user_company_id ?? null, first.user_branch_id ?? null, opts.excludeDeviceId ?? null],
        );
      for (const device of devices ?? []) {
        if (opts.excludeDeviceId && device.id === opts.excludeDeviceId) continue;
        const r = { deviceId: device.id as string, deviceName: device.name as string, queued: 0, skipped: [] as Array<{ templateType: string; reason: string }> };
        // Only what this terminal can store: a fingerprint-only terminal gets no face, a terminal
        // without a palm reader no palm.
        const plan: Array<{ t: any; cmd: { content: string } | { skip: string } }> = [];
        for (const t of list) {
          const takes = terminalTakes(t, device);
          if (takes === 'not_taken') {
            await connection.query(
              `DELETE FROM biometric_template_deliveries WHERE template_id = $1 AND device_id = $2 AND status <> 'done'`,
              [t.id, device.id],
            );
            continue;
          }
          const [done] = await connection.query(
            `SELECT status, template_updated_at FROM biometric_template_deliveries WHERE template_id = $1 AND device_id = $2`,
            [t.id, device.id],
          );
          const current = done && (done.status === 'queued' || done.status === 'done') && done.template_updated_at
            && new Date(done.template_updated_at).getTime() === new Date(t.updated_at).getTime();
          if (current && !opts.force) continue;
          plan.push({ t, cmd: takes ?? templateCommand(t, device) });
        }
        if (!plan.length) continue;
        // The employee must be on the terminal before a template can be attached to them.
        if (plan.some((p) => 'content' in p.cmd)) {
          const [onDevice] = await connection.query(
            `SELECT 1 FROM device_users WHERE device_id = $1 AND user_id = $2 AND is_active = true LIMIT 1`,
            [device.id, userId],
          );
          if (!onDevice) {
            await this.queueEmployees(connection, tenantId, device, [{ id: userId, full_name: first.full_name, biometric_pin: first.biometric_pin }], 'SYNC_USER', false);
          }
        }
        for (const { t, cmd } of plan) {
          if ('skip' in cmd) {
            r.skipped.push({ templateType: t.template_type, reason: cmd.skip });
            await this.recordDelivery(connection, t, device.id, userId, { status: 'skipped', reason: cmd.skip, cmdId: null });
            continue;
          }
          const cmdId = await this.queueCommand(tenantId, device.id, device.serial_number, 'SYNC_TEMPLATE', cmd.content, undefined, userId);
          await this.recordDelivery(connection, t, device.id, userId, { status: 'queued', reason: null, cmdId });
          r.queued++;
        }
        results.push(r);
        this.devicesGateway.emitSyncQueueChanged(tenantId, { deviceId: device.id, userIds: [userId] });
      }
    }
    return results;
  }

  private async recordDelivery(
    connection: DataSource, t: any, deviceId: string, userId: string,
    d: { status: 'queued' | 'skipped'; reason: string | null; cmdId: number | null },
  ) {
    await connection.query(
      `INSERT INTO biometric_template_deliveries (template_id, device_id, user_id, status, cmd_id, reason, template_updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (template_id, device_id) DO UPDATE SET
         status = EXCLUDED.status, cmd_id = EXCLUDED.cmd_id, reason = EXCLUDED.reason, return_code = NULL,
         template_updated_at = EXCLUDED.template_updated_at, updated_at = now()`,
      [t.id, deviceId, userId, d.status, d.cmdId, d.reason, t.updated_at],
    );
  }

  /**
   * What a terminal says it can store (Security PUSH registry and options, an attendance terminal's
   * INFO): saved when it changes, and then the templates it can now take are sent to it.
   */
  async recordBioSupport(tenantId: string, deviceSn: string, support: BioSupport | null): Promise<void> {
    if (!support) return;
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    const [device] = await connection.query(
      `SELECT * FROM biometric_devices WHERE tenant_id = $1 AND serial_number = $2 LIMIT 1`,
      [tenantId, deviceSn],
    );
    if (!device) return;
    const before = device.bio_support ? JSON.stringify({ types: device.bio_support.types, versions: device.bio_support.versions }) : null;
    const next = JSON.stringify({ types: support.types, versions: support.versions });
    if (before === next) return;
    await connection.query(`UPDATE biometric_devices SET bio_support = $2::jsonb WHERE id = $1`, [device.id, next]);
    this.logger.log(`Terminal ${deviceSn} reads biodata types ${support.types.join(', ') || 'none'}`);
    if (device.is_authorized) await this.resyncDeviceTemplates(connection, tenantId, { ...device, bio_support: support });
  }

  /**
   * After a terminal's capabilities change: the templates of its company and branch (and those an
   * administrator sent it) are checked again against what it can store; what it can take is sent.
   */
  async resyncDeviceTemplates(connection: DataSource, tenantId: string, device: any): Promise<void> {
    const rows = await connection.query(
      `SELECT t.id FROM biometric_templates t JOIN users u ON u.id = t.user_id
        WHERE t.tenant_id = $1 AND u.is_active = true
          AND (t.source_device_sn IS NULL OR t.source_device_sn <> $2)
          AND ((($3::uuid IS NULL OR u.company_id IS NULL OR u.company_id = $3::uuid)
                AND ($4::uuid IS NULL OR u.branch_id IS NULL OR u.branch_id = $4::uuid))
               OR EXISTS (SELECT 1 FROM biometric_template_deliveries d WHERE d.template_id = t.id AND d.device_id = $5))`,
      [tenantId, device.serial_number, device.company_id ?? null, device.branch_id ?? null, device.id],
    );
    if (!rows?.length) return;
    await this.shareTemplates(connection, tenantId, { templateIds: rows.map((r: any) => r.id), deviceIds: [device.id] });
  }

  /** An administrator sends an employee's templates: to their branch's terminals, or to the ones chosen. */
  async shareUserTemplates(tenantId: string, userId: string, deviceIds?: string[] | null) {
    const connection = await this.databaseService.getTenantConnectionById(tenantId);
    await this.ensureBiometricTables(connection);
    const [user] = await connection.query(`SELECT id FROM users WHERE id = $1`, [userId]);
    if (!user) throw new NotFoundException('Employee not found');
    const results = await this.shareTemplates(connection, tenantId, { userId, deviceIds: deviceIds?.length ? deviceIds : null, force: !!deviceIds?.length });
    const queued = results.reduce((n, r) => n + r.queued, 0);
    const skipped = results.reduce((n, r) => n + r.skipped.length, 0);
    return {
      results,
      message: results.length === 0
        ? 'No fingerprint, face or palm to send yet, or no terminal to send it to'
        : `${queued} template(s) queued to ${results.length} terminal(s)${skipped ? `, ${skipped} need enrolling on the terminal` : ''}`,
    };
  }
}

/** What a terminal reports with a template (see enrollments.ts). */
export interface TemplateMeta {
  type?: number | null;
  majorVer?: string | null;
  minorVer?: string | null;
  format?: string | null;
  index?: string | null;
}
