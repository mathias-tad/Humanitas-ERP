import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Type } from 'class-transformer';
import { EIMS_TAX_CODE_LIST, type EimsTaxCode } from '../products.eims';

/** One MoR change on many products (the product list's selection). */
export class BulkProductEimsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsUUID('all', { each: true })
  ids!: string[];

  @IsOptional() @IsIn(EIMS_TAX_CODE_LIST)
  tax_code?: EimsTaxCode;

  /** null clears it. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(15)
  harmonization_code?: string | null;

  /** null = the category's rate. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(500)
  excise_rate?: number | null;
}

/** A CSV of MoR fields keyed by SKU or product id. */
export class ImportProductEimsDto {
  @IsString() @MaxLength(2_000_000)
  csv!: string;

  /** Check and list the changes without saving. */
  @IsOptional() @IsBoolean()
  dry_run?: boolean;
}
