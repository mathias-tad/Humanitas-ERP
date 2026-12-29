import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsBoolean, IsUUID, IsArray, Min, Max, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateTaxRuleDto {
  @IsString() @IsNotEmpty() @MaxLength(100) name!: string;
  @IsString() @IsNotEmpty() @MaxLength(20) code!: string;
  @IsEnum(['vat', 'gst', 'state', 'excise', 'service', 'withholding', 'compound', 'group']) tax_type!: string;
  @IsNumber() @Min(0) @Max(100) rate!: number;
  @IsOptional() @IsString() @MaxLength(50) region?: string;
  @IsOptional() @IsString() @MaxLength(3) country_code?: string;
  @IsOptional() @IsEnum(['sale', 'purchase', 'both']) applies_to?: string;
  @IsOptional() @IsBoolean() is_compound?: boolean;
  @IsOptional() @IsBoolean() is_group?: boolean;
  @IsOptional() @IsNumber() sequence?: number;
  @IsOptional() @IsArray() @IsUUID('4', { each: true }) child_tax_ids?: string[];
}

export class UpdateTaxRuleDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(20) code?: string;
  @IsOptional() @IsEnum(['vat', 'gst', 'state', 'excise', 'service', 'withholding', 'compound', 'group']) tax_type?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100) rate?: number;
  @IsOptional() @IsString() @MaxLength(50) region?: string;
  @IsOptional() @IsString() @MaxLength(3) country_code?: string;
  @IsOptional() @IsEnum(['sale', 'purchase', 'both']) applies_to?: string;
  @IsOptional() @IsBoolean() is_compound?: boolean;
  @IsOptional() @IsBoolean() is_group?: boolean;
  @IsOptional() @IsNumber() sequence?: number;
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsArray() @IsUUID('4', { each: true }) child_tax_ids?: string[];
}

export class ListTaxRulesDto {
  @IsOptional() @Type(() => Number) @IsNumber() page?: number;
  @IsOptional() @Type(() => Number) @IsNumber() limit?: number;
  @IsOptional() @IsString() country_code?: string;
  @IsOptional() @IsString() region?: string;
  @IsOptional() @IsString() tax_type?: string;
  @IsOptional() @IsString() applies_to?: string;
  @IsOptional() @IsString() search?: string;
}
