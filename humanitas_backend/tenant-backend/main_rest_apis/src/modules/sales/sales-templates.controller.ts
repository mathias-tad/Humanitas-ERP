import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { ORDER_PERMISSIONS as K, QUOTATION_TEMPLATE_PERMISSIONS as T } from './sales.permissions';
import { SalesTemplatesService } from './sales-templates.service';
import { SaveQuotationTemplateDto } from './sales.dto';

/** Quotation templates. Reading them is part of making quotations; changing them needs its own permission (rule 27). */
@Controller('sales/templates')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesTemplatesController {
  constructor(private readonly templates: SalesTemplatesService) {}

  @Get()
  @RequirePermissions(K.view)
  list(@Request() req: AuthenticatedRequest, @Query('archived') archived?: string) {
    return this.templates.list(catalogContext(req), archived === 'true');
  }

  @Get(':id')
  @RequirePermissions(K.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.templates.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(T.manage)
  create(@Request() req: AuthenticatedRequest, @Body() dto: SaveQuotationTemplateDto) {
    return this.templates.create(catalogContext(req), dto);
  }

  @Put(':id')
  @RequirePermissions(T.manage)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveQuotationTemplateDto) {
    return this.templates.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(T.manage)
  remove(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.templates.remove(catalogContext(req), id);
  }
}
