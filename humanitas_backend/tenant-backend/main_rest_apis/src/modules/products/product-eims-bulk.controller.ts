import { Body, Controller, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { catalogContext } from '../../common/records/record-context';
import { PRODUCT_PERMISSIONS } from './products.permissions';
import { ProductEimsBulkService } from './product-eims-bulk.service';
import { BulkProductEimsDto, ImportProductEimsDto } from './dto/product-eims-bulk.dto';

/** Importing MoR fields from a file (one permission per action, rule 27). */
export const IMPORT_PRODUCT_MOR_FIELDS = 'import_product_mor_fields';

/** MoR fields of many products at once: from the product list's selection, or a CSV (featureslist §39). */
@Controller('products/mor-fields')
@RequireModule('products')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class ProductEimsBulkController {
  constructor(private readonly bulk: ProductEimsBulkService) {}

  @Patch('bulk')
  @RequirePermissions(PRODUCT_PERMISSIONS.edit)
  update(@Request() req: AuthenticatedRequest, @Body() dto: BulkProductEimsDto) {
    return this.bulk.bulkUpdate(catalogContext(req), dto);
  }

  @Post('import')
  @RequirePermissions(IMPORT_PRODUCT_MOR_FIELDS)
  import(@Request() req: AuthenticatedRequest, @Body() dto: ImportProductEimsDto) {
    return this.bulk.importCsv(catalogContext(req), dto.csv, dto.dry_run === true);
  }
}
