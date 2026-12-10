import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

export class RequestLineDto {
  @IsUUID()
  product_id!: string;

  @Type(() => Number) @IsNumber() @Min(0.0001)
  quantity!: number;

  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;
}

export class CreateStockRequestDto {
  @IsUUID()
  requesting_warehouse_id!: string;

  @IsOptional() @IsUUID()
  supplying_warehouse_id?: string;

  @IsOptional() @IsDateString()
  needed_by?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  reason?: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => RequestLineDto)
  lines!: RequestLineDto[];
}

export class UpdateStockRequestDto {
  @IsOptional() @IsUUID()
  supplying_warehouse_id?: string | null;

  @IsOptional() @IsDateString()
  needed_by?: string | null;

  @IsOptional() @IsString() @MaxLength(2000)
  reason?: string | null;

  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => RequestLineDto)
  lines?: RequestLineDto[];
}

export class ApproveLineDto {
  @IsUUID()
  product_id!: string;

  @Type(() => Number) @IsNumber() @Min(0)
  approved_quantity!: number;
}

export class ApproveStockRequestDto {
  /** Required when the request does not name one yet. */
  @IsOptional() @IsUUID()
  supplying_warehouse_id?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => ApproveLineDto)
  lines?: ApproveLineDto[];

  @IsOptional() @IsString() @MaxLength(2000)
  note?: string;
}

export class RejectStockRequestDto {
  @IsString() @MaxLength(2000)
  note!: string;
}

export class ListStockRequestsQueryDto {
  @IsOptional() @IsIn(['draft', 'submitted', 'approved', 'rejected', 'cancelled', 'open'])
  state?: string;

  @IsOptional() @IsUUID()
  warehouse_id?: string;

  /** Only the requests I made. */
  @IsOptional() @IsIn(['true', 'false'])
  mine?: string;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}
