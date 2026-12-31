import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

export class CreateWithholdingCertificateDto {
  /** Optional when e-invoicing is on: the bill is found from the supplier's IRN at MoR. */
  @IsOptional() @IsUUID()
  vendor_bill_id?: string;

  /** The seller's MoR-registered invoice IRN — required for the MoR withholding receipt. */
  @IsString() @MaxLength(100)
  invoice_irn!: string;

  @IsOptional() @IsUUID()
  bill_payment_id?: string;

  @IsOptional() @IsIn(['TWHT', 'WTHOT', 'WHOP2'])
  withhold_type?: string;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100)
  withhold_rate?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  pre_tax_amount?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  withholding_amount?: number;

  @IsOptional() @IsString() @MaxLength(200)
  reason?: string;

  @IsOptional() @IsString() @MaxLength(50)
  manual_receipt_number?: string;

  @IsOptional() @IsDateString()
  certificate_date?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class UpdateWithholdingCertificateDto {
  @IsOptional() @IsString() @MaxLength(100)
  invoice_irn?: string;

  @IsOptional() @IsIn(['TWHT', 'WTHOT', 'WHOP2'])
  withhold_type?: string;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100)
  withhold_rate?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  pre_tax_amount?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  withholding_amount?: number;

  @IsOptional() @IsString() @MaxLength(200)
  reason?: string;

  @IsOptional() @IsString() @MaxLength(50)
  manual_receipt_number?: string;

  @IsOptional() @IsDateString()
  certificate_date?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class ListWithholdingCertificatesQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;

  @IsOptional() @IsString()
  search?: string;

  @IsOptional() @IsIn(['draft', 'confirmed', 'sent', 'cancelled'])
  state?: string;

  @IsOptional() @IsIn(['draft', 'ready', 'pending', 'queued', 'registered', 'refused', 'failed'])
  eims_status?: string;

  @IsOptional() @IsUUID()
  vendor_bill_id?: string;

  @IsOptional() @IsUUID()
  vendor_id?: string;
}

export class ConfirmCertificateDto {
  @IsOptional() @IsString() @MaxLength(100)
  invoice_irn?: string;
}

export class CancelCertificateDto {
  @IsString() @MaxLength(500)
  reason!: string;
}

export class LookupWithholdingIrnDto {
  /** The IRN printed on the supplier's invoice. */
  @IsString() @MaxLength(100)
  irn!: string;
}
