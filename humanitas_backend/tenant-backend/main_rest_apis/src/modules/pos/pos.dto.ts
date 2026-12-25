import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsBoolean, IsDateString, IsHexColor, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

const ORDER_STATES = ['draft', 'paid', 'done', 'invoiced', 'refunded', 'cancelled'] as const;
const ORDER_TYPES = ['dine_in', 'takeaway', 'delivery'] as const;
const SESSION_STATES = ['opening', 'opened', 'closing', 'closed'] as const;
const PAYMENT_TYPES = ['cash', 'card', 'telebirr', 'bank_transfer', 'customer_account', 'other'] as const;
const TABLE_SHAPES = ['square', 'round'] as const;
const CASH_MOVE_TYPES = ['in', 'out'] as const;
const TRANSACTION_TYPES = ['B2C', 'B2B', 'B2G', 'G2C', 'G2B', 'G2G', 'EXP'] as const;
const TERMINAL_TYPES = ['retail', 'restaurant', 'bar', 'grocery'] as const;

// ── POS Config (Terminals) ─────────────────────────────────────────────────

export class CreatePosConfigDto {
  @IsString() @MaxLength(100)
  name!: string;

  @IsOptional() @IsString() @MaxLength(20)
  code?: string;

  @IsOptional() @IsIn(TERMINAL_TYPES)
  terminal_type?: typeof TERMINAL_TYPES[number];

  @IsOptional() @IsUUID()
  branch_id?: string;

  @IsOptional() @IsUUID()
  warehouse_id?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;

  @IsOptional() @IsString() @MaxLength(5000)
  receipt_header?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  receipt_footer?: string;

  @IsOptional() @IsString() @MaxLength(500)
  receipt_logo_url?: string;

  @IsOptional() @IsBoolean()
  is_restaurant?: boolean;

  @IsOptional() @IsBoolean()
  allow_discount?: boolean;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100)
  max_discount_percent?: number;

  @IsOptional() @IsBoolean()
  allow_price_override?: boolean;

  @IsOptional() @IsBoolean()
  allow_refunds?: boolean;

  @IsOptional() @IsBoolean()
  require_customer?: boolean;

  @IsOptional() @IsBoolean()
  iface_tax_included?: boolean;

  @IsOptional() @IsString() @MaxLength(10)
  receipt_prefix?: string;

  @IsOptional() @IsUUID(undefined, { each: true }) @ArrayMaxSize(50)
  payment_method_ids?: string[];

  @IsOptional() @IsIn(['80mm', '58mm'])
  receipt_paper_size?: '80mm' | '58mm';

  @IsOptional() @IsBoolean()
  blind_close?: boolean;

  @IsOptional() @IsUUID()
  company_id?: string;
}

export class UpdatePosConfigDto {
  @IsOptional() @IsString() @MaxLength(100)
  name?: string;

  @IsOptional() @IsString() @MaxLength(20)
  code?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;

  @IsOptional() @IsUUID()
  warehouse_id?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;

  @IsOptional() @IsString() @MaxLength(5000)
  receipt_header?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  receipt_footer?: string;

  @IsOptional() @IsString() @MaxLength(500)
  receipt_logo_url?: string;

  @IsOptional() @IsBoolean()
  is_restaurant?: boolean;

  @IsOptional() @IsBoolean()
  allow_discount?: boolean;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100)
  max_discount_percent?: number;

  @IsOptional() @IsBoolean()
  allow_price_override?: boolean;

  @IsOptional() @IsBoolean()
  allow_refunds?: boolean;

  @IsOptional() @IsBoolean()
  require_customer?: boolean;

  @IsOptional() @IsBoolean()
  iface_tax_included?: boolean;

  @IsOptional() @IsString() @MaxLength(10)
  receipt_prefix?: string;

  @IsOptional() @IsUUID(undefined, { each: true }) @ArrayMaxSize(50)
  payment_method_ids?: string[];

  @IsOptional() @IsIn(['80mm', '58mm'])
  receipt_paper_size?: '80mm' | '58mm';

  @IsOptional() @IsBoolean()
  blind_close?: boolean;
}

// ── Payment Methods ────────────────────────────────────────────────────────

export class CreatePaymentMethodDto {
  @IsString() @MaxLength(100)
  name!: string;

  @IsIn(PAYMENT_TYPES)
  type!: typeof PAYMENT_TYPES[number];

  @IsOptional() @IsBoolean()
  is_cash_count?: boolean;

  @IsOptional() @IsBoolean()
  is_active?: boolean;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  sort_order?: number;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;
}

export class UpdatePaymentMethodDto {
  @IsOptional() @IsString() @MaxLength(100)
  name?: string;

  @IsOptional() @IsIn(PAYMENT_TYPES)
  type?: typeof PAYMENT_TYPES[number];

  @IsOptional() @IsBoolean()
  is_cash_count?: boolean;

  @IsOptional() @IsBoolean()
  is_active?: boolean;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  sort_order?: number;
}

// ── POS Categories ─────────────────────────────────────────────────────────

export class CreatePosCategoryDto {
  @IsString() @MaxLength(100)
  name!: string;

  @IsOptional() @IsUUID()
  parent_id?: string;

  @IsOptional() @IsHexColor()
  color?: string;

  @IsOptional() @IsString() @MaxLength(500)
  image_url?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  sort_order?: number;

  @IsOptional() @IsBoolean()
  is_active?: boolean;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;
}

export class UpdatePosCategoryDto {
  @IsOptional() @IsString() @MaxLength(100)
  name?: string;

  @IsOptional() @IsUUID()
  parent_id?: string;

  @IsOptional() @IsHexColor()
  color?: string;

  @IsOptional() @IsString() @MaxLength(500)
  image_url?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  sort_order?: number;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

// ── Sessions ───────────────────────────────────────────────────────────────

export class DenominationCountDto {
  @IsString() @MaxLength(20)
  label!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  value!: number;

  @Type(() => Number) @IsInt() @Min(0)
  count!: number;
}

export class OpenSessionDto {
  @IsUUID()
  config_id!: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  opening_balance?: number;

  @IsOptional() @IsString() @MaxLength(2000)
  opening_notes?: string;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => DenominationCountDto) @ArrayMaxSize(50)
  opening_denominations?: DenominationCountDto[];
}

export class CashMoveDto {
  @IsIn(CASH_MOVE_TYPES)
  type!: 'in' | 'out';

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01)
  amount!: number;

  @IsOptional() @IsString() @MaxLength(2000)
  reason?: string;
}

export class CloseSessionDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  closing_balance!: number;

  @IsOptional() @IsString() @MaxLength(2000)
  closing_notes?: string;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => DenominationCountDto) @ArrayMaxSize(50)
  closing_denominations?: DenominationCountDto[];
}

export class ListSessionsQueryDto {
  @IsOptional() @IsUUID()
  config_id?: string;

  @IsOptional() @IsIn(SESSION_STATES)
  state?: typeof SESSION_STATES[number];

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

// ── Orders ─────────────────────────────────────────────────────────────────

export class PosOrderLineDto {
  @IsUUID()
  product_id!: string;

  @IsString() @MaxLength(200)
  product_name!: string;

  @IsOptional() @IsString() @MaxLength(50)
  sku?: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(9_999_999_999)
  quantity!: number;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  unit_price!: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100)
  discount_percent?: number;

  @IsOptional() @IsString() @MaxLength(10)
  tax_code?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(500)
  excise_rate?: number;

  @IsOptional() @IsString() @MaxLength(500)
  note?: string;

  // EIMS snapshot fields (rule 28: copied from product at time of sale)
  @IsOptional() @IsString() @MaxLength(15)
  item_code?: string;

  @IsOptional() @IsString() @MaxLength(100)
  invoice_description?: string;

  @IsOptional() @IsString() @MaxLength(10)
  uom_mor_code?: string;

  @IsOptional() @IsString() @MaxLength(20)
  harmonization_code?: string;
}

export class CreatePosOrderDto {
  @IsUUID()
  session_id!: string;

  @IsOptional() @IsUUID()
  customer_id?: string;

  @IsOptional() @IsIn(ORDER_TYPES)
  order_type?: typeof ORDER_TYPES[number];

  @IsOptional() @IsIn(TRANSACTION_TYPES)
  transaction_type?: typeof TRANSACTION_TYPES[number];

  @IsOptional() @IsUUID()
  table_id?: string;

  @ValidateNested({ each: true }) @Type(() => PosOrderLineDto) @ArrayMaxSize(999)
  lines!: PosOrderLineDto[];

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class UpdatePosOrderDto {
  @IsOptional() @IsUUID()
  customer_id?: string;

  @IsOptional() @IsIn(ORDER_TYPES)
  order_type?: typeof ORDER_TYPES[number];

  @IsOptional() @IsUUID()
  table_id?: string;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => PosOrderLineDto) @ArrayMaxSize(999)
  lines?: PosOrderLineDto[];

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class PaymentDto {
  @IsUUID()
  payment_method_id!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01)
  amount!: number;
}

export class PayOrderDto {
  @ValidateNested({ each: true }) @Type(() => PaymentDto) @ArrayMaxSize(10)
  payments!: PaymentDto[];

  /** Optional: the customer's mobile, to text them the invoice and receipt (0911 234 567 or +251911234567). */
  @IsOptional() @IsString() @MaxLength(25)
  customer_phone?: string;
}

export class RefundLineDto {
  @IsUUID()
  line_id!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001)
  quantity!: number;
}

export class RefundOrderDto {
  @IsString() @MaxLength(500)
  reason!: string;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => RefundLineDto) @ArrayMaxSize(999)
  lines?: RefundLineDto[];
}

export class ListOrdersQueryDto {
  @IsOptional() @IsUUID()
  session_id?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsIn(ORDER_STATES)
  state?: typeof ORDER_STATES[number];

  @IsOptional() @IsString() @MaxLength(100)
  q?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

// ── Reports ────────────────────────────────────────────────────────────────

export class ReportQueryDto {
  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @IsUUID()
  config_id?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

// ── Floors & Tables ────────────────────────────────────────────────────────

export class CreateFloorDto {
  @IsUUID()
  config_id!: string;

  @IsString() @MaxLength(100)
  name!: string;

  @IsOptional() @IsHexColor()
  background_color?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  sort_order?: number;

  @IsOptional() @IsBoolean()
  is_active?: boolean;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;
}

export class UpdateFloorDto {
  @IsOptional() @IsString() @MaxLength(100)
  name?: string;

  @IsOptional() @IsHexColor()
  background_color?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  sort_order?: number;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

export class CreateTableDto {
  @IsUUID()
  floor_id!: string;

  @IsString() @MaxLength(50)
  name!: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  seats?: number;

  @IsOptional() @IsIn(TABLE_SHAPES)
  shape?: typeof TABLE_SHAPES[number];

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 })
  position_x?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 })
  position_y?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(10)
  width?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(10)
  height?: number;

  @IsOptional() @IsHexColor()
  color?: string;
}

export class UpdateTableDto {
  @IsOptional() @IsString() @MaxLength(50)
  name?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  seats?: number;

  @IsOptional() @IsIn(TABLE_SHAPES)
  shape?: typeof TABLE_SHAPES[number];

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 })
  position_x?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 })
  position_y?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(10)
  width?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(10)
  height?: number;

  @IsOptional() @IsHexColor()
  color?: string;
}
