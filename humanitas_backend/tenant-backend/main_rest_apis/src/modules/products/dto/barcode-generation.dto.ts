import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class GenerateBarcodeDto {
  @IsIn(['code128', 'ean13', 'upca'])
  barcode_type: 'code128' | 'ean13' | 'upca';
}

export class VerifyQrDto {
  @IsString() @MaxLength(2000)
  payload: string;

  @IsString() @MaxLength(128)
  signature: string;
}

export class BarcodeAuditQueryDto {
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsIn(['ean13', 'ean8', 'upca', 'code128', 'qr']) barcode_type?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(200) limit?: number;
}
