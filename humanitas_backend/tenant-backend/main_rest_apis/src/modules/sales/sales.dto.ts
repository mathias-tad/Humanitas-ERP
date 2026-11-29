import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { CREDIT_CHECKS, DISPLAY_TYPES, ORDER_STATES, TRANSACTION_TYPES } from './sales.rules';

export class OrderLineDto {
  /** Keep an existing line's id so its delivered quantity stays with it. */
  @IsOptional() @IsUUID()
  id?: string;

  @IsOptional() @IsIn(DISPLAY_TYPES)
  display_type?: 'section' | 'note';

  @IsOptional() @IsUUID()
  product_id?: string;

  /** The line text; empty = the product's sales description. */
  @IsOptional() @IsString() @MaxLength(2000)
  name?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(9_999_999_999)
  quantity?: number;

  /** Empty = the price list's price. Changing it needs change_sales_prices. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  unit_price?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100)
  discount_percent?: number;
}

class OrderHeaderDto {
  @IsOptional() @IsIn(TRANSACTION_TYPES)
  transaction_type?: 'B2C' | 'B2B' | 'B2G';

  @IsOptional() @IsUUID()
  price_list_id?: string;

  @IsOptional() @IsDateString()
  validity_date?: string;

  @IsOptional() @IsDateString()
  commitment_date?: string;

  @IsOptional() @IsUUID()
  salesperson_id?: string;

  @IsOptional() @IsString() @MaxLength(100)
  customer_reference?: string;

  @IsOptional() @IsString() @MaxLength(100)
  origin?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  payment_terms_days?: number;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  terms?: string;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => OrderLineDto) @ArrayMaxSize(999)
  lines?: OrderLineDto[];
}

export class CreateOrderDto extends OrderHeaderDto {
  @IsUUID()
  customer_id!: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;
}

export class UpdateOrderDto extends OrderHeaderDto {
  /** Only on a quotation. */
  @IsOptional() @IsUUID()
  customer_id?: string;
}

/** Price and tax lines without saving (the form's live totals). */
export class PreviewOrderDto {
  @IsOptional() @IsUUID()
  customer_id?: string;

  @IsOptional() @IsUUID()
  price_list_id?: string;

  @IsOptional() @IsIn(TRANSACTION_TYPES)
  transaction_type?: 'B2C' | 'B2B' | 'B2G';

  @ValidateNested({ each: true }) @Type(() => OrderLineDto) @ArrayMaxSize(999)
  lines!: OrderLineDto[];
}

export class ListOrdersQueryDto {
  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @IsIn(ORDER_STATES)
  state?: string;

  /** quotations (draft + sent) or orders (confirmed + locked). */
  @IsOptional() @IsIn(['quotations', 'orders'])
  kind?: string;

  @IsOptional() @IsUUID()
  customer_id?: string;

  @IsOptional() @IsUUID()
  salesperson_id?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

export class ConfirmOrderDto {
  /** Confirm although the customer goes over their credit limit (override_sales_credit_limit). */
  @IsOptional() @IsBoolean()
  override_credit_limit?: boolean;
}

export class CancelOrderDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class UpdateSalesSettingsDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  quotation_validity_days?: number;

  @IsOptional() @IsIn(CREDIT_CHECKS)
  credit_limit_check?: 'off' | 'warn' | 'block';

  @IsOptional() @IsBoolean()
  lock_confirmed_orders?: boolean;

  @IsOptional() @IsString() @MaxLength(10000)
  default_terms?: string;
}
