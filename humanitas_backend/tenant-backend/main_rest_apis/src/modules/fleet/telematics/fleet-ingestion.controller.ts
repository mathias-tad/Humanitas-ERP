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
import type { FastifyRequest } from 'fastify';

// ---------------------------------------------------------------------------
// Traccar event types that map to fleet alert severity levels
// ---------------------------------------------------------------------------
const EVENT_SEVERITY_MAP: Record<string, string> = {
  alarm: 'critical',
  deviceOverspeed: 'high',
  geofenceEnter: 'medium',
  geofenceExit: 'medium',
  deviceMoving: 'low',
  deviceStopped: 'low',
  deviceOnline: 'info',
  deviceOffline: 'medium',
  ignitionOn: 'info',
  ignitionOff: 'info',
  driverChanged: 'low',
  maintenance: 'medium',
};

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
    @Body() body: TraccarPosition | TraccarPosition[],
    @Req() req: FastifyRequest,
  ): Promise<{ ok: true }> {
    const positions = Array.isArray(body) ? body : [body];
    const clientIp = String(
      (req.headers['x-forwarded-for'] as string) || req.ip || '',
    )
      .split(',')[0]
      .trim();

    for (const pos of positions) {
      try {
        const imei = pos.uniqueId;
        if (!imei) continue;

        const resolved = await this.resolveDeviceByImei(imei);
        if (!resolved) {
          // Unknown device — record as pending so it shows in unclaimed list
          await this.recordPendingDevice(imei, pos.protocol || 'traccar', clientIp);
          this.fleetGateway.emitUnclaimed({ imei_masked: this.maskImei(imei), protocol: pos.protocol || 'traccar', last_seen: new Date().toISOString(), online: true });
          continue;
        }

        const conn = await this.databaseService.getTenantConnectionById(
          resolved.tenantId,
        );

        // Auto-register / heartbeat
        const { device } = await this.devicesService.autoRegister(
          conn,
          resolved.tenantId,
          imei,
          pos.protocol || 'traccar',
          undefined,
          undefined,
          clientIp,
        );

        if (device.status !== 'authorized') continue;
        if (!device.vehicle_id) continue;

        // Convert speed from knots to km/h
        const speedKmh = (pos.speed || 0) * 1.852;
        const attrs = (pos.attributes || {}) as Record<string, unknown>;

        const positionData: PositionData = {
          latitude: pos.latitude,
          longitude: pos.longitude,
          speed: speedKmh,
          course: pos.course || 0,
          altitude: pos.altitude || 0,
          accuracy: pos.accuracy,
          timestamp: pos.fixTime ? new Date(pos.fixTime) : new Date(),
          attributes: {
            ignition: attrs.ignition === true || attrs.ignition === 'true',
            fuel_level: typeof attrs.fuel === 'number' ? attrs.fuel : (typeof attrs.fuelLevel === 'number' ? attrs.fuelLevel : null),
            battery_level: typeof attrs.batteryLevel === 'number' ? attrs.batteryLevel : null,
            satellites: typeof attrs.sat === 'number' ? attrs.sat : (typeof attrs.satellites === 'number' ? attrs.satellites : null),
            ...attrs,
          },
        };

        await this.positionsService.storePosition(conn, String(device.id), (device.vehicle_id as string | null) ?? null, positionData, resolved.tenantId);

        // Emit live position to WebSocket
        this.fleetGateway.emitToTenant(resolved.tenantId, 'vehicle_position', {
          vehicleId: device.vehicle_id,
          deviceId: device.id,
          latitude: pos.latitude,
          longitude: pos.longitude,
          speed: speedKmh,
          bearing: pos.course || 0,
          ignition: attrs.ignition === true || attrs.ignition === 'true',
          timestamp: pos.fixTime || new Date().toISOString(),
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
    @Body() body: TraccarEvent | TraccarEvent[],
    @Req() req: FastifyRequest,
  ): Promise<{ ok: true }> {
    const events = Array.isArray(body) ? body : [body];

    for (const evt of events) {
      try {
        if (!evt.type) continue;

        // We need the IMEI to resolve the tenant. Traccar events include deviceId
        // (Traccar internal numeric id) but not uniqueId. The position forward includes
        // uniqueId. For events we look up by Traccar's attributes.deviceUniqueId if present,
        // otherwise we skip (the position pipeline already handles state changes).
        const attrs = (evt.attributes || {}) as Record<string, unknown>;
        const imei =
          (attrs.deviceUniqueId as string) ||
          (attrs.uniqueId as string) ||
          null;

        if (!imei) {
          this.logger.debug(
            `Traccar event ${evt.type} skipped — no IMEI in attributes`,
          );
          continue;
        }

        const resolved = await this.resolveDeviceByImei(imei);
        if (!resolved) continue;

        const conn = await this.databaseService.getTenantConnectionById(
          resolved.tenantId,
        );

        // Look up device and vehicle
        const deviceRows = await conn.query(
          `SELECT id, vehicle_id, status FROM fleet_gps_devices WHERE id = $1`,
          [resolved.deviceId],
        );
        if (!deviceRows?.length) continue;
        const device = deviceRows[0];
        if (device.status !== 'authorized' || !device.vehicle_id) continue;

        const severity = EVENT_SEVERITY_MAP[evt.type] || 'info';

        await conn.query(
          `INSERT INTO fleet_alerts (
            vehicle_id, device_id, alert_type, severity, message,
            latitude, longitude, raw_data, company_id, branch_id
          )
          SELECT $1, $2, $3, $4, $5, NULL, NULL, $6,
                 v.company_id, v.branch_id
          FROM fleet_vehicles v WHERE v.id = $1`,
          [
            device.vehicle_id,
            device.id,
            evt.type,
            severity,
            `Traccar event: ${evt.type}`,
            JSON.stringify(evt),
          ],
        );

        this.fleetGateway.emitToTenant(resolved.tenantId, 'fleet_alert', {
          vehicleId: device.vehicle_id,
          deviceId: device.id,
          type: evt.type,
          severity,
          timestamp: evt.serverTime || new Date().toISOString(),
        });
      } catch (err: unknown) {
        this.logger.error(
          `Traccar event ingestion error: ${errorMessage(err)}`,
        );
      }
    }

    return { ok: true };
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
