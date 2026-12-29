import { Module, OnModuleInit, Optional } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ActivityTimelineModule } from '../activity-timeline/activity-timeline.module';
import { MessagingModule } from '../messaging/messaging.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthModule } from '../auth/auth.module';
import { registerNotificationCategories } from '../notifications/dto/notification-preferences.dto';
import { ModuleHooksService } from '../../common/modules/module-hooks.service';
import { VoipSecrets } from './voip.secrets';
import { VoipSettingsService } from './voip.settings.service';
import { VoipCallsService } from './voip.calls.service';
import { VoipCompanionService } from './voip.companion.service';
import { VoipPbxService } from './voip.pbx.service';
import { VoipProvidersService } from './voip.providers.service';
import { VoipContactCenterService } from './voip.contact-center.service';
import { VoipBridgesService } from './voip.bridges.service';
import { VoipAnalyticsAiService } from './voip.analytics-ai.service';
import { VoipController, VoipWebhooksController } from './voip.controller';

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    ActivityTimelineModule,
    MessagingModule,
    NotificationsModule,
  ],
  controllers: [VoipController, VoipWebhooksController],
  // VoipSecrets takes the environment as a plain argument, so Nest must not try to inject it.
  providers: [
    { provide: VoipSecrets, useFactory: () => new VoipSecrets(process.env) },
    VoipSettingsService,
    VoipCallsService,
    VoipCompanionService,
    VoipPbxService,
    VoipProvidersService,
    VoipContactCenterService,
    VoipBridgesService,
    VoipAnalyticsAiService,
  ],
  exports: [
    VoipSettingsService,
    VoipCallsService,
    VoipCompanionService,
    VoipPbxService,
    VoipProvidersService,
    VoipContactCenterService,
    VoipBridgesService,
    VoipAnalyticsAiService,
    VoipSecrets,
  ],
})
export class VoipModule implements OnModuleInit {
  constructor(@Optional() private readonly hooks?: ModuleHooksService) {}

  onModuleInit() {
    registerNotificationCategories([
      {
        key: 'voip_missed_call',
        module: 'voip',
        permission: 'view_calls',
        label: 'Missed Calls',
        description: 'Notify when an incoming call is missed or abandoned.',
        group: 'Personal & Self-Service',
      },
      {
        key: 'voip_voicemail',
        module: 'voip',
        permission: 'view_calls',
        label: 'Voicemails',
        description: 'Notify when a caller leaves a new voicemail.',
        group: 'Personal & Self-Service',
      },
      {
        key: 'voip_callback_due',
        module: 'voip',
        permission: 'view_contact_center',
        label: 'Scheduled Callbacks',
        description: 'Notify when a scheduled customer callback is due.',
        group: 'Approvals & Management',
      },
    ]);

    // crm_voip bridge hook: keep CRM lead activity updated when a call ends
    if (this.hooks) {
      this.hooks.on('voip.call.ended', 'crm_voip', async (ctx) => {
        if (ctx.sourceModel === 'crm_lead' && ctx.sourceId) {
          await ctx.conn
            ?.query(
              `UPDATE crm_leads SET updated_at = now() WHERE id = $1::uuid`,
              [String(ctx.sourceId)],
            )
            .catch(() => {});
        }
      });
    }
  }
}
