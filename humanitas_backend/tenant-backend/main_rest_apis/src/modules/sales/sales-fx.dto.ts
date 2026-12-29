import { IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

export class SetExchangeRateDto {
  @IsString() @IsNotEmpty() @MaxLength(3) from_currency!: string;
  @IsString() @IsNotEmpty() @MaxLength(3) to_currency!: string;
  @IsNumber() @Min(0) rate!: number;
  @IsString() @IsNotEmpty() rate_date!: string;
}

export class ListExchangeRatesDto {
  @IsOptional() @Type(() => Number) @IsNumber() page?: number;
  @IsOptional() @Type(() => Number) @IsNumber() limit?: number;
  @IsOptional() @IsString() from_currency?: string;
  @IsOptional() @IsString() to_currency?: string;
  @IsOptional() @IsString() date_from?: string;
  @IsOptional() @IsString() date_to?: string;
}

export class ConvertAmountDto {
  @IsNumber() @Min(0) amount!: number;
  @IsString() @IsNotEmpty() @MaxLength(3) from_currency!: string;
  @IsString() @IsNotEmpty() @MaxLength(3) to_currency!: string;
  @IsOptional() @IsString() date?: string;
}
