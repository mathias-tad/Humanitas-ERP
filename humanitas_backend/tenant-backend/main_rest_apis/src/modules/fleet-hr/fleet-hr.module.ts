import { Module, type OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { FleetHrBridgeService } from './fleet-hr.service';
import { registerFleetHrHooks } from './fleet-hr.hooks';

/**
 * Fleet <-> HR bridge (featureslist §28). When HRMS is subscribed the driver picker shows
 * employees alongside external contacts; when an employee is deactivated, the bridge unassigns
 * them from vehicles. Neither Fleet nor HRMS import each other (rule 30).
 */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant])],
  providers: [FleetHrBridgeService],
  exports: [FleetHrBridgeService],
})
export class FleetHrModule implements OnModuleInit {
  constructor(
    private readonly hooks: ModuleHooksService,
    private readonly bridge: FleetHrBridgeService,
  ) {}

  onModuleInit(): void {
    registerFleetHrHooks(this.hooks, this.bridge);
  }
}
