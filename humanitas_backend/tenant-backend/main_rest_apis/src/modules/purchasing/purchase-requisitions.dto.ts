import { Type } from 'class-transformer';
import {
  ArrayMinSize, IsArray, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class RequisitionLineDto {
  /** Keep an existing line's id so it stays on update. */
  @IsOptional() @IsUUID()
  id?: string;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsString() @MaxLength(500)
  name!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(9_999_999_999)
  quantity!: number;

  @IsOptional() @IsUUID()
  uom_id?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(999_999_999_999)
  estimated_price?: number;

  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;
}

export class CreateRequisitionDto {
  @IsOptional() @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional() @IsString() @MaxLength(100)
  department?: string;

  @IsOptional() @IsString()
  priority?: string;

  @IsOptional() @IsString()
  required_date?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RequisitionLineDto)
  lines!: RequisitionLineDto[];
}

export class UpdateRequisitionDto extends CreateRequisitionDto {}

export class ListRequisitionsQueryDto {
  @IsOptional() @IsString()
  state?: string;

  @IsOptional() @IsString()
  search?: string;

  @IsOptional() @IsUUID()
  requester_id?: string;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(200)
  limit?: number;
}

export class RejectRequisitionDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class CancelRequisitionDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class ConvertRequisitionDto {
  @IsUUID()
  vendor_id!: string;
}
