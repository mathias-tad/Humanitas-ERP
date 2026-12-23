import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { BILL_PAYMENT_MODES } from './vendor-bills.rules';

export class BillsToPayQueryDto {
  /** Only bills due on or before this date (others still count in the forecast). */
  @IsOptional() @IsDateString()
  due_by?: string;

  @IsOptional() @IsUUID()
  vendor_id?: string;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  /** Weeks in the cash-out forecast (default 8). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(26)
  weeks?: number;
}

export class PaymentBatchLineDto {
  @IsUUID()
  bill_id!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999_999)
  amount!: number;

  /** The vendor's bank and account the money goes to (bank file). */
  @IsOptional() @IsString() @MaxLength(100)
  bank_name?: string;

  @IsOptional() @IsString() @MaxLength(50)
  account_number?: string;
}

export class CreatePaymentBatchDto {
  @IsOptional() @IsDateString()
  payment_date?: string;

  @IsOptional() @IsIn(BILL_PAYMENT_MODES)
  payment_mode?: string;

  /** The bank's or cheque's reference for the whole batch. */
  @IsOptional() @IsString() @MaxLength(100)
  reference?: string;

  @IsOptional() @IsString() @MaxLength(255)
  memo?: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => PaymentBatchLineDto)
  lines!: PaymentBatchLineDto[];
}

export class CancelPaymentBatchDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class ListPaymentBatchesQueryDto {
  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}
