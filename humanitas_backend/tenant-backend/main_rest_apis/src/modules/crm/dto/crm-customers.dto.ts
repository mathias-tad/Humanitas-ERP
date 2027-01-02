import { Type } from 'class-transformer';
import { IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class HealthScoreQueryDto {
  @IsOptional() @IsString() risk_level?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100) min_score?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(100) max_score?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}

export class RequestDiscountApprovalDto {
  @IsNumber() @Min(0) @Max(100) discount_percent!: number;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class SendSmsDto {
  @IsString() @MaxLength(1000) message!: string;
  @IsOptional() @IsString() @MaxLength(30) to_number?: string;
}
