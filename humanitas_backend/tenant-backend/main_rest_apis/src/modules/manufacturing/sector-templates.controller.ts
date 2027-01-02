import {
  Body,
  Controller,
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
import { SectorTemplatesService } from './sector-templates.service';
import { SECTOR_TEMPLATE_PERMISSIONS } from './manufacturing.permissions';
import { ListSectorTemplatesQueryDto } from './manufacturing.dto';

@Controller('manufacturing/sector-templates')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('manufacturing')
export class SectorTemplatesController {
  constructor(private readonly sectorTemplates: SectorTemplatesService) {}

  @Get()
  @RequirePermissions(SECTOR_TEMPLATE_PERMISSIONS.view)
  listTemplates(@Req() req: AuthenticatedRequest, @Query() query: ListSectorTemplatesQueryDto) {
    return this.sectorTemplates.listTemplates(catalogContext(req), query);
  }

  @Post()
  @RequirePermissions(SECTOR_TEMPLATE_PERMISSIONS.create)
  createTemplate(@Req() req: AuthenticatedRequest, @Body() dto: Record<string, unknown>) {
    return this.sectorTemplates.createTemplate(catalogContext(req), dto);
  }

  @Get(':id')
  @RequirePermissions(SECTOR_TEMPLATE_PERMISSIONS.view)
  getTemplate(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.sectorTemplates.getTemplate(catalogContext(req), id);
  }

  @Patch(':id')
  @RequirePermissions(SECTOR_TEMPLATE_PERMISSIONS.edit)
  updateTemplate(@Req() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: Record<string, unknown>) {
    return this.sectorTemplates.updateTemplate(catalogContext(req), id, dto);
  }
}
