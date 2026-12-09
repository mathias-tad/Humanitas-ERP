import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { STEPS } from './routes.rules';

const TYPES = ['receipt', 'delivery', 'internal', 'return_in', 'return_out'] as const;

/** A batch from transfers the person picked (Odoo Add to batch). */
export class CreateBatchDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('all', { each: true })
  transfer_ids!: string[];

  @IsOptional() @IsUUID()
  responsible_user_id?: string;

  @IsOptional() @IsDateString()
  scheduled_date?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

/** A wave: the oldest ready transfers of a warehouse (and type or step) that are in no batch yet. */
export class CreateWaveDto {
  @IsUUID()
  warehouse_id!: string;

  @IsOptional() @IsIn(TYPES)
  transfer_type?: string;

  @IsOptional() @IsIn(STEPS)
  step?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  max_transfers?: number;

  @IsOptional() @IsUUID()
  responsible_user_id?: string;
}

export class UpdateBatchDto {
  @IsOptional() @IsUUID()
  responsible_user_id?: string | null;

  @IsOptional() @IsDateString()
  scheduled_date?: string | null;

  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string | null;
}

export class AddBatchTransfersDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('all', { each: true })
  transfer_ids!: string[];
}

export class ListBatchesQueryDto {
  @IsOptional() @IsIn(['draft', 'in_progress', 'done', 'cancelled', 'open'])
  state?: string;

  @IsOptional() @IsIn(['batch', 'wave'])
  kind?: string;

  @IsOptional() @IsUUID()
  warehouse_id?: string;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number;
}

/** Open transfers that can go in a batch (the New batch dialog). */
export class BatchCandidatesQueryDto {
  @IsOptional() @IsUUID()
  warehouse_id?: string;

  @IsOptional() @IsIn(TYPES)
  transfer_type?: string;

  @IsOptional() @IsString() @MaxLength(20)
  step?: string;

  @IsOptional() @IsString() @MaxLength(100)
  search?: string;
}
