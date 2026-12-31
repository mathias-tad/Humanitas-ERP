import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import { SmsService } from '../notifications/sms/sms.service';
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
import { VoipSettingsService } from './voip.settings.service';
import { getTelephonyAdapter, type FetchLike } from './voip.adapters';
import { normalizePhoneNumber } from './voip.phone';
import type { CreateLcrRouteDto, SendVoipMessageDto } from './voip.dto';

type Row = Record<string, any>;

@Injectable()
export class VoipProvidersService {
  fetcher: FetchLike = (input, init) => fetch(input, init);

  constructor(
    private readonly db: DatabaseService,
    private readonly settingsService: VoipSettingsService,
    @Optional() private readonly smsService?: SmsService,
    @Optional() private readonly timeline?: ActivityTimelineService,
  ) {}

  private async conn(tenantId: string): Promise<Queryable> {
    return (await this.db.getTenantConnectionById(tenantId)) as unknown as Queryable;
  }

  private async scope(conn: Queryable, ctx: CatalogContext): Promise<CompanyScope> {
    return resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
  }

  async listLcrRoutes(ctx: CatalogContext) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const params: unknown[] = [];
    const cf = companyFilter(scope, 'r', 1);
    if (cf) params.push(cf.param);
    return conn.query(
      `SELECT * FROM voip_lcr_routes r
       WHERE 1=1 ${cf ? `AND ${cf.sql}` : ''}
       ORDER BY r.cost_per_minute ASC, r.priority ASC`,
      params,
    );
  }

  async createLcrRoute(ctx: CatalogContext, dto: CreateLcrRouteDto) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [row] = await conn.query(
      `INSERT INTO voip_lcr_routes (
         company_id, branch_id, name, destination_prefix, primary_provider,
         failover_providers, cost_per_minute, priority
       ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, $7, $8)
       RETURNING *`,
      [
        defaultRecordCompany(scope),
        defaultRecordBranch(scope),
        dto.name.trim(),
        dto.destination_prefix.trim(),
        dto.primary_provider,
        JSON.stringify(dto.failover_providers ?? []),
        dto.cost_per_minute ?? 0,
        dto.priority ?? 10,
      ],
    );
    return row;
  }

  async deleteLcrRoute(ctx: CatalogContext, id: string) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const [existing] = await conn.query(`SELECT * FROM voip_lcr_routes WHERE id = $1::uuid`, [id]);
    if (!existing || !isVisible(scope, existing.company_id, existing.branch_id)) {
      throw new NotFoundException('LCR route not found');
    }
    await conn.query(`DELETE FROM voip_lcr_routes WHERE id = $1::uuid`, [id]);
    return { deleted: true };
  }

  /**
   * Selects the lowest-cost matching route for a destination number and returns
   * the primary provider followed by any configured failover providers.
   */
  async selectOutboundProviders(
    conn: Queryable,
    companyId: string | null,
    destination: string,
    defaultProvider: string,
  ): Promise<{ providers: string[]; cost_per_minute: number }> {
    const norm = normalizePhoneNumber(destination) || destination;
    const routes: Row[] = await conn
      .query(
        `SELECT * FROM voip_lcr_routes
         WHERE is_active = true
           AND ($1::uuid IS NULL OR company_id IS NULL OR company_id = $1::uuid)
         ORDER BY LENGTH(destination_prefix) DESC, cost_per_minute ASC, priority ASC`,
        [companyId],
      )
      .catch(() => []);

    const match = routes.find((r) => norm.startsWith(String(r.destination_prefix || '')));
    if (!match) {
      return { providers: [defaultProvider], cost_per_minute: 0 };
    }
    const failovers = Array.isArray(match.failover_providers)
      ? match.failover_providers.map((p: unknown) => String(p))
      : [];
    const unique = Array.from(new Set([String(match.primary_provider), ...failovers]));
    return {
      providers: unique,
      cost_per_minute: Number(match.cost_per_minute || 0),
    };
  }

  async dialWithFailover(
    ctx: CatalogContext,
    input: { from: string; to: string; callerId?: string },
  ) {
    const conn = await this.conn(ctx.tenantId);
    const scope = await this.scope(conn, ctx);
    const companyId = defaultRecordCompany(scope);
    const settings = await this.settingsService.getRawSettingsForCompany(conn, companyId);
    const cfg = this.settingsService.toProviderConfig(settings);
    const { providers, cost_per_minute } = await this.selectOutboundProviders(
      conn,
      companyId,
      input.to,
      cfg.provider,
    );

    let lastErr: unknown = null;
    for (const provider of providers) {
      try {
        const adapter = getTelephonyAdapter(provider);
        const result = await adapter.dial(
          { ...cfg, provider: adapter.provider },
          { from: input.from, to: input.to, callerId: input.callerId },
          this.fetcher,
        );
        return { ...result, cost_per_minute };
      } catch (err) {
        lastErr = err;
      }
    }
    throw new BadRequestException(
      `All telephony providers failed (${providers.join(', ')}): ${lastErr instanceof Error ? lastErr.message : 'dial failed'}`,
    );
  }

  /**
   * Sends SMS or WhatsApp from a configured VoIP number through the shared SMS gateway
   * and logs the interaction onto the Activity Timeline.
   */
  async sendMessage(ctx: CatalogContext, dto: SendVoipMessageDto) {
    const conn = await this.conn(ctx.tenantId);
    const normalizedTo = normalizePhoneNumber(dto.to_number) || dto.to_number;
    if (!normalizedTo) throw new BadRequestException('Destination phone number is required');

    let delivery: Record<string, unknown> = { ok: true, channel: dto.channel, queued: true };
    if (dto.channel === 'sms' && this.smsService) {
      // The gateway of the company/branch the user works in (the switcher's, checked), else the default.
      const scope = await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);
      delivery = (await this.smsService.send({
        tenantId: ctx.tenantId,
        to: normalizedTo,
        text: dto.message,
        purpose: 'voip',
        userId: ctx.user?.sub ?? null,
        companyId: defaultRecordCompany(scope),
        branchId: defaultRecordBranch(scope),
      })) as unknown as Record<string, unknown>;
    }

    if (this.timeline && (dto.contact_id || (dto.source_model && dto.source_id))) {
      await this.timeline
        .record(ctx.tenantId, {
          entityType: dto.source_model || 'contact',
          entityId: String(dto.source_id || dto.contact_id),
          eventType: 'interaction',
          moduleKey: 'voip',
          summary: `${dto.channel.toUpperCase()} to ${normalizedTo}: ${dto.message.slice(0, 120)}`,
          payload: { channel: dto.channel, direction: 'outbound', from_number: dto.from_number ?? null, to_number: normalizedTo },
          actorId: ctx.user?.sub ?? null,
        })
        .catch(() => {});
    }

    return { ok: true, to: normalizedTo, channel: dto.channel, delivery };
  }
}
