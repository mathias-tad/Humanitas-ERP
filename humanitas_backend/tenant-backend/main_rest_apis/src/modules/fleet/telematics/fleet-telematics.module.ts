import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../../auth/auth.module';
import { Tenant } from '../../auth/entities/tenant.entity';

import { FleetDevicesService } from './fleet-devices.service';
import { FleetDevicesController } from './fleet-devices.controller';
import { FleetPositionsService } from './fleet-positions.service';
import { FleetGeofenceService } from './fleet-geofence.service';
import { FleetGateway } from './fleet.gateway';
import { FleetIngestionController, FleetGatewaySecretGuard } from './fleet-ingestion.controller';
import { FleetOsmandController, FleetPhoneTrackerController } from './fleet-osmand.controller';
import { FleetSimulationService } from './fleet-simulation.service';
import { FleetSimulationController } from './fleet-simulation.controller';
import { FleetRegistryService } from './fleet-registry.service';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    ConfigModule,
    TypeOrmModule.forFeature([Tenant]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [
    FleetDevicesController,
    FleetIngestionController,
    FleetOsmandController,
    FleetPhoneTrackerController,
    FleetSimulationController,
  ],
  providers: [
    FleetRegistryService,
    FleetDevicesService,
    FleetPositionsService,
    FleetGeofenceService,
    FleetGateway,
    FleetSimulationService,
    FleetGatewaySecretGuard,
  ],
  exports: [
    FleetRegistryService,
    FleetDevicesService,
    FleetPositionsService,
    FleetGeofenceService,
    FleetGateway,
    FleetSimulationService,
  ],
})
export class FleetTelematicsModule {}
