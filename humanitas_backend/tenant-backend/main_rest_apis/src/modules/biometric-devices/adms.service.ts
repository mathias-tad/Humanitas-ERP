import { createHmac } from 'crypto';
import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { BiometricDevicesService } from './biometric-devices.service';
import { deletedPinsFromOperlog, pinsFromUserTable } from './sync-queue';
import { ENROLLMENT_TABLES, bioSupportFromInfo, parseBioSupport, parseEnrollments } from './enrollments';
import { DatabaseService } from '../database/database.service';
import { AttendanceGateway } from '../attendance/attendance.gateway';
import { AttendanceService } from '../attendance/attendance.service';
import { deviceTimeToDate, getCompanyTimezone } from '../attendance/attendance.helpers';

export interface ResolvedTenantInfo {
  tenantId: string;
  tenantSlug: string;
  databaseName: string;
}

/** What the device says about itself on the handshake (/iclock/cdata?options=all&pushver=...&DeviceType=...). */
export interface HandshakeInfo {
  pushver?: string;
  deviceType?: string;
}

/** A recognised punch read from a device upload, before it is matched to an employee. */
interface RawPunch {
  pin: string;
  time: string;
  raw: string;
}

/**
 * Access-control events (Security PUSH rtlog "event" codes) that mean the person was verified and
 * let through. Everything else (alarms, door states, denied, unregistered, expired...) is not a punch.
 */
export const ACCESS_GRANTED_EVENTS = new Set(['0', '1', '2', '3', '4', '5', '14', '15', '16', '17', '18', '19']);

/**
 * True for devices speaking ZKTeco's Security PUSH protocol (access-control firmware, e.g.
 * SpeedFace / ProFace / InBio, DeviceType=acc): they register through /iclock/registry and read
 * their configuration from /iclock/push. Attendance devices (DeviceType=att, PUSH 2.x) take the
 * classic "GET OPTION FROM" handshake.
 */
export function isSecurityPush(info?: HandshakeInfo): boolean {
  return String(info?.deviceType ?? '').toLowerCase() === 'acc';
}

/** Splits "key=value<TAB>key=value" (one record per line) into lower-case keys. */
export function parseKeyValueLine(line: string): Record<string, string> {
  const kv: Record<string, string> = {};
  for (const part of line.split('\t')) {
    const eq = part.indexOf('=');
    if (eq > 0) kv[part.slice(0, eq).trim().toLowerCase()] = part.slice(eq + 1).trim();
  }
  return kv;
}

/**
 * Access-control event log (POST /iclock/cdata?table=rtlog): one event per line, e.g.
 * "time=2026-12-12 08:01:15<TAB>pin=1001<TAB>cardno=0<TAB>eventaddr=1<TAB>event=0<TAB>inoutstatus=0<TAB>verifytype=15<TAB>index=12".
 * Only granted events of a known person count as punches.
 */
export function parseRtlog(body: string): RawPunch[] {
  const out: RawPunch[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const kv = parseKeyValueLine(line);
    const pin = kv['pin'] ?? '';
    if (!pin || pin === '0' || !kv['time']) continue;
    if (kv['event'] !== undefined && !ACCESS_GRANTED_EVENTS.has(kv['event'])) continue;
    out.push({ pin, time: kv['time'], raw: line.trim() });
  }
  return out;
}

/** Attendance log (POST /iclock/cdata?table=ATTLOG): "PIN<TAB>yyyy-mm-dd hh:mm:ss<TAB>status<TAB>verify...". */
export function parseAttlog(body: string): RawPunch[] {
  const out: RawPunch[] = [];
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t').map((p) => p.trim());
    if (parts.length < 2 || !parts[0]) continue;
    out.push({ pin: parts[0], time: parts[1], raw: line });
  }
  return out;
}

/** The parts of an incoming device request that tenant resolution reads. */
export interface DeviceRequestLike {
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown>;
  hostname?: string;
}

@Injectable()
export class AdmsService {
  private readonly logger = new Logger(AdmsService.name);
  /** Last warning per unknown terminal: a terminal polls every few seconds, the log gets one line per 10 minutes. */
  private readonly unknownWarned = new Map<string, number>();

  /** A terminal talks to us but matches no company (serial not registered, or another server's terminal). */
  private warnUnknown(sn: string | undefined, what: string, now = Date.now()) {
    const key = sn || '(no serial)';
    if (now - (this.unknownWarned.get(key) ?? 0) < 10 * 60 * 1000) return;
    this.unknownWarned.set(key, now);
    this.logger.warn(`Terminal ${key} (${what}) matches no company: register its serial number under Devices, or point it to the right server`);
  }

  constructor(
    private readonly devicesService: BiometricDevicesService,
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    @InjectDataSource() private readonly masterDataSource: DataSource,
    @Inject(forwardRef(() => AttendanceGateway))
    private readonly attendanceGateway: AttendanceGateway,
    @Inject(forwardRef(() => AttendanceService))
    private readonly attendanceService: AttendanceService,
  ) {}

  /**
   * Resolves tenant from request headers, host, query, or hardware serial registry.
   */
  async resolveTenant(req: DeviceRequestLike, sn?: string): Promise<ResolvedTenantInfo | null> {
    const headers = req.headers || {};
    const query = req.query || {};

    // 1. Direct explicit tenant headers (e.g. from Nginx reverse proxy)
    const slugHeader = (headers['x-tenant-slug'] || headers['tenant-slug'] || query['tenant_slug'] || query['tenant']) as string;
    if (slugHeader) {
      const tenant = await this.findTenantBySlugOrId(slugHeader);
      if (tenant) return tenant;
    }

    const idHeader = headers['x-tenant-id'] as string;
    if (idHeader) {
      const tenant = await this.findTenantBySlugOrId(idHeader);
      if (tenant) return tenant;
    }

    // 2. Parse subdomain from Host header
    // e.g. "acme.api.humanitas-erp.ziontech.tech" or "acme.api.humanitas.ziontech.tech:3001"
    const rawHost = (headers['host'] || req.hostname || '') as string;
    const hostname = rawHost.split(':')[0].toLowerCase();

    const baseDomain = (
      this.configService.get<string>('TENANT_API_DOMAIN') ||
      'api.humanitas-erp.ziontech.tech'
    ).toLowerCase();

    if (hostname.endsWith(`.${baseDomain}`)) {
      const extractedSlug = hostname.slice(0, -(baseDomain.length + 1));
      if (extractedSlug && extractedSlug !== 'api' && extractedSlug !== 'www') {
        const tenant = await this.findTenantBySlugOrId(extractedSlug);
        if (tenant) return tenant;
      }
    }

    // Also support local dev: e.g. "acme.localhost"
    if (hostname.endsWith('.localhost')) {
      const extractedSlug = hostname.slice(0, -('.localhost'.length));
      if (extractedSlug) {
        const tenant = await this.findTenantBySlugOrId(extractedSlug);
        if (tenant) return tenant;
      }
    }

    // 3. Fallback: Lookup tenant by device serial number from master device_registry
    if (sn) {
      const reg = await this.masterDataSource.query(
        `SELECT t.id, t.slug, t.database_name 
         FROM device_registry dr 
         JOIN tenants t ON dr.tenant_id = t.id 
         WHERE dr.serial_number = $1 AND t.is_active = true`,
        [sn],
      );
      if (reg && reg.length > 0) {
        return {
          tenantId: reg[0].id,
          tenantSlug: reg[0].slug,
          databaseName: reg[0].database_name,
        };
      }
    }

    return null;
  }

  private async findTenantBySlugOrId(identifier: string): Promise<ResolvedTenantInfo | null> {
    const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifier);
    const rows = await this.masterDataSource.query(
      isUUID
        ? `SELECT id, slug, database_name FROM tenants WHERE id = $1 AND is_active = true`
        : `SELECT id, slug, database_name FROM tenants WHERE slug = $1 AND is_active = true`,
      [identifier],
    );

    if (rows && rows.length > 0) {
      return {
        tenantId: rows[0].id,
        tenantSlug: rows[0].slug,
        databaseName: rows[0].database_name,
      };
    }
    return null;
  }

  /**
   * Handles initialization & handshake from ZKTeco ADMS device.
   * Path: /iclock/cdata?SN={sn}&options=all
   */
  async handleHandshake(
    sn: string,
    clientIp: string,
    tenantInfo: ResolvedTenantInfo | null,
    options?: string,
    info?: HandshakeInfo,
  ): Promise<string> {
    if (!sn) {
      this.logger.warn('ADMS handshake missing serial number');
      return 'FAIL';
    }

    if (!tenantInfo) {
      this.logger.warn(`ADMS Handshake attempt from SN: ${sn} could not resolve tenant`);
      return 'OK'; // Return OK to prevent device crash, but do not authorize
    }

    this.logger.log(`Device Handshake: SN=${sn}, Tenant=${tenantInfo.tenantSlug}, IP=${clientIp}`);

    // Self-register device if unknown, or update heartbeat if already registered
    const { device, isNew } = await this.devicesService.registerOrUpdateFromAdms(
      tenantInfo.tenantId,
      sn,
      clientIp,
    );
    // The protocol the device really speaks: ADMS, as PUSH 2.x (attendance) or Security PUSH 3.x
    // (access control), from the handshake (pushver, DeviceType).
    await this.devicesService.recordPushProtocol(tenantInfo.tenantId, device?.id, info);

    if (isNew) {
      this.logger.log(`Device ${sn} auto-registered for tenant ${tenantInfo.tenantSlug} (Pending Authorization)`);
    }

    // Zero-trust gate: only return full ADMS configuration if authorized by an administrator
    if (!device.is_authorized) {
      this.logger.warn(`Device ${sn} connected but is pending authorization by admin`);
      return 'OK';
    }

    // Access-control firmware (DeviceType=acc, PushOptionsFlag=1: SpeedFace, SenseFace...): the
    // option block in the format these terminals accept (as in the Tewos ZKTeco module that runs
    // them), plus PushProtVer and TableNameList; without those two the terminal keeps registering.
    if (isSecurityPush(info)) {
      // A terminal that reconnects (restart, reset) is checked for employees deleted on it.
      await this.devicesService.checkUsersOnReconnect(tenantInfo.tenantId, device.id);
      return this.accHandshake(sn, device);
    }
    // Attendance terminals say what they can store when asked (INFO).
    await this.devicesService.askBioSupport(tenantInfo.tenantId, device);

    // Device is authorized — return full ADMS push parameters
    const serverTime = Math.floor(Date.now() / 1000);
    return `GET OPTION FROM: ${sn}
Stamp=${serverTime}
OpStamp=${serverTime}
PhotoStamp=${serverTime}
ErrorDelay=30
Delay=30
TransTimes=00:00;14:05
TransInterval=1
TransFlag=1111000000
Realtime=1
Encrypt=0`;
  }

  /**
   * Handshake answer for access-control terminals (GET /iclock/cdata?options=all&DeviceType=acc).
   * CRLF line endings; ATTLOGStamp is the last upload (0 = send everything); TransTimes ends at the
   * current UTC time; TimeZone is the device's offset in hours (Ethiopia, +3, when not set).
   */
  accHandshake(sn: string, device: any, now = new Date()): string {
    const last = device?.last_sync_at ? new Date(device.last_sync_at).getTime() : 0;
    const stamp = Number.isFinite(last) && last > 0 ? Math.floor(last / 1000) : 0;
    const hhmm = now.toISOString().slice(11, 16);
    const tz = /^[+-]?\d{1,2}$/.test(String(device?.timezone ?? '').trim()) ? Number(device.timezone) : 3;
    return [
      `GET OPTION FROM: ${sn}`,
      `ATTLOGStamp=${stamp}`,
      'OPERLOGStamp=0',
      'ATTPHOTOStamp=0',
      'FPTemplateStamp=0',
      'ErrorDelay=60',
      'Delay=5',
      `TransTimes=00:00;${hhmm}`,
      'TransInterval=1',
      'TransFlag=TransData AttLog\tOpLog\tAttPhoto\tEnrollUser\tEnrollFP\tFPImag\tChgUser\tChgFP',
      `TimeZone=${tz}`,
      'Realtime=1',
      'PushProtVer=2.4.1',
      'TableNameList=ATTLOG,OPERLOG,ATTPHOTO,ENROLL_USER,ENROLL_FINGER,ENROLL_FACE,CHG_USER,CHG_FINGER,RTLOG,WORKCODE,USERINFO',
      '',
    ].join('\r\n');
  }

  private sessionId(tenantId: string, sn: string): string {
    const secret = this.configService.get<string>('ADMS_REGISTRY_SECRET') || this.configService.get<string>('JWT_SECRET') || 'humanitas-adms';
    const day = new Date().toISOString().slice(0, 10);
    return createHmac('sha256', secret).update(`session:${tenantId}:${sn}:${day}`).digest('hex').slice(0, 32).toUpperCase();
  }

  /**
   * Security PUSH configuration (GET/POST /iclock/push, and after "registry=ok" on the handshake):
   * how often to poll for commands, retry after errors, and upload users and events in real time.
   */
  pushConfig(tenantId: string, sn: string): string {
    return [
      'ServerVersion=3.1.2',
      'ServerName=HumanitasADMS',
      'PushVersion=3.1.2',
      'PushProtVer=3.1.2',
      'ErrorDelay=30',
      'RequestDelay=5',
      'TransTimes=00:00;14:00',
      'TransInterval=1',
      'TransTables=User Transaction',
      'Realtime=1',
      `SessionID=${this.sessionId(tenantId, sn)}`,
      'TimeoutSec=10',
      '',
    ].join('\r\n');
  }

  /**
   * POST /iclock/registry (Security PUSH): the device asks to be registered. An unknown device is
   * added as pending authorization (zero-trust); it gets its registry code only once an
   * administrator authorizes it, and 406 until then, so it keeps asking.
   */
  async registry(sn: string, clientIp: string, tenantInfo: ResolvedTenantInfo | null, body: string): Promise<string> {
    if (!sn || !tenantInfo) {
      this.logger.warn(`ADMS registry from SN=${sn || '?'} could not resolve tenant`);
      return '406';
    }
    const { device, isNew } = await this.devicesService.registerOrUpdateFromAdms(tenantInfo.tenantId, sn, clientIp);
    const name = /~?DeviceName=([^,\r\n]+)/i.exec(body)?.[1]?.trim();
    // Its parameters say which fingerprints, faces and palms it can store (MultiBioDataSupport...).
    await this.devicesService.recordBioSupport(tenantInfo.tenantId, sn, parseBioSupport(body));
    if (isNew) this.logger.log(`Device ${sn}${name ? ` (${name})` : ''} registered for tenant ${tenantInfo.tenantSlug} (pending authorization)`);
    if (!device?.is_authorized) {
      this.logger.warn(`Device ${sn} asked to register but is pending authorization by an administrator`);
      return '406';
    }
    // "RegistryCode=200" is the acknowledgement these terminals accept (anything else, "OK" or
    // JSON, keeps them registering). They also use registry as their keepalive, so commands
    // waiting for them (user enrolment...) go out right after it.
    const pending = await this.devicesService.getPendingCommands(tenantInfo.tenantId, sn);
    const commands = pending && pending !== 'OK' ? pending.split(/\r?\n/).filter(Boolean).map((l) => `${l}\r\n`).join('') : '';
    return `RegistryCode=200\r\n${commands}`;
  }

  /** GET/POST /iclock/push (Security PUSH): configuration for an authorized device. */
  async push(sn: string, clientIp: string, tenantInfo: ResolvedTenantInfo | null): Promise<string> {
    if (!sn || !tenantInfo) return '406';
    const device = await this.heartbeat(sn, clientIp, tenantInfo, true);
    if (!device?.is_authorized) return '406';
    return this.pushConfig(tenantInfo.tenantId, sn);
  }

  /**
   * Keeps the device Online while it polls (getrequest / ping): updates the heartbeat at most every
   * 30 seconds so a device polling every few seconds does not write on every request.
   */
  async heartbeat(sn: string, clientIp: string, tenantInfo: ResolvedTenantInfo | null, force = false): Promise<any | null> {
    if (!sn || !tenantInfo) return null;
    const connection = await this.databaseService.getTenantConnection(tenantInfo.databaseName);
    const [device] = await connection.query(
      `SELECT id, is_authorized, status, last_heartbeat_at FROM biometric_devices WHERE tenant_id = $1 AND serial_number = $2`,
      [tenantInfo.tenantId, sn],
    );
    if (!device || !device.is_authorized) return device ?? null;
    const last = device.last_heartbeat_at ? new Date(device.last_heartbeat_at).getTime() : 0;
    if (force || device.status !== 'Online' || Date.now() - last > 30_000) {
      await this.devicesService.updateDeviceStatus(tenantInfo.tenantId, device.id, {
        status: 'Online',
        last_heartbeat_at: new Date(),
        last_seen_ip: clientIp,
      });
    }
    return device;
  }

  /**
   * Handles data pushed from device (ATTLOG, OPERLOG, etc.)
   * Path: /iclock/cdata?SN={sn}&table=ATTLOG
   */
  async receiveData(
    sn: string,
    table: string,
    body: string,
    clientIp: string,
    tenantInfo: ResolvedTenantInfo | null,
    tablename?: string,
    query?: { cmdId?: string | null },
  ): Promise<string> {
    // Security PUSH acknowledges a table upload with "<tablename>=<records received>".
    const records = body.split(/\r?\n/).filter((l) => l.trim()).length;
    const ack = table === 'tabledata' && tablename ? `${tablename}=${records}` : 'OK';
    if (!sn || !tenantInfo) {
      this.warnUnknown(sn, `upload ${table}${tablename ? `/${tablename}` : ''}`);
      return ack;
    }

    this.logger.log(`Received ${table} from ${sn} (Tenant: ${tenantInfo.tenantSlug})`);

    const connection = await this.databaseService.getTenantConnection(tenantInfo.databaseName);

    // Verify device in this tenant DB
    const devices = await connection.query(
      `SELECT * FROM biometric_devices WHERE tenant_id = $1 AND serial_number = $2`,
      [tenantInfo.tenantId, sn],
    );

    if (!devices || devices.length === 0) {
      this.logger.warn(`Device ${sn} not found in tenant DB`);
      return ack;
    }

    const device = devices[0];

    // Authorization Gate: Discard data if device is not authorized
    if (!device.is_authorized) {
      this.logger.warn(`Discarded ${table} from unauthorized device ${sn}`);
      return ack;
    }

    // Update device status and heartbeat
    await this.devicesService.updateDeviceStatus(tenantInfo.tenantId, device.id, {
      status: 'Online',
      last_sync_at: new Date(),
      last_heartbeat_at: new Date(),
      last_seen_ip: clientIp,
    });

    const kind = String(table ?? '').toUpperCase();
    if (kind === 'ATTLOG') {
      await this.processAttendanceLogs(tenantInfo, device, parseAttlog(body), connection);
    } else if (kind === 'RTLOG') {
      // Access-control firmware reports each verification as a real-time event.
      await this.processAttendanceLogs(tenantInfo, device, parseRtlog(body), connection);
    } else if (table === 'OPERLOG') {
      // Attendance firmware logs a user deleted on the terminal (OPLOG 9): send that employee again.
      const deleted = deletedPinsFromOperlog(body);
      if (deleted.length) await this.devicesService.resyncDeletedPins(tenantInfo.tenantId, device.id, deleted);
      // It also carries fingerprints and faces enrolled on the terminal ("FP PIN=..", "FACE PIN=..", "BIODATA Pin=..").
      await this.processBiometricTemplates(tenantInfo, sn, table, body);
    } else if (table === 'options') {
      // Option reports carry what the terminal can store (MultiBioDataSupport, FingerFunOn, FaceFunOn...).
      await this.devicesService.recordBioSupport(tenantInfo.tenantId, sn, parseBioSupport(body));
    } else if (table === 'rtstate') {
      // Door/device state: the heartbeat above is all it needs.
    } else if (table === 'tabledata' && ENROLLMENT_TABLES.includes(String(tablename ?? '').toLowerCase())) {
      // Access-control terminals upload an enrollment made on the terminal (and answer our READ_ENROLLMENTS) here.
      await this.processBiometricTemplates(tenantInfo, sn, String(tablename), body);
    } else if (table === 'tabledata' && String(tablename ?? '').toLowerCase() === 'user') {
      await this.processUserInfo(tenantInfo, body, connection);
      // The answer to our check of the terminal's users (POST /iclock/querydata).
      if (query) await this.devicesService.recordQueriedUsers(tenantInfo.tenantId, sn, query.cmdId ?? null, pinsFromUserTable(body));
    } else if (
      table === 'BIODATA' ||
      table === 'TEMPLATEV10' ||
      table === 'FACETEMP' ||
      table === 'BIOPHOTO'
    ) {
      await this.processBiometricTemplates(tenantInfo, sn, table, body);
    } else if (table === 'USERINFO') {
      await this.processUserInfo(tenantInfo, body, connection);
    }

    return ack;
  }

  /**
   * Ingests parsed biometric punches into attendance_records.
   * Format: PIN \t Time \t Status \t VerifyMethod
   */
  private async processAttendanceLogs(
    tenantInfo: ResolvedTenantInfo,
    device: any,
    punches: RawPunch[],
    connection: DataSource,
  ) {
    if (!punches.length) return;
    // 1. Check HR Settings: is 'biometric' accepted?
    const hrSettingsResult = await connection.query(
      `SELECT data FROM settings WHERE category = 'hr'`,
    );
    const parsedSettings = hrSettingsResult && hrSettingsResult.length > 0 && hrSettingsResult[0].data
      ? (typeof hrSettingsResult[0].data === 'string' ? JSON.parse(hrSettingsResult[0].data) : hrSettingsResult[0].data)
      : {};

    let allowedMethods = ['qr', 'biometric'];
    if (Array.isArray(parsedSettings.allowed_attendance_methods)) {
      allowedMethods = parsedSettings.allowed_attendance_methods;
    }

    if (!allowedMethods.includes('biometric')) {
      this.logger.warn(
        `Biometric attendance is disabled in HR settings for tenant ${tenantInfo.tenantSlug}. Ignoring punches.`,
      );
      return;
    }

    const verificationMode = parsedSettings.biometric_verification_mode || 'optional';
    // Terminals send their clock time without a zone: it is the company's wall clock.
    const timezone = await getCompanyTimezone(connection);
    this.logger.log(`Received ${punches.length} punches from device ${device.serial_number}`);

    const validPunches: any[] = [];

    for (const punch of punches) {
      const pin = punch.pin;
      const line = punch.raw;
      const punchDateTime = deviceTimeToDate(punch.time, timezone);
      if (isNaN(punchDateTime.getTime())) continue;

      // Find user matching PIN
      let userId: string | null = null;

      // A) Check device_users mapping
      const mapped = await connection.query(
        `SELECT user_id FROM device_users 
         WHERE device_id = $1 AND (enrollment_number = $2 OR device_user_id = $2) AND is_active = true LIMIT 1`,
        [device.id, pin],
      );

      if (mapped && mapped.length > 0) {
        userId = mapped[0].user_id;
      } else {
        // B) The employee's Biometric ID, the same on every terminal: a terminal works before
        //    "Sync Users" has run on it, and the mapping is remembered for the next punch.
        const byPin = await connection.query(
          `SELECT id FROM users WHERE biometric_pin = $1 AND is_active = true AND is_employee = true LIMIT 1`,
          [pin],
        );
        if (byPin && byPin.length > 0) {
          userId = byPin[0].id;
          await connection.query(
            `INSERT INTO device_users (tenant_id, device_id, user_id, device_user_id, enrollment_number, sync_status)
             VALUES ($1, $2, $3, $4, $4, 'synced')
             ON CONFLICT (device_id, user_id) DO UPDATE SET
               device_user_id = EXCLUDED.device_user_id, enrollment_number = EXCLUDED.enrollment_number,
               is_active = true, updated_at = CURRENT_TIMESTAMP`,
            [tenantInfo.tenantId, device.id, userId, pin],
          );
        }
      }

      if (!userId) {
        // C) Check users table by ID, email, or phone
        const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pin);
        const users = await connection.query(
          isUUID
            ? `SELECT id FROM users WHERE id = $1 AND is_active = true LIMIT 1`
            : `SELECT id FROM users WHERE (email = $1 OR phone = $1) AND is_active = true LIMIT 1`,
          [pin],
        );
        if (users && users.length > 0) {
          userId = users[0].id;
        }
      }

      if (!userId) {
        this.logger.debug(`User with PIN "${pin}" not recognized in tenant DB`);
        continue;
      }

      // Check Verification Mode policy:
      if (verificationMode === 'strict_finger_face') {
        const userFlags = await connection.query(
          `SELECT has_fingerprint, has_face FROM users WHERE id = $1`,
          [userId],
        );
        if (!userFlags[0]?.has_fingerprint || !userFlags[0]?.has_face) {
          this.logger.warn(`Punch ignored for user ${userId}: strict finger+face required by company policy.`);
          continue;
        }
      } else if (verificationMode === 'strict_all') {
        const userFlags = await connection.query(
          `SELECT has_fingerprint, has_face, has_palm FROM users WHERE id = $1`,
          [userId],
        );
        if (!userFlags[0]?.has_fingerprint || !userFlags[0]?.has_face || !userFlags[0]?.has_palm) {
          this.logger.warn(`Punch ignored for user ${userId}: strict finger+face+palm required by company policy.`);
          continue;
        }
      }

      const isLagged = (Date.now() - punchDateTime.getTime()) > 15 * 60 * 1000;

      validPunches.push({
        userId,
        pin,
        deviceId: device.id,
        deviceSerialNumber: device.serial_number,
        punchTime: punchDateTime,
        verifyMethod: 'biometric_adms',
        rawPayload: line,
        companyId: device.company_id,
        branchId: device.branch_id,
        isOfflineSync: isLagged,
      });
    }

    if (validPunches.length === 0) {
      this.logger.log(`No valid recognized employee punches to ingest from ${device.serial_number}`);
      return;
    }

    const summary = await this.attendanceService.processBiometricPunchesBatch(
      tenantInfo.tenantId,
      validPunches,
    );

    this.logger.log(
      `ADMS Batch Complete for ${device.serial_number}: ${summary.total} total, ` +
      `${summary.processed} processed, ${summary.reconciled} reconciled, ` +
      `${summary.debounced} debounced, ${summary.duplicatesSkipped} duplicates skipped, ${summary.errors} errors.`,
    );
  }

  private async processBiometricTemplates(
    tenantInfo: ResolvedTenantInfo,
    sn: string,
    table: string,
    body: string,
  ) {
    const enrollments = parseEnrollments(table, body);
    if (!enrollments.length) return;
    this.logger.log(`Processing ${enrollments.length} enrollment(s) from device ${sn}`);
    for (const e of enrollments) {
      await this.devicesService.saveBiometricTemplate(tenantInfo.tenantId, sn, e.pin, e.fid, e.kind, e.data, {
        type: e.type, majorVer: e.majorVer, minorVer: e.minorVer, format: e.format, index: e.index,
      });
    }
  }

  /**
   * Processes user info push from device (e.g. card number assignment).
   */
  private async processUserInfo(
    tenantInfo: ResolvedTenantInfo,
    body: string,
    connection: DataSource,
  ) {
    const lines = body.split('\n').filter((l) => l.trim().length > 0);
    for (const line of lines) {
      const parts = line.split('\t');
      const kv: Record<string, string> = {};
      for (const p of parts) {
        const eqIdx = p.indexOf('=');
        if (eqIdx !== -1) {
          const k = p.slice(0, eqIdx).trim().toUpperCase();
          const v = p.slice(eqIdx + 1).trim();
          kv[k] = v;
        }
      }

      // ATTLOG firmware writes "PIN=1 CardNo=...", Security PUSH "user pin=1 cardno=..." (key case varies).
      if (!kv['PIN']) {
        const first = parts[0]?.trim() ?? '';
        const m = /(?:^|\s)pin=(\S+)/i.exec(first);
        if (m) kv['PIN'] = m[1];
      }
      const pin = kv['PIN'] || kv['USER_PIN'] || kv['ENROLLNUMBER'];
      const cardNo = kv['CARDNO'] || kv['CARD'];

      if (pin && cardNo) {
        await connection.query(
          `UPDATE users SET card_number = $1 WHERE biometric_pin = $2`,
          [cardNo, pin],
        );
        await connection.query(
          `UPDATE device_users SET has_card = true WHERE enrollment_number = $1`,
          [pin],
        );
      }
    }
  }

  async getCommands(sn: string, tenantInfo: ResolvedTenantInfo | null, clientIp = '', info?: string): Promise<string> {
    if (!sn || !tenantInfo) {
      this.warnUnknown(sn, 'command poll');
      return 'OK';
    }
    // Attendance firmware may add its INFO (fingerprint and face versions, functions) to the poll.
    if (info) await this.devicesService.recordBioSupport(tenantInfo.tenantId, sn, bioSupportFromInfo(info));
    // The device polls here every few seconds: that is its heartbeat (kept Online without a write per poll).
    await this.heartbeat(sn, clientIp, tenantInfo);
    return this.devicesService.getPendingCommands(tenantInfo.tenantId, sn);
  }

  async receiveCmdResult(sn: string, body: string, tenantInfo: ResolvedTenantInfo | null): Promise<string> {
    if (!sn || !tenantInfo) return 'OK';
    await this.devicesService.markCommandResult(tenantInfo.tenantId, sn, body);
    return 'OK';
  }
}
