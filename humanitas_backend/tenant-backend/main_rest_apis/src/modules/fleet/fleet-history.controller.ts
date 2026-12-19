import { Controller, Get, Header, Param, ParseUUIDPipe, Query, Request, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { FleetHistoryService } from './fleet-history.service';
import {
  FleetReportQueryDto, HistoryRangeQueryDto, HistoryRouteQueryDto, HistoryTimelineQueryDto, TripRouteQueryDto,
} from './fleet.dto';
import { FLEET_REPORT_PERMISSIONS, GEOFENCE_PERMISSIONS, TRIP_PERMISSIONS, VEHICLE_PERMISSIONS } from './fleet.permissions';

/**
 * Vehicle history for any range (today, this week, this month, picked dates): route on the map,
 * stops and parking, totals per day, everything that happened, and the fleet report.
 */
@Controller('fleet')
@RequireModule('fleet')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class FleetHistoryController {
  constructor(private readonly history: FleetHistoryService) {}

  @Get('vehicles/:id/history/summary')
  @RequirePermissions(TRIP_PERMISSIONS.view)
  summary(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: HistoryRangeQueryDto) {
    return this.history.vehicleSummary(catalogContext(req), id, q);
  }

  @Get('vehicles/:id/history/route')
  @RequirePermissions(TRIP_PERMISSIONS.view)
  route(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: HistoryRouteQueryDto) {
    return this.history.vehicleRoute(catalogContext(req), id, q);
  }

  @Get('vehicles/:id/history/stops')
  @RequirePermissions(TRIP_PERMISSIONS.view)
  stops(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: HistoryRangeQueryDto) {
    return this.history.vehicleStops(catalogContext(req), id, q);
  }

  @Get('vehicles/:id/history/timeline')
  @RequirePermissions(VEHICLE_PERMISSIONS.view)
  timeline(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: HistoryTimelineQueryDto) {
    return this.history.vehicleTimeline(catalogContext(req), id, q);
  }

  @Get('vehicles/:id/history/geofence-events')
  @RequirePermissions(GEOFENCE_PERMISSIONS.view)
  geofenceEvents(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: HistoryRangeQueryDto) {
    return this.history.vehicleGeofenceEvents(catalogContext(req), id, q);
  }

  @Get('trips/:id/route')
  @RequirePermissions(TRIP_PERMISSIONS.view)
  tripRoute(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: TripRouteQueryDto) {
    return this.history.tripRoute(catalogContext(req), id, q);
  }

  @Get('reports/vehicles')
  @RequirePermissions(FLEET_REPORT_PERMISSIONS.view)
  fleetReport(@Request() req: AuthenticatedRequest, @Query() q: FleetReportQueryDto) {
    return this.history.fleetReport(catalogContext(req), q);
  }

  @Get('reports/vehicles/export.csv')
  @RequirePermissions(FLEET_REPORT_PERMISSIONS.export)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async fleetReportCsv(@Request() req: AuthenticatedRequest, @Query() q: FleetReportQueryDto, @Res({ passthrough: true }) res: FastifyReply) {
    const { filename, content } = await this.history.fleetReportCsv(catalogContext(req), q);
    res.header('Content-Disposition', `attachment; filename="${filename}"`);
    return content;
  }
}
