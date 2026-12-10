import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

/** Inventory settings of the company picked in the switcher (Odoo Inventory -> Configuration -> Settings). */
export class UpdateInventorySettingsDto {
  /** Costing method new products start with. */
  @IsOptional() @IsIn(['fifo', 'avco', 'standard'])
  default_costing_method?: string;

  /** Which lots and bins deliveries take first when a location sets none. */
  @IsOptional() @IsIn(['fefo', 'fifo', 'lifo'])
  default_removal_strategy?: string;

  @IsOptional() @IsBoolean()
  allow_negative_stock?: boolean;

  /** Days before expiry a new product's lots raise an alert. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650)
  expiry_warn_days?: number;

  /** Show what is below its minimum and what expires soon on the Inventory overview. */
  @IsOptional() @IsBoolean()
  low_stock_alert?: boolean;

  /** Transfers between two warehouses ship into transit first and are received at the other warehouse. */
  @IsOptional() @IsBoolean()
  transit_between_warehouses?: boolean;

  /** Goods on the road longer than this many days are flagged on the In transit list (0 = never). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  transit_alert_days?: number;

  /**
   * Stocktakes whose differences (gains plus losses) are worth at least this much need a second
   * approver with approve_large_stocktakes, someone other than the first (null or 0 = one approval).
   */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9_999_999_999_999)
  count_approval_value?: number | null;

  /** Deliveries leave only after every line was scanned in full (packing accuracy). */
  @IsOptional() @IsBoolean()
  dispatch_scan_required?: boolean;
}

/** The numbering of one kind of document (Odoo operation type sequence). */
export class UpdateNumberingDto {
  @IsOptional() @IsString() @MaxLength(8) @Matches(/^[A-Za-z0-9/_-]*$/, { message: 'Use letters, digits, / - and _ only' })
  prefix?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(99_999_999)
  next_number?: number;
}

/** Rename a warehouse's Damaged / Quarantine staging location. */
export class RenameStagingLocationDto {
  @IsString() @IsNotEmpty() @MaxLength(120)
  name!: string;
}
