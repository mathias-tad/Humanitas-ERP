import { IsString, IsNotEmpty, IsOptional, IsBoolean, IsNumber, IsIn, Min, IsArray, IsUUID, ArrayMaxSize } from 'class-validator';

export class CreateDeviceDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  protocol: string;

  @IsString()
  @IsNotEmpty()
  serial_number: string;

  @IsString()
  @IsOptional()
  ip_address?: string;

  @IsNumber()
  @IsOptional()
  @Min(1)
  port?: number;

  @IsString()
  @IsOptional()
  location?: string;

  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}

export class UpdateDeviceDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  protocol?: string;

  @IsString()
  @IsOptional()
  serial_number?: string;

  @IsString()
  @IsOptional()
  ip_address?: string;

  @IsNumber()
  @IsOptional()
  @Min(1)
  port?: number;

  @IsString()
  @IsOptional()
  location?: string;

  @IsBoolean()
  @IsOptional()
  is_active?: boolean;

  /** What the terminal can store, chosen by an administrator; null = as the terminal reports it. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsIn(['fingerprint', 'face', 'palm'], { each: true })
  bio_kinds?: Array<'fingerprint' | 'face' | 'palm'> | null;
}

/** Terminals to send an employee's templates to; none = the terminals of the employee's company and branch. */
export class ShareTemplatesDto {
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsUUID('all', { each: true }) deviceIds?: string[];
}
