import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class GeneratePortalLinkDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(90)
  expiry_days?: number;
}

export class AcceptQuoteDto {
  @IsString() @MaxLength(200)
  signer_name!: string;

  @IsString() @MaxLength(500_000)
  signature_data!: string;
}
