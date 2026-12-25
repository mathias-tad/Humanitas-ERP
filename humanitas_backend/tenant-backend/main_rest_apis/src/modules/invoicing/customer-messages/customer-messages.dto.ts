import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CUSTOMER_EVENTS } from './customer-messages.rules';

export class SendToCustomerDto {
  @IsOptional() @IsBoolean() email?: boolean;
  @IsOptional() @IsBoolean() sms?: boolean;
  @IsOptional() @IsString() @MaxLength(150) to_email?: string;
  @IsOptional() @IsString() @MaxLength(25) to_phone?: string;
  @IsOptional() @IsString() @MaxLength(480) sms_text?: string;
}

export class SaveCustomerMessageSettingsDto {
  @IsOptional() @IsBoolean() auto_send?: boolean;
  @IsOptional() @ValidateIf((_, v) => v !== null) @Type(() => Number) @IsInt() @Min(1) @Max(3650) link_days?: number | null;
  /** { "<event>": { email, sms, sms_text } } */
  @IsOptional() @IsObject() events?: Record<string, { email?: boolean; sms?: boolean; sms_text?: string | null }>;
}

export class CustomerMessageLogQueryDto {
  @IsOptional() @IsIn(CUSTOMER_EVENTS) event?: string;
  @IsOptional() @IsIn(['email', 'sms']) channel?: string;
  @IsOptional() @IsIn(['sent', 'failed', 'skipped']) status?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}
