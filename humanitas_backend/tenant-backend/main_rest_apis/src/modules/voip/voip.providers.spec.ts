import * as crypto from 'crypto';
import { UnauthorizedException } from '@nestjs/common';
import { getTelephonyAdapter } from './voip.adapters';
import { VoipProvidersService } from './voip.providers.service';
import { VoipCallsService } from './voip.calls.service';

function signHs256Jwt(payload: Record<string, unknown>, secret: string, alg = 'HS256'): string {
  const headerB64 = Buffer.from(JSON.stringify({ alg, typ: 'JWT' }), 'utf8').toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`${headerB64}.${payloadB64}`).digest('base64url');
  return `${headerB64}.${payloadB64}.${sig}`;
}

describe('VoipProvidersService & Real Telnyx/Vonage Webhook Signatures', () => {
  const tenantId = '11111111-1111-1111-1111-111111111111';
  const ctx = {
    tenantId,
    user: { sub: '22222222-2222-2222-2222-222222222222', role: 'admin', permissions: ['view_calls', 'create_calls', 'view_all_companies', 'view_all_branches'] },
    companyHeader: undefined,
    branchHeader: undefined,
  } as any;

  it('verifies Telnyx Ed25519 signature over timestamp|payload and rejects stale (>5m) or bad signatures', () => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const spkiDer = publicKey.export({ format: 'der', type: 'spki' }) as Buffer;
    // Raw 32-byte Ed25519 key (last 32 bytes of SPKI DER) as Telnyx Mission Control provides
    const rawBase64Pub = spkiDer.subarray(spkiDer.length - 32).toString('base64');
    const pemPub = publicKey.export({ format: 'pem', type: 'spki' }).toString();

    const telnyx = getTelephonyAdapter('telnyx');
    const body = JSON.stringify({
      data: {
        event_type: 'call.answered',
        payload: { call_control_id: 'tx-1', direction: 'inbound', from: '0911000000', to: '+251115000000' },
      },
    });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto.sign(null, Buffer.from(`${ts}|${body}`, 'utf8'), privateKey).toString('base64');

    // Valid with raw base64 public key
    expect(
      telnyx.verifyWebhook(
        { provider: 'telnyx', telnyxPublicKey: rawBase64Pub },
        {
          url: 'https://api.example.com',
          headers: { 'telnyx-signature-ed25519': sig, 'telnyx-timestamp': ts },
          rawBody: body,
          params: {},
        },
      ),
    ).toBe(true);

    // Valid with PEM public key
    expect(
      telnyx.verifyWebhook(
        { provider: 'telnyx', telnyxPublicKey: pemPub },
        {
          url: 'https://api.example.com',
          headers: { 'telnyx-signature-ed25519': sig, 'telnyx-timestamp': ts },
          rawBody: body,
          params: {},
        },
      ),
    ).toBe(true);

    // Stale timestamp (> 5 minutes old) refused
    const oldTs = String(Math.floor(Date.now() / 1000) - 301);
    const oldSig = crypto.sign(null, Buffer.from(`${oldTs}|${body}`, 'utf8'), privateKey).toString('base64');
    expect(
      telnyx.verifyWebhook(
        { provider: 'telnyx', telnyxPublicKey: rawBase64Pub },
        {
          url: 'https://api.example.com',
          headers: { 'telnyx-signature-ed25519': oldSig, 'telnyx-timestamp': oldTs },
          rawBody: body,
          params: {},
        },
      ),
    ).toBe(false);

    // Tampered payload refused
    expect(
      telnyx.verifyWebhook(
        { provider: 'telnyx', telnyxPublicKey: rawBase64Pub },
        {
          url: 'https://api.example.com',
          headers: { 'telnyx-signature-ed25519': sig, 'telnyx-timestamp': ts },
          rawBody: body + ' ',
          params: {},
        },
      ),
    ).toBe(false);

    // Unsigned refused
    expect(
      telnyx.verifyWebhook(
        { provider: 'telnyx', telnyxPublicKey: rawBase64Pub },
        { url: 'https://api.example.com', headers: {}, rawBody: body, params: {} },
      ),
    ).toBe(false);
    expect(telnyx.parseWebhook(JSON.parse(body)).providerCallId).toBe('tx-1');
  });

  it('verifies Vonage HS256 JWT + payload_hash and rejects bad signatures or mismatched hashes', () => {
    const secret = crypto.randomBytes(32).toString('hex');
    const vonage = getTelephonyAdapter('vonage');
    const body = JSON.stringify({
      uuid: 'vg-1',
      direction: 'outbound',
      from: '+251115000000',
      to: '0911000000',
      status: 'completed',
    });
    const payloadHash = crypto.createHash('sha256').update(body, 'utf8').digest('hex');
    const jwt = signHs256Jwt(
      { iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 120, payload_hash: payloadHash },
      secret,
    );

    expect(
      vonage.verifyWebhook(
        { provider: 'vonage', webhookSecret: secret },
        {
          url: 'https://api.example.com',
          headers: { authorization: `Bearer ${jwt}` },
          rawBody: body,
          params: {},
        },
      ),
    ).toBe(true);

    // Wrong payload_hash refused
    const badHashJwt = signHs256Jwt(
      { iat: Math.floor(Date.now() / 1000), payload_hash: '0'.repeat(64) },
      secret,
    );
    expect(
      vonage.verifyWebhook(
        { provider: 'vonage', webhookSecret: secret },
        {
          url: 'https://api.example.com',
          headers: { authorization: `Bearer ${badHashJwt}` },
          rawBody: body,
          params: {},
        },
      ),
    ).toBe(false);

    // Wrong signing secret refused
    const wrongSecretJwt = signHs256Jwt({ payload_hash: payloadHash }, 'wrong-secret');
    expect(
      vonage.verifyWebhook(
        { provider: 'vonage', webhookSecret: secret },
        {
          url: 'https://api.example.com',
          headers: { authorization: `Bearer ${wrongSecretJwt}` },
          rawBody: body,
          params: {},
        },
      ),
    ).toBe(false);

    // Missing Authorization header refused
    expect(
      vonage.verifyWebhook(
        { provider: 'vonage', webhookSecret: secret },
        { url: 'https://api.example.com', headers: {}, rawBody: body, params: {} },
      ),
    ).toBe(false);

    expect(vonage.parseWebhook(JSON.parse(body)).status).toBe('answered');
  });

  it('handleWebhook returns 401 and logs warning for unsigned or badly signed Telnyx/Vonage requests', async () => {
    const query = jest.fn(async () => []);
    const settingsService = {
      getRawSettingsForCompany: async () => ({ enabled: true, provider: 'telnyx', telnyx_public_key: 'invalid' }),
      toProviderConfig: () => ({ provider: 'telnyx', telnyxPublicKey: 'invalid' }),
    };
    const callsSvc = new VoipCallsService(
      { getAllTenants: async () => [{ id: tenantId }], getTenantConnectionById: async () => ({ query }) } as any,
      {} as any,
      settingsService as any,
    );
    const warnSpy = jest.spyOn((callsSvc as any).logger, 'warn').mockImplementation(() => {});

    await expect(
      callsSvc.handleWebhook(tenantId, 'telnyx', {
        url: '/api/v1/voip/webhooks/test/telnyx',
        headers: {},
        rawBody: '{}',
        params: {},
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('invalid or missing signature'));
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

    svc.fetcher = jest.fn(async () => ({ ok: false, status: 503 }) as any);
    const res = await svc.dialWithFailover(ctx, { from: '101', to: '+251911000000' });
    expect(res.provider).toBe('sip_webrtc');
    expect(res.cost_per_minute).toBe(0.02);
  });
});
