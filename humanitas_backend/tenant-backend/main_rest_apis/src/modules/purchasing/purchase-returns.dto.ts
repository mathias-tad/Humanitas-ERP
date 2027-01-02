import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, Min, ValidateNested,
} from 'class-validator';

export class ReturnLineDto {
  @IsOptional() @IsUUID() id?: string;
  @IsOptional() @IsNumber() sequence?: number;
  @IsOptional() @IsUUID() product_id?: string;
  @IsOptional() @IsString() name?: string;
  @IsNotEmpty() @IsNumber() @Min(0.0001) quantity: number;
  @IsOptional() @IsUUID() uom_id?: string;
  @IsOptional() @IsNumber() @Min(0) unit_price?: number;
  @IsOptional() @IsString() tax_code?: string;
}

export class CreatePurchaseReturnDto {
  @IsOptional() @IsUUID() order_id?: string;
  @IsNotEmpty() @IsUUID() vendor_id: string;
  @IsOptional() @IsUUID() reason_id?: string;
  @IsOptional() @IsString() reason_notes?: string;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ReturnLineDto) lines: ReturnLineDto[];
}

export class UpdatePurchaseReturnDto {
  @IsOptional() @IsUUID() vendor_id?: string;
  @IsOptional() @IsUUID() reason_id?: string;
  @IsOptional() @IsString() reason_notes?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ReturnLineDto) lines?: ReturnLineDto[];
}

export class ListPurchaseReturnsQueryDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsString() state?: string;
  @IsOptional() @IsUUID() vendor_id?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(200) limit?: number;
}

export class InspectLineDto {
  @IsNotEmpty() @IsUUID() id: string;
  @IsNotEmpty() @IsNumber() @Min(0) received_qty: number;
  @IsNotEmpty() @IsNumber() @Min(0) restock_qty: number;
  @IsNotEmpty() @IsNumber() @Min(0) scrap_qty: number;
}

export class InspectPurchaseReturnDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => InspectLineDto) lines: InspectLineDto[];
  @IsOptional() @IsString() inspection_notes?: string;
}

export class CancelPurchaseReturnDto {
  @IsOptional() @IsString() reason?: string;
}
