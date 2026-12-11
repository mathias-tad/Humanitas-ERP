import { IsString, IsOptional, IsUUID, IsDateString, IsEnum, IsInt, IsBoolean, Min, IsArray, ValidateNested, IsNumber } from 'class-validator';
import { Type } from 'class-transformer';
import { RECURRENCE_UNITS, BILLING_MODES, INVOICE_MODES, CLOSE_REASONS, type RecurrenceUnit, type BillingMode, type InvoiceMode, type CloseReason } from './subscriptions.rules';

// ── Subscription Plans ────────────────────────────────────────────────────────

export class CreateSubscriptionPlanDto {
  @IsString() name!: string;
  @IsEnum(RECURRENCE_UNITS) @IsOptional() recurrence_unit?: RecurrenceUnit;
  @IsInt() @Min(1) @IsOptional() recurrence_every?: number;
  @IsEnum(BILLING_MODES) @IsOptional() billing_mode?: BillingMode;
  @IsInt() @Min(0) @IsOptional() minimum_term_months?: number;
  @IsBoolean() @IsOptional() auto_renew?: boolean;
  @IsInt() @Min(0) @IsOptional() renewal_days?: number;
  @IsEnum(INVOICE_MODES) @IsOptional() invoice_mode?: InvoiceMode;
  @IsString() @IsOptional() description?: string;
}

export class UpdateSubscriptionPlanDto extends CreateSubscriptionPlanDto {
  @IsBoolean() @IsOptional() is_active?: boolean;
}

// ── Subscription Lines ────────────────────────────────────────────────────────

export class SubscriptionLineDto {
  @IsString() @IsOptional() display_type?: 'section' | 'note' | null;
  @IsUUID() @IsOptional() product_id?: string;
  @IsString() @IsOptional() name?: string;
  @IsNumber() @IsOptional() quantity?: number;
  @IsNumber() @IsOptional() unit_price?: number;
  @IsNumber() @IsOptional() discount_percent?: number;
}

// ── Subscriptions ────────────────────────────────────────────────────────────

export class CreateSubscriptionDto {
  @IsUUID() customer_id!: string;
  @IsUUID() @IsOptional() plan_id?: string;
  @IsEnum(RECURRENCE_UNITS) @IsOptional() recurrence_unit?: RecurrenceUnit;
  @IsInt() @Min(1) @IsOptional() recurrence_every?: number;
  @IsEnum(BILLING_MODES) @IsOptional() billing_mode?: BillingMode;
  @IsEnum(INVOICE_MODES) @IsOptional() invoice_mode?: InvoiceMode;
  @IsDateString() start_date!: string;
  @IsDateString() @IsOptional() end_date?: string;
  @IsBoolean() @IsOptional() auto_renew?: boolean;
  @IsInt() @Min(0) @IsOptional() renewal_days?: number;
  @IsUUID() @IsOptional() salesperson_id?: string;
  @IsString() @IsOptional() transaction_type?: string;
  @IsString() @IsOptional() currency?: string;
  @IsInt() @Min(0) @IsOptional() payment_terms_days?: number;
  @IsArray() @ValidateNested({ each: true }) @Type(() => SubscriptionLineDto)
  lines!: SubscriptionLineDto[];
}

export class UpdateSubscriptionDto {
  @IsUUID() @IsOptional() customer_id?: string;
  @IsUUID() @IsOptional() plan_id?: string;
  @IsEnum(RECURRENCE_UNITS) @IsOptional() recurrence_unit?: RecurrenceUnit;
  @IsInt() @Min(1) @IsOptional() recurrence_every?: number;
  @IsEnum(BILLING_MODES) @IsOptional() billing_mode?: BillingMode;
  @IsEnum(INVOICE_MODES) @IsOptional() invoice_mode?: InvoiceMode;
  @IsDateString() @IsOptional() start_date?: string;
  @IsDateString() @IsOptional() end_date?: string;
  @IsBoolean() @IsOptional() auto_renew?: boolean;
  @IsInt() @Min(0) @IsOptional() renewal_days?: number;
  @IsUUID() @IsOptional() salesperson_id?: string;
  @IsString() @IsOptional() transaction_type?: string;
  @IsString() @IsOptional() currency?: string;
  @IsInt() @Min(0) @IsOptional() payment_terms_days?: number;
  @IsArray() @ValidateNested({ each: true }) @Type(() => SubscriptionLineDto) @IsOptional()
  lines?: SubscriptionLineDto[];
}

export class ListSubscriptionsQueryDto {
  @IsString() @IsOptional() state?: string;
  @IsString() @IsOptional() search?: string;
  @IsString() @IsOptional() customer_id?: string;
  @IsInt() @Min(1) @IsOptional() @Type(() => Number) page?: number;
  @IsInt() @Min(1) @IsOptional() @Type(() => Number) limit?: number;
}

export class CloseSubscriptionDto {
  @IsEnum(CLOSE_REASONS) close_reason!: CloseReason;
  @IsString() @IsOptional() close_note?: string;
}

export class UpsellDownsellDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => SubscriptionLineDto)
  lines!: SubscriptionLineDto[];
}

// ── MRR ──────────────────────────────────────────────────────────────────────

export class MrrQueryDto {
  @IsString() @IsOptional() from?: string;
  @IsString() @IsOptional() to?: string;
}
