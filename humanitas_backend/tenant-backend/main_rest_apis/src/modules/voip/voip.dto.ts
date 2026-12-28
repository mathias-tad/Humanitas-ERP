import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CallerIdRuleDto {
  @IsOptional()
  @IsUUID()
  branch_id?: string | null;

  @IsOptional()
  @IsUUID()
  queue_id?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  prefix?: string | null;

  @IsString()
  @MaxLength(64)
  caller_id!: string;
}

export class UpdateVoipSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsIn(['sip_webrtc', 'twilio', 'africas_talking'])
  provider?: 'sip_webrtc' | 'twilio' | 'africas_talking';

  @IsOptional()
  @IsString()
  @MaxLength(512)
  wss_url?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sip_domain?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  outbound_proxy?: string | null;

  @IsOptional()
  @IsArray()
  ice_servers?: unknown[];

  @IsOptional()
  @IsString()
  @MaxLength(255)
  account_sid?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  api_key?: string | null;

  @IsOptional()
  @IsBoolean()
  clear_api_key?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  api_secret?: string | null;

  @IsOptional()
  @IsBoolean()
  clear_api_secret?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  webhook_secret?: string | null;

  @IsOptional()
  @IsBoolean()
  clear_webhook_secret?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  default_caller_id?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CallerIdRuleDto)
  caller_id_rules?: CallerIdRuleDto[];

  @IsOptional()
  @IsIn(['off', 'all', 'on_demand'])
  recording_policy?: 'off' | 'all' | 'on_demand';

  @IsOptional()
  @IsBoolean()
  consent_announcement?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  consent_audio_url?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  recording_retention_days?: number;

  @IsOptional()
  business_hours?: Record<string, unknown>;
}

export class CreateVoipNumberDto {
  @IsString()
  @MaxLength(64)
  phone_number!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string | null;

  @IsOptional()
  @IsIn(['sip_webrtc', 'twilio', 'africas_talking'])
  provider?: 'sip_webrtc' | 'twilio' | 'africas_talking';

  @IsOptional()
  @IsUUID()
  branch_id?: string | null;

  @IsOptional()
  @IsUUID()
  queue_id?: string | null;

  @IsOptional()
  @IsUUID()
  assigned_user_id?: string | null;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpsertVoipExtensionDto {
  @IsUUID()
  user_id!: string;

  @IsString()
  @MaxLength(32)
  extension!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  display_name?: string | null;

  @IsString()
  @MaxLength(120)
  sip_username!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  sip_password?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  caller_id?: string | null;

  @IsOptional()
  @IsBoolean()
  dnd?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  forward_to_number?: string | null;

  @IsOptional()
  @IsBoolean()
  phone_companion_enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class CreateRingGroupDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  extension?: string | null;

  @IsOptional()
  @IsIn(['simultaneous', 'round_robin', 'sequential'])
  strategy?: 'simultaneous' | 'round_robin' | 'sequential';

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(120)
  ring_timeout_seconds?: number;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  member_user_ids?: string[];
}

export class CreateQueueDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  extension?: string | null;

  @IsOptional()
  @IsIn(['longest_idle', 'round_robin', 'ring_all'])
  strategy?: 'longest_idle' | 'round_robin' | 'ring_all';

  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(3600)
  max_wait_seconds?: number;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(300)
  sla_target_seconds?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(300)
  wrap_up_seconds?: number;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  member_user_ids?: string[];
}

export class SetAgentStateDto {
  @IsIn(['available', 'busy', 'wrap_up', 'offline'])
  state!: 'available' | 'busy' | 'wrap_up' | 'offline';

  @IsOptional()
  @IsUUID()
  current_call_id?: string | null;
}

export class CreateCallDto {
  @IsIn(['inbound', 'outbound'])
  direction!: 'inbound' | 'outbound';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  from_number?: string;

  @IsString()
  @MaxLength(64)
  to_number!: string;

  @IsOptional()
  @IsUUID()
  contact_id?: string | null;

  @IsOptional()
  @IsUUID()
  queue_id?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  source_model?: string | null;

  @IsOptional()
  @IsUUID()
  source_id?: string | null;

  @IsOptional()
  @IsIn(['voip', 'cellular_call', 'manual'])
  channel?: 'voip' | 'cellular_call' | 'manual';

  @IsOptional()
  @IsIn(['ringing', 'in_progress', 'answered', 'missed', 'abandoned', 'voicemail', 'failed'])
  status?: 'ringing' | 'in_progress' | 'answered' | 'missed' | 'abandoned' | 'voicemail' | 'failed';

  @IsOptional()
  @IsString()
  @MaxLength(48)
  outcome?: string | null;

  @IsOptional()
  @IsString()
  started_at?: string;

  @IsOptional()
  @IsString()
  answered_at?: string | null;

  @IsOptional()
  @IsString()
  ended_at?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  duration_seconds?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  wait_seconds?: number;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string | null;

  @IsOptional()
  @IsBoolean()
  recording_consent?: boolean;

  @IsOptional()
  @IsBoolean()
  dial_provider?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  client_ref?: string | null;
}

export class UpdateCallDto {
  @IsOptional()
  @IsIn(['ringing', 'in_progress', 'answered', 'missed', 'abandoned', 'voicemail', 'failed'])
  status?: 'ringing' | 'in_progress' | 'answered' | 'missed' | 'abandoned' | 'voicemail' | 'failed';

  @IsOptional()
  @IsString()
  @MaxLength(48)
  outcome?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  notes?: string | null;

  @IsOptional()
  @IsString()
  answered_at?: string | null;

  @IsOptional()
  @IsString()
  ended_at?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  duration_seconds?: number;

  @IsOptional()
  @IsUUID()
  contact_id?: string | null;

  @IsOptional()
  @IsBoolean()
  recording_consent?: boolean;
}

export class CallControlDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  target?: string;

  @IsOptional()
  @IsIn(['blind', 'attended'])
  mode?: 'blind' | 'attended';

  @IsOptional()
  @IsBoolean()
  hold?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  digits?: string;

  @IsOptional()
  @IsIn(['start', 'stop', 'pause', 'resume'])
  recording_action?: 'start' | 'stop' | 'pause' | 'resume';
}

export class UploadRecordingDto {
  @IsString()
  audio_base64!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  mime_type?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  duration_seconds?: number;
}

export class CreateCallbackDto {
  @IsOptional()
  @IsUUID()
  call_id?: string | null;

  @IsOptional()
  @IsUUID()
  contact_id?: string | null;

  @IsString()
  @MaxLength(64)
  phone_number!: string;

  @IsOptional()
  @IsUUID()
  assigned_user_id?: string | null;

  @IsOptional()
  @IsUUID()
  queue_id?: string | null;

  @IsString()
  scheduled_for!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}

export class UpdateCallbackDto {
  @IsOptional()
  @IsIn(['pending', 'completed', 'cancelled'])
  status?: 'pending' | 'completed' | 'cancelled';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @IsOptional()
  @IsUUID()
  assigned_user_id?: string | null;
}
