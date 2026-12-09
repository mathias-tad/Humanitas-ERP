import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { BATCH_PERMISSIONS as B } from './inventory.permissions';
import { BatchesService } from './batches.service';
import {
  AddBatchTransfersDto, BatchCandidatesQueryDto, CreateBatchDto, CreateWaveDto, ListBatchesQueryDto, UpdateBatchDto,
} from './batches.dto';

/** Batch and wave picking (featureslist §2): one granular permission per endpoint (rule 27). */
@Controller('inventory/batch-transfers')
@RequireModule('inventory')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class InventoryBatchesController {
  constructor(private readonly batches: BatchesService) {}

  @Get()
  @RequirePermissions(B.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListBatchesQueryDto) {
    return this.batches.list(catalogContext(req), q);
  }

  /** Open transfers in no open batch, for the New batch dialog. */
  @Get('candidates')
  @RequirePermissions(B.create)
  candidates(@Request() req: AuthenticatedRequest, @Query() q: BatchCandidatesQueryDto) {
    return this.batches.candidates(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(B.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.batches.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(B.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateBatchDto) {
    return this.batches.create(catalogContext(req), dto);
  }

  /** A wave: the oldest ready transfers of a warehouse (and type or step). */
  @Post('wave')
  @RequirePermissions(B.create)
  wave(@Request() req: AuthenticatedRequest, @Body() dto: CreateWaveDto) {
    return this.batches.wave(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(B.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBatchDto) {
    return this.batches.update(catalogContext(req), id, dto);
  }

  @Post(':id/transfers')
  @RequirePermissions(B.edit)
  addTransfers(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddBatchTransfersDto) {
    return this.batches.addTransfers(catalogContext(req), id, dto);
  }

  @Delete(':id/transfers/:transferId')
  @RequirePermissions(B.edit)
  removeTransfer(
    @Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Param('transferId', ParseUUIDPipe) transferId: string,
  ) {
    return this.batches.removeTransfer(catalogContext(req), id, transferId);
  }

  @Post(':id/start')
  @RequirePermissions(B.edit)
  start(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.batches.start(catalogContext(req), id);
  }

  /** Mark done: validates every open transfer of the batch, one by one. */
  @Post(':id/validate')
  @RequirePermissions(B.validate)
  validate(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.batches.validate(catalogContext(req), id);
  }

  @Post(':id/cancel')
  @RequirePermissions(B.cancel)
  cancel(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.batches.cancel(catalogContext(req), id);
  }
}
