import { Type } from 'class-transformer';
import {
  IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min,
} from 'class-validator';

export type StockRouteType = 'buy' | 'make_to_order' | 'dropship' | 'consignment';

export class CreateStockRouteDto {
  @IsUUID()
  product_id!: string;

  @IsOptional() @IsUUID()
  warehouse_id?: string;

  @IsIn(['buy', 'make_to_order', 'dropship', 'consignment'])
  route_type!: string;

  @IsOptional() @IsUUID()
  vendor_contact_id?: string;

  @IsOptional() @IsString() @MaxLength(255)
  vendor_name?: string;

  @IsOptional() @IsUUID()
  source_warehouse_id?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650)
  lead_days?: number | null;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class UpdateStockRouteDto {
  @IsOptional() @IsUUID()
  vendor_contact_id?: string | null;

  @IsOptional() @IsString() @MaxLength(255)
  vendor_name?: string;

  @IsOptional() @IsUUID()
  source_warehouse_id?: string | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650)
  lead_days?: number | null;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class ConsumeConsignmentDto {
  @IsUUID()
  product_id!: string;

  @IsOptional() @IsUUID()
  lot_id?: string;

  @IsUUID()
  warehouse_id!: string;

  @IsUUID()
  owner_id!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(1_000_000_000)
  quantity!: number;

  @IsOptional() @IsIn(['sold', 'used', 'manual'])
  reason?: string;

  @IsOptional() @IsString() @MaxLength(255)
  source_document?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}
