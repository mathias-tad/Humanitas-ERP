import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { Type } from 'class-transformer';

export class CreatePhoneOrderDto {
  @IsOptional() @IsUUID() call_id?: string;
  @IsOptional() @IsString() transcript?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdatePhoneOrderDto {
  @IsOptional() @IsString() transcript?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsEnum(['draft', 'confirmed', 'converted', 'cancelled']) state?: string;
}

export class LinkPhoneOrderDto {
  @IsUUID() @IsNotEmpty() order_id!: string;
}

export class ListPhoneOrdersDto {
  @IsOptional() @Type(() => Number) @IsNumber() page?: number;
  @IsOptional() @Type(() => Number) @IsNumber() limit?: number;
  @IsOptional() @IsString() state?: string;
  @IsOptional() @IsString() date_from?: string;
  @IsOptional() @IsString() date_to?: string;
  @IsOptional() @IsString() search?: string;
}
