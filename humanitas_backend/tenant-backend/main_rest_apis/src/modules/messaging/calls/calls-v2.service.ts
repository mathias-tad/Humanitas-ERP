import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional, UnauthorizedException } from '@nestjs/common';
import { GUEST_TOKEN_AUDIENCE, guestTokenSecret } from './guest-token';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { isActiveParticipant } from '../conversation-membership';
import * as crypto from 'crypto';
import { DatabaseService } from '../../database/database.service';
import { iceServers } from './ice-servers';
import { MessagingGateway } from '../messaging.gateway';
import type { CatalogContext } from '../../../common/records/record-context';
import {
  companyFilter,
  defaultRecordBranch,
  defaultRecordCompany,
  resolveCompanyScope,
  type Queryable,
} from '../../../common/records/record-scope';

type Row = Record<string, any>;

@Injectable()
export class CallsV2Service {
  constructor(
    private readonly db: DatabaseService,
    private readonly gateway: MessagingGateway,
    @Optional() private readonly jwtService?: JwtService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private async conn(tenantId: string): Promise<Queryable> {
    return (await this.db.getTenantConnectionById(tenantId)) as unknown as Queryable;
  }

  /** Only a participant of a conversation may invite guests to it or schedule a meeting in it. */
  private async mustParticipate(conn: Queryable, conversationId: string | null | undefined, userId: string) {
    if (!conversationId) return;
    if (!(await isActiveParticipant(conn as unknown as DataSource, conversationId, userId))) {
      throw new ForbiddenException('You are not in that conversation');
    }
  }

  /** Paginated call history for the signed-in user's conversations (company/branch scoped). */
  async getCallHistory(
    ctx: CatalogContext,
    query: { page?: number; limit?: number; kind?: string; end_reason?: string },
  ) {
    const userId = String(ctx.user?.sub || '');
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const offset = (page - 1) * limit;

    const conn = await this.conn(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [userId, query.kind || null, query.end_reason || null];
    const cf = companyFilter(scope, 'cs', params.length + 1);
    if (cf) params.push(cf.param);

    const where = `
      WHERE $1::uuid = ANY(cs.participants)
        AND ($2::varchar IS NULL OR cs.kind = $2::varchar)
        AND ($3::varchar IS NULL OR cs.end_reason = $3::varchar)
        ${cf ? `AND ${cf.sql}` : ''}
    `;

    const [{ total }] = await conn.query(
      `SELECT COUNT(*)::int AS total FROM call_sessions cs ${where}`,
      params,
    );

    const data = await conn.query(
      `SELECT cs.*, c.title AS conversation_title, c.type AS conversation_type,
              u.full_name AS started_by_name
       FROM call_sessions cs
       LEFT JOIN conversations c ON c.id = cs.conversation_id
       LEFT JOIN users u ON u.id = cs.started_by
       ${where}
       ORDER BY cs.created_at DESC
       LIMIT ${limit} OFFSET ${offset}`,
      params,
    );

    return { data, meta: { total: Number(total || 0), page, limit } };
  }

  /** Creates a secure external guest invite link (expiry + optional PIN). */
  async createGuestLink(
    ctx: CatalogContext,
    dto: { conversation_id?: string | null; call_id?: string | null; expires_in_hours?: number; pin?: string | null },
  ) {
    const userId = String(ctx.user?.sub || '');
    const conn = await this.conn(ctx.tenantId);
    await this.mustParticipate(conn, dto.conversation_id, userId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const token = crypto.randomBytes(24).toString('base64url');
    const hours = Math.min(168, Math.max(1, Number(dto.expires_in_hours) || 24));
    const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();
    const pinHash = dto.pin?.trim()
      ? crypto.createHash('sha256').update(`guest:${token}:${dto.pin.trim()}`).digest('hex')
      : null;

    const [row] = await conn.query(
      `INSERT INTO call_guest_links (
         company_id, branch_id, conversation_id, call_id, token, pin_hash, expires_at, created_by
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7::timestamptz, $8::uuid)
       RETURNING id, conversation_id, call_id, token, (pin_hash IS NOT NULL) AS requires_pin, expires_at, created_at`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.conversation_id ?? null,
        dto.call_id ?? null,
        token,
        pinHash,
        expiresAt,
        userId,
      ],
    );

    return { ...row, url: `/call/guest/${ctx.tenantId}/${token}` };
  }

  /** Public guest link check (no auth required). */
  async getPublicGuestLink(tenantId: string, token: string) {
    const conn = await this.conn(tenantId);
    const [link] = await conn.query(
      `SELECT gl.id, gl.token, (gl.pin_hash IS NOT NULL) AS requires_pin, gl.expires_at, gl.is_active,
              c.title AS conversation_title
       FROM call_guest_links gl
       LEFT JOIN conversations c ON c.id = gl.conversation_id
       WHERE gl.token = $1 LIMIT 1`,
      [token],
    );
    if (!link || !link.is_active || new Date(link.expires_at).getTime() < Date.now()) {
      throw new NotFoundException('Guest call link is invalid or expired');
    }
    return {
      valid: true,
      requires_pin: Boolean(link.requires_pin),
      title: link.conversation_title || 'Humanitas Meeting',
      expires_at: link.expires_at,
    };
  }

  /** Public guest lobby entry: verifies optional PIN and notifies the host for admission. */
  async joinPublicGuestLobby(
    tenantId: string,
    token: string,
    dto: { display_name: string; pin?: string },
  ) {
    const name = dto.display_name?.trim();
    if (!name) throw new BadRequestException('Display name is required');
    const conn = await this.conn(tenantId);
    const [link] = await conn.query(
      `SELECT * FROM call_guest_links WHERE token = $1 LIMIT 1`,
      [token],
    );
    if (!link || !link.is_active || new Date(link.expires_at).getTime() < Date.now()) {
      throw new NotFoundException('Guest call link is invalid or expired');
    }

    if (link.pin_hash) {
      const providedHash = crypto
        .createHash('sha256')
        .update(`guest:${token}:${(dto.pin || '').trim()}`)
        .digest('hex');
      const a = Buffer.from(providedHash, 'utf8');
      const b = Buffer.from(String(link.pin_hash), 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        throw new UnauthorizedException('Invalid meeting PIN');
      }
    }

    const guestId = `guest-${crypto.randomUUID()}`;
    const secret = this.configService?.get<string>('JWT_SECRET');
    const guestToken = this.jwtService && secret
      ? this.jwtService.sign(
          {
            sub: guestId,
            tenantId,
            callId: link.call_id ?? null,
            conversationId: link.conversation_id ?? null,
            guest: true,
            displayName: name,
          },
          { secret: guestTokenSecret(secret), audience: GUEST_TOKEN_AUDIENCE, expiresIn: '2h' },
        )
      : null;

    const notifyTargets = new Set<string>([String(link.created_by)]);
    if (link.call_id) {
      const activeCall = this.gateway.calls?.get(String(link.call_id));
      if (activeCall && activeCall.tenantId === tenantId) {
        notifyTargets.add(activeCall.startedBy);
      }
    }
    try {
      for (const target of notifyTargets) {
        this.gateway.server?.to(`user:${tenantId}:${target}`).emit('call:lobby', {
          callId: link.call_id ?? null,
          guestId,
          displayName: name,
          token,
        });
      }
    } catch {
      // Gateway optional in tests
    }

    return {
      ok: true,
      lobby: true,
      guest_id: guestId,
      guest_token: guestToken,
      call_id: link.call_id ?? null,
      iceServers: iceServers(process.env, guestId),
    };
  }

  /** Scheduled meetings from Calendar, Chat, CRM, Recruitment (interviews), Projects. */
  async listMeetings(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const params: unknown[] = [];
    const cf = companyFilter(scope, 'm', 1);
    if (cf) params.push(cf.param);

    return conn.query(
      `SELECT m.*, u.full_name AS created_by_name
       FROM call_meetings m
       LEFT JOIN users u ON u.id = m.created_by
       WHERE 1=1 ${cf ? `AND ${cf.sql}` : ''}
       ORDER BY m.scheduled_for ASC
       LIMIT 100`,
      params,
    );
  }

  async createMeeting(
    ctx: CatalogContext,
    dto: {
      title: string;
      conversation_id?: string | null;
      source_model?: string | null;
      source_id?: string | null;
      scheduled_for: string;
      duration_minutes?: number;
    },
  ) {
    const userId = String(ctx.user?.sub || '');
    const conn = await this.conn(ctx.tenantId);
    await this.mustParticipate(conn, dto.conversation_id, userId);
    if (!dto.title?.trim()) throw new BadRequestException('A meeting needs a title');
    if (Number.isNaN(new Date(dto.scheduled_for).getTime())) throw new BadRequestException('Choose when the meeting is');
    const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
    const token = crypto.randomBytes(20).toString('base64url');
    const expiresAt = new Date(new Date(dto.scheduled_for).getTime() + 24 * 3600_000).toISOString();

    const [meeting] = await conn.query(
      `INSERT INTO call_meetings (
         company_id, branch_id, title, conversation_id, source_model, source_id,
         scheduled_for, duration_minutes, join_token, created_by
       ) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6::uuid, $7::timestamptz, $8, $9, $10::uuid)
       RETURNING *`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.title.trim(),
        dto.conversation_id ?? null,
        dto.source_model ?? null,
        dto.source_id ?? null,
        dto.scheduled_for,
        Math.min(480, Math.max(5, Number(dto.duration_minutes) || 30)),
        token,
        userId,
      ],
    );

    await conn.query(
      `INSERT INTO call_guest_links (
         company_id, branch_id, conversation_id, token, expires_at, created_by
       ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5::timestamptz, $6::uuid)`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.conversation_id ?? null,
        token,
        expiresAt,
        userId,
      ],
    ).catch(() => undefined);

    return { ...meeting, join_url: `/call/guest/${ctx.tenantId}/${token}` };
  }
}
