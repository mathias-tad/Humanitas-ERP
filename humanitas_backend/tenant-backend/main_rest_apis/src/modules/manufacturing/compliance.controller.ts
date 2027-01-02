import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ComplianceService } from './compliance.service';
import {
  BATCH_RECORD_PERMISSIONS,
  CLEANING_LOG_PERMISSIONS,
  ENVIRONMENTAL_MONITORING_PERMISSIONS,
  CALIBRATION_PERMISSIONS,
  PRODUCT_REGISTRATION_PERMISSIONS,
  DEVIATION_LOG_PERMISSIONS,
} from './manufacturing.permissions';
import {
  CreateBatchRecordDto,
  UpdateBatchRecordDto,
  ListBatchRecordsQueryDto,
  CreateCleaningLogDto,
  UpdateCleaningLogDto,
  VerifyCleaningLogDto,
  ListCleaningLogsQueryDto,
  CreateEnvironmentalMonitoringDto,
  ListEnvironmentalMonitoringQueryDto,
  CreateCalibrationRecordDto,
  UpdateCalibrationRecordDto,
  ListCalibrationRecordsQueryDto,
  CreateProductRegistrationDto,
  UpdateProductRegistrationDto,
  ListProductRegistrationsQueryDto,
  CreateDeviationLogDto,
  UpdateDeviationLogDto,
  ListDeviationLogsQueryDto,
} from './manufacturing.dto';

@Controller('manufacturing/compliance')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class ComplianceController {
  constructor(private readonly compliance: ComplianceService) {}

  // ── Batch Records ─────────────────────────────────────────────────────

  @Get('batch-records')
  @RequirePermissions(BATCH_RECORD_PERMISSIONS.view)
  listBatchRecords(@Req() req: AuthenticatedRequest, @Query() query: ListBatchRecordsQueryDto) {
    return this.compliance.listBatchRecords(catalogContext(req), query);
  }

  @Post('batch-records')
  @RequirePermissions(BATCH_RECORD_PERMISSIONS.create)
  createBatchRecord(@Req() req: AuthenticatedRequest, @Body() dto: CreateBatchRecordDto) {
    return this.compliance.createBatchRecord(catalogContext(req), dto);
  }

  @Patch('batch-records/:id')
  @RequirePermissions(BATCH_RECORD_PERMISSIONS.edit)
  updateBatchRecord(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBatchRecordDto) {
    return this.compliance.updateBatchRecord(catalogContext(req), id, dto);
  }

  @Post('batch-records/:id/approve')
  @RequirePermissions(BATCH_RECORD_PERMISSIONS.approve)
  approveBatchRecord(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.compliance.approveBatchRecord(catalogContext(req), id);
  }

  @Delete('batch-records/:id')
  @RequirePermissions(BATCH_RECORD_PERMISSIONS.view)
  deleteBatchRecord(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.compliance.deleteBatchRecord(catalogContext(req), id);
  }

  // ── Cleaning Logs ─────────────────────────────────────────────────────

  @Get('cleaning-logs')
  @RequirePermissions(CLEANING_LOG_PERMISSIONS.view)
  listCleaningLogs(@Req() req: AuthenticatedRequest, @Query() query: ListCleaningLogsQueryDto) {
    return this.compliance.listCleaningLogs(catalogContext(req), query);
  }

  @Post('cleaning-logs')
  @RequirePermissions(CLEANING_LOG_PERMISSIONS.create)
  createCleaningLog(@Req() req: AuthenticatedRequest, @Body() dto: CreateCleaningLogDto) {
    return this.compliance.createCleaningLog(catalogContext(req), dto);
  }

  @Patch('cleaning-logs/:id')
  @RequirePermissions(CLEANING_LOG_PERMISSIONS.edit)
  updateCleaningLog(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCleaningLogDto) {
    return this.compliance.updateCleaningLog(catalogContext(req), id, dto);
  }

  @Post('cleaning-logs/:id/verify')
  @RequirePermissions(CLEANING_LOG_PERMISSIONS.verify)
  verifyCleaningLog(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VerifyCleaningLogDto) {
    return this.compliance.verifyCleaningLog(catalogContext(req), id, dto);
  }

  @Delete('cleaning-logs/:id')
  @RequirePermissions(CLEANING_LOG_PERMISSIONS.view)
  deleteCleaningLog(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.compliance.deleteCleaningLog(catalogContext(req), id);
  }

  // ── Environmental Monitoring ──────────────────────────────────────────

  @Get('environmental-monitoring')
  @RequirePermissions(ENVIRONMENTAL_MONITORING_PERMISSIONS.view)
  listEnvironmentalMonitoring(@Req() req: AuthenticatedRequest, @Query() query: ListEnvironmentalMonitoringQueryDto) {
    return this.compliance.listEnvironmentalMonitoring(catalogContext(req), query);
  }

  @Post('environmental-monitoring')
  @RequirePermissions(ENVIRONMENTAL_MONITORING_PERMISSIONS.create)
  createEnvironmentalMonitoring(@Req() req: AuthenticatedRequest, @Body() dto: CreateEnvironmentalMonitoringDto) {
    return this.compliance.createEnvironmentalMonitoring(catalogContext(req), dto);
  }

  // ── Calibration Records ───────────────────────────────────────────────

  @Get('calibration-records')
  @RequirePermissions(CALIBRATION_PERMISSIONS.view)
  listCalibrationRecords(@Req() req: AuthenticatedRequest, @Query() query: ListCalibrationRecordsQueryDto) {
    return this.compliance.listCalibrationRecords(catalogContext(req), query);
  }

  @Post('calibration-records')
  @RequirePermissions(CALIBRATION_PERMISSIONS.create)
  createCalibrationRecord(@Req() req: AuthenticatedRequest, @Body() dto: CreateCalibrationRecordDto) {
    return this.compliance.createCalibrationRecord(catalogContext(req), dto);
  }

  @Patch('calibration-records/:id')
  @RequirePermissions(CALIBRATION_PERMISSIONS.edit)
  updateCalibrationRecord(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCalibrationRecordDto) {
    return this.compliance.updateCalibrationRecord(catalogContext(req), id, dto);
  }

  // ── Product Registrations ─────────────────────────────────────────────

  @Get('product-registrations')
  @RequirePermissions(PRODUCT_REGISTRATION_PERMISSIONS.view)
  listProductRegistrations(@Req() req: AuthenticatedRequest, @Query() query: ListProductRegistrationsQueryDto) {
    return this.compliance.listProductRegistrations(catalogContext(req), query);
  }

  @Post('product-registrations')
  @RequirePermissions(PRODUCT_REGISTRATION_PERMISSIONS.create)
  createProductRegistration(@Req() req: AuthenticatedRequest, @Body() dto: CreateProductRegistrationDto) {
    return this.compliance.createProductRegistration(catalogContext(req), dto);
  }

  @Patch('product-registrations/:id')
  @RequirePermissions(PRODUCT_REGISTRATION_PERMISSIONS.edit)
  updateProductRegistration(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductRegistrationDto) {
    return this.compliance.updateProductRegistration(catalogContext(req), id, dto);
  }

  @Delete('product-registrations/:id')
  @RequirePermissions(PRODUCT_REGISTRATION_PERMISSIONS.delete)
  deleteProductRegistration(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.compliance.deleteProductRegistration(catalogContext(req), id);
  }

  // ── Deviation Logs ────────────────────────────────────────────────────

  @Get('deviation-logs')
  @RequirePermissions(DEVIATION_LOG_PERMISSIONS.view)
  listDeviationLogs(@Req() req: AuthenticatedRequest, @Query() query: ListDeviationLogsQueryDto) {
    return this.compliance.listDeviationLogs(catalogContext(req), query);
  }

  @Post('deviation-logs')
  @RequirePermissions(DEVIATION_LOG_PERMISSIONS.create)
  createDeviationLog(@Req() req: AuthenticatedRequest, @Body() dto: CreateDeviationLogDto) {
    return this.compliance.createDeviationLog(catalogContext(req), dto);
  }

  @Patch('deviation-logs/:id')
  @RequirePermissions(DEVIATION_LOG_PERMISSIONS.edit)
  updateDeviationLog(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDeviationLogDto) {
    return this.compliance.updateDeviationLog(catalogContext(req), id, dto);
  }
}
