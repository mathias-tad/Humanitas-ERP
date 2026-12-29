import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { DatabaseService } from '../database/database.service';
import { MessagingGateway } from '../messaging/messaging.gateway';
import { PushNotificationService } from '../notifications/push-notification.service';
import type { CatalogContext } from '../../common/records/record-context';
import {
  companyFilter,
  defaultRecordBranch,
  defaultRecordCompany,
  isVisible,
  resolveCompanyScope,
  type CompanyScope,
  type Queryable,
} from '../../common/records/record-scope';
import { normalizePhoneNumber, phoneMatchVariants } from './voip.phone';
import { VoipCallsService } from './voip.calls.service';
import type {
  CompanionCallEventDto,
  CompanionDialDto,
  ConfirmPairingDto,
  ImportCompanionRecordingDto,
  UpdatePairingPrefsDto,
} from './voip.dto';

type Row = Record<string, any>;

@Injectable()
export class VoipCompanionService {
  constructor(
    private readonly db: DatabaseService,
    private readonly callsService: VoipCallsService,
    @Optional() private readonly gateway?: MessagingGateway,
    @Optional() private readonly push?: PushNotificationService,
  ) {}

  private async conn(tenantId: string): Promise<Queryable> {
    return (await this.db.getTenantConnectionById(tenantId)) as unknown as Queryable;
  }

  private async scope(conn: Queryable, ctx: CatalogContext): Promise<CompanyScope> {
    return resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
  }

  private emitToUser(tenantId: string, userId: string, event: string, payload: Record<string, unknown>) {
    try {
      this.gateway?.server?.to(`user:${tenantId}:${userId}`).emit(event, payload);
    } catch {
      // Gateway unavailable in unit tests
    }
  }

  async startPairing(ctx: CatalogContext) {
    if (!ctx.user?.sub) throw new BadRequestException('User context missing');
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const code = crypto.randomBytes(12).toString('base64url');
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();

    const [row] = await conn.query(
      `INSERT INTO voip_companion_pairings (
         company_id, branch_id, user_id, pairing_code, expires_at, is_active
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::timestamptz, false)
       RETURNING id, pairing_code, expires_at, created_at`,
      [defaultRecordCompany(scope), defaultRecordBranch(scope), ctx.user.sub, code, expiresAt],
    );

    const qrPayload = JSON.stringify({
      type: 'humanitas_voip_pair',
      code,
      tenant_id: ctx.tenantId,
      user_id: ctx.user.sub,
      expires_at: expiresAt,
    });

    return {
      id: row.id,
      pairing_code: row.pairing_code,
      expires_at: row.expires_at,
      qr_payload: qrPayload,
    };
  }

  async confirmPairing(ctx: CatalogContext, dto: ConfirmPairingDto) {
    if (!ctx.user?.sub) throw new BadRequestException('User context missing');
    const conn = await this.conn(ctx.tenantId);
    const rows: Row[] = await conn.query(
      `SELECT * FROM voip_companion_pairings
       WHERE pairing_code = $1 AND user_id = $2::uuid AND expires_at > now()
       LIMIT 1`,
      [dto.pairing_code.trim(), ctx.user.sub],
    );
    if (!rows.length) {
      throw new BadRequestException('Pairing code is invalid or expired. Generate a new QR code on your PC.');
    }

    const [updated] = await conn.query(
      `UPDATE voip_companion_pairings SET
         device_name = COALESCE($2::varchar, device_name, 'Mobile Phone'),
         platform = COALESCE($3::varchar, platform, 'android'),
         device_token = COALESCE($4::text, device_token),
         wifi_only_upload = COALESCE($5::boolean, wifi_only_upload),
         battery_saver_upload = COALESCE($6::boolean, battery_saver_upload),
         default_phone_app = COALESCE($7::boolean, default_phone_app),
         auto_import_recordings = COALESCE($8::boolean, auto_import_recordings),
         paired_at = COALESCE(paired_at, now()),
         last_seen_at = now(),
         is_active = true,
         updated_at = now()
       WHERE id = $1::uuid
       RETURNING id, user_id, device_name, platform, wifi_only_upload, battery_saver_upload,
                 default_phone_app, auto_import_recordings, paired_at, last_seen_at, is_active`,
      [
        rows[0].id,
        dto.device_name ?? null,
        dto.platform ?? null,
        dto.device_token ?? null,
        dto.wifi_only_upload ?? null,
        dto.battery_saver_upload ?? null,
        dto.default_phone_app ?? null,
        dto.auto_import_recordings ?? null,
      ],
    );

    await conn.query(
      `UPDATE voip_extensions SET phone_companion_enabled = true, updated_at = now()
       WHERE user_id = $1::uuid`,
      [ctx.user.sub],
    ).catch(() => {});

    this.emitToUser(ctx.tenantId, ctx.user.sub, 'voip:companion_paired', {
      pairing: updated,
    });
    return updated;
  }

  async listPairings(ctx: CatalogContext) {
    if (!ctx.user?.sub) return [];
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [ctx.user.sub];
    const cf = companyFilter(scope, 'p', 2);
    if (cf) params.push(cf.param);

    return conn.query(
      `SELECT id, company_id, branch_id, user_id, device_name, platform,
              wifi_only_upload, battery_saver_upload, default_phone_app,
              auto_import_recordings, paired_at, last_seen_at, is_active, created_at
       FROM voip_companion_pairings p
       WHERE p.user_id = $1::uuid AND p.is_active = true
         ${cf ? `AND ${cf.sql}` : ''}
       ORDER BY p.paired_at DESC NULLS LAST, p.created_at DESC`,
      params,
    );
  }

  async updatePairingPrefs(ctx: CatalogContext, id: string, dto: UpdatePairingPrefsDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(
      `SELECT * FROM voip_companion_pairings WHERE id = $1::uuid`,
      [id],
    );
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) {
      throw new NotFoundException('Paired device not found');
    }
    if (String(existing.user_id) !== String(ctx.user?.sub)) {
      throw new NotFoundException('Paired device not found');
    }
    const [updated] = await conn.query(
      `UPDATE voip_companion_pairings SET
         wifi_only_upload = COALESCE($2::boolean, wifi_only_upload),
         battery_saver_upload = COALESCE($3::boolean, battery_saver_upload),
         default_phone_app = COALESCE($4::boolean, default_phone_app),
         auto_import_recordings = COALESCE($5::boolean, auto_import_recordings),
         device_token = COALESCE($6::text, device_token),
         last_seen_at = now(),
         updated_at = now()
       WHERE id = $1::uuid
       RETURNING id, user_id, device_name, platform, wifi_only_upload, battery_saver_upload,
                 default_phone_app, auto_import_recordings, paired_at, last_seen_at, is_active`,
      [
        id,
        dto.wifi_only_upload ?? null,
        dto.battery_saver_upload ?? null,
        dto.default_phone_app ?? null,
        dto.auto_import_recordings ?? null,
        dto.device_token ?? null,
      ],
    );
    return updated;
  }

  async removePairing(ctx: CatalogContext, id: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(
      `SELECT * FROM voip_companion_pairings WHERE id = $1::uuid`,
      [id],
    );
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) {
      throw new NotFoundException('Paired device not found');
    }
    if (String(existing.user_id) !== String(ctx.user?.sub)) {
      throw new NotFoundException('Paired device not found');
    }
    await conn.query(
      `UPDATE voip_companion_pairings SET is_active = false, updated_at = now() WHERE id = $1::uuid`,
      [id],
    );
    return { deleted: true };
  }

  /**
   * Called by the mobile Phone Companion app when a cellular call rings, connects, or ends.
   * Matches the customer/lead/order and emits `voip:screen_pop` to the paired PC web session.
   */
  async handleCompanionCallEvent(ctx: CatalogContext, dto: CompanionCallEventDto) {
    if (!ctx.user?.sub) throw new BadRequestException('User context missing');
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const normalized = normalizePhoneNumber(dto.phone_number) || dto.phone_number;
    const match = await this.callsService.matchByPhone(conn, scope, normalized);

    if (dto.device_id) {
      await conn.query(
        `UPDATE voip_companion_pairings SET last_seen_at = now() WHERE id = $1::uuid`,
        [dto.device_id],
      ).catch(() => {});
    }

    let call: Row | null = null;
    if (dto.client_ref) {
      const existing: Row[] = await conn.query(
        `SELECT * FROM voip_calls WHERE client_ref = $1 LIMIT 1`,
        [dto.client_ref],
      );
      if (existing.length > 0) {
        const [updated] = await conn.query(
          `UPDATE voip_calls SET
             status = $2::varchar,
             duration_seconds = COALESCE($3::integer, duration_seconds),
             notes = COALESCE($4::text, notes),
             ended_at = CASE WHEN $2::varchar IN ('answered','missed','abandoned','voicemail','failed') THEN COALESCE(ended_at, now()) ELSE ended_at END,
             updated_at = now()
           WHERE id = $1::uuid
           RETURNING *`,
          [existing[0].id, dto.status, dto.duration_seconds ?? null, dto.notes ?? null],
        );
        call = updated;
      }
    }

    if (!call) {
      call = await this.callsService.createCall(ctx, {
        direction: dto.direction,
        from_number: dto.direction === 'inbound' ? normalized : 'phone-companion',
        to_number: dto.direction === 'outbound' ? normalized : 'phone-companion',
        contact_id: dto.contact_id ?? match.contact_id,
        source_model: dto.source_model ?? (match.entity_type === 'crm_lead' ? 'crm_lead' : null),
        source_id: dto.source_id ?? (match.entity_type === 'crm_lead' ? match.entity_id : null),
        channel: 'cellular_call',
        status: dto.status,
        duration_seconds: dto.duration_seconds ?? 0,
        notes: dto.notes ?? null,
        client_ref: dto.client_ref,
      });
    }

    this.emitToUser(ctx.tenantId, ctx.user.sub, 'voip:screen_pop', {
      call,
      match,
      source: 'phone_companion',
      phone_number: normalized,
    });

    return { call, match };
  }

  /**
   * Click-to-call from PC: pushes the number to the user's paired mobile phone so
   * the native dialer opens automatically (WebSocket + FCM push).
   */
  async dialOnPairedPhone(ctx: CatalogContext, dto: CompanionDialDto) {
    if (!ctx.user?.sub) throw new BadRequestException('User context missing');
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const normalized = normalizePhoneNumber(dto.phone_number) || dto.phone_number;

    const pairings: Row[] = await conn.query(
      `SELECT id, device_name, platform, device_token
       FROM voip_companion_pairings
       WHERE user_id = $1::uuid AND is_active = true
         AND ($2::uuid IS NULL OR id = $2::uuid)
       ORDER BY last_seen_at DESC NULLS LAST, paired_at DESC NULLS LAST
       LIMIT 1`,
      [ctx.user.sub, dto.device_id ?? null],
    );
    if (!pairings.length) {
      throw new BadRequestException(
        'No active paired phone found for your user. Scan the QR code in VoIP -> Settings or Softphone to pair your phone.',
      );
    }

    const device = pairings[0];
    const call = await this.callsService.createCall(ctx, {
      direction: 'outbound',
      to_number: normalized,
      contact_id: dto.contact_id ?? null,
      source_model: dto.source_model ?? null,
      source_id: dto.source_id ?? null,
      channel: 'cellular_call',
      status: 'ringing',
      notes: `Dialed via paired phone (${device.device_name || 'Mobile'})`,
    });

    this.emitToUser(ctx.tenantId, ctx.user.sub, 'voip:companion_dial', {
      call_id: call.id,
      phone_number: normalized,
      device_id: device.id,
      device_name: device.device_name,
      contact_id: dto.contact_id ?? null,
    });

    if (this.push) {
      await this.push
        .sendPushToUser(ctx.tenantId, ctx.user.sub, {
          title: 'Click-to-call from PC',
          body: `Tap to dial ${normalized}`,
          data: {
            type: 'voip_companion_dial',
            phone_number: normalized,
            call_id: String(call.id),
            device_id: String(device.id),
          },
        })
        .catch(() => {});
    }

    return {
      ok: true,
      call_id: call.id,
      phone_number: normalized,
      device_id: device.id,
      device_name: device.device_name,
    };
  }

  /**
   * Imports an Android built-in call-recorder file or iOS dictated voice note / Share Sheet audio,
   * matching an existing call by normalized phone number + time window (±15 min) or creating one.
   */
  async importCompanionRecording(ctx: CatalogContext, dto: ImportCompanionRecordingDto) {
    if (!ctx.user?.sub) throw new BadRequestException('User context missing');
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const variants = phoneMatchVariants(dto.phone_number);
    const normalized = normalizePhoneNumber(dto.phone_number) || dto.phone_number;

    let callId = dto.call_id ?? null;
    if (!callId && variants.length > 0) {
      const cf = companyFilter(scope, 'vc', 3);
      const params: unknown[] = [variants, dto.started_at];
      if (cf) params.push(cf.param);
      const matched: Row[] = await conn.query(
        `SELECT vc.id
         FROM voip_calls vc
         WHERE (vc.normalized_from = ANY($1::text[]) OR vc.normalized_to = ANY($1::text[])
                OR vc.from_number = ANY($1::text[]) OR vc.to_number = ANY($1::text[]))
           AND vc.started_at BETWEEN ($2::timestamptz - interval '15 minutes')
                                 AND ($2::timestamptz + interval '15 minutes')
           ${cf ? `AND ${cf.sql}` : ''}
         ORDER BY ABS(EXTRACT(EPOCH FROM (vc.started_at - $2::timestamptz))) ASC
         LIMIT 1`,
        params,
      );
      if (matched.length > 0) callId = String(matched[0].id);
    }

    if (!callId) {
      const created = await this.callsService.createCall(ctx, {
        direction: 'inbound',
        from_number: normalized,
        to_number: 'phone-companion',
        channel: 'cellular_call',
        status: 'answered',
        duration_seconds: dto.duration_seconds ?? 0,
        notes: dto.notes ?? `Imported ${dto.source || 'android_recorder'} audio`,
      });
      callId = String(created.id);
    }

    const rec = await this.callsService.saveRecording(ctx, callId, {
      audio_base64: dto.audio_base64,
      mime_type: dto.mime_type || 'audio/mp4',
      duration_seconds: dto.duration_seconds,
    });

    if (dto.source) {
      await conn.query(
        `UPDATE voip_recordings SET source = $2::varchar WHERE id = $1::uuid`,
        [rec.id, dto.source],
      ).catch(() => {});
    }

    return { ok: true, call_id: callId, recording_id: rec.id, source: dto.source || 'android_recorder' };
  }
}
