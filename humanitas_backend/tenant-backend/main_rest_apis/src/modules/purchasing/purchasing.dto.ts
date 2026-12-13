import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { PURCHASE_TAX_CODES, type PurchaseTaxCode } from './purchasing.rules';

const STATES = ['draft', 'sent', 'to_approve', 'purchase', 'done', 'cancel'] as const;

export class PurchaseLineDto {
  /** Keep an existing line's id so its received quantity stays with it. */
  @IsOptional() @IsUUID()
  id?: string;

  @IsOptional() @IsIn(['section', 'note'])
  display_type?: 'section' | 'note';

  @IsOptional() @IsUUID()
  product_id?: string;

  /** Empty = the vendor's product name, else the product's purchase description or name. */
  @IsOptional() @IsString() @MaxLength(2000)
  name?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(9_999_999_999)
  quantity?: number;

  /** Empty = the vendor price list, else the product's cost. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  unit_price?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100)
  discount_percent?: number;

  /** Empty = VAT 15% from a VAT-registered vendor, else turnover tax. */
  @IsOptional() @IsIn(PURCHASE_TAX_CODES)
  tax_code?: PurchaseTaxCode;

  @IsOptional() @IsDateString()
  date_planned?: string;
}

class PurchaseHeaderDto {
  @IsOptional() @IsString() @MaxLength(100)
  vendor_reference?: string;

  @IsOptional() @IsUUID()
  buyer_id?: string | null;

  @IsOptional() @IsUUID()
  warehouse_id?: string | null;

  @IsOptional() @IsDateString()
  date_planned?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  origin?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  payment_terms_days?: number;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  terms?: string;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => PurchaseLineDto) @ArrayMaxSize(999)
  lines?: PurchaseLineDto[];
}

export class CreatePurchaseOrderDto extends PurchaseHeaderDto {
  @IsUUID()
  vendor_id!: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;
}

export class UpdatePurchaseOrderDto extends PurchaseHeaderDto {
  @IsOptional() @IsUUID()
  vendor_id?: string;
}

export class ListPurchaseOrdersQueryDto {
  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @IsIn(STATES)
  state?: string;

  /** rfqs (draft, sent, to approve) or orders (confirmed, locked). */
  @IsOptional() @IsIn(['rfqs', 'orders'])
  kind?: string;

  @IsOptional() @IsUUID()
  vendor_id?: string;

  /** Receipt status; to_receive = goods still to arrive (nothing or partly received). */
  @IsOptional() @IsIn(['nothing', 'partial', 'full', 'to_receive'])
  receipt_status?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

export class CancelPurchaseOrderDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class UpdatePurchaseSettingsDto {
  /** Orders worth at least this (untaxed) need approve_purchase_orders; null = never. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  approval_amount?: number | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  default_lead_days?: number;

  @IsOptional() @IsBoolean()
  lock_received_orders?: boolean;

  @IsOptional() @IsString() @MaxLength(10000)
  default_terms?: string | null;
}

export class VendorPriceDto {
  @IsUUID()
  product_id!: string;

  @IsUUID()
  vendor_id!: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(10_000)
  sequence?: number;

  @IsOptional() @IsString() @MaxLength(64)
  vendor_product_code?: string;

  @IsOptional() @IsString() @MaxLength(255)
  vendor_product_name?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(9_999_999_999)
  min_quantity?: number;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  price!: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  lead_days?: number;

  @IsOptional() @IsDateString()
  valid_from?: string | null;

  @IsOptional() @IsDateString()
  valid_to?: string | null;
}

export class ListVendorPricesQueryDto {
  @IsOptional() @IsUUID()
  product_id?: string;

  @IsOptional() @IsUUID()
  vendor_id?: string;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;
}

export class ReplenishmentNeedDto {
  @IsUUID()
  product_id!: string;

  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0.0001) @Max(9_999_999_999)
  quantity!: number;

  @IsOptional() @IsUUID()
  warehouse_id?: string;
}

export class RfqsFromNeedsDto {
  @ValidateNested({ each: true }) @Type(() => ReplenishmentNeedDto) @ArrayMinSize(1) @ArrayMaxSize(500)
  needs!: ReplenishmentNeedDto[];
}

/** Ask another vendor for the same products (alternative request for quotation). */
export class CreateAlternativeDto {
  @IsUUID()
  vendor_id!: string;

  /** false = an empty request in the same group. */
  @IsOptional() @IsBoolean()
  copy_lines?: boolean;
}
