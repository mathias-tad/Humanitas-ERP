import {
  Controller,
  Post,
  Get,
  Req,
  UseGuards,
  Logger,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import { FleetSimulationService } from './fleet-simulation.service';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';

@Controller('fleet/simulation')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('fleet')
export class FleetSimulationController {
  private readonly logger = new Logger(FleetSimulationController.name);

  constructor(private readonly simulationService: FleetSimulationService) {}

  @Post('start')
  @RequirePermissions('simulate_fleet')
  async startSimulation(@Req() req: AuthenticatedRequest) {
    const tenantId = req.user.tenantId;
    if (this.simulationService.isRunning(tenantId)) {
      return { success: false, message: 'Simulation is already running for this tenant' };
    }
    await this.simulationService.start(tenantId);
    return { success: true, message: 'Fleet simulation started' };
  }

  @Post('stop')
  @RequirePermissions('simulate_fleet')
  async stopSimulation(@Req() req: AuthenticatedRequest) {
    const tenantId = req.user.tenantId;
    if (!this.simulationService.isRunning(tenantId)) {
      return { success: false, message: 'No simulation is running for this tenant' };
    }
    this.simulationService.stop(tenantId);
    return { success: true, message: 'Fleet simulation stopped' };
  }

  @Get('status')
  @RequirePermissions('view_vehicles')
  async getSimulationStatus(@Req() req: AuthenticatedRequest) {
    const tenantId = req.user.tenantId;
    return {
      running: this.simulationService.isRunning(tenantId),
    };
  }
}
