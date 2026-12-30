import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { PRODUCT_CATEGORY_PERMISSIONS as C, PRODUCT_PERMISSIONS as P } from './products.permissions';
import { ProductSpecificationsService } from './product-specifications.service';
import { catalogContext } from './products.context';
import { BulkSetSpecValuesDto, CreateSpecDefinitionDto, UpdateSpecDefinitionDto } from './dto/product-specifications.dto';
import { ApiOperation } from '@nestjs/swagger';

@Controller('products')
@RequireModule('products')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class ProductSpecificationsController {
  constructor(private readonly specs: ProductSpecificationsService) {}

  @Get('spec-definitions')
  @RequirePermissions(C.view)
  @ApiOperation({ summary: 'List specification definitions for a category' })
  listDefinitions(@Request() req: AuthenticatedRequest, @Query('category_id', ParseUUIDPipe) categoryId: string) {
    return this.specs.listForCategory(catalogContext(req), categoryId);
  }

  @Get('spec-definitions/:id')
  @RequirePermissions(C.view)
  @ApiOperation({ summary: 'Get a specification definition' })
  getDefinition(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.specs.get(catalogContext(req), id);
  }

  @Post('spec-definitions')
  @RequirePermissions(C.edit)
  @ApiOperation({ summary: 'Create a specification definition for a category' })
  createDefinition(@Request() req: AuthenticatedRequest, @Body() dto: CreateSpecDefinitionDto) {
    return this.specs.create(catalogContext(req), dto);
  }

  @Patch('spec-definitions/:id')
  @RequirePermissions(C.edit)
  @ApiOperation({ summary: 'Update a specification definition' })
  updateDefinition(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSpecDefinitionDto) {
    return this.specs.update(catalogContext(req), id, dto);
  }

  @Delete('spec-definitions/:id')
  @RequirePermissions(C.edit)
  @ApiOperation({ summary: 'Archive a specification definition' })
  archiveDefinition(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.specs.archive(catalogContext(req), id);
  }

  @Get(':id/specifications')
  @RequirePermissions(P.view)
  @ApiOperation({ summary: 'Get specification values for a product (definitions from its category)' })
  getProductSpecs(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.specs.getProductSpecs(catalogContext(req), id);
  }

  @Post(':id/specifications')
  @RequirePermissions(P.edit)
  @ApiOperation({ summary: 'Set specification values for a product' })
  setProductSpecs(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BulkSetSpecValuesDto) {
    return this.specs.setProductSpecs(catalogContext(req), id, dto.specs);
  }
}
