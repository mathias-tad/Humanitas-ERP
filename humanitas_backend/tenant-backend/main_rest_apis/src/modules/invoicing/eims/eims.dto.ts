import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUrl, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

/** E-invoicing settings. Secrets are write-only: send a value to set it, null or '' to clear it. */
export class UpdateEimsSettingsDto {
  /** The one-time code sent by email or SMS; needed to change credentials already saved. */
  @IsOptional() @IsString() @MaxLength(12)
  verification_code?: string;

  @IsOptional() @IsBoolean()
  enabled?: boolean;

  @IsOptional() @IsBoolean()
  auto_send_pos?: boolean;

  /** Cancellations at MoR need a second person's approval. */
  @IsOptional() @IsBoolean()
  cancel_approval?: boolean;

  @IsOptional() @IsIn(['sandbox', 'production'])
  environment?: 'sandbox' | 'production';

  @IsOptional() @IsUrl({ require_tld: false, require_protocol: true, protocols: ['http', 'https'] }) @MaxLength(255)
  base_url?: string;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsUrl({ require_tld: false, require_protocol: true, protocols: ['http', 'https'] }) @MaxLength(255)
  sandbox_url?: string | null;

  @IsOptional() @Type(() => Number) @IsInt() @Min(3) @Max(120)
  api_timeout_seconds?: number;

  /** How far (in %) an invoice's exchange rate may be from the recorded rate before it is held back (MoR code 7030). */
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.1) @Max(20)
  fx_max_deviation_pct?: number;

  /** Years registered documents and the MoR exchange log are kept (at least the legal five). */
  @IsOptional() @Type(() => Number) @IsInt() @Min(5) @Max(30)
  retention_years?: number;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Matches(/^[0-9]{10}$/, { message: 'The seller TIN has 10 digits' })
  seller_tin?: string | null;

  @IsOptional() @IsString() @MaxLength(100) seller_legal_name?: string;
  @IsOptional() @IsString() @MaxLength(100) seller_trade_name?: string;
  @IsOptional() @IsString() @MaxLength(15) seller_sub_tin?: string;
  @IsOptional() @IsString() @MaxLength(20) seller_vat_number?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsDateString() seller_vat_registered_on?: string | null;
  @IsOptional() @IsString() @MaxLength(3) seller_region?: string;
  @IsOptional() @IsString() @MaxLength(50) seller_city?: string;
  @IsOptional() @IsString() @MaxLength(100) seller_zone?: string;
  @IsOptional() @IsString() @MaxLength(100) seller_subcity?: string;
  @IsOptional() @IsString() @MaxLength(50) seller_wereda?: string;
  @IsOptional() @IsString() @MaxLength(100) seller_kebele?: string;
  @IsOptional() @IsString() @MaxLength(50) seller_house_number?: string;
  @IsOptional() @IsString() @MaxLength(100) seller_locality?: string;
  @IsOptional() @IsString() @MaxLength(20) seller_phone?: string;
  @IsOptional() @IsString() @MaxLength(100) seller_email?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsIn(['S', 'M', 'L']) business_size?: string | null;
  @IsOptional() @IsIn(['VAT', 'TOT']) tax_account?: 'VAT' | 'TOT';
  @IsOptional() @IsBoolean() seller_is_government?: boolean;
  @IsOptional() @IsIn(['ERP', 'POS', 'SPOS', 'CRM']) system_type?: string;
  @IsOptional() @IsString() @MaxLength(10) system_number?: string;
  @IsOptional() @IsString() @MaxLength(50) tax_center?: string;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(200) client_id?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(500) client_secret?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(500) api_key?: string | null;
  /** PEM private key (INSA PKI, RSA 2048); stored encrypted, never returned. */
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsString() @MaxLength(10000) @Matches(/-----BEGIN [A-Z ]*PRIVATE KEY-----/, { message: 'The private key must be in PEM format' })
  private_key_pem?: string | null;
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(200) key_passphrase?: string | null;
  /** PEM certificate issued by INSA for the seller TIN. */
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @IsString() @MaxLength(20000) @Matches(/-----BEGIN CERTIFICATE-----/, { message: 'The certificate must be in PEM format' })
  certificate_pem?: string | null;

  /** Certificate request form details (INSA). */
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Matches(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, { message: 'Enter a valid INSA email' }) @MaxLength(150)
  insa_email?: string | null;
  @IsOptional() @IsString() @MaxLength(150) csr_contact_name?: string;
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Matches(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, { message: 'Enter a valid contact email' }) @MaxLength(150)
  csr_contact_email?: string | null;
  @IsOptional() @IsString() @MaxLength(30) csr_contact_phone?: string;
  @IsOptional() @IsString() @MaxLength(200) csr_contact_address?: string;
  @IsOptional() @IsString() @MaxLength(100) csr_department?: string;
  @IsOptional() @IsString() @MaxLength(150) software_supplier?: string;
}

export class ReopenOnboardingDto {
  @IsString() @MaxLength(1000)
  reason!: string;
}

export class CancelAtMorDto {
  /** MoR cancellation reason: 1 duplicate, 2 data entry mistake, 3 order cancelled, 4 other (remark required). */
  @Type(() => Number) @IsInt() @Min(1) @Max(4)
  reason_code!: number;

  @IsOptional() @IsString() @MaxLength(200)
  remark?: string;
}

export class AuditQueryDto {
  @IsOptional() @IsString()
  invoice_id?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;

  @IsOptional() @IsDateString()
  before?: string;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** A new key and certificate request for INSA. */
export class GenerateCertificateRequestDto {
  @IsOptional() @IsIn(['new', 'renewal'])
  request_type?: 'new' | 'renewal';

  /** O: the organisation (default: the seller's legal name). */
  @IsOptional() @IsString() @MaxLength(64)
  organization?: string;

  /** OU: the department or establishment (default: the organisation). */
  @IsOptional() @IsString() @MaxLength(64)
  department?: string;

  /** The email in the request: INSA only answers mail from it. */
  @IsString() @Matches(EMAIL, { message: 'Enter a valid contact email' }) @MaxLength(150)
  contact_email!: string;

  @IsString() @MaxLength(150)
  contact_name!: string;

  @IsString() @MaxLength(30)
  contact_phone!: string;

  @IsOptional() @IsString() @MaxLength(200)
  contact_address?: string;

  @IsOptional() @IsString() @MaxLength(150)
  software_supplier?: string;

  @IsOptional() @Matches(EMAIL, { message: 'Enter a valid INSA email' }) @MaxLength(150)
  insa_email?: string;
}

export class SendInsaRequestDto {
  @IsOptional() @IsIn(['new', 'renewal', 'revocation'])
  request_type?: 'new' | 'renewal' | 'revocation';
}

export class RequestFormQueryDto {
  @IsOptional() @IsIn(['new', 'renewal', 'revocation'])
  request_type?: 'new' | 'renewal' | 'revocation';
}

/** The file INSA sent back: the company certificate, usually followed by the INSA CA certificates. */
export class InstallCertificateDto {
  @IsString() @MaxLength(50000) @Matches(/-----BEGIN CERTIFICATE-----/, { message: 'The certificate must be in PEM format (-----BEGIN CERTIFICATE-----)' })
  certificate_pem!: string;
}

export class EimsLogQueryDto {
  @IsOptional() @IsString() @MaxLength(40)
  action?: string;

  @IsOptional() @IsIn(['ok', 'failed'])
  result?: 'ok' | 'failed';

  /** INV, CRE, DEB, RCT (sales receipt), WHT (withholding receipt), CERT (INSA certificate), OTHER. */
  @IsOptional() @IsIn(['INV', 'CRE', 'DEB', 'RCT', 'WHT', 'CERT', 'OTHER'])
  document_type?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;

  /** Document number, IRN, RRN, buyer name or TIN. */
  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

/** E-invoice register: documents sent (or to be sent) to MoR. Dates are MoR days (Ethiopian time). */
export class EimsAuditExportQueryDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from is a date YYYY-MM-DD' })
  from!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to is a date YYYY-MM-DD' })
  to!: string;
}

export class EimsRegisterQueryDto {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'from is a date YYYY-MM-DD' })
  from?: string;

  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'to is a date YYYY-MM-DD' })
  to?: string;

  @IsOptional() @IsIn(['registered', 'ready', 'pending', 'queued', 'refused', 'cancelled'])
  status?: 'registered' | 'ready' | 'pending' | 'queued' | 'refused' | 'cancelled';

  @IsOptional() @IsIn(['INV', 'CRE', 'DEB'])
  document_type?: 'INV' | 'CRE' | 'DEB';

  @IsOptional() @IsString() @MaxLength(10)
  system_number?: string;

  /** Document number, IRN, MoR document number, buyer name or TIN. */
  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

/** The X/Z summary of one MoR day (today when absent). */
export class EimsDailyQueryDto {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date is YYYY-MM-DD' })
  date?: string;

  @IsOptional() @IsString() @MaxLength(10)
  system_number?: string;
}

/** A MoR code published after go-live (units and regions only; see EimsCodesService). */
export class CreateEimsCodeDto {
  @IsIn(['unit', 'region'])
  list_name!: 'unit' | 'region';

  @IsString() @MaxLength(20)
  code!: string;

  @IsString() @MaxLength(100)
  name!: string;
}

export class UpdateEimsCodeDto {
  @IsOptional() @IsString() @MaxLength(100)
  name?: string;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

/** A MoR source system of a branch, POS terminal or device (featureslist §39). */
export class CreateEimsSystemDto {
  @IsString() @MaxLength(100)
  name!: string;

  @IsIn(['ERP', 'POS', 'SPOS', 'CRM'])
  system_type!: 'ERP' | 'POS' | 'SPOS' | 'CRM';

  @IsString() @MaxLength(10)
  system_number!: string;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID()
  branch_id?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID()
  pos_config_id?: string | null;
}

/** The system number never changes (MoR registered it); the rest may. */
export class UpdateEimsSystemDto {
  @IsOptional() @IsString() @MaxLength(100)
  name?: string;

  @IsOptional() @IsIn(['ERP', 'POS', 'SPOS', 'CRM'])
  system_type?: 'ERP' | 'POS' | 'SPOS' | 'CRM';

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID()
  branch_id?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsUUID()
  pos_config_id?: string | null;

  @IsOptional() @IsBoolean()
  is_active?: boolean;
}

/** A branch's own e-invoicing details; an empty value (or null) means the company's. */
export class EimsBranchSettingsDto {
  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Matches(/^[0-9]{1,15}$/, { message: 'The sub-TIN is up to 15 digits' })
  seller_sub_tin?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(100)
  seller_trade_name?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Matches(/^[0-9]{1,3}$/, { message: 'The region is a MoR region code (1 to 3 digits)' })
  seller_region?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(50)
  seller_city?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(100)
  seller_zone?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(100)
  seller_subcity?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(50)
  seller_wereda?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(100)
  seller_kebele?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(50)
  seller_house_number?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(100)
  seller_locality?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Matches(/^\+?[0-9 ]{6,20}$/, { message: 'The phone is 6 to 20 digits' })
  seller_phone?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null && v !== '') @Matches(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, { message: 'Enter a valid email' }) @MaxLength(100)
  seller_email?: string | null;

  @IsOptional() @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(100)
  tax_center?: string | null;

  /** null = the company's choice. */
  @IsOptional() @ValidateIf((_, v) => v !== null) @IsBoolean()
  auto_send_pos?: boolean | null;
}

export class CredentialCodeDto {
  @IsIn(['email', 'sms'])
  channel!: 'email' | 'sms';
}
