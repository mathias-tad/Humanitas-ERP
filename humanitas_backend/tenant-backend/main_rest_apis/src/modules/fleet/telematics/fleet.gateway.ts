import { errorMessage } from '../../../common/errors';
import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Injectable, Logger } from '@nestjs/common';

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: true,
  },
  namespace: '/fleet',
})
@Injectable()
export class FleetGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(FleetGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async handleConnection(client: Socket) {
    try {
      const cookies = client.handshake.headers?.cookie;
      let token: string | undefined;

      if (cookies) {
        const match = cookies.match(/access_token=([^;]+)/);
        if (match) token = match[1];
      }

      if (!token) {
        token =
          client.handshake.auth?.token ||
          client.handshake.headers?.authorization?.replace('Bearer ', '');
      }

      if (!token) {
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });

      const userId = payload.sub;
      const tenantId = payload.tenantId;
      const tenantSlug = payload.tenantSlug;

      if (!userId || !tenantId) {
        client.disconnect();
        return;
      }

      client.data.userId = userId;
      client.data.tenantId = tenantId;
      client.data.tenantSlug = tenantSlug;

      // Join tenant-specific room for live fleet updates
      client.join(`fleet:${tenantId}`);
      this.logger.log(`User ${userId} subscribed to fleet updates (tenant: ${tenantId})`);
    } catch (error: unknown) {
      this.logger.error(`Fleet WebSocket connection error: ${errorMessage(error)}`);
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const userId = client.data.userId;
    if (userId) {
      this.logger.log(`User ${userId} disconnected from fleet socket`);
    }
  }

  // ── Subscribe Message Handlers ─────────────────────────────────────────────

  @SubscribeMessage('ping')
  handlePing() {
    return { event: 'pong', data: { timestamp: new Date() } };
  }

  @SubscribeMessage('subscribe_unclaimed')
  handleSubscribeUnclaimed(@ConnectedSocket() client: Socket) {
    client.join('fleet:unclaimed');
    this.logger.log(`User ${client.data.userId} joined fleet:unclaimed room`);
    return { event: 'subscribed', data: { room: 'fleet:unclaimed' } };
  }

  @SubscribeMessage('unsubscribe_unclaimed')
  handleUnsubscribeUnclaimed(@ConnectedSocket() client: Socket) {
    client.leave('fleet:unclaimed');
    this.logger.log(`User ${client.data.userId} left fleet:unclaimed room`);
    return { event: 'unsubscribed', data: { room: 'fleet:unclaimed' } };
  }

  @SubscribeMessage('subscribe_vehicle')
  handleSubscribeVehicle(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { vehicleId: string },
  ) {
    if (!data?.vehicleId) {
      return { event: 'error', data: { message: 'vehicleId is required' } };
    }
    const room = `fleet:vehicle:${data.vehicleId}`;
    client.join(room);
    this.logger.log(`User ${client.data.userId} tracking vehicle ${data.vehicleId}`);
    return { event: 'subscribed', data: { room } };
  }

  @SubscribeMessage('unsubscribe_vehicle')
  handleUnsubscribeVehicle(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { vehicleId: string },
  ) {
    if (!data?.vehicleId) {
      return { event: 'error', data: { message: 'vehicleId is required' } };
    }
    const room = `fleet:vehicle:${data.vehicleId}`;
    client.leave(room);
    return { event: 'unsubscribed', data: { room } };
  }

  // ── Generic Emit Helpers ───────────────────────────────────────────────────

  /** Emit an event to a specific tenant's fleet room. */
  emitToTenant(tenantId: string, event: string, data: Record<string, unknown>) {
    if (this.server) {
      this.server.to(`fleet:${tenantId}`).emit(event, data);
    }
  }

  /** Emit to the shared unclaimed-devices room (masked IMEI only). */
  emitUnclaimed(data: Record<string, unknown>) {
    if (this.server) {
      this.server.to('fleet:unclaimed').emit('gps_device_detected', data);
    }
  }

  // ── Device Lifecycle Events ────────────────────────────────────────────────

  /**
   * A new IMEI was seen for the first time, not yet claimed by any tenant.
   * Emitted to fleet:unclaimed with masked IMEI (last 4 digits), protocol,
   * first/last seen and online status.
   */
  emitDeviceDetected(data: {
    maskedImei: string;
    protocol: string;
    firstSeenAt: Date;
    lastSeenAt: Date;
    online: boolean;
  }) {
    this.emitUnclaimed(data as unknown as Record<string, unknown>);
  }

  /** A device was claimed (moved from unclaimed to a tenant). */
  emitDeviceClaimed(tenantId: string, data: Record<string, unknown>) {
    this.emitToTenant(tenantId, 'gps_device_claimed', data);
  }

  /** Device online/offline status change. */
  emitDeviceStatus(tenantId: string, data: Record<string, unknown>) {
    this.emitToTenant(tenantId, 'gps_device_status', data);
  }

  /** Device authorized by an administrator. */
  emitDeviceAuthorized(tenantId: string, data: Record<string, unknown>) {
    this.emitToTenant(tenantId, 'gps_device_authorized', data);
  }

  /** Device authorization revoked. */
  emitDeviceRevoked(tenantId: string, data: Record<string, unknown>) {
    this.emitToTenant(tenantId, 'gps_device_revoked', data);
  }

  /** Device bound to a vehicle. */
  emitDeviceBound(tenantId: string, data: Record<string, unknown>) {
    this.emitToTenant(tenantId, 'gps_device_bound', data);
  }

  // ── Vehicle Telemetry Events ───────────────────────────────────────────────

  /** Real-time position update for a vehicle. Also emits to vehicle-specific room. */
  emitVehiclePosition(tenantId: string, data: { vehicleId: string } & Record<string, unknown>) {
    this.emitToTenant(tenantId, 'vehicle_position', data);
    if (this.server && data.vehicleId) {
      this.server.to(`fleet:vehicle:${data.vehicleId}`).emit('vehicle_position', data);
    }
  }

  /** Vehicle state change (ignition, speed, fuel, etc.). */
  emitVehicleStatus(tenantId: string, data: Record<string, unknown>) {
    this.emitToTenant(tenantId, 'vehicle_status', data);
  }

  /** Fleet alert (speeding, geofence, idling, harsh driving, etc.). */
  emitFleetAlert(tenantId: string, data: Record<string, unknown>) {
    this.emitToTenant(tenantId, 'fleet_alert', data);
  }

  /** Trip started for a vehicle. */
  emitTripStarted(tenantId: string, data: Record<string, unknown>) {
    this.emitToTenant(tenantId, 'trip_started', data);
  }

  /** Trip ended for a vehicle. */
  emitTripEnded(tenantId: string, data: Record<string, unknown>) {
    this.emitToTenant(tenantId, 'trip_ended', data);
  }
}
