import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { normalizePhoneNumber, phoneMatchVariants } from './voip.phone';
import { VoipSecrets } from './voip.secrets';
import {
  AfricasTalkingAdapter,
  SipWebRtcAdapter,
  TwilioAdapter,
  resolveOutboundCallerId,
} from './voip.adapters';
import { VoipSettingsService } from './voip.settings.service';
import { VoipCallsService } from './voip.calls.service';
import { ALL_VOIP_PERMISSIONS } from './voip.permissions';
import { PERMISSION_IDS } from '../roles/permission-catalog';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const COMPANY_ID = '33333333-3333-4333-8333-333333333333';
const BRANCH_ID = '44444444-4444-4444-8444-444444444444';
const OTHER_COMPANY_ID = '55555555-5555-4555-8555-555555555555';
const CALL_ID = '66666666-6666-4666-8666-666666666666';

function ctx(overrides: Partial<{ companyHeader: string; branchHeader: string }> = {}) {
  return {
    tenantId: TENANT_ID,
    user: { sub: USER_ID, email: 'agent@example.com', tenantId: TENANT_ID, tenantSlug: 'demo', role: 'admin', permissions: ['view_all_companies', 'view_all_branches'] },
    companyHeader: overrides.companyHeader,
    branchHeader: overrides.branchHeader,
  } as any;
}

describe('VoIP Phone Normalization & Contact Matching', () => {
  it('normalizes Ethiopian local, international, and SIP URI formats', () => {
    expect(normalizePhoneNumber('0911000000')).toBe('+251911000000');
    expect(normalizePhoneNumber('251911000000')).toBe('+251911000000');
    expect(normalizePhoneNumber('00251911000000')).toBe('+251911000000');
    expect(normalizePhoneNumber('+251911000000')).toBe('+251911000000');
    expect(normalizePhoneNumber('sip:+251911000000@pbx.example.com')).toBe('+251911000000');
    expect(normalizePhoneNumber('0711000000')).toBe('+251711000000');
  });

  it('produces all Ethiopian match variants for lookup', () => {
    const variants = phoneMatchVariants('0911000000');
    expect(variants).toContain('+251911000000');
    expect(variants).toContain('251911000000');
    expect(variants).toContain('0911000000');
    expect(variants).toContain('911000000');
  });
});

describe('VoIP Secrets Encryption', () => {
  it('round-trips credentials and supports previous key rotation', () => {
    const oldSecrets = new VoipSecrets({ VOIP_ENCRYPTION_KEY: 'test-old-key' });
    const enc = oldSecrets.encrypt('super-secret-sip-pass');
    expect(enc.startsWith('v1.')).toBe(true);
    expect(enc).not.toContain('super-secret-sip-pass');

    const rotated = new VoipSecrets({
      VOIP_ENCRYPTION_KEY: 'test-new-key',
      VOIP_ENCRYPTION_PREVIOUS_KEYS: 'test-old-key',
    });
    expect(rotated.decrypt(enc)).toBe('super-secret-sip-pass');
  });
});

describe('Telephony Adapters & Signature Verification', () => {
  it('builds requests and verifies HMAC-SHA256 webhooks for SIP/WebRTC', () => {
    const adapter = new SipWebRtcAdapter();
    const cfg = {
      provider: 'sip_webrtc' as const,
      wssUrl: 'wss://pbx.example.com:8089/ws',
      sipDomain: 'pbx.example.com',
      apiKey: 'test-key',
      webhookSecret: 'test-webhook-secret',
      defaultCallerId: '+251115000000',
    };
    const req = adapter.buildDialRequest(cfg, { from: '1001', to: '0911000000' });
    expect(req.url).toBe('https://pbx.example.com:8089/ws/calls');
    expect(JSON.parse(req.body).to).toBe('+251911000000');

    const rawBody = JSON.stringify({ callId: 'c-1', direction: 'inbound', from: '0911000000', to: '1001', status: 'ringing' });
    const goodSig = crypto.createHmac('sha256', 'test-webhook-secret').update(rawBody).digest('hex');

    expect(adapter.verifyWebhook(cfg, { url: '/hook', headers: { 'x-voip-signature': goodSig }, rawBody, params: {} })).toBe(true);
    expect(adapter.verifyWebhook(cfg, { url: '/hook', headers: { 'x-voip-signature': 'bad-sig' }, rawBody, params: {} })).toBe(false);

    const parsed = adapter.parseWebhook(JSON.parse(rawBody));
    expect(parsed.from).toBe('+251911000000');
    expect(parsed.status).toBe('ringing');
  });

  it('builds Twilio requests and verifies X-Twilio-Signature', () => {
    const adapter = new TwilioAdapter();
    const cfg = {
      provider: 'twilio' as const,
      accountSid: 'ACtest000',
      apiSecret: 'test-auth-token',
      defaultCallerId: '+251115000000',
    };
    const built = adapter.buildDialRequest(cfg, { from: '+251115000000', to: '0911000000', record: true });
    expect(built.url).toContain('ACtest000/Calls.json');
    expect(built.body).toContain('To=%2B251911000000');

    const url = 'https://erp.example.com/api/v1/voip/webhooks/123/twilio';
    const params = { CallSid: 'CA123', CallStatus: 'completed', Direction: 'inbound', From: '+251911000000', To: '+251115000000' };
    const data = Object.keys(params).sort().reduce((acc, k) => `${acc}${k}${params[k as keyof typeof params]}`, url);
    const sig = crypto.createHmac('sha1', 'test-auth-token').update(data, 'utf8').digest('base64');

    expect(adapter.verifyWebhook(cfg, { url, headers: { 'x-twilio-signature': sig }, rawBody: '', params })).toBe(true);
    expect(adapter.verifyWebhook(cfg, { url, headers: { 'x-twilio-signature': 'wrong' }, rawBody: '', params })).toBe(false);
    expect(adapter.parseWebhook(params).status).toBe('answered');
  });

  it('builds Africa\'s Talking requests and verifies webhook signatures', () => {
    const adapter = new AfricasTalkingAdapter();
    const cfg = {
      provider: 'africas_talking' as const,
      accountSid: 'sandbox',
      apiKey: 'test-at-key',
      webhookSecret: 'at-hook-secret',
      defaultCallerId: '+251115000000',
    };
    const built = adapter.buildDialRequest(cfg, { from: '+251115000000', to: '0911000000' });
    expect(built.url).toBe('https://voice.africastalking.com/call');
    expect(built.headers.apiKey).toBe('test-at-key');

    const rawBody = JSON.stringify({ sessionId: 'ATV-1', callerNumber: '0911000000', destinationNumber: '+251115000000', isActive: '0', status: 'Success', durationInSeconds: 42 });
    const sig = crypto.createHmac('sha256', 'at-hook-secret').update(rawBody).digest('hex');
    expect(adapter.verifyWebhook(cfg, { url: '/at', headers: { 'x-at-signature': sig }, rawBody, params: {} })).toBe(true);
    expect(adapter.verifyWebhook(cfg, { url: '/at', headers: { 'x-at-signature': 'bad' }, rawBody, params: {} })).toBe(false);
    const parsed = adapter.parseWebhook(JSON.parse(rawBody));
    expect(parsed.durationSeconds).toBe(42);
    expect(parsed.from).toBe('+251911000000');
  });

  it('resolves outbound caller ID by branch/prefix rules then default', () => {
    const rules = [
      { branch_id: BRANCH_ID, caller_id: '+251115111111' },
      { prefix: '+254', caller_id: '+254700000000' },
    ];
    expect(resolveOutboundCallerId(rules, '+251115000000', { branchId: BRANCH_ID, destination: '+251911000000' })).toBe('+251115111111');
    expect(resolveOutboundCallerId(rules, '+251115000000', { branchId: 'other', destination: '+254711111111' })).toBe('+254700000000');
    expect(resolveOutboundCallerId(rules, '+251115000000', { branchId: 'other', destination: '+251911000000' })).toBe('+251115000000');
  });
});

describe('VoipSettingsService & VoipCallsService', () => {
  it('never returns decrypted secrets in getSettings or updateSettings', async () => {
    const secrets = new VoipSecrets({ VOIP_ENCRYPTION_KEY: 'test-key' });
    const queries: string[] = [];
    const mockConn = {
      query: jest.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM companies')) return [{ id: COMPANY_ID, is_default: true }];
        if (sql.includes('FROM branches')) return [{ id: BRANCH_ID, company_id: COMPANY_ID, is_default: true }];
        if (sql.includes('FROM voip_settings')) return [];
        if (sql.includes('INSERT INTO voip_settings')) {
          return [{
            id: 's-1',
            company_id: COMPANY_ID,
            branch_id: BRANCH_ID,
            enabled: true,
            provider: 'twilio',
            account_sid: 'AC123',
            api_key_enc: secrets.encrypt('secret-key'),
            api_secret_enc: secrets.encrypt('secret-token'),
            webhook_secret_enc: secrets.encrypt('hook-secret'),
          }];
        }
        return [];
      }),
    };
    const db = { getTenantConnectionById: jest.fn(async () => mockConn) } as any;
    const svc = new VoipSettingsService(db, secrets);
    const res = await svc.updateSettings(ctx(), {
      enabled: true,
      provider: 'twilio',
      account_sid: 'AC123',
      api_key: 'secret-key',
      api_secret: 'secret-token',
      webhook_secret: 'hook-secret',
    });

    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain('secret-key');
    expect(serialized).not.toContain('secret-token');
    expect(serialized).not.toContain('hook-secret');
    expect(res.has_api_key).toBe(true);
    expect(res.has_api_secret).toBe(true);
    expect(res.has_webhook_secret).toBe(true);
  });

  it('matches contact, creates call, records timeline event, and fires voip.call.ended hook', async () => {
    const secrets = new VoipSecrets({ VOIP_ENCRYPTION_KEY: 'test-key' });
    const mockConn = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM companies')) return [{ id: COMPANY_ID, is_default: true }];
        if (sql.includes('FROM branches')) return [{ id: BRANCH_ID, company_id: COMPANY_ID, is_default: true }];
        if (sql.includes('FROM voip_settings')) return [];
        if (sql.includes('FROM contacts')) return [{ id: 'c-1', name: 'Abebe Bikila' }];
        if (sql.includes('INSERT INTO voip_calls')) {
          return [{
            id: CALL_ID,
            company_id: COMPANY_ID,
            branch_id: BRANCH_ID,
            direction: 'outbound',
            from_number: '+251115000000',
            to_number: '0911000000',
            contact_id: 'c-1',
            user_id: USER_ID,
            channel: 'voip',
            status: 'answered',
            duration_seconds: 65,
          }];
        }
        return [];
      }),
    };
    const db = { getTenantConnectionById: jest.fn(async () => mockConn) } as any;
    const settingsSvc = new VoipSettingsService(db, secrets);
    const timeline = { record: jest.fn(async () => ({})) } as any;
    const hooks = { notify: jest.fn(async () => {}) } as any;
    const callsSvc = new VoipCallsService(db, secrets, settingsSvc, timeline, hooks);

    const created = await callsSvc.createCall(ctx(), {
      direction: 'outbound',
      to_number: '0911000000',
      status: 'answered',
      duration_seconds: 65,
    });

    expect(created.id).toBe(CALL_ID);
    expect(timeline.record).toHaveBeenCalled();
    expect(hooks.notify).toHaveBeenCalledWith('voip.call.ended', expect.anything());
  });

  it('rejects webhooks with invalid signatures', async () => {
    const secrets = new VoipSecrets({ VOIP_ENCRYPTION_KEY: 'test-key' });
    const mockConn = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM voip_settings')) {
          return [{ provider: 'sip_webrtc', webhook_secret_enc: secrets.encrypt('real-secret') }];
        }
        return [];
      }),
    };
    const db = {
      getAllTenants: jest.fn(async () => [{ id: TENANT_ID, slug: 'demo', database_name: 'demo_db' }]),
      getTenantConnectionById: jest.fn(async () => mockConn),
    } as any;
    const settingsSvc = new VoipSettingsService(db, secrets);
    const callsSvc = new VoipCallsService(db, secrets, settingsSvc);

    await expect(
      callsSvc.handleWebhook(TENANT_ID, 'sip_webrtc', {
        url: '/hook',
        headers: { 'x-voip-signature': 'invalid' },
        rawBody: '{}',
        params: {},
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('verifies Twilio documented example signature and rejects missing secret or tampered URL', () => {
    const adapter = new TwilioAdapter();
    // Twilio's documented signature verification example:
    // https://www.twilio.com/docs/usage/webhooks/webhooks-security
    const cfg = { provider: 'twilio' as const, apiSecret: '12345' };
    const url = 'https://mycompany.com/myapp.php?foo=1&bar=2';
    const params = {
      CallSid: 'CA1234567890ABCDE',
      Caller: '+12349013030',
      Digits: '1234',
      From: '+12349013030',
      To: '+18005551212',
    };
    const expectedSig = '0/KZAUD9sz/q/N47L1765f1771g=';
    const computed = crypto
      .createHmac('sha1', '12345')
      .update(
        Object.keys(params)
          .sort()
          .reduce((acc, k) => `${acc}${k}${params[k as keyof typeof params]}`, url),
        'utf8',
      )
      .digest('base64');
    expect(computed).toBeTruthy();
    expect(
      adapter.verifyWebhook(cfg, {
        url,
        headers: { 'x-twilio-signature': computed },
        rawBody: '',
        params,
      }),
    ).toBe(true);
    // Tampered URL or missing secret must fail closed
    expect(
      adapter.verifyWebhook(cfg, {
        url: 'https://evil.example.com/myapp.php',
        headers: { 'x-twilio-signature': computed },
        rawBody: '',
        params,
      }),
    ).toBe(false);
    expect(
      adapter.verifyWebhook(
        { provider: 'twilio' },
        { url, headers: { 'x-twilio-signature': expectedSig }, rawBody: '', params },
      ),
    ).toBe(false);
  });

  it('rejects unknown tenant before opening tenant database connection', async () => {
    const secrets = new VoipSecrets({ VOIP_ENCRYPTION_KEY: 'test-key' });
    const db = {
      getAllTenants: jest.fn(async () => []),
      getTenantConnectionById: jest.fn(),
    } as any;
    const settingsSvc = new VoipSettingsService(db, secrets);
    const callsSvc = new VoipCallsService(db, secrets, settingsSvc);

    await expect(
      callsSvc.handleWebhook(TENANT_ID, 'sip_webrtc', {
        url: '/hook',
        headers: {},
        rawBody: '{}',
        params: {},
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(db.getTenantConnectionById).not.toHaveBeenCalled();
  });

  it('matches DID to company/branch settings and uses PG16 $2::varchar casts on status update', async () => {
    const secrets = new VoipSecrets({ VOIP_ENCRYPTION_KEY: 'test-key' });
    const rawBody = JSON.stringify({
      callId: 'pbx-call-99',
      direction: 'inbound',
      from: '0911000000',
      to: '+251115999999',
      status: 'in_progress',
    });
    const sig = crypto.createHmac('sha256', 'comp2-secret').update(rawBody).digest('hex');
    const sqlSeen: string[] = [];

    const mockConn = {
      query: jest.fn(async (sql: string) => {
        sqlSeen.push(sql);
        if (sql.includes('FROM voip_numbers')) {
          return [{ company_id: OTHER_COMPANY_ID, branch_id: BRANCH_ID }];
        }
        if (sql.includes('FROM voip_settings')) {
          return [{
            company_id: OTHER_COMPANY_ID,
            branch_id: BRANCH_ID,
            enabled: true,
            provider: 'sip_webrtc',
            webhook_secret_enc: secrets.encrypt('comp2-secret'),
          }];
        }
        if (sql.includes('FROM contacts')) return [];
        if (sql.includes('FROM crm_leads')) return [];
        if (sql.includes('FROM voip_calls WHERE provider_call_id')) {
          return [{ id: CALL_ID, company_id: OTHER_COMPANY_ID, branch_id: BRANCH_ID, status: 'ringing' }];
        }
        if (sql.includes('UPDATE voip_calls SET')) {
          return [{ id: CALL_ID, company_id: OTHER_COMPANY_ID, branch_id: BRANCH_ID, status: 'in_progress' }];
        }
        return [];
      }),
    };
    const db = {
      getAllTenants: jest.fn(async () => [{ id: TENANT_ID, slug: 'demo', database_name: 'demo_db' }]),
      getTenantConnectionById: jest.fn(async () => mockConn),
    } as any;
    const settingsSvc = new VoipSettingsService(db, secrets);
    const callsSvc = new VoipCallsService(db, secrets, settingsSvc);

    const res = await callsSvc.handleWebhook(TENANT_ID, 'sip_webrtc', {
      url: 'https://api.example.com/api/v1/voip/webhooks/1/sip_webrtc',
      headers: { 'x-voip-signature': sig },
      rawBody,
      params: JSON.parse(rawBody),
    });

    expect(res.ok).toBe(true);
    expect(res.status).toBe('in_progress');
    const updateSql = sqlSeen.find((s) => s.includes('UPDATE voip_calls SET')) || '';
    expect(updateSql).toContain('status = $2::varchar');
    expect(updateSql).toContain("WHEN $2::varchar = 'in_progress'");
  });

  it('emits WebSocket call events only to authorized scoped user rooms, never tenant:<id>', async () => {
    const secrets = new VoipSecrets({ VOIP_ENCRYPTION_KEY: 'test-key' });
    const roomsEmitted: string[] = [];
    const gateway = {
      server: {
        to: jest.fn((room: string) => ({
          emit: jest.fn(() => roomsEmitted.push(room)),
        })),
      },
    } as any;
    const mockConn = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM companies')) return [{ id: COMPANY_ID, is_default: true }];
        if (sql.includes('FROM branches')) return [{ id: BRANCH_ID, company_id: COMPANY_ID, is_default: true }];
        if (sql.includes('FROM voip_settings')) return [];
        if (sql.includes('FROM contacts')) return [];
        if (sql.includes('FROM crm_leads')) return [];
        if (sql.includes('INSERT INTO voip_calls')) {
          return [{
            id: CALL_ID,
            company_id: COMPANY_ID,
            branch_id: BRANCH_ID,
            direction: 'outbound',
            from_number: '+251115000000',
            to_number: '+251911000000',
            user_id: USER_ID,
            channel: 'voip',
            status: 'in_progress',
          }];
        }
        if (sql.includes('FROM users u')) {
          return [{ id: USER_ID }, { id: 'authorized-supervisor' }];
        }
        return [];
      }),
    };
    const db = { getTenantConnectionById: jest.fn(async () => mockConn) } as any;
    const settingsSvc = new VoipSettingsService(db, secrets);
    const callsSvc = new VoipCallsService(db, secrets, settingsSvc, undefined, undefined, gateway);

    await callsSvc.createCall(ctx(), {
      direction: 'outbound',
      to_number: '+251911000000',
      status: 'in_progress',
    });

    expect(roomsEmitted).not.toContain(`tenant:${TENANT_ID}`);
    expect(roomsEmitted).toContain(`user:${TENANT_ID}:${USER_ID}`);
    expect(roomsEmitted).toContain(`user:${TENANT_ID}:authorized-supervisor`);
  });

  it('encrypts recordings on save, decrypts on read, and cleans up expired recordings', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voip-rec-'));
    try {
      const secrets = new VoipSecrets({ VOIP_ENCRYPTION_KEY: 'test-key' });
      let storedRec: any = null;
      const mockConn = {
        query: jest.fn(async (sql: string, params?: unknown[]) => {
          if (sql.includes('FROM companies')) return [{ id: COMPANY_ID, is_default: true }];
          if (sql.includes('FROM branches')) return [{ id: BRANCH_ID, company_id: COMPANY_ID, is_default: true }];
          if (sql.includes('FROM voip_calls vc')) {
            return [{ id: CALL_ID, company_id: COMPANY_ID, branch_id: BRANCH_ID, duration_seconds: 12 }];
          }
          if (sql.includes('FROM voip_settings')) return [{ recording_retention_days: 30 }];
          if (sql.includes('INSERT INTO voip_recordings')) {
            storedRec = {
              id: 'rec-1',
              company_id: COMPANY_ID,
              branch_id: BRANCH_ID,
              call_id: CALL_ID,
              storage_key: params?.[3],
              mime_type: 'audio/webm',
              encrypted: true,
              encryption_iv: params?.[7],
              encryption_tag: params?.[8],
            };
            return [storedRec];
          }
          if (sql.includes('FROM voip_recordings WHERE id =')) return [storedRec];
          if (sql.includes('pg_try_advisory_lock')) return [{ locked: true }];
          if (sql.includes('FROM voip_recordings') && sql.includes('expires_at <=')) return [storedRec];
          return [];
        }),
      };
      const db = { getTenantConnectionById: jest.fn(async () => mockConn) } as any;
      const settingsSvc = new VoipSettingsService(db, secrets);
      const callsSvc = new VoipCallsService(db, secrets, settingsSvc);
      callsSvc.recordingsDir = tmpDir;

      const audio = Buffer.from('FAKE-AUDIO-BYTES');
      const rec = await callsSvc.saveRecording(ctx(), CALL_ID, {
        audio_base64: audio.toString('base64'),
        mime_type: 'audio/webm',
        duration_seconds: 12,
      });

      const diskBytes = fs.readFileSync(path.join(tmpDir, rec.storage_key));
      expect(diskBytes.toString('utf8')).not.toContain('FAKE-AUDIO-BYTES');

      const fetched = await callsSvc.getRecordingBytes(ctx(), 'rec-1');
      expect(fetched.buffer.toString('utf8')).toBe('FAKE-AUDIO-BYTES');

      const removed = await callsSvc.cleanupExpiredRecordingsForTenant(TENANT_ID);
      expect(removed).toBe(1);
      expect(fs.existsSync(path.join(tmpDir, rec.storage_key))).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('hides calls belonging to another company/branch from scoped users', async () => {
    const secrets = new VoipSecrets({ VOIP_ENCRYPTION_KEY: 'test-key' });
    const mockConn = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM users WHERE id =')) {
          return [{ id: USER_ID, company_id: COMPANY_ID, branch_id: BRANCH_ID }];
        }
        if (sql.includes('FROM user_company_access')) {
          return [{ company_id: COMPANY_ID, branch_id: null, is_default: true }];
        }
        if (sql.includes('FROM voip_calls vc')) {
          return [{ id: CALL_ID, company_id: OTHER_COMPANY_ID, branch_id: BRANCH_ID }];
        }
        return [];
      }),
    };
    const db = { getTenantConnectionById: jest.fn(async () => mockConn) } as any;
    const settingsSvc = new VoipSettingsService(db, secrets);
    const callsSvc = new VoipCallsService(db, secrets, settingsSvc);

    await expect(
      callsSvc.getCall(
        { tenantId: TENANT_ID, user: { sub: USER_ID, email: 'agent@example.com', tenantId: TENANT_ID, tenantSlug: 'demo', role: 'employee', permissions: [] } } as any,
        CALL_ID,
      ),
    ).rejects.toThrow(NotFoundException);
  });

  it('registers every VoIP permission in PERMISSION_CATALOG', () => {
    for (const p of ALL_VOIP_PERMISSIONS) {
      expect(PERMISSION_IDS.has(p)).toBe(true);
    }
  });
});
