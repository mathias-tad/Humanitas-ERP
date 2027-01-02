import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';
import { DOCUMENT_TYPES, INVOICE_STATES, PAYMENT_MODES, PAYMENT_STATES, TRANSACTION_TYPES, type TransactionType } from './invoicing.rules';

export class InvoiceLineDto {
  /** Keep an existing line's id. */
  @IsOptional() @IsUUID()
  id?: string;

  @IsOptional() @IsIn(['section', 'note'])
  display_type?: 'section' | 'note';

  @IsOptional() @IsUUID()
  product_id?: string;

  /** The line text; empty = the product's invoice description. */
  @IsOptional() @IsString() @MaxLength(2000)
  name?: string;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(9_999_999_999)
  quantity?: number;

  /** An invoice states its prices (from the order, or typed); there is no price list here. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  unit_price?: number;

  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100)
  discount_percent?: number;

  /** Or a fixed discount on the line (setting "discounts as a fixed amount"); the percent is shown. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  discount_amount?: number;
}

class InvoiceHeaderDto {
  @IsOptional() @IsIn(TRANSACTION_TYPES)
  transaction_type?: TransactionType;

  @IsOptional() @IsDateString()
  invoice_date?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365)
  payment_terms_days?: number;

  @IsOptional() @IsDateString()
  due_date?: string;

  @IsOptional() @IsIn(PAYMENT_MODES)
  payment_mode?: string;

  @IsOptional() @IsString() @MaxLength(100)
  customer_reference?: string;

  @IsOptional() @IsString() @MaxLength(100)
  contract_number?: string;

  @IsOptional() @IsUUID()
  salesperson_id?: string;

  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  terms?: string;

  @IsOptional() @ValidateNested({ each: true }) @Type(() => InvoiceLineDto) @ArrayMaxSize(999)
  lines?: InvoiceLineDto[];
}

export class CreateInvoiceDto extends InvoiceHeaderDto {
  @IsUUID()
  customer_id!: string;

  @IsOptional() @IsUUID()
  company_id?: string;

  @IsOptional() @IsUUID()
  branch_id?: string;
}

export class UpdateInvoiceDto extends InvoiceHeaderDto {
  /** Only on a draft. */
  @IsOptional() @IsUUID()
  customer_id?: string;
}

export class ListInvoicesQueryDto {
  @IsOptional() @IsIn(INVOICE_STATES)
  state?: string;

  @IsOptional() @IsIn(DOCUMENT_TYPES)
  document_type?: string;

  @IsOptional() @IsIn(PAYMENT_STATES)
  payment_state?: string;

  /** to_pay = posted and not fully paid; overdue = to_pay and past the due date; waiting_mor = posted and waiting to be sent or refused. */
  @IsOptional() @IsIn(['to_pay', 'overdue', 'waiting_mor'])
  filter?: string;

  @IsOptional() @IsUUID()
  customer_id?: string;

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

/** Customer payments list (Accounting -> Customers -> Payments). */
export class ListPaymentsQueryDto {
  @IsOptional() @IsIn(['posted', 'cancelled'])
  state?: string;

  @IsOptional() @IsIn(PAYMENT_MODES)
  payment_mode?: string;

  /** MoR receipt: sent = registered; not_sent = still to send (waiting, refused or failed); failed = refused or failed. */
  @IsOptional() @IsIn(['sent', 'not_sent', 'failed'])
  mor?: string;

  @IsOptional() @IsUUID()
  customer_id?: string;

  @IsOptional() @IsUUID()
  invoice_id?: string;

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

export class PostInvoiceDto {}

export class CancelInvoiceDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class CreditLineDto {
  @IsUUID()
  line_id!: string;

  /** Units back at the invoice price. */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0)
  quantity?: number;

  /** Or an amount before VAT (price adjustment: the goods stay; the product's VAT is added). */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  amount?: number;
}

export class CreateCreditNoteDto {
  /** Printed on the memo and sent to MoR (Reason 200). */
  @IsString() @MaxLength(200)
  reason!: string;

  /** Empty = credit everything still creditable. */
  @IsOptional() @ValidateNested({ each: true }) @Type(() => CreditLineDto) @ArrayMaxSize(999)
  lines?: CreditLineDto[];

  @IsOptional() @IsDateString()
  invoice_date?: string;
}

export class CreateDebitNoteDto {
  /** Printed on the memo and sent to MoR (Reason 200). */
  @IsString() @MaxLength(200)
  reason!: string;

  /** Start from the invoice's lines (edit quantities and prices on the draft); else an empty draft. */
  @IsOptional() @IsBoolean()
  copy_lines?: boolean;

  @IsOptional() @IsDateString()
  invoice_date?: string;
}

export class RegisterPaymentDto {
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(999_999_999_999)
  amount!: number;

  @IsOptional() @IsDateString()
  payment_date?: string;

  @IsOptional() @IsIn(PAYMENT_MODES)
  payment_mode?: string;

  @IsOptional() @IsString() @MaxLength(100)
  transaction_number?: string;

  @IsOptional() @IsString() @MaxLength(50)
  cheque_number?: string;

  @IsOptional() @IsString() @MaxLength(100)
  bank_name?: string;

  @IsOptional() @IsString() @MaxLength(50)
  account_number?: string;

  @IsOptional() @IsString() @MaxLength(100)
  collector_name?: string;

  @IsOptional() @IsString() @MaxLength(255)
  memo?: string;

  /**
   * An early-payment discount this payment settles with it (the payment term's discount, paid in
   * time, with the payment settling the rest); the invoice's early_discount says what is allowed.
   */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999)
  discount_amount?: number;
}

export class CancelPaymentDto {
  @IsOptional() @IsString() @MaxLength(500)
  reason?: string;
}

export class UpdateInvoicingSettingsDto {
  @IsOptional() @IsIn(PAYMENT_MODES)
  default_payment_mode?: string;

  @IsOptional() @IsString() @MaxLength(10000)
  default_terms?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  payment_instructions?: string;

  /** How line discounts are typed: a percent, or a fixed amount (the percent shown). */
  @IsOptional() @IsIn(['percent', 'amount'])
  discount_entry?: 'percent' | 'amount';
}

/** Used by modules built on Invoicing (Sales): a draft made from their document. */
export interface DraftFromSource {
  customer_id: string;
  transaction_type: TransactionType;
  currency: string;
  payment_terms_days: number;
  customer_reference: string | null;
  salesperson_id: string | null;
  notes: string | null;
  terms: string | null;
  company_id: string | null;
  branch_id: string | null;
  source_model: string;
  source_id: string;
  origin: string;
  /** How it is paid (one of PAYMENT_MODES; MoR PaymentDetails.Mode); the invoicing default when absent. */
  payment_mode?: string | null;
  /** Lines with their stored figures source (snapshot taken from the source document's lines). */
  lines: {
    display_type: 'section' | 'note' | null;
    product_id: string | null;
    name: string;
    item_code: string | null;
    invoice_description: string | null;
    uom_id: string | null;
    unit_code: string | null;
    nature_of_supply: string | null;
    harmonization_code: string | null;
    tax_code: string | null;
    excise_rate: number;
    quantity: number;
    unit_price: number;
    discount_percent: number;
    source_line_id: string | null;
  }[];
}

/** Cancel several registered documents at MoR with one reason. */
export class BulkCancelAtMorDto {
  @IsArray() @ArrayMaxSize(100) @IsUUID('4', { each: true })
  ids!: string[];

  /** MoR cancellation reason: 1 duplicate, 2 data entry mistake, 3 order cancelled, 4 other (remark required). */
  @Type(() => Number) @IsInt() @Min(1) @Max(4)
  reason_code!: number;

  @IsOptional() @IsString() @MaxLength(200)
  remark?: string;
}

export class CancelRequestsQueryDto {
  @IsOptional() @IsIn(['pending', 'approved', 'rejected', 'done', 'partly_done', 'failed', 'withdrawn'])
  state?: string;
}

export class DecideCancelRequestDto {
  @IsOptional() @IsString() @MaxLength(500)
  note?: string;
}

export class BulkSendEinvoiceDto {
  @IsArray() @ArrayMaxSize(200) @IsUUID('4', { each: true })
  ids!: string[];
}
