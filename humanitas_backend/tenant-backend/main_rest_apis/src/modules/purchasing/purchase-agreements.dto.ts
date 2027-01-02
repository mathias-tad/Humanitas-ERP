import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsDate, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, Min, ValidateNested,
} from 'class-validator';
import type { AgreementType } from './purchase-agreements.rules';

export class AgreementLineDto {
  @IsOptional() @IsUUID() id?: string;
  @IsOptional() @IsNumber() sequence?: number;
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsNumber() @Min(0) quantity?: number;
  @IsOptional() @IsNumber() @Min(0) unit_price?: number;
  @IsOptional() @IsUUID() uom_id?: string;
  @IsOptional() @IsString() tax_code?: string;
}

export class CreateAgreementDto {
  @IsNotEmpty() @IsEnum(['blanket', 'tender']) agreement_type: AgreementType;
  @IsOptional() @IsUUID() vendor_id?: string;
  @IsOptional() @IsUUID() buyer_id?: string;
  @IsOptional() @Type(() => Date) @IsDate() start_date?: Date;
  @IsOptional() @Type(() => Date) @IsDate() end_date?: Date;
  @IsOptional() @IsNumber() @Min(0) amount_limit?: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() terms?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => AgreementLineDto) lines?: AgreementLineDto[];
}

export class UpdateAgreementDto {
  @IsOptional() @IsUUID() vendor_id?: string;
  @IsOptional() @IsUUID() buyer_id?: string;
  @IsOptional() @Type(() => Date) @IsDate() start_date?: Date;
  @IsOptional() @Type(() => Date) @IsDate() end_date?: Date;
  @IsOptional() @IsNumber() @Min(0) amount_limit?: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() terms?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => AgreementLineDto) lines?: AgreementLineDto[];
}

export class ListAgreementsQueryDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsEnum(['blanket', 'tender']) agreement_type?: AgreementType;
  @IsOptional() @IsString() state?: string;
  @IsOptional() @IsUUID() vendor_id?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(200) limit?: number;
}

export class CancelAgreementDto {
  @IsOptional() @IsString() reason?: string;
}

export class CreateOrderFromAgreementDto {
  @IsOptional() @IsArray() @ArrayMinSize(1) @IsUUID('4', { each: true }) line_ids?: string[];
}
