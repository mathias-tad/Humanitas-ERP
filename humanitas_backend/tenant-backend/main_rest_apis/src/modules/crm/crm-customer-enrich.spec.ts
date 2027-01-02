import { BadRequestException } from '@nestjs/common';
import { CrmCustomersService } from './crm-customers.service';
import { CrmFeedbackService } from './crm-feedback.service';
import { CrmRemindersService } from './crm-reminders.service';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { CatalogContext } from '../../common/records/record-context';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  const transaction = jest.fn(async (fn: (m: unknown) => unknown) => fn({ query }));
  return { query, transaction, calls };
}

const CONTACT_A = 'aaaaaaaa-0000-0000-0000-000000000a01';
const CONTACT_B = 'aaaaaaaa-0000-0000-0000-000000000a02';
const FEEDBACK_ID = 'aaaaaaaa-0000-0000-0000-000000000b01';
const ACTIVITY_ID = 'aaaaaaaa-0000-0000-0000-000000000c01';

const ctx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'test@example.com', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: [] },
  client: { platform: 'web', device: 'desktop', info: {} },
};

function makeDb(conn: ReturnType<typeof fakeConn>) {
  return { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
}
function makeTimeline() {
  return { record: jest.fn() } as unknown as ActivityTimelineService;
}

// ── CrmCustomersService ────────────────────────────────────────────────────

describe('CrmCustomersService', () => {
  const enrichedContact = {
    id: CONTACT_A, name: 'Acme Inc', contact_type: 'company', email: 'acme@example.com', phone: '+251911000000',
    tin: '0000000000', account_manager_id: null, category_id: null, region: null, is_active: true,
    account_manager_name: null, category_name: null, open_deals: 2, pipeline_value: 50000, last_activity_at: null, activity_count: 5,
  };

  it('enrichedList returns paginated customers with CRM stats', async () => {
    const conn = fakeConn([
      [/FROM contacts c[\s\S]*LEFT JOIN users am/, () => [enrichedContact]],
      [/count\(\*\)::int AS total/, () => [{ total: 1 }]],
    ]);
    const svc = new CrmCustomersService(makeDb(conn), makeTimeline(), undefined as any, undefined as any, undefined as any, undefined as any);
    const r = await svc.enrichedList(ctx, {});
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ open_deals: 2, pipeline_value: 50000 });
    expect(r.total).toBe(1);
    expect(r.page).toBe(1);
  });

  it('enrichedGet returns contact with deals, related, and stats', async () => {
    const conn = fakeConn([
      [/FROM contacts c[\s\S]*LEFT JOIN users am[\s\S]*WHERE c.id/, () => [{ ...enrichedContact, notes: null }]],
      [/\(SELECT count\(\*\)::int FROM crm_opportunities/, () => [{ open_deals: 2, won_deals: 1, pipeline_value: 50000, won_revenue: 25000, last_activity_at: null, total_activities: 5 }]],
      [/FROM crm_opportunities o[\s\S]*LEFT JOIN crm_stages/, () => [{ id: 'deal1', code: 'D-001', name: 'Deal 1', status: 'open' }]],
      [/FROM crm_related_companies rc/, () => []],
    ]);
    const svc = new CrmCustomersService(makeDb(conn), makeTimeline(), undefined as any, undefined as any, undefined as any, undefined as any);
    const r = await svc.enrichedGet(ctx, CONTACT_A);
    expect(r.deals).toHaveLength(1);
    expect(r.stats).toMatchObject({ open_deals: 2, won_deals: 1 });
  });

  it('enrichedGet throws for nonexistent contact', async () => {
    const conn = fakeConn([
      [/FROM contacts c[\s\S]*WHERE c.id/, () => []],
    ]);
    const svc = new CrmCustomersService(makeDb(conn), makeTimeline(), undefined as any, undefined as any, undefined as any, undefined as any);
    await expect(svc.enrichedGet(ctx, CONTACT_A)).rejects.toThrow(BadRequestException);
  });

  it('addRelated rejects self-reference', async () => {
    const conn = fakeConn([]);
    const svc = new CrmCustomersService(makeDb(conn), makeTimeline(), undefined as any, undefined as any, undefined as any, undefined as any);
    await expect(svc.addRelated(ctx, CONTACT_A, { related_contact_id: CONTACT_A })).rejects.toThrow('cannot be related to itself');
  });

  it('addRelated inserts and records timeline', async () => {
    const tl = makeTimeline();
    const conn = fakeConn([
      [/FROM contacts c WHERE c.id = ANY/, () => [{ id: CONTACT_A, name: 'Acme' }, { id: CONTACT_B, name: 'Beta' }]],
      [/INSERT INTO crm_related_companies/, () => [{ id: 'rel1' }]],
    ]);
    const svc = new CrmCustomersService(makeDb(conn), tl, undefined as any, undefined as any, undefined as any, undefined as any);
    const r = await svc.addRelated(ctx, CONTACT_A, { related_contact_id: CONTACT_B, relationship: 'subsidiary' });
    expect(r.id).toBe('rel1');
    expect(tl.record).toHaveBeenCalled();
  });

  it('merge rejects same id', async () => {
    const conn = fakeConn([]);
    const svc = new CrmCustomersService(makeDb(conn), makeTimeline(), undefined as any, undefined as any, undefined as any, undefined as any);
    await expect(svc.merge(ctx, CONTACT_A, CONTACT_A)).rejects.toThrow('Cannot merge a customer with itself');
  });

  it('merge moves records in one transaction and archives the merged contact', async () => {
    const tl = makeTimeline();
    const conn = fakeConn([
      [/FROM contacts c WHERE c.id = ANY/, () => [{ id: CONTACT_A, name: 'Acme', tin: '0000000001', is_active: true }, { id: CONTACT_B, name: 'Acme Dup', tin: null, is_active: true }]],
      [/FROM invoices WHERE customer_id/, () => [{ n: 0 }]],
    ]);
    const svc = new CrmCustomersService(makeDb(conn), tl, undefined as any, undefined as any, undefined as any, undefined as any);
    const r = await svc.merge(ctx, CONTACT_A, CONTACT_B);
    expect(r).toMatchObject({ ok: true, keepId: CONTACT_A, mergedId: CONTACT_B });
    expect(conn.transaction).toHaveBeenCalledTimes(1);
    for (const t of ['crm_opportunities', 'sales_orders', 'subscriptions', 'purchase_orders', 'price_list_customers', 'crm_feedback']) {
      expect(conn.calls.some((c) => new RegExp(`UPDATE ${t}`).test(c.sql))).toBe(true);
    }
    // Posted accounting history is never rewritten.
    expect(conn.calls.some((c) => /UPDATE (invoices|journal_items|journal_entries)/.test(c.sql))).toBe(false);
    expect(conn.calls.some((c) => /^\s*DELETE/.test(c.sql))).toBe(false);
    expect(conn.calls.some((c) => /UPDATE contacts SET is_active = false/.test(c.sql))).toBe(true);
  });

  it('merge refuses a duplicate that has accounting records', async () => {
    const conn = fakeConn([
      [/FROM contacts c WHERE c.id = ANY/, () => [{ id: CONTACT_A, name: 'Acme', tin: null }, { id: CONTACT_B, name: 'Acme Dup', tin: null }]],
      [/FROM invoices WHERE customer_id/, () => [{ n: 3 }]],
    ]);
    const svc = new CrmCustomersService(makeDb(conn), makeTimeline(), undefined as any, undefined as any, undefined as any, undefined as any);
    await expect(svc.merge(ctx, CONTACT_A, CONTACT_B)).rejects.toThrow('already has accounting records');
    expect(conn.transaction).not.toHaveBeenCalled();
  });

  it('merge refuses customers with different TINs', async () => {
    const conn = fakeConn([
      [/FROM contacts c WHERE c.id = ANY/, () => [{ id: CONTACT_A, name: 'Acme', tin: '0000000001' }, { id: CONTACT_B, name: 'Other', tin: '0000000002' }]],
    ]);
    const svc = new CrmCustomersService(makeDb(conn), makeTimeline(), undefined as any, undefined as any, undefined as any, undefined as any);
    await expect(svc.merge(ctx, CONTACT_A, CONTACT_B)).rejects.toThrow('different TINs');
  });

  it('merge throws if both contacts are not found', async () => {
    const conn = fakeConn([
      [/FROM contacts c WHERE c.id = ANY/, () => [{ id: CONTACT_A, name: 'Acme', is_active: true }]],
    ]);
    const svc = new CrmCustomersService(makeDb(conn), makeTimeline(), undefined as any, undefined as any, undefined as any, undefined as any);
    await expect(svc.merge(ctx, CONTACT_A, CONTACT_B)).rejects.toThrow('Both customers must exist');
  });
});

// ── CrmFeedbackService ─────────────────────────────────────────────────────

describe('CrmFeedbackService', () => {
  it('list returns paginated feedback', async () => {
    const conn = fakeConn([
      [/FROM crm_feedback f[\s\S]*LEFT JOIN contacts/, () => [{ id: FEEDBACK_ID, feedback_type: 'nps', score: 8 }]],
      [/count\(\*\)::int AS total/, () => [{ total: 1 }]],
    ]);
    const svc = new CrmFeedbackService(makeDb(conn), makeTimeline());
    const r = await svc.list(ctx, {});
    expect(r.items).toHaveLength(1);
    expect(r.total).toBe(1);
  });

  it('create validates score range', async () => {
    const conn = fakeConn([]);
    const svc = new CrmFeedbackService(makeDb(conn), makeTimeline());
    await expect(svc.create(ctx, { score: 11 })).rejects.toThrow('Score must be a whole number from 0 to 10');
    await expect(svc.create(ctx, { score: -1 })).rejects.toThrow('Score must be a whole number from 0 to 10');
    await expect(svc.create(ctx, { score: 7.5 })).rejects.toThrow('Score must be a whole number from 0 to 10');
  });

  it('create inserts and records timeline for contact', async () => {
    const tl = makeTimeline();
    const conn = fakeConn([
      [/INSERT INTO crm_feedback/, () => [{ id: FEEDBACK_ID, created_at: new Date().toISOString() }]],
    ]);
    const svc = new CrmFeedbackService(makeDb(conn), tl);
    const r = await svc.create(ctx, { contact_id: CONTACT_A, feedback_type: 'nps', score: 9 });
    expect(r.id).toBe(FEEDBACK_ID);
    expect(tl.record).toHaveBeenCalled();
  });

  it('remove soft-deletes and throws on nonexistent', async () => {
    const conn = fakeConn([
      [/UPDATE crm_feedback SET is_active = false/, () => []],
    ]);
    const svc = new CrmFeedbackService(makeDb(conn), makeTimeline());
    await expect(svc.remove(ctx, FEEDBACK_ID)).rejects.toThrow('Feedback not found');
  });

  it('summary calculates NPS correctly', async () => {
    const conn = fakeConn([
      [/GROUP BY f.feedback_type/, () => [
        { type: 'nps', total: 10, avg_score: 7.5, promoters: 6, detractors: 2 },
      ]],
      [/count\(\*\)::int AS total[\s\S]*avg\(f.score\)/, () => [{
        total: 10, avg_score: 7.5, scored: 10, promoters: 6, passives: 2, detractors: 2,
      }]],
    ]);
    const svc = new CrmFeedbackService(makeDb(conn), makeTimeline());
    const r = await svc.summary(ctx, {});
    expect(r.byType).toHaveLength(1);
    expect(r.overall.nps).toBe(40);
  });
});

// ── CrmRemindersService ────────────────────────────────────────────────────

describe('CrmRemindersService', () => {
  it('sends notifications for due activities', async () => {
    const conn = fakeConn([
      [/FROM crm_activities a[\s\S]*reminder_minutes/, () => [{
        id: ACTIVITY_ID, subject: 'Follow up', activity_type: 'call', due_at: new Date().toISOString(),
        assigned_to: 'u1', related_type: 'lead', related_id: 'lead1', reminder_minutes: 15,
      }]],
      [/UPDATE crm_activities SET reminder_sent/, () => []],
    ]);
    const notifications = {
      getEffectiveChannel: jest.fn().mockResolvedValue('in_app'),
      createNotification: jest.fn().mockResolvedValue({}),
    } as unknown as NotificationsService;
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const svc = new CrmRemindersService(db, notifications);
    const sent = await svc.processReminders('t1');
    expect(sent).toBe(1);
    expect(notifications.createNotification).toHaveBeenCalledWith('t1', 'u1', expect.objectContaining({ type: 'crm_activity_reminder' }));
  });

  it('skips when user preference is none', async () => {
    const conn = fakeConn([
      [/FROM crm_activities a[\s\S]*reminder_minutes/, () => [{
        id: ACTIVITY_ID, subject: 'Follow up', activity_type: 'call', due_at: new Date().toISOString(),
        assigned_to: 'u1', related_type: 'opportunity', related_id: 'opp1', reminder_minutes: 30,
      }]],
      [/UPDATE crm_activities SET reminder_sent/, () => []],
    ]);
    const notifications = {
      getEffectiveChannel: jest.fn().mockResolvedValue('none'),
      createNotification: jest.fn(),
    } as unknown as NotificationsService;
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const svc = new CrmRemindersService(db, notifications);
    const sent = await svc.processReminders('t1');
    expect(sent).toBe(0);
    expect(notifications.createNotification).not.toHaveBeenCalled();
    // A muted reminder is still marked handled, so it is not picked again every minute.
    expect(conn.calls.some((c) => /UPDATE crm_activities SET reminder_sent = true/.test(c.sql))).toBe(true);
  });

  it('skips activities without assigned_to', async () => {
    const conn = fakeConn([
      [/FROM crm_activities a[\s\S]*reminder_minutes/, () => [{
        id: ACTIVITY_ID, subject: 'No owner', activity_type: 'todo', due_at: new Date().toISOString(),
        assigned_to: null, related_type: null, related_id: null, reminder_minutes: 5,
      }]],
      [/UPDATE crm_activities SET reminder_sent/, () => []],
    ]);
    const notifications = {
      getEffectiveChannel: jest.fn(),
      createNotification: jest.fn(),
    } as unknown as NotificationsService;
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const svc = new CrmRemindersService(db, notifications);
    const sent = await svc.processReminders('t1');
    expect(sent).toBe(0);
    expect(conn.calls.some((c) => /UPDATE crm_activities SET reminder_sent = true/.test(c.sql))).toBe(true);
  });

  it('deep link goes to /crm/opportunities for opportunity type', async () => {
    const conn = fakeConn([
      [/FROM crm_activities a[\s\S]*reminder_minutes/, () => [{
        id: ACTIVITY_ID, subject: 'Demo', activity_type: 'meeting', due_at: new Date().toISOString(),
        assigned_to: 'u1', related_type: 'opportunity', related_id: 'opp1', reminder_minutes: 60,
      }]],
      [/UPDATE crm_activities SET reminder_sent/, () => []],
    ]);
    const notifications = {
      getEffectiveChannel: jest.fn().mockResolvedValue('in_app'),
      createNotification: jest.fn().mockResolvedValue({}),
    } as unknown as NotificationsService;
    const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
    const svc = new CrmRemindersService(db, notifications);
    await svc.processReminders('t1');
    expect(notifications.createNotification).toHaveBeenCalledWith('t1', 'u1', expect.objectContaining({ deep_link: '/crm/opportunities/opp1' }));
  });
});
