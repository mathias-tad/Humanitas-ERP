import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatabaseModule } from '../database/database.module';
import { Tenant } from '../auth/entities/tenant.entity';
import { ProductsController } from './products.controller';
import { ProductCategoriesController } from './product-categories.controller';
import { UomsController } from './uoms.controller';
import { ProductsService } from './products.service';
import { ProductCategoriesService } from './product-categories.service';
import { UomsService } from './uoms.service';
import { ProductAttributesController } from './product-attributes.controller';
import { ProductAttributesService } from './product-attributes.service';
import { ProductVariantsService } from './product-variants.service';
import { PriceListsController } from './price-lists.controller';
import { PriceListsService } from './price-lists.service';
import { LabelTemplatesController } from './label-templates.controller';
import { LabelTemplatesService } from './label-templates.service';
import { PriceListCustomersController, ProductReportsController, ProductSettingsController, ProductStructureController } from './product-extras.controller';
import { ProductSettingsService } from './product-settings.service';
import { ProductReportsService } from './product-reports.service';
import { ProductStructureService } from './product-structure.service';
import { ProductMediaService } from './product-media.service';
import { PriceListCustomersService } from './price-list-customers.service';
import { BarcodeGenerationController } from './barcode-generation.controller';
import { BarcodeGenerationService } from './barcode-generation.service';
import { ProductSpecificationsController } from './product-specifications.controller';
import { ProductSpecificationsService } from './product-specifications.service';
import { ProductVendorPricesService } from './product-vendor-prices.service';
import { ProductAiHelpersController } from './product-ai-helpers.controller';
import { ProductAiHelpersService } from './product-ai-helpers.service';

import { ProductEimsBulkController } from './product-eims-bulk.controller';
import { ProductEimsBulkService } from './product-eims-bulk.service';

/** Products & Catalog (featureslist §1). ActivityTimelineService comes from the global platform module. */
@Module({
  imports: [DatabaseModule, TypeOrmModule.forFeature([Tenant])],
  controllers: [ProductEimsBulkController, ProductsController, ProductCategoriesController, UomsController, ProductAttributesController, PriceListsController, LabelTemplatesController,
    ProductSettingsController, ProductReportsController, ProductStructureController, PriceListCustomersController, BarcodeGenerationController, ProductSpecificationsController, ProductAiHelpersController],
  providers: [ProductEimsBulkService, ProductsService, ProductCategoriesService, UomsService, ProductAttributesService, ProductVariantsService, PriceListsService, LabelTemplatesService,
    ProductSettingsService, ProductReportsService, ProductStructureService, ProductMediaService, PriceListCustomersService, BarcodeGenerationService, ProductSpecificationsService, ProductVendorPricesService, ProductAiHelpersService],
  exports: [ProductsService, ProductCategoriesService, UomsService, ProductAttributesService, ProductVariantsService, PriceListsService, ProductSettingsService, PriceListCustomersService, BarcodeGenerationService, ProductSpecificationsService],
})
export class ProductsModule {}
