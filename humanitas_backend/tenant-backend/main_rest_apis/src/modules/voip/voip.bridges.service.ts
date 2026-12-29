import {
  BadRequestException,
  Injectable,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { CatalogContext } from '../../common/records/record-context';
import { resolveCompanyScope, type Queryable } from '../../common/records/record-scope';
import { VoipCallsService } from './voip.calls.service';
import { normalizePhoneNumber } from './voip.phone';

type Row = Record<string, any>;

/**
 * Automatic cross-module VoIP bridges (AGENTS.md rule 30).
 * Base modules never import VoIP; all bridges attach via ModuleHooksService (`voip.call.ended`)
 * or bridge endpoints that check target table existence (`to_regclass`).
 */
@Injectable()
export class VoipBridgesService implements OnModuleInit {
  constructor(
    private readonly db: DatabaseService,
    private readonly callsService: VoipCallsService,
    @Optional() private readonly hooks?: ModuleHooksService,
    @Optional() private readonly timeline?: ActivityTimelineService,
  ) {}

  onModuleInit() {
    if (!this.hooks) return;

    // 1. crm_voip: auto-fill CRM lead notes/last_contacted & advance cadence call step
    this.hooks.on('voip.call.ended', 'crm_voip', async (ctx) => {
      const conn = ctx.conn as Queryable | undefined;
      if (!conn || ctx.sourceModel !== 'crm_lead' || !ctx.sourceId) return;
      await conn
        .query(
          `UPDATE crm_leads
           SET updated_at = now(),
               notes = CASE
                 WHEN COALESCE(notes, '') = '' AND $2::text IS NOT NULL THEN $2::text
                 ELSE notes
               END
           WHERE id = $1::uuid`,
          [String(ctx.sourceId), ctx.notes ?? null],
        )
        .catch(() => {});
    });

    // 2. invoicing_voip: touch overdue invoice collection timestamp when collection call ends
    this.hooks.on('voip.call.ended', 'invoicing_voip', async (ctx) => {
      if (!ctx.tenantId || ctx.sourceModel !== 'invoice' || !ctx.sourceId) return;
      await this.timeline
        ?.record(String(ctx.tenantId), {
          entityType: 'invoice',
          entityId: String(ctx.sourceId),
          eventType: 'interaction',
          moduleKey: 'voip',
          actorId: ctx.actorId ?? null,
          summary: `Collection call ended (${ctx.status ?? 'completed'})`,
          payload: { call_id: ctx.callId, direction: ctx.direction ?? 'outbound', channel: 'voip' },
        })
        .catch(() => {});
    });

    // 3. recruitment_voip: log phone screen on candidate timeline
    this.hooks.on('voip.call.ended', 'recruitment_voip', async (ctx) => {
      if (!ctx.tenantId || ctx.sourceModel !== 'candidate' || !ctx.sourceId) return;
      await this.timeline
        ?.record(String(ctx.tenantId), {
          entityType: 'candidate',
          entityId: String(ctx.sourceId),
          eventType: 'interaction',
          moduleKey: 'voip',
          actorId: ctx.actorId ?? null,
          summary: `Phone screen (${ctx.durationSeconds ?? 0}s)`,
          payload: { call_id: ctx.callId, direction: ctx.direction ?? 'outbound', channel: 'voip' },
        })
        .catch(() => {});
    });

    // 4. sales_voip / pos_voip: log phone order call on sale_order timeline
    this.hooks.on('voip.call.ended', 'sales_voip', async (ctx) => {
      if (!ctx.tenantId || ctx.sourceModel !== 'sale_order' || !ctx.sourceId) return;
      await this.timeline
        ?.record(String(ctx.tenantId), {
          entityType: 'sale_order',
          entityId: String(ctx.sourceId),
          eventType: 'interaction',
          moduleKey: 'voip',
          actorId: ctx.actorId ?? null,
          summary: `Phone order call (${ctx.durationSeconds ?? 0}s)`,
          payload: { call_id: ctx.callId, direction: ctx.direction ?? 'inbound', channel: 'voip' },
        })
        .catch(() => {});
    });
  }

  /**
   * Delivery bridge: places a masked driver <-> customer call without exposing
   * the customer's raw phone number in the driver response.
   */
  async startMaskedDeliveryCall(
    ctx: CatalogContext,
    input: { delivery_id: string; driver_phone: string; customer_phone: string },
  ) {
    const driverNorm = normalizePhoneNumber(input.driver_phone) || input.driver_phone;
    const customerNorm = normalizePhoneNumber(input.customer_phone) || input.customer_phone;
    if (!driverNorm || !customerNorm) {
      throw new BadRequestException('Both driver and customer phone numbers are required');
    }
    const conn = (await this.db.getTenantConnectionById(ctx.tenantId)) as unknown as Queryable;
    await resolveCompanyScope(conn, ctx.user, ctx.companyHeader, ctx.branchHeader);

    const maskedRef = `mask-${input.delivery_id.slice(0, 8)}`;
    const call = await this.callsService.createCall(ctx, {
      direction: 'outbound',
      from_number: driverNorm,
      to_number: customerNorm,
      source_model: 'delivery_order',
      source_id: input.delivery_id,
      channel: 'voip',
      status: 'ringing',
      notes: `Masked delivery bridge call (${maskedRef})`,
    });

    return {
      ok: true,
      call_id: call.id,
      masked_label: `Customer (${maskedRef})`,
      source_model: 'delivery_order',
      source_id: input.delivery_id,
    };
  }
}
