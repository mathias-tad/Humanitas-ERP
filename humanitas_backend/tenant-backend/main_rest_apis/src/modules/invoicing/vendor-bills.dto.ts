import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { BILL_DOCUMENT_TYPES, BILL_PAYMENT_MODES, BILL_PAYMENT_STATES, BILL_STATES, BILL_TAX_CODES } from './vendor-bills.rules';

export class VendorBillLineDto {
  @IsOptional() @IsUUID()
  id?: string;

  @IsOptional() @IsIn(['section', 'note'])
  display_type?: 'section' | 'note';

  @IsOptional() @IsUUID()
  product_id?: string;

  /** The line text; empty = the product's name. */
  @IsOptional() @IsString() @MaxLength(500)
  name?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(9_999_999_999)
  quantity?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(999_999_999_999)
  unit_price?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(100)
  discount_percent?: number;

  /** Empty = what the vendor charges by default (VAT 15% when VAT-registered, else turnover tax). */
  @IsOptional() @IsIn(BILL_TAX_CODES)
  tax_code?: string;

  /** The purchase order line it bills (kept when the line is edited). */
  @IsOptional() @IsUUID()
  source_line_id?: string;
}

export class CreateVendorBillDto {
  @IsUUID()
  vendor_id!: string;

  @IsOptional() @IsString() @MaxLength(100)
  vendor_reference?: string;

  @IsOptional() @IsDateString()
  bill_date?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  payment_terms_days?: number;

  @IsOptional() @IsDateString()
  due_date?: string;

  /** Withholding set by hand (overrides what the rate computes). */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  amount_withholding?: number;

  /** Withholding rate (Proclamation 1395/2025 default 3%, goods 20,000 / services 10,000): computes amount_withholding. */
  @IsOptional() @IsUUID()
  withholding_rate_id?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(999) @ValidateNested({ each: true }) @Type(() => VendorBillLineDto)
  lines?: VendorBillLineDto[];
}

export class UpdateVendorBillDto {
  @IsOptional() @IsUUID()
  vendor_id?: string;

  @IsOptional() @IsString() @MaxLength(100)
  vendor_reference?: string;

  @IsOptional() @IsDateString()
  bill_date?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  payment_terms_days?: number;

  @IsOptional() @IsDateString()
  due_date?: string;

  /** Withholding set by hand (overrides what the rate computes). */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  amount_withholding?: number;

  /** Withholding rate (Proclamation 1395/2025 default 3%, goods 20,000 / services 10,000): computes amount_withholding. */
  @IsOptional() @IsUUID()
  withholding_rate_id?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(999) @ValidateNested({ each: true }) @Type(() => VendorBillLineDto)
  lines?: VendorBillLineDto[];
}

export class PostVendorBillDto {
  /** Post although the bill differs from its purchase order or receipts (3-way match). */
  @IsOptional() @IsBoolean()
  accept_differences?: boolean;
}

export class CancelVendorBillDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class RegisterBillPaymentDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999_999)
  amount!: number;

  @IsOptional() @IsDateString()
  payment_date?: string;

  @IsOptional() @IsIn(BILL_PAYMENT_MODES)
  payment_mode?: string;

  /** Transfer or cheque number. */
  @IsOptional() @IsString() @MaxLength(100)
  reference?: string;

  @IsOptional() @IsString() @MaxLength(100)
  bank_name?: string;

  @IsOptional() @IsString() @MaxLength(50)
  account_number?: string;

  @IsOptional() @IsString() @MaxLength(255)
  memo?: string;
}

export class CancelBillPaymentDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class ListVendorBillsQueryDto {
  @IsOptional() @IsIn(BILL_STATES)
  state?: string;

  @IsOptional() @IsIn(BILL_DOCUMENT_TYPES)
  document_type?: string;

  @IsOptional() @IsIn(BILL_PAYMENT_STATES)
  payment_state?: string;

  /** to_pay = posted and not fully paid; overdue = to_pay and past the due date; exception = posted with accepted differences. */
  @IsOptional() @IsIn(['to_pay', 'overdue', 'exception'])
  filter?: string;

  @IsOptional() @IsUUID()
  vendor_id?: string;

  @IsOptional() @IsString() @MaxLength(30)
  source_model?: string;

  @IsOptional() @IsUUID()
  source_id?: string;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

export class CreateVendorCreditNoteDto {
  /** Printed on the note and explains the reversal (return / price correction). */
  @IsString() @MaxLength(500)
  reason!: string;
}

export class CreateVendorDebitNoteDto {
  /** Printed on the note and explains the extra charge. */
  @IsString() @MaxLength(500)
  reason!: string;

  /** Start from the bill's lines (edit quantities and prices on the draft); else an empty draft. */
  @IsOptional() @IsBoolean()
  copy_lines?: boolean;
}

/** A draft a module built on Invoicing makes from its own document (Purchasing: an order). */
export interface BillDraftFromSource {
  vendor_id: string;
  vendor_reference?: string | null;
  payment_terms_days?: number | null;
  currency?: string | null;
  notes?: string | null;
  company_id: string | null;
  branch_id: string | null;
  source_model: string;
  source_id: string;
  origin: string;
  lines: {
    display_type?: 'section' | 'note' | null;
    product_id: string | null;
    name: string;
    uom_id?: string | null;
    quantity: number;
    unit_price: number;
    discount_percent: number;
    tax_code: string | null;
    source_line_id: string | null;
  }[];
}
