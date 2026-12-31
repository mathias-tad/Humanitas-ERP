import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min,
  ValidateNested,
} from 'class-validator';

/** A reordering rule: keep a product between min and max in a warehouse. */
export class CreateReorderRuleDto {
  @IsUUID()
  product_id!: string;

  @IsUUID()
  warehouse_id!: string;

  /** Bring stock back into this location (and below); otherwise the warehouse stock. */
  @IsOptional() @IsUUID()
  location_id?: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(1_000_000_000)
  min_qty!: number;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(1_000_000_000)
  max_qty!: number;

  /** Order in multiples of this (a carton of 12); 0 = any quantity. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(1_000_000_000)
  multiple_qty?: number;

  /** auto: orders by itself when stock goes out; manual: waits for Order. */
  @IsOptional() @IsIn(['auto', 'manual'])
  trigger_mode?: string;

  /** buy: a receipt from the supplier; resupply: an internal transfer from another warehouse. */
  @IsOptional() @IsIn(['buy', 'resupply', 'make_to_order', 'dropship'])
  route?: string;

  @IsOptional() @IsUUID()
  source_warehouse_id?: string;

  @IsOptional() @IsUUID()
  vendor_contact_id?: string;

  @IsOptional() @IsString() @MaxLength(255)
  vendor_name?: string;

  /** Days until an order arrives; left out = the product's lead time. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650)
  lead_days?: number | null;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class UpdateReorderRuleDto {
  @IsOptional() @IsUUID()
  location_id?: string | null;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(1_000_000_000)
  min_qty?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(1_000_000_000)
  max_qty?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(1_000_000_000)
  multiple_qty?: number;

  @IsOptional() @IsIn(['auto', 'manual'])
  trigger_mode?: string;

  @IsOptional() @IsIn(['buy', 'resupply', 'make_to_order', 'dropship'])
  route?: string;

  @IsOptional() @IsUUID()
  source_warehouse_id?: string | null;

  @IsOptional() @IsUUID()
  vendor_contact_id?: string | null;

  @IsOptional() @IsString() @MaxLength(255)
  vendor_name?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650)
  lead_days?: number | null;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

/** Snooze a rule for a day, a week, a month or until a date; none = wake it up. */
export class SnoozeRuleDto {
  @IsOptional() @IsIn(['day', 'week', 'month', 'none'])
  period?: 'day' | 'week' | 'month' | 'none';

  @IsOptional() @IsDateString()
  until?: string;
}

export class OrderLineDto {
  @IsUUID()
  id!: string;

  /** Order this much instead of the suggestion. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(1_000_000_000)
  quantity?: number;
}

/** Order now: one draft transfer per warehouse, route and supplier (or source warehouse). */
export class OrderReplenishmentDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => OrderLineDto)
  lines!: OrderLineDto[];
}
