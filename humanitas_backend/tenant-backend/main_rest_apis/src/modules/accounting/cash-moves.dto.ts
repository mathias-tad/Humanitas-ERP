import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { CASH_MOVE_KINDS, type CashMoveKind } from './cash-moves.rules';

export class CreateCashMoveDto {
  @IsIn(CASH_MOVE_KINDS)
  kind!: CashMoveKind;

  @IsOptional() @IsDateString()
  date?: string;

  /** The bank, cash or mobile money account the money leaves. */
  @IsUUID()
  from_account_id!: string;

  /** A transfer: the account the money goes to. An expense: the expense account. */
  @IsUUID()
  to_account_id!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999_999)
  amount!: number;

  /** Input VAT included in the amount of an expense. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  tax_amount?: number;

  @IsOptional() @IsString() @MaxLength(200)
  payee?: string;

  @IsOptional() @IsUUID()
  partner_id?: string;

  /** Receipt, deposit slip or cheque number. */
  @IsOptional() @IsString() @MaxLength(100)
  reference?: string;

  @IsOptional() @IsString() @MaxLength(500)
  memo?: string;
}

export class CancelCashMoveDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class ListCashMovesQueryDto {
  @IsOptional() @IsIn(CASH_MOVE_KINDS)
  kind?: CashMoveKind;

  @IsOptional() @IsUUID()
  account_id?: string;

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

export class CashAccountsQueryDto {
  /** Balances on this date (default today). */
  @IsOptional() @IsDateString()
  as_of?: string;
}
