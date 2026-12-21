import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsEmail, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { FOLLOWUP_ACTIONS } from './receivables.rules';

export class AgedQueryDto {
  @IsOptional() @IsIn(['receivable', 'payable'])
  kind?: string;

  @IsOptional() @IsDateString()
  as_of?: string;
}

export class StatementQueryDto {
  @IsOptional() @IsIn(['receivable', 'payable'])
  kind?: string;

  @IsOptional() @IsDateString()
  from?: string;

  @IsOptional() @IsDateString()
  to?: string;
}

export class FollowupsQueryDto {
  @IsOptional() @IsIn(['true', 'false'])
  only_due?: string;
}

export class FollowupLevelDto {
  @IsString() @MaxLength(80)
  name!: string;

  @Type(() => Number) @IsInt() @Min(0) @Max(3650)
  days_overdue!: number;

  @IsIn(FOLLOWUP_ACTIONS as unknown as string[])
  action!: (typeof FOLLOWUP_ACTIONS)[number];

  @IsOptional() @IsString() @MaxLength(4000)
  message?: string;
}

export class SaveFollowupLevelsDto {
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => FollowupLevelDto)
  levels!: FollowupLevelDto[];
}

export class FollowupActionDto {
  @IsIn(FOLLOWUP_ACTIONS as unknown as string[])
  action!: string;

  @IsOptional() @IsUUID()
  level_id?: string;

  @IsOptional() @IsString() @MaxLength(2000)
  note?: string;

  /** Another address than the customer's (email only). */
  @IsOptional() @IsEmail() @MaxLength(255)
  send_to?: string;

  /** The reminder text, edited before sending (email only); the level's text otherwise. */
  @IsOptional() @IsString() @MaxLength(4000)
  message?: string;
}
