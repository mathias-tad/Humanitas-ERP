import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { SCRAP_REASONS } from './scrap.rules';

/** Scrap stock from one location (Odoo "Scrap"). */
export class CreateScrapDto {
  @IsUUID()
  product_id!: string;

  /** The storage location it is taken from. */
  @IsUUID()
  location_id!: string;

  @IsOptional() @IsUUID()
  lot_id?: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(1_000_000_000)
  quantity!: number;

  @IsIn(SCRAP_REASONS)
  reason!: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

/** Scrap everything of the expired lots in a warehouse at once. */
export class ScrapExpiredDto {
  @IsUUID()
  warehouse_id!: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

/** Undo a scrap: the stock goes back to where it came from. */
export class ReverseScrapDto {
  @IsString() @MaxLength(1000)
  note!: string;
}
