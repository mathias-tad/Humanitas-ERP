import { Type } from 'class-transformer';
import { IsArray, IsEnum, IsNumber, IsOptional, IsString, IsUUID, Min, ValidateNested } from 'class-validator';

export const ALLOCATION_METHODS = ['by_value', 'by_weight', 'by_volume', 'by_quantity', 'equal'] as const;
export type AllocationMethod = (typeof ALLOCATION_METHODS)[number];

export const COST_TYPES = ['freight', 'insurance', 'customs_duty', 'clearing', 'other'] as const;
export type CostType = (typeof COST_TYPES)[number];

export class LandedCostLineDto {
  @IsOptional() @IsUUID()
  id?: string;

  @IsString()
  name!: string;

  @IsEnum(COST_TYPES)
  cost_type!: string;

  @IsNumber() @Min(0)
  amount!: number;

  @IsOptional() @IsUUID()
  vendor_bill_line_id?: string;
}

export class CreateLandedCostDto {
  @IsOptional() @IsUUID()
  vendor_bill_id?: string;

  @IsOptional() @IsString()
  date?: string;

  @IsOptional() @IsEnum(ALLOCATION_METHODS)
  allocation_method?: string;

  @IsOptional() @IsString()
  notes?: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => LandedCostLineDto)
  lines?: LandedCostLineDto[];

  @IsOptional() @IsArray() @IsUUID('4', { each: true })
  receipt_ids?: string[];
}

export class UpdateLandedCostDto {
  @IsOptional() @IsUUID()
  vendor_bill_id?: string;

  @IsOptional() @IsString()
  date?: string;

  @IsOptional() @IsEnum(ALLOCATION_METHODS)
  allocation_method?: string;

  @IsOptional() @IsString()
  notes?: string;

  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => LandedCostLineDto)
  lines?: LandedCostLineDto[];

  @IsOptional() @IsArray() @IsUUID('4', { each: true })
  receipt_ids?: string[];
}

export class ListLandedCostsQueryDto {
  @IsOptional() @IsString()
  state?: string;

  @IsOptional() @IsString()
  search?: string;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(1)
  limit?: number;
}

export class CancelLandedCostDto {
  @IsOptional() @IsString()
  reason?: string;
}
