import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { CREDIT_CHECKS, DISPLAY_TYPES, INVOICE_POLICIES, ORDER_STATES, OVERDUE_CHECKS, TRANSACTION_TYPES, type TransactionType } from './sales.rules';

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

/** An optional product offered on a quotation (outside the totals until the customer takes it). */
export class OrderOptionDto {
  @IsOptional() @IsUUID()
  id?: string;

  @IsUUID()
  product_id!: string;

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
  transaction_type?: TransactionType;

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

  /** Bill what was ordered or what was delivered (default: Sales Settings). */
  @IsOptional() @IsIn(INVOICE_POLICIES)
  invoice_policy?: 'order' | 'delivery';

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  terms?: string;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => OrderLineDto) @ArrayMaxSize(999)
  lines?: OrderLineDto[];

  /** Optional products (quotations only). */
  @IsOptional() @ValidateNested({ each: true }) @Type(() => OrderOptionDto) @ArrayMaxSize(50)
  options?: OrderOptionDto[];
}

export class CreateOrderDto extends OrderHeaderDto {
  @IsUUID()
  customer_id!: string;

  /** Start from a quotation template: its lines, optional products, validity, notes and terms fill what is not sent. */
  @IsOptional() @IsUUID()
  template_id?: string;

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
  transaction_type?: TransactionType;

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

  /** Orders with something to invoice (to_invoice), fully invoiced, or nothing to invoice. */
  @IsOptional() @IsIn(['no', 'to_invoice', 'invoiced'])
  invoice_status?: string;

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

  @IsOptional() @IsIn(INVOICE_POLICIES)
  invoice_policy?: 'order' | 'delivery';

  /** Customers with overdue invoices: off, warn on the order, or block shipping their goods. */
  @IsOptional() @IsIn(OVERDUE_CHECKS)
  overdue_check?: 'off' | 'warn' | 'block';

  /** Days after the due date before an invoice counts as overdue for the check. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  overdue_grace_days?: number;

  /** When a delivery is done: make no invoice, a draft invoice, or post it. */
  @IsOptional() @IsIn(['off', 'draft', 'post'])
  invoice_on_delivery?: 'off' | 'draft' | 'post';

  /** Days from delivery/invoice date a customer may request a return (0 = no limit). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(3650)
  return_window_days?: number;

  /** Whether a new RMA requires manager approval before creating the return transfer. */
  @IsOptional() @IsBoolean()
  return_approval_required?: boolean;
}

export class OrderInvoiceLineDto {
  @IsUUID()
  line_id!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0)
  quantity!: number;
}

/** Create invoice from an order: empty lines = everything that can be invoiced now. */
export class CreateOrderInvoiceDto {
  @IsOptional() @ValidateNested({ each: true }) @Type(() => OrderInvoiceLineDto) @ArrayMaxSize(999)
  lines?: OrderInvoiceLineDto[];

  /** When true, deduct already-paid down payments as negative lines on this invoice. */
  @IsOptional() @IsBoolean()
  deduct_down_payments?: boolean;
}

/** Create a down payment invoice for a confirmed order. */
export class CreateDownPaymentDto {
  /** 'fixed' = an exact amount; 'percentage' = a share of the order total. */
  @IsIn(['fixed', 'percentage'])
  dp_type!: 'fixed' | 'percentage';

  /** The fixed amount (in the order's currency) or the percentage (0–100). */
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.01) @Max(999_999_999_999)
  dp_value!: number;

  /** A product that represents the down payment on the invoice line (optional). */
  @IsOptional() @IsUUID()
  product_id?: string;
}

export class TemplateLineDto {
  @IsOptional() @IsIn(DISPLAY_TYPES)
  display_type?: 'section' | 'note';

  @IsOptional() @IsBoolean()
  is_optional?: boolean;

  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  name?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(9_999_999_999)
  quantity?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100)
  discount_percent?: number;
}

export class SaveQuotationTemplateDto {
  @IsString() @MaxLength(150)
  name!: string;

  /** Days a quotation from this template stays valid; empty = Sales Settings. */
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  validity_days?: number | null;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  terms?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;

  @ValidateNested({ each: true }) @Type(() => TemplateLineDto) @ArrayMaxSize(200)
  lines!: TemplateLineDto[];
}

