import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsBoolean, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PACKAGE_TYPES } from './packages.rules';

export class CreatePackageDto {
  @IsOptional() @IsIn(PACKAGE_TYPES)
  package_type?: string;

  /** Leave empty to number it (PACK00001). */
  @IsOptional() @IsString() @MaxLength(64)
  name?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(1_000_000)
  max_weight_kg?: number;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;
}

export class UpdatePackageDto {
  @IsOptional() @IsIn(PACKAGE_TYPES)
  package_type?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(1_000_000)
  max_weight_kg?: number;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class PackLineDto {
  @IsUUID()
  product_id!: string;

  @IsOptional() @IsUUID()
  lot_id?: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(1_000_000_000)
  quantity!: number;
}

export class PackDto {
  /** The storage location the loose stock is in (the package stays there). */
  @IsUUID()
  location_id!: string;

  @ValidateNested({ each: true }) @Type(() => PackLineDto) @ArrayMinSize(1) @ArrayMaxSize(200)
  lines!: PackLineDto[];
}

export class MovePackageDto {
  @IsUUID()
  location_id!: string;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

export class PutInPackDto {
  @IsOptional() @IsIn(PACKAGE_TYPES)
  package_type?: string;

  @IsOptional() @IsString() @MaxLength(64)
  name?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class AddPackageDto {
  @IsUUID()
  package_id!: string;
}

export class ListPackagesQueryDto {
  @IsOptional() @IsString() @MaxLength(200)
  search?: string;

  @IsOptional() @IsUUID()
  location_id?: string;

  @IsOptional() @IsUUID()
  warehouse_id?: string;

  @IsOptional() @IsIn(PACKAGE_TYPES)
  package_type?: string;

  /** empty: holds nothing; in_use: holds stock. */
  @IsOptional() @IsIn(['empty', 'in_use'])
  state?: string;

  @IsOptional() @Type(() => Boolean) @IsBoolean()
  include_archived?: boolean;
}
