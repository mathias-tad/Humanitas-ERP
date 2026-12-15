import {
  Controller,
  Get,
  Post,
  Query,
  Req,
  Res,
  Logger,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { FleetDevicesService } from './fleet-devices.service';
import { FleetPositionsService, type PositionData } from './fleet-positions.service';
import { FleetGateway } from './fleet.gateway';
import { FleetRegistryService, maskDeviceId } from './fleet-registry.service';
import { errorMessage } from '../../../common/errors';
import type { FastifyRequest, FastifyReply } from 'fastify';

/**
 * OsmAnd protocol endpoint — public, no JWT, registered outside the /api/v1 prefix
 * (like /iclock for biometric terminals).
 *
 * OsmAnd client sends positions as:
 *   GET /fleet/osmand?id=IMEI&lat=9.0222&lon=38.7986&timestamp=1702483200&speed=35&bearing=180&altitude=2300&batt=85&hdop=1.2
 *
 * Some OsmAnd forks also POST the same parameters as form-encoded body.
 * Both methods are handled identically.
 */
@Controller('fleet/osmand')
export class FleetOsmandController {
  private readonly logger = new Logger(FleetOsmandController.name);
  constructor(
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

  private recordPendingDevice(imei: string, ip: string): Promise<void> {
    return this.registry.recordPending(imei, 'osmand', ip || null);
  }

  // ── OsmAnd GET ───────────────────────────────────────────────────────────
  @Get()
  async handleGet(
    @Query('id') id: string,
    @Query('lat') lat: string,
    @Query('lon') lon: string,
    @Query('timestamp') timestamp: string,
    @Query('speed') speed: string,
    @Query('bearing') bearing: string,
    @Query('altitude') altitude: string,
    @Query('batt') batt: string,
    @Query('hdop') hdop: string,
    @Req() req: FastifyRequest,
    @Res() res: FastifyReply,
  ): Promise<void> {
    await this.processPosition(
      id, lat, lon, timestamp, speed, bearing, altitude, batt, hdop, req,
    );
    // OsmAnd expects a plain empty 200 response
    res.status(200).send('');
  }

  // ── OsmAnd POST ──────────────────────────────────────────────────────────
  @Post()
  async handlePost(
    @Query('id') id: string,
    @Query('lat') lat: string,
    @Query('lon') lon: string,
    @Query('timestamp') timestamp: string,
    @Query('speed') speed: string,
    @Query('bearing') bearing: string,
    @Query('altitude') altitude: string,
    @Query('batt') batt: string,
    @Query('hdop') hdop: string,
    @Req() req: FastifyRequest,
    @Res() res: FastifyReply,
  ): Promise<void> {
    await this.processPosition(
      id, lat, lon, timestamp, speed, bearing, altitude, batt, hdop, req,
    );
    res.status(200).send('');
  }

  // ── Core processing ──────────────────────────────────────────────────────
  private async processPosition(
    imei: string | undefined,
    latStr: string | undefined,
    lonStr: string | undefined,
    timestampStr: string | undefined,
    speedStr: string | undefined,
    bearingStr: string | undefined,
    altitudeStr: string | undefined,
    battStr: string | undefined,
    hdopStr: string | undefined,
    req: FastifyRequest,
  ): Promise<void> {
    try {
      if (!imei) {
        this.logger.debug('OsmAnd request missing id (IMEI) parameter');
        return;
      }

      const clientIp = String(
        (req.headers['x-forwarded-for'] as string) || req.ip || '',
      )
        .split(',')[0]
        .trim();

      const lat = parseFloat(latStr || '');
      const lon = parseFloat(lonStr || '');

      if (isNaN(lat) || isNaN(lon)) {
        this.logger.debug(`OsmAnd invalid coordinates for IMEI ${imei}`);
        return;
      }

      // Parse timestamp — OsmAnd sends Unix seconds or ISO string
      let fixTime: Date;
      if (timestampStr) {
        const asNum = Number(timestampStr);
        if (!isNaN(asNum)) {
          // Unix seconds (or milliseconds if > 1e12)
          fixTime =
            asNum > 1e12 ? new Date(asNum) : new Date(asNum * 1000);
        } else {
          fixTime = new Date(timestampStr);
        }
        if (isNaN(fixTime.getTime())) {
          fixTime = new Date();
        }
      } else {
        fixTime = new Date();
      }

      const resolved = await this.resolveDeviceByImei(imei);

      if (!resolved) {
        // Unknown device — record in pending table, emit to unclaimed room
        await this.recordPendingDevice(imei, clientIp);
        this.fleetGateway.emitUnclaimed({ imei_masked: this.maskImei(imei), protocol: 'osmand', last_seen: new Date().toISOString(), online: true });
        return;
      }

      const conn = await this.databaseService.getTenantConnectionById(
        resolved.tenantId,
      );

      // Auto-register / heartbeat
      const { device } = await this.devicesService.autoRegister(
        conn,
        resolved.tenantId,
        imei,
        'osmand',
        undefined,
        undefined,
        clientIp,
      );

      // Only process positions for authorized devices bound to a vehicle
      if (device.status !== 'authorized') return;
      if (!device.vehicle_id) return;

      const speed = parseFloat(speedStr || '0') || 0;
      const bearing = parseFloat(bearingStr || '0') || 0;
      const altitude = parseFloat(altitudeStr || '0') || 0;
      const batteryLevel = battStr ? parseFloat(battStr) : null;

      const positionData: PositionData = {
        latitude: lat,
        longitude: lon,
        speed,
        course: bearing,
        altitude,
        accuracy: hdopStr ? parseFloat(hdopStr) * 5 : undefined, // rough HDOP to meters
        timestamp: fixTime,
        attributes: {
          battery_level: batteryLevel,
          hdop: hdopStr ? parseFloat(hdopStr) : null,
        },
      };

      await this.positionsService.storePosition(
        conn,
        String(device.id),
        (device.vehicle_id as string | null) ?? null,
        positionData,
        resolved.tenantId,
      );

      // Emit live position
      this.fleetGateway.emitToTenant(resolved.tenantId, 'vehicle_position', {
        vehicleId: device.vehicle_id,
        deviceId: device.id,
        latitude: lat,
        longitude: lon,
        speed,
        bearing,
        ignition: null,
        timestamp: fixTime.toISOString(),
      });
    } catch (err: unknown) {
      this.logger.error(`OsmAnd ingestion error: ${errorMessage(err)}`);
      // Always succeed — never block the device
    }
  }

  /** Mask IMEI for the unclaimed room. */
  private maskImei(imei: string): string {
    return maskDeviceId(imei);
  }

}

/**
 * The same OsmAnd endpoint under the API prefix: GET/POST /api/v1/fleet/tracker/osmand.
 * The mobile app's phone tracker sends here, so it reaches the server wherever the API does
 * (behind the same proxy, domain and TLS); hardware OsmAnd devices keep /fleet/osmand or Traccar.
 */
@Controller('fleet/tracker/osmand')
export class FleetPhoneTrackerController extends FleetOsmandController {}
