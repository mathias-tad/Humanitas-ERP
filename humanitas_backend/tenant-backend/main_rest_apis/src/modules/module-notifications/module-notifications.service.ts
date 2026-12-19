import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { errorMessage } from '../../common/errors';
import { withDependencies } from '../../common/modules/module-manifest';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationEmailService } from '../notifications/notification-email.service';
import {
  registerNotificationCategories,
  registerNotificationModuleExpander,
} from '../notifications/dto/notification-preferences.dto';
import { MODULE_NOTIFICATION_CATEGORIES, MODULE_NOTIFICATION_KEYS, categoryOf } from './module-notifications.categories';
import { DIGEST_DETECTORS, DigestDetector, EVENT_DETECTORS, EventDetector, Queryable } from './module-notifications.detectors';
import {
  DigestItem,
  ModuleEvent,
  RecipientUser,
  bundledTitle,
  digestDue,
  digestText,
  localDate,
  normalizePermissions,
  recipientsFor,
} from './module-notifications.rules';

type Channel = 'email' | 'push' | 'both' | 'none';

interface TenantRun {
  tenantId: string;
  tenantSlug: string;
  conn: Queryable;
  users: RecipientUser[];
  channels: Map<string, Channel>;
  emails: Map<string, string>;
}

/** Registers the categories at start-up (every process, so preferences list them). */
export function registerModuleNotificationCategories(): void {
  registerNotificationCategories(MODULE_NOTIFICATION_CATEGORIES);
  registerNotificationModuleExpander((features) => [...withDependencies(features)]);
}

/**
 * Sends the ERP module notifications: events every minute (each record once), digests once a day.
 * In-app always (unless the user turned the category off), push and email by the user's channel.
 */
@Injectable()
export class ModuleNotificationsService implements OnModuleInit {
  private readonly logger = new Logger(ModuleNotificationsService.name);
  private running = false;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly notificationsService: NotificationsService,
    @Optional() private readonly emailService?: NotificationEmailService,
  ) {}

  onModuleInit(): void {
    registerModuleNotificationCategories();
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    if (process.env.ENABLE_CRON !== 'true') return;
    if (this.running) return;
    this.running = true;
    try {
      const tenants = await this.databaseService.getAllTenants();
      for (const t of tenants ?? []) {
        try {
          const conn = await this.databaseService.getTenantConnection(t.database_name);
          await this.runTenant(t.id, t.slug, conn, new Date());
        } catch (e: unknown) {
          this.logger.warn(`Module notifications skipped for ${t.slug}: ${errorMessage(e)}`);
        }
      }
    } finally {
      this.running = false;
    }
  }

  /** One pass for one tenant (public for tests). */
  async runTenant(tenantId: string, tenantSlug: string, conn: Queryable, now: Date): Promise<{ events: number; digests: number }> {
    const active = await this.notificationsService.getActiveModulesForTenant(conn as any, tenantId);
    const isActive = (m: string) => active.includes('*') || active.includes(m);
    const events = EVENT_DETECTORS.filter((d) => isActive(d.module));
    const digests = DIGEST_DETECTORS.filter((d) => isActive(d.module));
    if (!events.length && !digests.length) return { events: 0, digests: 0 };
    if (!(await this.hasLogTable(conn))) return { events: 0, digests: 0 };

    const run: TenantRun = { tenantId, tenantSlug, conn, ...(await this.loadPeople(conn)) };
    let sentEvents = 0;
    for (const d of events) {
      try {
        sentEvents += await this.runEventDetector(run, d, now);
      } catch (e: unknown) {
        this.logger.debug(`${d.name} failed for ${tenantSlug}: ${errorMessage(e)}`);
      }
    }

    let sentDigests = 0;
    const offset = Number(process.env.NOTIFICATION_TZ_OFFSET_HOURS ?? 3);
    const hour = Number(process.env.NOTIFICATION_DIGEST_HOUR ?? 8);
    if (digestDue(now, offset, hour)) {
      const today = localDate(now, offset);
      for (const d of digests) {
        try {
          sentDigests += await this.runDigestDetector(run, d, today);
        } catch (e: unknown) {
          this.logger.debug(`${d.name} failed for ${tenantSlug}: ${errorMessage(e)}`);
        }
      }
      await this.cleanup(conn, today);
    }
    return { events: sentEvents, digests: sentDigests };
  }

  private async hasLogTable(conn: Queryable): Promise<boolean> {
    const rows = await conn.query(`SELECT to_regclass('public.module_notification_log') IS NOT NULL AS ok`);
    return !!rows?.[0]?.ok;
  }

  private async loadPeople(conn: Queryable): Promise<Pick<TenantRun, 'users' | 'channels' | 'emails'>> {
    const rows = await conn.query(
      `SELECT u.id, u.email, u.company_id, u.branch_id, COALESCE(r.name, u.role) AS role_name, r.permissions
         FROM users u LEFT JOIN roles r ON r.id = u.role_id
        WHERE COALESCE(u.is_active, true) = true`,
    );
    let access: any[] = [];
    try {
      access = await conn.query(`SELECT user_id, company_id, all_branches, branch_ids FROM user_company_access`);
    } catch {
      access = [];
    }
    const users: RecipientUser[] = rows.map((r: any) => ({
      id: String(r.id),
      company_id: r.company_id ? String(r.company_id) : null,
      branch_id: r.branch_id ? String(r.branch_id) : null,
      role_name: r.role_name ? String(r.role_name) : null,
      permissions: normalizePermissions(r.permissions),
      access: access
        .filter((a) => String(a.user_id) === String(r.id) && a.company_id)
        .map((a) => ({
          company_id: String(a.company_id),
          branch_ids: a.all_branches || !Array.isArray(a.branch_ids) || a.branch_ids.length === 0 ? null : a.branch_ids.map(String),
        })),
    }));
    const prefs = await conn.query(
      `SELECT user_id, category, channel FROM user_notification_preferences WHERE category = ANY($1::text[])`,
      [[...MODULE_NOTIFICATION_KEYS]],
    );
    const channels = new Map<string, Channel>();
    for (const p of prefs) channels.set(`${p.user_id}:${p.category}`, p.channel as Channel);
    const emails = new Map<string, string>();
    for (const r of rows) if (r.email) emails.set(String(r.id), String(r.email));
    return { users, channels, emails };
  }

  private channelOf(run: TenantRun, userId: string, category: string): Channel {
    return run.channels.get(`${userId}:${category}`) ?? 'both';
  }

  private async runEventDetector(run: TenantRun, d: EventDetector, now: Date): Promise<number> {
    const found = await d.run(run.conn);
    const seedKey = `seed:${d.name}`;
    const seeded = await run.conn.query(`SELECT 1 FROM module_notification_log WHERE key = $1`, [seedKey]);
    if (!seeded.length) {
      // First run: remember what already exists so nobody gets a flood of old news.
      await run.conn.query(
        `INSERT INTO module_notification_log (key) SELECT unnest($1::text[]) ON CONFLICT (key) DO NOTHING`,
        [[...found.map((e) => e.key), seedKey]],
      );
      return 0;
    }
    let sent = 0;
    for (const e of found) {
      const fresh = await run.conn.query(
        `INSERT INTO module_notification_log (key) VALUES ($1) ON CONFLICT (key) DO NOTHING RETURNING key`,
        [e.key],
      );
      if (!fresh.length) continue;
      sent += await this.deliverEvent(run, e, now);
    }
    return sent;
  }

  private async deliverEvent(run: TenantRun, e: ModuleEvent, now: Date): Promise<number> {
    const cat = categoryOf(e.category);
    const to = recipientsFor(run.users, e, cat.permission);
    let sent = 0;
    for (const userId of to) {
      const channel = this.channelOf(run, userId, e.category);
      if (channel === 'none') continue;
      if (e.bundle && e.referenceId) {
        const day = localDate(now, Number(process.env.NOTIFICATION_TZ_OFFSET_HOURS ?? 3));
        const b = await run.conn.query(
          `INSERT INTO module_notification_log (key, count) VALUES ($1, 1)
           ON CONFLICT (key) DO UPDATE SET count = module_notification_log.count + 1
           RETURNING count, notification_id`,
          [`bundle:${e.category}:${userId}:${e.referenceId}:${day}`],
        );
        const count = Number(b[0]?.count ?? 1);
        const existing = b[0]?.notification_id ? String(b[0].notification_id) : null;
        if (count > 1 && existing) {
          await run.conn.query(
            `UPDATE notifications SET title = $1, message = $2, is_read = false, created_at = now() WHERE id = $3`,
            [bundledTitle(e.title, count), e.message, existing],
          );
          sent++;
          continue;
        }
        const n = await this.notify(run, userId, channel, e.category, e.referenceId, e.title, e.message, e.deepLink);
        if (n?.id) {
          await run.conn.query(`UPDATE module_notification_log SET notification_id = $1 WHERE key = $2`, [
            n.id,
            `bundle:${e.category}:${userId}:${e.referenceId}:${day}`,
          ]);
        }
        sent++;
        continue;
      }
      await this.notify(run, userId, channel, e.category, e.referenceId, e.title, e.message, e.deepLink);
      sent++;
    }
    return sent;
  }

  private async runDigestDetector(run: TenantRun, d: DigestDetector, today: string): Promise<number> {
    const items = await d.run(run.conn, today);
    if (!items.length) return 0;
    const cat = categoryOf(d.category);
    const perUser = new Map<string, DigestItem[]>();
    for (const item of items) {
      for (const userId of recipientsFor(run.users, item, cat.permission)) {
        const list = perUser.get(userId) ?? [];
        list.push(item);
        perUser.set(userId, list);
      }
    }
    let sent = 0;
    for (const [userId, list] of perUser) {
      const channel = this.channelOf(run, userId, d.category);
      if (channel === 'none') continue;
      const fresh = await run.conn.query(
        `INSERT INTO module_notification_log (key) VALUES ($1) ON CONFLICT (key) DO NOTHING RETURNING key`,
        [`digest:${d.category}:${userId}:${today}`],
      );
      if (!fresh.length) continue;
      const text = digestText(d.category, list.map((i) => i.label));
      await this.notify(run, userId, channel, d.category, null, text.title, text.message, d.deepLink);
      sent++;
    }
    return sent;
  }

  private async notify(
    run: TenantRun,
    userId: string,
    channel: Channel,
    category: string,
    referenceId: string | null,
    title: string,
    message: string,
    deepLink: string,
  ): Promise<{ id?: string } | null> {
    const n = await this.notificationsService.createNotification(run.tenantId, userId, {
      type: category,
      referenceId: referenceId ?? undefined,
      title: title.slice(0, 250),
      message,
      deep_link: deepLink,
    });
    if ((channel === 'email' || channel === 'both') && this.emailService) {
      const to = run.emails.get(userId);
      if (to) {
        this.emailService
          .sendEmail({
            tenantSlug: run.tenantSlug,
            tenantId: run.tenantId,
            to,
            subject: title.slice(0, 200),
            templateName: 'module-alert',
            context: { title, message, group: categoryOf(category).group } as any,
            deepLink: this.absoluteLink(deepLink),
          })
          .catch(() => undefined);
      }
    }
    return n ?? null;
  }

  private absoluteLink(path: string): string {
    const base = (process.env.APP_URL || process.env.FRONTEND_URL || '').replace(/\/+$/, '');
    return base ? `${base}${path}` : path;
  }

  /** Old dedupe keys go after 90 days; the seed markers stay. */
  private async cleanup(conn: Queryable, today: string): Promise<void> {
    const fresh = await conn.query(
      `INSERT INTO module_notification_log (key) VALUES ($1) ON CONFLICT (key) DO NOTHING RETURNING key`,
      [`cleanup:${today}`],
    );
    if (!fresh.length) return;
    await conn.query(
      `DELETE FROM module_notification_log WHERE created_at < now() - interval '90 days' AND key NOT LIKE 'seed:%'`,
    );
  }
}
