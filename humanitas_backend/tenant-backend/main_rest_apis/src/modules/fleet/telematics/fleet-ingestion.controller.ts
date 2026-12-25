import {
  Controller,
  Post,
  Body,
  Req,
  Headers,
  Logger,
  HttpCode,
  HttpStatus,
  UseGuards,
  CanActivate,
  ExecutionContext,
  Injectable,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../../database/database.service';
import { FleetDevicesService } from './fleet-devices.service';
import { FleetPositionsService, type PositionData } from './fleet-positions.service';
import { FleetGateway } from './fleet.gateway';
import { FleetRegistryService, maskDeviceId } from './fleet-registry.service';
import { errorMessage } from '../../../common/errors';
import { SkipThrottle } from '@nestjs/throttler';
import type { FastifyRequest } from 'fastify';

// ---------------------------------------------------------------------------
// Traccar alarms and events that become fleet alerts. Movement, ignition, online and
// geofence events are not alerts here: the ERP derives trips, status and geofences itself.
// ---------------------------------------------------------------------------
const ALARM_SEVERITY: Record<string, 'critical' | 'high' | 'medium' | 'low'> = {
  sos: 'critical', accident: 'critical', powerCut: 'critical', tampering: 'critical', jamming: 'critical',
  gpsAntennaCut: 'critical', removing: 'critical', tow: 'critical', fuelLeak: 'critical', fallDown: 'critical',
  overspeed: 'high', lowBattery: 'high', lowPower: 'high', powerOff: 'high', fatigueDriving: 'high',
  door: 'high', bonnet: 'high', vibration: 'medium', movement: 'medium', hardBraking: 'medium',
  hardAcceleration: 'medium', hardCornering: 'medium', temperature: 'medium', idle: 'low', parking: 'low',
};
const EVENT_ALERTS: Record<string, { type: string; severity: 'critical' | 'high' | 'medium' | 'low'; message: string }> = {
  deviceOverspeed: { type: 'speeding', severity: 'high', message: 'Over the speed limit set on the tracker' },
  deviceFuelDrop: { type: 'fuel_drop', severity: 'critical', message: 'Sudden fuel drop (possible theft)' },
  deviceFuelIncrease: { type: 'refuel', severity: 'low', message: 'Refuel detected' },
  maintenance: { type: 'maintenance_due', severity: 'medium', message: 'Maintenance due (tracker)' },
};

/** One alarm attribute (Traccar may send several, comma separated) -> alert. */
export function traccarAlarmAlerts(alarm: unknown): Array<{ type: string; severity: 'critical' | 'high' | 'medium' | 'low'; message: string }> {
  return String(alarm ?? '')
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => ({ type: `alarm_${a}`, severity: ALARM_SEVERITY[a] ?? 'medium', message: `Tracker alarm: ${a}` }));
}

/**
 * Traccar's JSON forward sends {position, device} for positions and {event, position, device}
 * for events; the tracker id (IMEI or the device's own id) is device.uniqueId. A flat position
 * with uniqueId (other relays, tests) is accepted too.
 */
export function traccarParts(item: unknown): {
  uniqueId: string | null;
  position: TraccarPosition | null;
  event: TraccarEvent | null;
} {
  const o = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
  const device = (o.device && typeof o.device === 'object' ? o.device : {}) as Record<string, unknown>;
  const position = (o.position && typeof o.position === 'object'
    ? o.position
    : 'latitude' in o && 'longitude' in o ? o : null) as TraccarPosition | null;
  const event = (o.event && typeof o.event === 'object'
    ? o.event
    : typeof o.type === 'string' && !('latitude' in o) ? o : null) as TraccarEvent | null;
  const attrs = (event?.attributes ?? {}) as Record<string, unknown>;
  const raw = device.uniqueId ?? (o as { uniqueId?: unknown }).uniqueId ?? position?.uniqueId ?? attrs.uniqueId ?? attrs.deviceUniqueId;
  const uniqueId = raw === undefined || raw === null || String(raw).trim() === '' ? null : String(raw).trim();
  return { uniqueId, position, event };
}

// ---------------------------------------------------------------------------
// Guard: validates X-Fleet-Gateway-Secret header against env FLEET_GATEWAY_SECRET
// ---------------------------------------------------------------------------
@Injectable()
export class FleetGatewaySecretGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<FastifyRequest>();
    const secret = this.configService.get<string>('FLEET_GATEWAY_SECRET');
    if (!secret) {
      // No secret configured — reject all requests (fail closed)
      return false;
    }
    const headerValue =
      (request.headers['x-fleet-gateway-secret'] as string) ?? '';
    // Constant-time comparison is not critical here (not a user secret), but
    // we still avoid short-circuit by comparing full lengths.
    return (
      headerValue.length === secret.length &&
      headerValue === secret
    );
  }
}

// ---------------------------------------------------------------------------
// Traccar position shape (what Traccar forwards as JSON)
// ---------------------------------------------------------------------------
interface TraccarPosition {
  id?: number;
  deviceId?: number;
  uniqueId?: string; // IMEI
  protocol?: string;
  latitude: number;
  longitude: number;
  speed: number; // knots
  course: number;
  altitude: number;
  accuracy?: number;
  attributes?: Record<string, unknown>;
  fixTime?: string;
  deviceTime?: string;
  serverTime?: string;
  valid?: boolean;
}

interface TraccarEvent {
  id?: number;
  type: string;
  deviceId?: number;
  positionId?: number;
  attributes?: Record<string, unknown>;
  serverTime?: string;
  eventTime?: string;
}

interface HttpPositionBody {
  imei: string;
  lat: number;
  lon: number;
  speed?: number;
  bearing?: number;
  altitude?: number;
  timestamp?: string | number;
  ignition?: boolean;
  fuel_level?: number;
  battery_level?: number;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Controller: fleet/gateway — Traccar forward & generic HTTP push
// ---------------------------------------------------------------------------
// The gateway forwards every tracker's messages from one address: the per-IP rate limit would drop
// them. The secret header (or the per-device token) authenticates instead.
@SkipThrottle()
@Controller('fleet/gateway')
export class FleetIngestionController {
  private readonly logger = new Logger(FleetIngestionController.name);
  constructor(
    private readonly configService: ConfigService,
    private readonly registry: FleetRegistryService,
    private readonly databaseService: DatabaseService,
    @Inject(forwardRef(() => FleetDevicesService))
    private readonly devicesService: FleetDevicesService,
    @Inject(forwardRef(() => FleetPositionsService))
    private readonly positionsService: FleetPositionsService,
    @Inject(forwardRef(() => FleetGateway))
    private readonly fleetGateway: FleetGateway,
  ) {}

  // ── Master registry (FleetRegistryService) ───────────────────────────────
  private resolveDeviceByImei(imei: string) {
    return this.registry.resolve(imei);
  }

  private recordPendingDevice(imei: string, protocol: string, ip: string): Promise<void> {
    return this.registry.recordPending(imei, protocol, ip || null);
  }

  // ── Traccar position forward ─────────────────────────────────────────────
  @Post('traccar/positions')
  @UseGuards(FleetGatewaySecretGuard)
  @HttpCode(HttpStatus.OK)
  async traccarPositions(
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: true }> {
    const items = Array.isArray(body) ? body : [body];
    const clientIp = String(
      (req.headers['x-forwarded-for'] as string) || req.ip || '',
    )
      .split(',')[0]
      .trim();

    for (const item of items) {
      try {
        const { uniqueId: imei, position: pos } = traccarParts(item);
        if (!imei || !pos) continue;
        const protocol = pos.protocol || 'traccar';

        const resolved = await this.resolveDeviceByImei(imei);
        if (!resolved) {
          // Unknown device: listed in Unclaimed (masked) until a company claims it.
          await this.recordPendingDevice(imei, protocol, clientIp);
          this.fleetGateway.emitUnclaimed({ imei_masked: this.maskImei(imei), protocol, last_seen: new Date().toISOString(), online: true });
          continue;
        }

        const conn = await this.databaseService.getTenantConnectionById(
          resolved.tenantId,
        );

        // Heartbeat (last seen, protocol, IP) for every message, also before authorization.
        const { device } = await this.devicesService.autoRegister(
          conn,
          resolved.tenantId,
          imei,
          protocol,
          undefined,
          undefined,
          clientIp,
        );

        if (device.status !== 'authorized') continue;
        if (!device.vehicle_id) continue;
        // A message without a GPS fix keeps the device online but has no usable location.
        if (pos.valid === false && !Number(pos.latitude) && !Number(pos.longitude)) continue;

        // Traccar speeds are knots.
        const speedKmh = Math.round((Number(pos.speed) || 0) * 1.852 * 10) / 10;
        const attrs = (pos.attributes || {}) as Record<string, unknown>;
        const ignition = attrs.ignition === undefined ? undefined : attrs.ignition === true || attrs.ignition === 'true';
        const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

        const fixTime = pos.fixTime ? new Date(pos.fixTime) : pos.deviceTime ? new Date(pos.deviceTime) : new Date();
        const positionData: PositionData = {
          latitude: Number(pos.latitude),
          longitude: Number(pos.longitude),
          speed: speedKmh,
          course: Number(pos.course) || 0,
          altitude: Number(pos.altitude) || 0,
          accuracy: pos.accuracy,
          timestamp: fixTime,
          ...(ignition === undefined ? {} : { ignition }),
          attributes: {
            ...attrs,
            fuel_level: num(attrs.fuel) ?? num(attrs.fuelLevel),
            battery_level: num(attrs.batteryLevel),
            satellites: num(attrs.sat) ?? num(attrs.satellites),
            protocol,
          },
        };

        await this.positionsService.storePosition(conn, String(device.id), (device.vehicle_id as string | null) ?? null, positionData, resolved.tenantId);

        // Alarms carried on the position (SOS, power cut, tamper, jamming, crash ...).
        for (const alert of traccarAlarmAlerts(attrs.alarm)) {
          await this.insertAlert(conn, String(device.vehicle_id), alert, { device_id: device.id, lat: pos.latitude, lon: pos.longitude, speed: speedKmh, protocol });
          this.fleetGateway.emitToTenant(resolved.tenantId, 'fleet_alert', { vehicleId: device.vehicle_id, deviceId: device.id, type: alert.type, severity: alert.severity, timestamp: fixTime.toISOString() });
        }

        // Emit live position to WebSocket
        this.fleetGateway.emitToTenant(resolved.tenantId, 'vehicle_position', {
          vehicleId: device.vehicle_id,
          deviceId: device.id,
          latitude: Number(pos.latitude),
          longitude: Number(pos.longitude),
          speed: speedKmh,
          bearing: Number(pos.course) || 0,
          ignition: ignition ?? false,
          timestamp: fixTime.toISOString(),
        });
      } catch (err: unknown) {
        this.logger.error(
          `Traccar position ingestion error: ${errorMessage(err)}`,
        );
        // Never throw — Traccar must always get 200
      }
    }

    return { ok: true };
  }

  // ── Traccar event forward ────────────────────────────────────────────────
  @Post('traccar/events')
  @UseGuards(FleetGatewaySecretGuard)
  @HttpCode(HttpStatus.OK)
  async traccarEvents(
    @Body() body: unknown,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: true }> {
    const items = Array.isArray(body) ? body : [body];

    for (const item of items) {
      try {
        const { uniqueId: imei, event: evt, position } = traccarParts(item);
        if (!evt?.type || !imei) continue;
        const attrs = (evt.attributes || {}) as Record<string, unknown>;
        const alerts = evt.type === 'alarm' ? traccarAlarmAlerts(attrs.alarm) : EVENT_ALERTS[evt.type] ? [EVENT_ALERTS[evt.type]] : [];
        if (!alerts.length) continue;

        const resolved = await this.resolveDeviceByImei(imei);
        if (!resolved) continue;
        const conn = await this.databaseService.getTenantConnectionById(resolved.tenantId);
        const deviceRows = await conn.query(
          `SELECT id, vehicle_id, status FROM fleet_gps_devices WHERE id = $1`,
          [resolved.deviceId],
        );
        const device = deviceRows?.[0];
        if (!device || device.status !== 'authorized' || !device.vehicle_id) continue;

        for (const alert of alerts) {
          await this.insertAlert(conn, String(device.vehicle_id), alert, {
            device_id: device.id, event: evt.type, lat: position?.latitude ?? null, lon: position?.longitude ?? null,
          });
          this.fleetGateway.emitToTenant(resolved.tenantId, 'fleet_alert', {
            vehicleId: device.vehicle_id,
            deviceId: device.id,
            type: alert.type,
            severity: alert.severity,
            timestamp: evt.eventTime || evt.serverTime || new Date().toISOString(),
          });
        }
      } catch (err: unknown) {
        this.logger.error(
          `Traccar event ingestion error: ${errorMessage(err)}`,
        );
      }
    }

    return { ok: true };
  }

  /** One open alert of a kind per vehicle per 10 minutes (an alarm repeated by the tracker is one alert). */
  private async insertAlert(
    conn: { query: (sql: string, params?: unknown[]) => Promise<any> },
    vehicleId: string,
    alert: { type: string; severity: string; message: string },
    data: Record<string, unknown>,
  ): Promise<void> {
    await conn.query(
      `INSERT INTO fleet_alerts (vehicle_id, alert_type, severity, message, data, company_id, branch_id)
       SELECT $1::uuid, $2::varchar, $3::fleet_alert_severity, $4, $5::jsonb, v.company_id, v.branch_id
         FROM fleet_vehicles v
        WHERE v.id = $1::uuid
          AND NOT EXISTS (SELECT 1 FROM fleet_alerts a WHERE a.vehicle_id = $1::uuid AND a.alert_type = $2::varchar
                            AND a.acknowledged_at IS NULL AND a.created_at > now() - INTERVAL '10 minutes')`,
      [vehicleId, alert.type, alert.severity, alert.message, JSON.stringify(data)],
    );
  }

  // ── Generic HTTP push ────────────────────────────────────────────────────
  @Post('http')
  @HttpCode(HttpStatus.OK)
  async httpPush(
    @Body() body: HttpPositionBody,
    @Headers('x-device-token') deviceToken: string | undefined,
    @Req() req: FastifyRequest,
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      if (!deviceToken) {
        return { ok: false, error: 'Missing X-Device-Token header' };
      }

      const imei = body.imei;
      if (!imei) {
        return { ok: false, error: 'Missing imei in body' };
      }

      const resolved = await this.resolveDeviceByImei(imei);
      if (!resolved) {
        return { ok: false, error: 'Unknown device' };
      }

      const conn = await this.databaseService.getTenantConnectionById(
        resolved.tenantId,
      );

      // Verify device token matches
      const tokenRows = await conn.query(
        `SELECT id, vehicle_id, status, api_token FROM fleet_gps_devices WHERE id = $1`,
        [resolved.deviceId],
      );
      if (!tokenRows?.length) {
        return { ok: false, error: 'Device not found' };
      }

      const device = tokenRows[0];
      if (!device.api_token || device.api_token !== deviceToken) {
        return { ok: false, error: 'Invalid device token' };
      }
      if (device.status !== 'authorized') {
        return { ok: false, error: 'Device not authorized' };
      }
      if (!device.vehicle_id) {
        return { ok: false, error: 'Device not bound to vehicle' };
      }

      const clientIp = String(
        (req.headers['x-forwarded-for'] as string) || req.ip || '',
      )
        .split(',')[0]
        .trim();

      // Update heartbeat
      await this.devicesService.autoRegister(
        conn,
        resolved.tenantId,
        imei,
        'http',
        undefined,
        undefined,
        clientIp,
      );

      // Parse timestamp
      let fixTime: Date;
      if (typeof body.timestamp === 'number') {
        // Unix seconds or milliseconds
        fixTime =
          body.timestamp > 1e12
            ? new Date(body.timestamp)
            : new Date(body.timestamp * 1000);
      } else if (typeof body.timestamp === 'string') {
        fixTime = new Date(body.timestamp);
      } else {
        fixTime = new Date();
      }

      const httpPosition: PositionData = {
        latitude: body.lat,
        longitude: body.lon,
        speed: body.speed ?? 0,
        course: body.bearing ?? 0,
        altitude: body.altitude ?? 0,
        timestamp: fixTime,
        attributes: {
          ignition: body.ignition ?? null,
          fuel_level: body.fuel_level ?? null,
          battery_level: body.battery_level ?? null,
          ...body,
        },
      };

      await this.positionsService.storePosition(
        conn,
        device.id,
        device.vehicle_id,
        httpPosition,
        resolved.tenantId,
      );

      this.fleetGateway.emitToTenant(resolved.tenantId, 'vehicle_position', {
        vehicleId: device.vehicle_id,
        deviceId: device.id,
        latitude: body.lat,
        longitude: body.lon,
        speed: body.speed ?? 0,
        bearing: body.bearing ?? 0,
        ignition: body.ignition ?? null,
        timestamp: fixTime.toISOString(),
      });

      return { ok: true };
    } catch (err: unknown) {
      this.logger.error(`HTTP push ingestion error: ${errorMessage(err)}`);
      return { ok: false, error: 'Internal processing error' };
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /** Mask IMEI for the unclaimed room: show first 4 and last 4 digits only. */
  private maskImei(imei: string): string {
    return maskDeviceId(imei);
  }

}
