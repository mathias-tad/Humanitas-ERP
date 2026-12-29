import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

const CARRIER_TYPES = ['local', 'dhl', 'fedex', 'ups', 'other'] as const;

export class ListCarriersDto {
  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

export class CreateCarrierDto {
  @IsString() @MaxLength(150)
  name!: string;

  @IsString() @MaxLength(50)
  code!: string;

  @IsIn(CARRIER_TYPES)
  carrier_type!: 'local' | 'dhl' | 'fedex' | 'ups' | 'other';

  @IsOptional() @IsString() @MaxLength(500)
  tracking_url?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;
}

export class UpdateCarrierDto {
  @IsOptional() @IsString() @MaxLength(150)
  name?: string;

  @IsOptional() @IsString() @MaxLength(50)
  code?: string;

  @IsOptional() @IsIn(CARRIER_TYPES)
  carrier_type?: 'local' | 'dhl' | 'fedex' | 'ups' | 'other';

  @IsOptional() @IsString() @MaxLength(500)
  tracking_url?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class AssignCarrierDto {
  @IsUUID()
  carrier_id!: string;

  @IsOptional() @IsString() @MaxLength(100)
  tracking_number?: string;
}
