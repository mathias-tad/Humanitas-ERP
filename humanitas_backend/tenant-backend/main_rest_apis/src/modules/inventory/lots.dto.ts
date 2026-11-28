import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min,
  ValidateNested,
} from 'class-validator';
import { QUALITY_STATES } from './lots.rules';

/** A new lot or serial number. Without a name it is numbered from the product's prefix (or LOT/). */
export class CreateLotDto {
  @IsUUID()
  product_id!: string;

  @IsOptional() @IsString() @MaxLength(128)
  name?: string;

  /** The supplier's or an internal reference. */
  @IsOptional() @IsString() @MaxLength(128)
  ref?: string;

  @IsOptional() @IsDateString()
  manufacture_date?: string;

  /** Left out: received + the product's shelf life. */
  @IsOptional() @IsDateString()
  expiry_date?: string;

  @IsOptional() @IsDateString()
  best_before_date?: string;

  @IsOptional() @IsDateString()
  removal_date?: string;

  @IsOptional() @IsDateString()
  alert_date?: string;

  @IsOptional() @IsString() @MaxLength(255)
  supplier_name?: string;

  @IsOptional() @IsUUID()
  supplier_contact_id?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

/** Changes to a lot's details. Its product and kind never change. */
export class UpdateLotDto {
  @IsOptional() @IsString() @MaxLength(128)
  name?: string;

  @IsOptional() @IsString() @MaxLength(128)
  ref?: string;

  @IsOptional() @IsDateString()
  manufacture_date?: string | null;

  @IsOptional() @IsDateString()
  expiry_date?: string | null;

  @IsOptional() @IsDateString()
  best_before_date?: string | null;

  @IsOptional() @IsDateString()
  removal_date?: string | null;

  @IsOptional() @IsDateString()
  alert_date?: string | null;

  @IsOptional() @IsString() @MaxLength(255)
  supplier_name?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

/** Quarantine, release or reject a lot (recall has its own endpoint and permission). */
export class LotQualityDto {
  @IsIn(QUALITY_STATES.filter((s) => s !== 'recalled'))
  quality_state!: string;

  @IsOptional() @IsString() @MaxLength(1000)
  note?: string;
}

export class RecallLotDto {
  @IsString() @MaxLength(1000)
  note!: string;
}

/** Find a lot by its number on a product, creating it when allowed (receiving). */
export class ResolveLotDto {
  @IsUUID()
  product_id!: string;

  @IsString() @MaxLength(128)
  name!: string;

  @IsOptional() @IsBoolean()
  create?: boolean;

  @IsOptional() @IsDateString()
  expiry_date?: string;
}

/** Create many serial numbers at once (Odoo "Generate Serials"), from a first number or a pasted list. */
export class GenerateSerialsDto {
  @IsUUID()
  product_id!: string;

  @IsOptional() @IsString() @MaxLength(128)
  first?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1000)
  count?: number;

  /** One per line, or separated by commas. */
  @IsOptional() @IsString() @MaxLength(100_000)
  names?: string;

  @IsOptional() @IsDateString()
  expiry_date?: string;
}

/** One lot (existing, or a new number to create on a receipt) and how many of the line it takes. */
export class MoveLotPartDto {
  @IsOptional() @IsUUID()
  lot_id?: string;

  @IsOptional() @IsString() @MaxLength(128)
  lot_name?: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(1_000_000_000)
  quantity!: number;

  @IsOptional() @IsDateString()
  expiry_date?: string;
}

/** Split a transfer line into its lots or serial numbers. */
export class SplitMoveLotsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => MoveLotPartDto)
  lots!: MoveLotPartDto[];
}

/** A product's tracking and expiry settings (Odoo's product Inventory tab). */
export class UpdateTrackingDto {
  @IsOptional() @IsIn(['none', 'lot', 'serial'])
  tracking?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(36_500)
  shelf_life_days?: number | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(36_500)
  best_before_days?: number | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(36_500)
  removal_days?: number | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(36_500)
  expiry_warn_days?: number;

  @IsOptional() @IsString() @MaxLength(16)
  lot_prefix?: string;
}
