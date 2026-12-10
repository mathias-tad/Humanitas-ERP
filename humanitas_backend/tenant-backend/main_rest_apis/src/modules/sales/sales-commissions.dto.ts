import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import type { CategoryAccelerator, CommissionTier } from './sales-commissions.rules';

/** Sales Commission & Representative Performance (featureslist §4). Tiers and accelerators are checked in the service. */
export class CommissionPlanDto {
  @IsString() @MaxLength(150)
  name!: string;

  @IsOptional() @IsIn(['invoiced_revenue', 'paid_revenue', 'gross_margin'])
  basis?: 'invoiced_revenue' | 'paid_revenue' | 'gross_margin';

  @IsOptional() @IsIn(['monthly', 'quarterly'])
  period_type?: 'monthly' | 'quarterly';

  @IsOptional() @IsArray() @ArrayMaxSize(10)
  tiers?: CommissionTier[];

  @IsOptional() @IsArray() @ArrayMaxSize(50)
  category_accelerators?: CategoryAccelerator[];

  @IsOptional() @IsDateString()
  active_from?: string | null;

  @IsOptional() @IsDateString()
  active_to?: string | null;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class UpdateCommissionPlanDto {
  @IsOptional() @IsString() @MaxLength(150)
  name?: string;

  @IsOptional() @IsIn(['invoiced_revenue', 'paid_revenue', 'gross_margin'])
  basis?: 'invoiced_revenue' | 'paid_revenue' | 'gross_margin';

  @IsOptional() @IsIn(['monthly', 'quarterly'])
  period_type?: 'monthly' | 'quarterly';

  @IsOptional() @IsArray() @ArrayMaxSize(10)
  tiers?: CommissionTier[];

  @IsOptional() @IsArray() @ArrayMaxSize(50)
  category_accelerators?: CategoryAccelerator[];

  @IsOptional() @IsDateString()
  active_from?: string | null;

  @IsOptional() @IsDateString()
  active_to?: string | null;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class AssignPlanDto {
  @IsUUID()
  user_id!: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  quota_amount?: number;

  @IsOptional() @IsDateString()
  effective_from?: string | null;

  @IsOptional() @IsDateString()
  effective_to?: string | null;
}

export class CommissionSplitDto {
  @IsUUID()
  user_id!: string;

  @IsOptional() @IsString() @MaxLength(80)
  role_label?: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(100)
  split_percent!: number;
}

export class OrderSplitsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => CommissionSplitDto)
  splits!: CommissionSplitDto[];
}

export class ComputePeriodDto {
  @IsString() @Matches(/^\d{4}-(0[1-9]|1[0-2]|Q[1-4])$/, { message: 'period_key is YYYY-MM or YYYY-Q1..Q4' })
  period_key!: string;

  @IsOptional() @IsIn(['monthly', 'quarterly'])
  period_type?: 'monthly' | 'quarterly';

  @IsOptional() @IsUUID()
  branch_id?: string;
}

export class PayCommissionDto {
  @IsOptional() @IsDateString()
  paid_date?: string;

  @IsOptional() @IsString() @MaxLength(120)
  payment_reference?: string;
}
