import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../auth/guards/permissions.guard';
import { RequirePermissions } from '../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { PRODUCT_PERMISSIONS as P, PRODUCT_REPORT_PERMISSIONS as R } from './products.permissions';
import { BarcodeGenerationService } from './barcode-generation.service';
import { catalogContext } from './products.context';
import { BarcodeAuditQueryDto, GenerateBarcodeDto, VerifyQrDto } from './dto/barcode-generation.dto';
import { ApiOperation } from '@nestjs/swagger';

@Controller('products')
@RequireModule('products')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
export class BarcodeGenerationController {
  constructor(private readonly barcodes: BarcodeGenerationService) {}

  @Post(':id/barcodes/generate')
  @RequirePermissions(P.edit)
  @ApiOperation({ summary: 'Generate a barcode (Code-128, EAN-13 or UPC-A) for a product' })
  generate(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GenerateBarcodeDto) {
    return this.barcodes.generateBarcode(catalogContext(req), id, dto.barcode_type);
  }

  @Post(':id/qr/generate')
  @RequirePermissions(P.edit)
  @ApiOperation({ summary: 'Generate a signed QR code with tamper-proof HMAC validation for a product' })
  generateQr(@Request() req: AuthenticatedRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.barcodes.generateSignedQr(catalogContext(req), id);
  }

  @Post('qr/verify')
  @RequirePermissions(P.view)
  @ApiOperation({ summary: 'Verify a signed product QR code' })
  verifyQr(@Body() dto: VerifyQrDto) {
    return this.barcodes.verifyQr(dto.payload, dto.signature);
  }

  @Get('barcode-audit')
  @RequirePermissions(R.view)
  @ApiOperation({ summary: 'Barcode and QR code generation audit log' })
  auditLog(@Request() req: AuthenticatedRequest, @Query() query: BarcodeAuditQueryDto) {
    return this.barcodes.auditLog(catalogContext(req), query);
  }
}
