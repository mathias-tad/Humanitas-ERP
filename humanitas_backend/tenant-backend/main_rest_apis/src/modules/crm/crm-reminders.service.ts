import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationEmailService } from '../notifications/notification-email.service';

@Injectable()
export class CrmRemindersService {
  private readonly logger = new Logger(CrmRemindersService.name);

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly notifications: NotificationsService,
    @Optional() private readonly emailService?: NotificationEmailService,
  ) {}

  private running = false;

  /** Every minute, send due activity reminders for each tenant (only where cron is enabled). */
  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    if (process.env.ENABLE_CRON !== 'true' || this.running) return;
    this.running = true;
    try {
      const tenants = await this.databaseService.getAllTenants();
      for (const t of tenants ?? []) {
        try {
          await this.processReminders(t.id, t.slug);
        } catch (e) {
          // Tenants without CRM have no reminder columns; skip quietly.
          this.logger.debug(`CRM reminders skipped for ${t.slug}: ${(e as Error).message}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  async processReminders(tenantId: string, tenantSlug = 'unknown'): Promise<number> {
    const conn = await this.databaseService.getTenantConnectionById(tenantId);
    const pending = await conn.query(
      `SELECT a.id, a.subject, a.activity_type, a.due_at, a.assigned_to, a.related_type, a.related_id,
              a.reminder_minutes
         FROM crm_activities a
        WHERE a.reminder_minutes IS NOT NULL
          AND NOT a.reminder_sent
          AND a.done_at IS NULL
          AND a.is_active
          AND a.due_at - make_interval(mins => a.reminder_minutes) <= now()
          AND a.due_at > now() - interval '1 day'
        ORDER BY a.due_at
        LIMIT 100`,
    );

    let sent = 0;
    for (const activity of pending) {
      // Mark every picked row as handled, even with no assignee or a muted channel,
      // so it is not picked again every minute and does not hold up later reminders.
      await conn.query(`UPDATE crm_activities SET reminder_sent = true WHERE id = $1`, [activity.id]);
      if (!activity.assigned_to) continue;
      try {
        const channel = await this.notifications.getEffectiveChannel(tenantId, activity.assigned_to, 'crm_activity_reminder');
        if (channel === 'none') continue;

        const deepLink = activity.related_type === 'lead'
          ? `/crm/leads/${activity.related_id}`
          : activity.related_type === 'opportunity'
            ? `/crm/opportunities/${activity.related_id}`
            : `/crm/activities`;

        const title = `Reminder: ${activity.activity_type} "${activity.subject}"`;
        const message = `Your ${activity.activity_type} is due ${new Date(activity.due_at) > new Date() ? `in ${Math.max(1, Math.round((new Date(activity.due_at).getTime() - Date.now()) / 60000))} minutes` : 'now'}.`;

        await this.notifications.createNotification(tenantId, activity.assigned_to, {
          type: 'crm_activity_reminder',
          referenceId: activity.id,
          title,
          message,
          deep_link: deepLink,
        });

        if ((channel === 'email' || channel === 'both') && this.emailService) {
          const users = await conn.query(`SELECT email FROM users WHERE id = $1 AND is_active`, [activity.assigned_to]);
          const email = users[0]?.email;
          if (email) {
              await this.emailService.sendEmail({
              tenantSlug,
              tenantId,
              to: email,
              subject: title,
              templateName: 'module-alert',
              context: { group: 'CRM Activity Reminder', title, message },
              deepLink,
            }).catch(e => this.logger.warn(`Failed to email reminder for activity ${activity.id}: ${(e as Error).message}`));
          }
        }
        sent++;
      } catch (e) {
        this.logger.warn(`Failed to send reminder for activity ${activity.id}: ${(e as Error).message}`);
      }
    }

    if (sent > 0) this.logger.log(`Sent ${sent} activity reminder(s) for tenant ${tenantId}`);
    return sent;
  }
}
