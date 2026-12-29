import * as crypto from 'crypto';
import { getTelephonyAdapter } from './voip.adapters';
import { VoipProvidersService } from './voip.providers.service';

describe('VoipProvidersService & Telnyx/Vonage/Ethio/Safaricom/LCR (Stage 3)', () => {
  const tenantId = '11111111-1111-1111-1111-111111111111';
  const ctx = {
    tenantId,
    user: { sub: '22222222-2222-2222-2222-222222222222', role: 'admin', permissions: ['view_calls', 'create_calls', 'view_all_companies', 'view_all_branches'] },
    companyHeader: undefined,
    branchHeader: undefined,
  } as any;

  it('verifies and parses Telnyx and Vonage webhooks', () => {
    const secret = 'test-secret-123';
    const telnyx = getTelephonyAdapter('telnyx');
    const body = JSON.stringify({
      data: {
        event_type: 'call.answered',
        payload: { call_control_id: 'tx-1', direction: 'inbound', from: '0911000000', to: '+251115000000' },
      },
    });
    const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');
    expect(telnyx.verifyWebhook({ provider: 'telnyx', webhookSecret: secret }, {
      url: 'https://api.example.com',
      headers: { 'x-telnyx-signature-256': sig },
      rawBody: body,
      params: {},
    })).toBe(true);
    expect(telnyx.parseWebhook(JSON.parse(body)).providerCallId).toBe('tx-1');

    const vonage = getTelephonyAdapter('vonage');
    const vBody = JSON.stringify({ uuid: 'vg-1', direction: 'outbound', from: '+251115000000', to: '0911000000', status: 'completed' });
    const vSig = crypto.createHmac('sha256', secret).update(vBody).digest('hex');
    expect(vonage.verifyWebhook({ provider: 'vonage', webhookSecret: secret }, {
      url: 'https://api.example.com',
      headers: { 'x-vonage-signature': vSig },
      rawBody: vBody,
      params: {},
    })).toBe(true);
    expect(vonage.parseWebhook(JSON.parse(vBody)).status).toBe('answered');
  });

  it('validates Ethio Telecom, Safaricom SIP, and PBX connector profiles', async () => {
    for (const p of ['ethio_telecom_sip', 'safaricom_sip', 'pbx_connector'] as const) {
      const adapter = getTelephonyAdapter(p);
      expect((await adapter.testConnection({ provider: p }, fetch)).ok).toBe(false);
      expect((await adapter.testConnection({ provider: p, sipDomain: 'sip.example.et' }, fetch)).ok).toBe(true);
    }
  });

  it('selects lowest-cost LCR route and fails over when primary provider throws', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM voip_lcr_routes')) {
        return [
          { destination_prefix: '+251', primary_provider: 'telnyx', failover_providers: ['sip_webrtc'], cost_per_minute: '0.02' },
        ];
      }
      return [];
    });
    const svc = new VoipProvidersService(
      { getTenantConnectionById: async () => ({ query }) } as any,
      {
        getRawSettingsForCompany: async () => ({ provider: 'sip_webrtc', sip_domain: 'sip.example.et' }),
        toProviderConfig: () => ({ provider: 'sip_webrtc', sipDomain: 'sip.example.et', apiKey: 'test-key' }),
      } as any,
    );

    // Primary Telnyx fails (503), fails over to sip_webrtc
    svc.fetcher = jest.fn(async () => ({ ok: false, status: 503 }) as any);
    const res = await svc.dialWithFailover(ctx, { from: '101', to: '+251911000000' });
    expect(res.provider).toBe('sip_webrtc');
    expect(res.cost_per_minute).toBe(0.02);
  });

  it('sends SMS via SmsService and records onto ActivityTimeline', async () => {
    const send = jest.fn(async () => ({ id: 'sms-1', status: 'sent' }));
    const record = jest.fn(async () => {});
    const svc = new VoipProvidersService(
      { getTenantConnectionById: async () => ({ query: jest.fn(async () => []) }) } as any,
      {} as any,
      { send } as any,
      { record } as any,
    );
    const out = await svc.sendMessage(ctx, {
      channel: 'sms',
      to_number: '0911000000',
      message: 'Your order is ready',
      contact_id: '33333333-3333-3333-3333-333333333333',
    });
    expect(out.to).toBe('+251911000000');
    expect(send).toHaveBeenCalled();
    expect(record).toHaveBeenCalled();
  });
});
