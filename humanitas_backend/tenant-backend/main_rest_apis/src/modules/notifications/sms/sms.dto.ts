import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { SMS_PROVIDERS, type SmsProvider } from './sms.providers';

export class SaveSmsSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsIn(SMS_PROVIDERS) provider?: SmsProvider;
  /** Write-only: never returned. Empty keeps the stored one. */
  @IsOptional() @IsString() @MaxLength(500) token?: string;
  @IsOptional() @IsBoolean() clear_token?: boolean;
  @IsOptional() @IsString() @MaxLength(80) sender?: string | null;
  @IsOptional() @IsString() @MaxLength(80) identifier?: string | null;
  @IsOptional() @IsString() @MaxLength(80) account_sid?: string | null;
  @IsOptional() @IsString() @MaxLength(500) @Matches(/^(|https:\/\/.+)$/i, { message: 'The URL must start with https://' }) api_url?: string | null;
  @IsOptional() @IsIn(['GET', 'POST']) http_method?: 'GET' | 'POST' | null;
  @IsOptional() @IsString() @MaxLength(60) @Matches(/^[A-Za-z0-9-]*$/, { message: 'A header name has letters, digits and dashes only' }) auth_header?: string | null;
  @IsOptional() @IsString() @MaxLength(2000) body_template?: string | null;
  @IsOptional() @IsString() @MaxLength(500) @Matches(/^(|https:\/\/.+)$/i, { message: 'The callback URL must start with https://' }) callback_url?: string | null;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) daily_limit?: number;
}

export class TestSmsDto {
  @IsString() @MaxLength(25) to!: string;
}

/** Which gateway: none = the default; company_id = that company's own; branch_id = that branch's own. */
export class SmsScopeQueryDto {
  @IsOptional() @IsUUID() company_id?: string;
  @IsOptional() @IsUUID() branch_id?: string;
}

export class SmsLogQueryDto {
  @IsOptional() @IsUUID() company_id?: string;
  @IsOptional() @IsUUID() branch_id?: string;
  @IsOptional() @IsIn(['sent', 'failed', 'skipped']) status?: 'sent' | 'failed' | 'skipped';
  @IsOptional() @IsString() @MaxLength(40) purpose?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}
