import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { TAX_RULE_PERMISSIONS as T } from './sales.permissions';
import { SalesTaxRulesService } from './sales-tax-rules.service';
import { CreateTaxRuleDto, ListTaxRulesDto, UpdateTaxRuleDto } from './sales-tax-rules.dto';

@Controller('sales/tax-rules')
@RequireModule('sales')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class SalesTaxRulesController {
  constructor(private readonly taxRules: SalesTaxRulesService) {}

  @Get()
  @RequirePermissions(T.view)
  list(@Request() req: AuthenticatedRequest, @Query() q: ListTaxRulesDto) {
    return this.taxRules.list(catalogContext(req), q);
  }

  @Get(':id')
  @RequirePermissions(T.view)
  get(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.taxRules.get(catalogContext(req), id);
  }

  @Post()
  @RequirePermissions(T.create)
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateTaxRuleDto) {
    return this.taxRules.create(catalogContext(req), dto);
  }

  @Patch(':id')
  @RequirePermissions(T.edit)
  update(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaxRuleDto) {
    return this.taxRules.update(catalogContext(req), id, dto);
  }

  @Delete(':id')
  @RequirePermissions(T.delete)
  archive(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.taxRules.archive(catalogContext(req), id);
  }
}
