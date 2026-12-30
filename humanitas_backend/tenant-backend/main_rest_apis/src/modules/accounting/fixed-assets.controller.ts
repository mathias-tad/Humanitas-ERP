import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ACCOUNTING_PERMISSIONS as P } from './accounting.permissions';
import { FixedAssetsService } from './fixed-assets.service';
import {
  AssetBillLinesQueryDto, AssetCategoryDto, AssetDto, AssetFromBillLineDto, AssetLookupQueryDto, AssetReportQueryDto,
  AssetUnitsDto, AssetsQueryDto, CreateMaintenanceDto, DisposeAssetDto, ImpairmentTestDto, MaintenanceQueryDto,
  PostDepreciationDto, RevalueAssetDto, UpdateAssetCategoryDto, UpdateAssetDto,
} from './accounting.dto';

/** Fixed assets (featureslist §6). Reading needs view_accounting; changes need the asset permissions. */
@Controller('accounting/assets')
@RequireModule('accounting')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class FixedAssetsController {
  constructor(private readonly assets: FixedAssetsService) {}

  @Get('categories')
  @RequirePermissions(P.view)
  categories(@Request() req: AuthenticatedRequest) {
    return this.assets.listCategories(catalogContext(req));
  }

  @Post('categories')
  @RequirePermissions(P.manage_assets)
  createCategory(@Request() req: AuthenticatedRequest, @Body() dto: AssetCategoryDto) {
    return this.assets.createCategory(catalogContext(req), dto);
  }

  @Patch('categories/:id')
  @RequirePermissions(P.manage_assets)
  updateCategory(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAssetCategoryDto) {
    return this.assets.updateCategory(catalogContext(req), id, dto);
  }

  @Get('report')
  @RequirePermissions(P.view_reports)
  report(@Request() req: AuthenticatedRequest, @Query() q: AssetReportQueryDto) {
    return this.assets.report(catalogContext(req), q);
  }

  @Get('lookup')
  @RequirePermissions(P.view)
  lookup(@Request() req: AuthenticatedRequest, @Query() q: AssetLookupQueryDto) {
    return this.assets.lookup(catalogContext(req), q.code);
  }

  @Get('bill-lines')
  @RequirePermissions(P.manage_assets)
  billLines(@Request() req: AuthenticatedRequest, @Query() q: AssetBillLinesQueryDto) {
    return this.assets.billLines(catalogContext(req), q.q);
  }

  @Post('from-bill-line')
  @RequirePermissions(P.manage_assets)
  fromBillLine(@Request() req: AuthenticatedRequest, @Body() dto: AssetFromBillLineDto) {
    return this.assets.createFromBillLine(catalogContext(req), dto);
  }

  @Post('depreciation')
  @RequirePermissions(P.post_depreciation)
  postDepreciation(@Request() req: AuthenticatedRequest, @Body() dto: PostDepreciationDto) {
    return this.assets.postDepreciation(catalogContext(req), dto);
  }

  @Get()
  @RequirePermissions(P.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: AssetsQueryDto) {
    return this.assets.listAssets(catalogContext(req), q);
  }

  @Post()
  @RequirePermissions(P.manage_assets)
  create(@Request() req: AuthenticatedRequest, @Body() dto: AssetDto) {
    return this.assets.createAsset(catalogContext(req), dto);
  }

  @Get(':id')
  @RequirePermissions(P.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.assets.getAsset(catalogContext(req), id);
  }

  @Patch(':id')
  @RequirePermissions(P.manage_assets)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAssetDto) {
    return this.assets.updateAsset(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(P.manage_assets)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.assets.deleteAsset(catalogContext(req), id);
  }

  @Post(':id/confirm')
  @RequirePermissions(P.manage_assets)
  confirm(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.assets.confirm(catalogContext(req), id);
  }

  @Post(':id/draft')
  @RequirePermissions(P.manage_assets)
  draft(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.assets.resetToDraft(catalogContext(req), id);
  }

  @Post(':id/dispose')
  @RequirePermissions(P.dispose_assets)
  dispose(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DisposeAssetDto) {
    return this.assets.dispose(catalogContext(req), id, dto);
  }

  @Post(':id/undo-disposal')
  @RequirePermissions(P.dispose_assets)
  undoDisposal(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.assets.undoDisposal(catalogContext(req), id);
  }

  @Post(':id/revalue')
  @RequirePermissions(P.manage_assets)
  revalue(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RevalueAssetDto) {
    return this.assets.revalueAsset(catalogContext(req), id, dto);
  }

  @Post(':id/impairment-test')
  @RequirePermissions(P.manage_assets)
  impairmentTest(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ImpairmentTestDto) {
    return this.assets.impairmentTest(catalogContext(req), id, dto);
  }

  @Post(':id/record-units')
  @RequirePermissions(P.post_depreciation)
  recordUnits(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssetUnitsDto) {
    return this.assets.recordUnits(catalogContext(req), id, dto);
  }

  @Get(':id/maintenance')
  @RequirePermissions(P.view)
  listMaintenance(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Query() q: MaintenanceQueryDto) {
    return this.assets.listMaintenance(catalogContext(req), id);
  }

  @Post(':id/maintenance')
  @RequirePermissions(P.manage_assets)
  addMaintenance(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateMaintenanceDto) {
    return this.assets.addMaintenance(catalogContext(req), id, dto);
  }

  @Get(':id/revaluations')
  @RequirePermissions(P.view)
  listRevaluations(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.assets.listRevaluations(catalogContext(req), id);
  }
}
