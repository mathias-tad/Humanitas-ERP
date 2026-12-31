import { NotFoundException, BadRequestException } from '@nestjs/common';
import { CrmPublicController } from './crm-public.controller';

const FORM = {
  id: 'form-1', name: 'Contact Us', slug: 'contact-us', form_token: 'abc123token',
  fields: [
    { name: 'full_name', label: 'Full name', type: 'text', required: true, map_to: 'person_name' },
    { name: 'email', label: 'Email', type: 'email', required: true, map_to: 'email' },
    { name: 'company', label: 'Company', type: 'text', required: false, map_to: 'company_name' },
    { name: 'message', label: 'Message', type: 'textarea', required: false, map_to: 'notes' },
  ],
  captcha: 'none', redirect_url: null, thank_you: 'Thanks!',
  honeypot_field: 'website_url', source_id: 'src-web', owner_id: null,
  company_id: 'co-1', branch_id: 'br-1', is_active: true,
};

const queries: Record<string, (...args: unknown[]) => unknown[]> = {};
const conn = {
  query: jest.fn((sql: string, params?: unknown[]) => {
    for (const [pattern, fn] of Object.entries(queries)) {
      if (sql.includes(pattern)) return fn(params);
    }
    return [];
  }),
};

const masterQuery = jest.fn().mockResolvedValue([{ database_name: 'tenant_test' }]);
const databaseService = {
  getTenantConnectionById: jest.fn().mockResolvedValue(conn),
  getTenantConnection: jest.fn().mockResolvedValue(conn),
  masterDataSource: { query: masterQuery },
};

const routing = {
  routeLead: jest.fn().mockResolvedValue(null),
  calculateLeadScore: jest.fn().mockReturnValue(50),
  setSlaTimers: jest.fn().mockResolvedValue(undefined),
};

const webForms = {};

function makeController() {
  return new CrmPublicController(databaseService as any, webForms as any, routing as any);
}

describe('CrmPublicController', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    queries['FROM crm_web_forms WHERE form_token'] = () => [FORM];
    queries['INSERT INTO crm_leads'] = () => [{ id: 'lead-1' }];
    queries['INSERT INTO crm_web_form_submissions'] = () => [];
    queries['auto_assign_enabled'] = () => [{ auto_assign_enabled: false }];
  });

  describe('getForm', () => {
    it('returns the form definition', async () => {
      const ctrl = makeController();
      const result = await ctrl.getForm('test-co', 'abc123token');
      expect(result.name).toBe('Contact Us');
      expect(result.fields).toHaveLength(4);
    });

    it('returns 404 for an unknown token', async () => {
      queries['FROM crm_web_forms WHERE form_token'] = () => [];
      const ctrl = makeController();
      await expect(ctrl.getForm('test-co', 'bad-token')).rejects.toThrow(NotFoundException);
    });
  });

  describe('submitForm', () => {
    it('creates a lead from valid form data', async () => {
      const ctrl = makeController();
      const result = await ctrl.submitForm('test-co', 'abc123token', {
        full_name: 'Abebe Bikila', email: 'abebe@example.com', company: 'Test Corp', message: 'Hello',
      }, '127.0.0.1', { headers: { 'user-agent': 'TestBot/1.0' } });

      expect(result.success).toBe(true);
      expect(result.lead_id).toBe('lead-1');
      expect(result.message).toBe('Thanks!');
      expect(conn.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO crm_leads'),
        expect.any(Array),
      );
      expect(conn.query).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO crm_web_form_submissions'),
        expect.any(Array),
      );
    });

    it('silently succeeds when the honeypot field is filled (bot)', async () => {
      const ctrl = makeController();
      const result = await ctrl.submitForm('test-co', 'abc123token', {
        full_name: 'Bot', email: 'bot@spam.com', website_url: 'http://spam.example.com',
      }, '127.0.0.1', { headers: {} });

      expect(result.success).toBe(true);
      // No lead should be created: the INSERT INTO crm_leads should NOT be called.
      const leadInserts = conn.query.mock.calls.filter(([sql]: [string]) => sql.includes('INSERT INTO crm_leads'));
      expect(leadInserts).toHaveLength(0);
    });

    it('requires captcha_token when captcha is enabled', async () => {
      queries['FROM crm_web_forms WHERE form_token'] = () => [{ ...FORM, captcha: 'turnstile' }];
      const ctrl = makeController();

      await expect(ctrl.submitForm('test-co', 'abc123token', {
        full_name: 'Test', email: 'test@example.com',
      }, '127.0.0.1', { headers: {} })).rejects.toThrow(BadRequestException);
    });

    it('accepts submission with captcha_token when captcha is enabled', async () => {
      queries['FROM crm_web_forms WHERE form_token'] = () => [{ ...FORM, captcha: 'turnstile' }];
      const ctrl = makeController();

      const result = await ctrl.submitForm('test-co', 'abc123token', {
        full_name: 'Test', email: 'test@example.com', captcha_token: 'valid-token-123',
      }, '127.0.0.1', { headers: {} });

      expect(result.success).toBe(true);
    });

    it('validates required fields', async () => {
      const ctrl = makeController();
      await expect(ctrl.submitForm('test-co', 'abc123token', {
        email: 'test@example.com',
        // missing required full_name
      }, '127.0.0.1', { headers: {} })).rejects.toThrow(BadRequestException);
    });

    it('applies routing rules to the new lead', async () => {
      routing.routeLead.mockResolvedValueOnce('assigned-user-1');
      const ctrl = makeController();

      await ctrl.submitForm('test-co', 'abc123token', {
        full_name: 'Test', email: 'test@example.com',
      }, '127.0.0.1', { headers: {} });

      expect(routing.routeLead).toHaveBeenCalledWith(
        conn,
        expect.objectContaining({ companyIds: ['co-1'] }),
        expect.objectContaining({ source_id: 'src-web' }),
      );
    });

    it('returns 404 for unknown tenant slug', async () => {
      masterQuery.mockResolvedValueOnce([]);
      const ctrl = makeController();
      await expect(ctrl.getForm('no-such-tenant', 'abc')).rejects.toThrow(NotFoundException);
    });

    it('sets lead score from BANT calculation', async () => {
      routing.calculateLeadScore.mockReturnValueOnce(75);
      const ctrl = makeController();
      await ctrl.submitForm('test-co', 'abc123token', {
        full_name: 'Test', email: 'test@example.com',
      }, '127.0.0.1', { headers: {} });

      expect(routing.calculateLeadScore).toHaveBeenCalled();
    });
  });

  describe('duplicates, tenants without CRM, and the captcha secret', () => {
    afterEach(() => {
      delete queries['FROM crm_leads'];
      delete process.env.CRM_TURNSTILE_SECRET;
      masterQuery.mockResolvedValue([{ database_name: 'tenant_test' }]);
    });

    it('the same email again: no second lead, the submission is kept on the open one', async () => {
      queries['FROM crm_leads'] = () => [{ id: 'lead-old' }];
      const r = await makeController().submitForm('test-co', 'abc123token', { full_name: 'Abebe', email: 'ABEBE@example.com ' }, '127.0.0.1', { headers: {} });
      expect(r.lead_id).toBe('lead-old');
      const sqls = conn.query.mock.calls.map((c) => String(c[0]));
      expect(sqls.some((q) => q.includes('INSERT INTO crm_leads'))).toBe(false);
      const dupCall = conn.query.mock.calls.find((c) => String(c[0]).includes('FROM crm_leads'))!;
      expect(dupCall[1]).toEqual(['co-1', 'abebe@example.com', '']);
      expect(sqls.some((q) => q.includes('INSERT INTO crm_web_form_submissions'))).toBe(true);
    });

    it('keeps only the form\'s own fields', async () => {
      await makeController().submitForm('test-co', 'abc123token', { full_name: 'Abebe', email: 'a@example.com', is_admin: 'yes', owner_id: 'x' }, '127.0.0.1', { headers: {} });
      const sub = conn.query.mock.calls.find((c) => String(c[0]).includes('INSERT INTO crm_web_form_submissions'))!;
      expect(JSON.parse(String((sub[1] as unknown[])[2]))).toEqual({ full_name: 'Abebe', email: 'a@example.com' });
    });

    it('a tenant without CRM has no public forms', async () => {
      masterQuery.mockResolvedValue([{ database_name: 'tenant_test', enabled_features: 'sales,invoicing' }]);
      await expect(makeController().getForm('test-co', 'abc123token')).rejects.toThrow(NotFoundException);
      masterQuery.mockResolvedValue([{ database_name: 'tenant_test', enabled_features: 'sales,crm' }]);
      await expect(makeController().getForm('test-co', 'abc123token')).resolves.toBeTruthy();
    });

    it('with the Turnstile secret set, the token is checked with Cloudflare', async () => {
      process.env.CRM_TURNSTILE_SECRET = 'test-key';
      queries['FROM crm_web_forms WHERE form_token'] = () => [{ ...FORM, captcha: 'turnstile' }];
      const ctrl = makeController();
      ctrl.fetcher = jest.fn(async () => new Response(JSON.stringify({ success: false }), { status: 200 })) as any;
      await expect(ctrl.submitForm('test-co', 'abc123token', { full_name: 'A', email: 'a@example.com', captcha_token: 'tok' }, '127.0.0.1', { headers: {} }))
        .rejects.toThrow(/captcha check failed/);
      ctrl.fetcher = jest.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 })) as any;
      await expect(ctrl.submitForm('test-co', 'abc123token', { full_name: 'A', email: 'a@example.com', captcha_token: 'tok' }, '127.0.0.1', { headers: {} }))
        .resolves.toMatchObject({ success: true });
      expect(String((ctrl.fetcher as jest.Mock).mock.calls[0][0])).toContain('challenges.cloudflare.com');
    });
  });
});
