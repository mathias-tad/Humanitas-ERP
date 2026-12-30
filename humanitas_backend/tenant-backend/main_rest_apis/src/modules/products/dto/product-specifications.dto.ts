import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';

export const SPEC_TYPES = ['text', 'number', 'boolean', 'select'] as const;

export class CreateSpecDefinitionDto {
  @IsUUID() category_id: string;
  @IsString() @MaxLength(100) name: string;
  @IsOptional() @IsIn(SPEC_TYPES) spec_type?: (typeof SPEC_TYPES)[number];
  @IsOptional() @IsString() @MaxLength(30) unit?: string | null;
  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(100, { each: true }) options?: string[];
  @IsOptional() @IsBoolean() is_required?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) sort_order?: number;
}

export class UpdateSpecDefinitionDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsIn(SPEC_TYPES) spec_type?: (typeof SPEC_TYPES)[number];
  @IsOptional() @IsString() @MaxLength(30) unit?: string | null;
  @IsOptional() @IsArray() @IsString({ each: true }) @MaxLength(100, { each: true }) options?: string[];
  @IsOptional() @IsBoolean() is_required?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(100000) sort_order?: number;
  @IsOptional() @IsBoolean() is_active?: boolean;
}

export class SetSpecValueDto {
  @IsUUID() spec_id: string;
  @IsOptional() @IsString() @MaxLength(2000) value_text?: string | null;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) value_number?: number | null;
  @IsOptional() @IsBoolean() value_boolean?: boolean | null;
}

export class BulkSetSpecValuesDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => SetSpecValueDto) specs: SetSpecValueDto[];
}
