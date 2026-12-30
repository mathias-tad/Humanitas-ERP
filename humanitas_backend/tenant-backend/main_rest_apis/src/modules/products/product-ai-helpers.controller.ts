import { Body, Controller, Param, ParseUUIDPipe, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { PRODUCT_PERMISSIONS as P } from './products.permissions';
import { ProductAiHelpersService } from './product-ai-helpers.service';
import { catalogContext } from './products.context';
import { GenerateDescriptionDto, SuggestCategoryDto } from './dto/product-ai-helpers.dto';
import { ApiOperation } from '@nestjs/swagger';

@Controller('products')
@RequireModule('products')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class ProductAiHelpersController {
  constructor(private readonly helpers: ProductAiHelpersService) {}

  @Post(':id/ai/generate-description')
  @RequirePermissions(P.edit)
  @ApiOperation({ summary: 'Generate a marketing description, SEO title and SEO meta description for a product using AI' })
  generateDescription(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: AuthenticatedRequest,
    @Body() dto: GenerateDescriptionDto,
  ) {
    return this.helpers.generateDescription(catalogContext(req), id, dto.tone, dto.language);
  }

  @Post('ai/suggest-category')
  @RequirePermissions(P.view)
  @ApiOperation({ summary: 'Suggest product categories that match a product name and optional description' })
  suggestCategory(@Request() req: AuthenticatedRequest, @Body() dto: SuggestCategoryDto) {
    return this.helpers.suggestCategory(catalogContext(req), dto.name, dto.description);
  }
}
