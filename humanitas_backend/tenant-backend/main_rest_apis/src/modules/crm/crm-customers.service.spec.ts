import { BadRequestException } from '@nestjs/common';
import { CrmCustomersService } from './crm-customers.service';
import type { CatalogContext } from '../../common/records/record-context';
import type { DatabaseService } from '../database/database.service';
import type { ActivityTimelineService } from '../activity-timeline/activity-timeline.service';
import type { NotificationsService } from '../notifications/notifications.service';
import type { NotificationEmailService } from '../notifications/notification-email.service';
import type { SmsService } from '../notifications/sms/sms.service';
import type { ApprovalsService } from '../approvals/approvals.service';

const CONTACT = 'aaaaaaaa-0000-0000-0000-000000000c01';
const CONTACT2 = 'aaaaaaaa-0000-0000-0000-000000000c02';
const CONTACT3 = 'aaaaaaaa-0000-0000-0000-000000000c03';
const OPP = 'aaaaaaaa-0000-0000-0000-000000000d01';
const LEAD = 'aaaaaaaa-0000-0000-0000-000000000e01';
const COMPANY_ID = 'aaaaaaaa-0000-0000-0000-00000000cc01';

type Route = [RegExp, (params: unknown[]) => unknown];

function fakeConn(routes: Route[]) {
  const calls: { sql: string; params: unknown[] }[] = [];
  const query = jest.fn(async (sql: string, params: unknown[] = []) => {
    calls.push({ sql, params });
    for (const [re, fn] of routes) if (re.test(sql)) return fn(params);
    return [];
  });
  const conn = { query, transaction: jest.fn(async (fn: (m: unknown) => unknown) => fn(conn)), calls };
  return conn;
}

const ctx: CatalogContext = {
  tenantId: 't1',
  user: { sub: 'u1', email: 'u@example.com', tenantId: 't1', tenantSlug: 't', role: 'admin', permissions: [] },
  client: { platform: 'web', device: 'desktop', info: {} },
};

function makeService(conn: ReturnType<typeof fakeConn>, extras?: {
  sms?: Partial<SmsService>;
  approvals?: Partial<ApprovalsService>;
}) {
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const timeline = { record: jest.fn(), recordChanges: jest.fn(), list: jest.fn() } as unknown as ActivityTimelineService;
  return new CrmCustomersService(
    db,
    timeline,
    undefined as unknown as NotificationsService,
    undefined as unknown as NotificationEmailService,
    extras?.sms as SmsService ?? undefined as unknown as SmsService,
    extras?.approvals as ApprovalsService ?? undefined as unknown as ApprovalsService,
  );
}

const contactRoute: Route = [
  /FROM contacts WHERE id/,
  () => [{ id: CONTACT, name: 'Acme Corp', phone: '+251911000000', mobile: '+251922000000', company_id: COMPANY_ID, branch_id: null, contact_type: 'company', parent_id: null, is_active: true, is_customer: true }],
];

const leadRoute: Route = [
  /FROM crm_leads l WHERE/,
  () => [{ id: LEAD, title: 'New Lead', phone: '+251911000000', mobile: '+251922000000', company_id: COMPANY_ID, branch_id: null, is_active: true }],
];

const resolveScope: Route = [/user_company_access|FROM companies/, () => []];

// ── Discount approval tests ──────────────────────────────────────────────────

describe('CrmCustomersService — discount approval lifecycle', () => {
  const oppRoute: Route = [
    /FROM crm_opportunities o WHERE o.id/,
    () => [{ id: OPP, code: 'OPP-001', name: 'Big deal', expected_revenue: '100000.00', company_id: COMPANY_ID, is_active: true }],
  ];

  it('applyApprovedDiscount applies the discount when status is approved', async () => {
    const approvalRoute: Route = [
      /FROM approval_requests WHERE entity_type = 'crm_opportunity'/,
      () => [{ id: 'a1', status: 'approved', title: '15% discount on Big deal', created_at: new Date().toISOString() }],
    ];
    const updateRoute: Route = [/UPDATE crm_opportunities SET expected_revenue/, () => []];

    const conn = fakeConn([resolveScope, oppRoute, approvalRoute, updateRoute]);
    const svc = makeService(conn);

    const result = await svc.applyApprovedDiscount(ctx, OPP);
    expect(result.ok).toBe(true);
    expect(result.discount_percent).toBe(15);
    expect(result.new_revenue).toBe(85000);

    const updateCall = conn.calls.find((c) => /UPDATE crm_opportunities SET expected_revenue/.test(c.sql));
    expect(updateCall).toBeDefined();
    expect(updateCall!.params[0]).toBe(85000);
  });

  it('applyApprovedDiscount writes discount_percent onto quotation lines', async () => {
    const ORDER_ID = 'aaaaaaaa-0000-0000-0000-000000000f01';
    const oppWithOrder: Route = [
      /FROM crm_opportunities o WHERE o.id/,
      () => [{ id: OPP, code: 'OPP-001', name: 'Big deal', expected_revenue: '100000.00', sale_order_id: ORDER_ID, company_id: COMPANY_ID, is_active: true }],
    ];
    const approvalRoute: Route = [
      /FROM approval_requests WHERE entity_type = 'crm_opportunity'/,
      () => [{ id: 'a2', status: 'approved', title: '10% discount on Big deal' }],
    ];
    const orderRoute: Route = [/FROM sales_orders WHERE id/, () => [{ id: ORDER_ID, state: 'draft' }]];
    const lineUpdateRoute: Route = [/UPDATE sales_order_lines SET discount_percent/, () => [{ n: 3 }]];
    const staleRoute: Route = [/UPDATE sales_orders SET totals_stale/, () => []];
    const updateRoute: Route = [/UPDATE crm_opportunities SET expected_revenue/, () => []];

    const conn = fakeConn([resolveScope, oppWithOrder, approvalRoute, updateRoute, orderRoute, lineUpdateRoute, staleRoute]);
    const svc = makeService(conn);

    const result = await svc.applyApprovedDiscount(ctx, OPP);
    expect(result.ok).toBe(true);
    expect(result.discount_percent).toBe(10);
    expect(result.lines_updated).toBe(3);

    const lineUpdate = conn.calls.find((c) => /UPDATE sales_order_lines SET discount_percent/.test(c.sql));
    expect(lineUpdate).toBeDefined();
    expect(lineUpdate!.params[0]).toBe(10);
    expect(lineUpdate!.params[1]).toBe(ORDER_ID);

    const staleUpdate = conn.calls.find((c) => /UPDATE sales_orders SET totals_stale/.test(c.sql));
    expect(staleUpdate).toBeDefined();
  });

  it('applyApprovedDiscount skips lines on a confirmed order', async () => {
    const ORDER_ID = 'aaaaaaaa-0000-0000-0000-000000000f02';
    const oppWithConfirmed: Route = [
      /FROM crm_opportunities o WHERE o.id/,
      () => [{ id: OPP, expected_revenue: '50000.00', sale_order_id: ORDER_ID, company_id: COMPANY_ID, is_active: true }],
    ];
    const approvalRoute: Route = [
      /FROM approval_requests WHERE entity_type = 'crm_opportunity'/,
      () => [{ id: 'a3', status: 'approved', title: '20% discount on Deal' }],
    ];
    const orderRoute: Route = [/FROM sales_orders WHERE id/, () => [{ id: ORDER_ID, state: 'sale' }]];
    const updateRoute: Route = [/UPDATE crm_opportunities SET expected_revenue/, () => []];

    const conn = fakeConn([resolveScope, oppWithConfirmed, approvalRoute, updateRoute, orderRoute]);
    const svc = makeService(conn);

    const result = await svc.applyApprovedDiscount(ctx, OPP);
    expect(result.ok).toBe(true);
    expect(result.lines_updated).toBe(0);

    const lineUpdate = conn.calls.find((c) => /UPDATE sales_order_lines/.test(c.sql));
    expect(lineUpdate).toBeUndefined();
  });

  it('applyApprovedDiscount throws when status is rejected', async () => {
    const approvalRoute: Route = [
      /FROM approval_requests WHERE entity_type = 'crm_opportunity'/,
      () => [{ id: 'a1', status: 'rejected', title: '15% discount on Big deal' }],
    ];

    const conn = fakeConn([resolveScope, oppRoute, approvalRoute]);
    const svc = makeService(conn);

    await expect(svc.applyApprovedDiscount(ctx, OPP)).rejects.toThrow(BadRequestException);
    await expect(svc.applyApprovedDiscount(ctx, OPP)).rejects.toThrow('rejected');
  });

  it('applyApprovedDiscount throws when status is pending', async () => {
    const approvalRoute: Route = [
      /FROM approval_requests WHERE entity_type = 'crm_opportunity'/,
      () => [{ id: 'a1', status: 'pending', title: '15% discount on Big deal' }],
    ];

    const conn = fakeConn([resolveScope, oppRoute, approvalRoute]);
    const svc = makeService(conn);

    await expect(svc.applyApprovedDiscount(ctx, OPP)).rejects.toThrow(BadRequestException);
    await expect(svc.applyApprovedDiscount(ctx, OPP)).rejects.toThrow('pending');
  });

  it('applyApprovedDiscount refuses to apply the same approval twice', async () => {
    const applied: Route = [/FROM crm_opportunities o WHERE o.id/, () => [{ id: OPP, expected_revenue: '900', discount_approval_applied_id: 'a1' }]];
    const approvalRoute: Route = [/FROM approval_requests WHERE entity_type = 'crm_opportunity'/, () => [{ id: 'a1', status: 'approved', title: '10% discount on Deal' }]];
    const conn = fakeConn([resolveScope, applied, approvalRoute]);
    const svc = makeService(conn);
    await expect(svc.applyApprovedDiscount(ctx, OPP)).rejects.toThrow('already applied');
  });

  it('checkDiscountBlocked returns blocked for pending approvals', async () => {
    const approvalRoute: Route = [
      /FROM approval_requests WHERE entity_type = 'crm_opportunity'/,
      () => [{ id: 'a1', status: 'pending' }],
    ];

    const conn = fakeConn([resolveScope, oppRoute, approvalRoute]);
    const svc = makeService(conn);

    const result = await svc.checkDiscountBlocked(ctx, OPP);
    expect(result.blocked).toBe(true);
    expect(result.reason).toContain('pending');
  });

  it('checkDiscountBlocked lets a quotation go ahead without a rejected discount', async () => {
    const approvalRoute: Route = [
      /FROM approval_requests WHERE entity_type = 'crm_opportunity'/,
      () => [{ id: 'a1', status: 'rejected' }],
    ];

    const conn = fakeConn([resolveScope, oppRoute, approvalRoute]);
    const svc = makeService(conn);

    const result = await svc.checkDiscountBlocked(ctx, OPP);
    expect(result.blocked).toBe(false);
    expect(result.reason).toContain('rejected');
  });

  it('checkDiscountBlocked returns not blocked when approved', async () => {
    const approvalRoute: Route = [
      /FROM approval_requests WHERE entity_type = 'crm_opportunity'/,
      () => [{ id: 'a1', status: 'approved' }],
    ];

    const conn = fakeConn([resolveScope, oppRoute, approvalRoute]);
    const svc = makeService(conn);

    const result = await svc.checkDiscountBlocked(ctx, OPP);
    expect(result.blocked).toBe(false);
  });

  it('checkDiscountBlocked returns not blocked when no approval exists', async () => {
    const conn = fakeConn([resolveScope, oppRoute]);
    const svc = makeService(conn);

    const result = await svc.checkDiscountBlocked(ctx, OPP);
    expect(result.blocked).toBe(false);
  });
});

// ── SMS tests ────────────────────────────────────────────────────────────────

describe('CrmCustomersService — SMS', () => {
  const throttleRoute: Route = [/FROM sms_messages WHERE user_id/, () => [{ cnt: 0 }]];

  it('sendSms sends to the contact default phone', async () => {
    const send = jest.fn().mockResolvedValue({ status: 'sent', messageId: 'm1' });
    const conn = fakeConn([resolveScope, contactRoute, throttleRoute]);
    const svc = makeService(conn, { sms: { send } as unknown as Partial<SmsService> });

    const result = await svc.sendSms(ctx, CONTACT, { message: 'Hello' });
    expect(result.to).toBe('+251911000000');
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      to: '+251911000000',
      text: 'Hello',
      purpose: 'crm_follow_up',
    }));
  });

  it('sendSms rejects arbitrary to_number not in contact phones', async () => {
    const send = jest.fn().mockResolvedValue({ status: 'sent', messageId: 'm1' });
    const conn = fakeConn([resolveScope, contactRoute, throttleRoute]);
    const svc = makeService(conn, { sms: { send } as unknown as Partial<SmsService> });

    await expect(svc.sendSms(ctx, CONTACT, { message: 'Hello', to_number: '+251999999999' })).rejects.toThrow(
      "The number must be one of the contact's own phone numbers",
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('sendSms accepts to_number that matches contact mobile', async () => {
    const send = jest.fn().mockResolvedValue({ status: 'sent', messageId: 'm1' });
    const conn = fakeConn([resolveScope, contactRoute, throttleRoute]);
    const svc = makeService(conn, { sms: { send } as unknown as Partial<SmsService> });

    const result = await svc.sendSms(ctx, CONTACT, { message: 'Hello', to_number: '+251922000000' });
    expect(result.to).toBe('+251922000000');
  });

  it('sendSms enforces throttle', async () => {
    const send = jest.fn();
    const conn = fakeConn([resolveScope, contactRoute, [/FROM sms_messages WHERE user_id/, () => [{ cnt: 20 }]]]);
    const svc = makeService(conn, { sms: { send } as unknown as Partial<SmsService> });

    await expect(svc.sendSms(ctx, CONTACT, { message: 'Hello' })).rejects.toThrow('SMS limit reached');
    expect(send).not.toHaveBeenCalled();
  });

  it('sendLeadSms rejects arbitrary to_number', async () => {
    const send = jest.fn();
    const conn = fakeConn([resolveScope, leadRoute, throttleRoute]);
    const svc = makeService(conn, { sms: { send } as unknown as Partial<SmsService> });

    await expect(svc.sendLeadSms(ctx, LEAD, { message: 'Hi', to_number: '+251999999999' })).rejects.toThrow(
      "The number must be one of the lead's own phone numbers",
    );
  });
});

// ── Company hierarchy (cycle detection) ──────────────────────────────────────

describe('CrmCustomersService — hierarchy', () => {
  it('setParent rejects when it would create a cycle', async () => {
    const chainRoute: Route = [
      /WITH RECURSIVE anc AS/,
      (params) => {
        // CONTACT2's ancestors: itself, then CONTACT (its parent).
        if (params[0] === CONTACT2) return [{ id: CONTACT2 }, { id: CONTACT }];
        return [];
      },
    ];
    const c2Route: Route = [
      /FROM contacts c WHERE c\.id = ANY/,
      (params) => {
        const id = (params[0] as string[])[0];
        if (id === CONTACT) return [{ id: CONTACT, name: 'A', contact_type: 'company', parent_id: null, is_active: true, company_id: COMPANY_ID }];
        if (id === CONTACT2) return [{ id: CONTACT2, name: 'B', contact_type: 'company', parent_id: CONTACT, is_active: true, company_id: COMPANY_ID }];
        return [];
      },
    ];

    const conn = fakeConn([resolveScope, c2Route, chainRoute]);
    const svc = makeService(conn);

    await expect(svc.setParent(ctx, CONTACT, CONTACT2)).rejects.toThrow('cycle');
  });

  it('setParent rejects self-reference', async () => {
    const c1Route: Route = [
      /FROM contacts WHERE id/,
      () => [{ id: CONTACT, name: 'A', contact_type: 'company', parent_id: null, is_active: true, company_id: COMPANY_ID }],
    ];

    const conn = fakeConn([resolveScope, c1Route]);
    const svc = makeService(conn);

    await expect(svc.setParent(ctx, CONTACT, CONTACT)).rejects.toThrow();
  });
});
