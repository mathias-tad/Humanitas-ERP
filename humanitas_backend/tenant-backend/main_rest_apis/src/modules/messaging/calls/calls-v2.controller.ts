import { Body, Controller, Get, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ModuleSubscriptionGuard, RequireModule } from '../../auth/guards/module-subscription.guard';
import { PermissionsGuard } from '../../auth/guards/permissions.guard';
import { RequirePermissions } from '../../auth/decorators/permissions.decorator';
import type { AuthenticatedRequest } from '../../../common/types/authenticated-request';
import { catalogContext } from '../../../common/records/record-context';
import { CallsV2Service } from './calls-v2.service';

export class CreateGuestLinkDto {
  @IsOptional()
  @IsUUID()
  conversation_id?: string | null;

  @IsOptional()
  @IsUUID()
  call_id?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(168)
  expires_in_hours?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  pin?: string | null;
}

export class CreateMeetingDto {
  @IsString()
  @MaxLength(200)
  title!: string;

  @IsOptional()
  @IsUUID()
  conversation_id?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  source_model?: string | null;

  @IsOptional()
  @IsUUID()
  source_id?: string | null;

  @IsString()
  scheduled_for!: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(480)
  duration_minutes?: number;
}

export class GuestJoinDto {
  @IsString()
  @MaxLength(80)
  display_name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  pin?: string;
}

@Controller('messaging/calls')
@UseGuards(JwtAuthGuard, ModuleSubscriptionGuard, PermissionsGuard)
@RequireModule('messaging')
@RequirePermissions('use_messaging')
export class CallsV2Controller {
  constructor(private readonly callsV2: CallsV2Service) {}

  @Get('history')
  getHistory(
    @Request() req: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('kind') kind?: string,
    @Query('end_reason') endReason?: string,
  ) {
    return this.callsV2.getCallHistory(catalogContext(req), {
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      kind,
      end_reason: endReason,
    });
  }

  @Post('guest-links')
  createGuestLink(@Request() req: AuthenticatedRequest, @Body() dto: CreateGuestLinkDto) {
    return this.callsV2.createGuestLink(catalogContext(req), dto);
  }

  @Get('meetings')
  listMeetings(@Request() req: AuthenticatedRequest) {
    return this.callsV2.listMeetings(catalogContext(req));
  }

  @Post('meetings')
  createMeeting(@Request() req: AuthenticatedRequest, @Body() dto: CreateMeetingDto) {
    return this.callsV2.createMeeting(catalogContext(req), dto);
  }
}

/**
 * Public tokenized guest call lobby endpoints (no user account required).
 * Rate-limited and verified by unguessable token + optional PIN.
 */
@Controller('messaging/calls/guest')
@Throttle({ default: { limit: 30, ttl: 60000 } })
export class CallGuestPublicController {
  constructor(private readonly callsV2: CallsV2Service) {}

  @Get(':tenantId/:token')
  getLink(@Param('tenantId') tenantId: string, @Param('token') token: string) {
    return this.callsV2.getPublicGuestLink(tenantId, token);
  }

  @Post(':tenantId/:token/join')
  joinLobby(
    @Param('tenantId') tenantId: string,
    @Param('token') token: string,
    @Body() dto: GuestJoinDto,
  ) {
    return this.callsV2.joinPublicGuestLobby(tenantId, token, dto);
  }
}
