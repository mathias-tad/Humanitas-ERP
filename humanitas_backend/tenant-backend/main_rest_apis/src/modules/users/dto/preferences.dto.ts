import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

/** The calendars dates are shown and picked in; the other one is always shown beside it. */
export const CALENDARS = ['gregorian', 'ethiopian'] as const;
export type Calendar = (typeof CALENDARS)[number];

export class UpdatePreferencesDto {
  @ApiPropertyOptional({ enum: CALENDARS })
  @IsOptional()
  @IsIn(CALENDARS)
  calendar?: Calendar;
}
