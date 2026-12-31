import * as crypto from 'crypto';
import { normalizePhoneNumber } from './voip.phone';

export const VOIP_PROVIDERS = [
  'sip_webrtc',
  'twilio',
  'africas_talking',
  'telnyx',
  'vonage',
  'gsm_gateway',
  'ethio_telecom_sip',
  'safaricom_sip',
  'pbx_connector',
] as const;
export type VoipProvider = (typeof VOIP_PROVIDERS)[number];

export interface VoipProviderConfig {
  provider: VoipProvider;
  wssUrl?: string | null;
  sipDomain?: string | null;
  outboundProxy?: string | null;
  accountSid?: string | null;
  apiKey?: string | null;
  apiSecret?: string | null;
  webhookSecret?: string | null;
  telnyxPublicKey?: string | null;
  defaultCallerId?: string | null;
}

export interface DialRequest {
  from: string;
  to: string;
  callerId?: string;
  callbackUrl?: string;
  record?: boolean;
  metadata?: Record<string, unknown>;
}

export interface DialResult {
  provider: VoipProvider;
  providerCallId: string;
  status: string;
  requestPayload?: Record<string, unknown>;
}

export interface WebhookVerifyInput {
  url: string;
  headers: Record<string, string | string[] | undefined>;
  rawBody: string;
  params: Record<string, unknown>;
}

export interface NormalizedCallEvent {
  provider: VoipProvider;
  providerCallId: string;
  direction: 'inbound' | 'outbound';
  from: string;
  to: string;
  status: 'ringing' | 'in_progress' | 'answered' | 'missed' | 'abandoned' | 'voicemail' | 'failed';
  durationSeconds?: number;
  recordingUrl?: string | null;
  raw: Record<string, unknown>;
}

export type FetchLike = typeof fetch;

export interface TelephonyAdapter {
  readonly provider: VoipProvider;
  buildDialRequest(
    config: VoipProviderConfig,
    req: DialRequest,
  ): { url: string; method: string; headers: Record<string, string>; body: string };
  dial(config: VoipProviderConfig, req: DialRequest, fetcher: FetchLike): Promise<DialResult>;
  hangup(config: VoipProviderConfig, providerCallId: string, fetcher: FetchLike): Promise<void>;
  transfer(
    config: VoipProviderConfig,
    providerCallId: string,
    target: string,
    mode: 'blind' | 'attended',
    fetcher: FetchLike,
  ): Promise<void>;
  hold(config: VoipProviderConfig, providerCallId: string, onHold: boolean, fetcher: FetchLike): Promise<void>;
  dtmf(config: VoipProviderConfig, providerCallId: string, digits: string, fetcher: FetchLike): Promise<void>;
  record(
    config: VoipProviderConfig,
    providerCallId: string,
    action: 'start' | 'stop' | 'pause' | 'resume',
    fetcher: FetchLike,
  ): Promise<void>;
  verifyWebhook(config: VoipProviderConfig, input: WebhookVerifyInput): boolean;
  parseWebhook(payload: Record<string, unknown>): NormalizedCallEvent;
  testConnection(config: VoipProviderConfig, fetcher: FetchLike): Promise<{ ok: boolean; detail: string }>;
}

function headerValue(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? v[0] : v;
    }
  }
  return undefined;
}

function timingSafeHexEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function mapCallStatus(raw: string | undefined): NormalizedCallEvent['status'] {
  const s = (raw ?? '').toLowerCase().trim();
  if (s === 'ringing' || s === 'queued' || s === 'initiated') return 'ringing';
  if (s === 'in-progress' || s === 'in_progress' || s === 'answered') return 'in_progress';
  if (s === 'completed' || s === 'success') return 'answered';
  if (s === 'no-answer' || s === 'no_answer' || s === 'missed' || s === 'busy') return 'missed';
  if (s === 'canceled' || s === 'cancelled' || s === 'abandoned') return 'abandoned';
  if (s === 'voicemail') return 'voicemail';
  return 'failed';
}

// ── 1. Generic SIP over WebRTC (Asterisk / FreePBX / 3CX / Yeastar / Ethio Telecom) ──

export class SipWebRtcAdapter implements TelephonyAdapter {
  readonly provider: VoipProvider = 'sip_webrtc';

  buildDialRequest(config: VoipProviderConfig, req: DialRequest) {
    const base = (config.outboundProxy || config.wssUrl || '').replace(/^wss?:\/\//i, 'https://').replace(/\/+$/, '');
    return {
      url: `${base}/calls`,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        from: req.from,
        to: normalizePhoneNumber(req.to) || req.to,
        callerId: req.callerId || config.defaultCallerId || req.from,
        record: Boolean(req.record),
        callbackUrl: req.callbackUrl,
      }),
    };
  }

  async dial(_config: VoipProviderConfig, req: DialRequest): Promise<DialResult> {
    // WebRTC softphone initiates SIP INVITE directly from the browser/app;
    // server records the session descriptor cleanly.
    return {
      provider: this.provider,
      providerCallId: `sip-${crypto.randomUUID()}`,
      status: 'ringing',
      requestPayload: {
        from: req.from,
        to: normalizePhoneNumber(req.to) || req.to,
        callerId: req.callerId || _config.defaultCallerId || req.from,
      },
    };
  }

  async hangup(): Promise<void> {}
  async transfer(): Promise<void> {}
  async hold(): Promise<void> {}
  async dtmf(): Promise<void> {}
  async record(): Promise<void> {}

  verifyWebhook(config: VoipProviderConfig, input: WebhookVerifyInput): boolean {
    if (!config.webhookSecret) return false;
    const sig = headerValue(input.headers, 'x-voip-signature');
    if (!sig) return false;
    const expected = crypto
      .createHmac('sha256', config.webhookSecret)
      .update(input.rawBody)
      .digest('hex');
    return timingSafeHexEquals(sig.replace(/^sha256=/i, ''), expected);
  }

  parseWebhook(payload: Record<string, unknown>): NormalizedCallEvent {
    const dir = String(payload.direction || 'inbound').toLowerCase() === 'outbound' ? 'outbound' : 'inbound';
    return {
      provider: this.provider,
      providerCallId: String(payload.callId || payload.call_id || ''),
      direction: dir,
      from: normalizePhoneNumber(String(payload.from || '')) || String(payload.from || ''),
      to: normalizePhoneNumber(String(payload.to || '')) || String(payload.to || ''),
      status: mapCallStatus(String(payload.status || 'ringing')),
      durationSeconds: payload.durationSeconds != null ? Number(payload.durationSeconds) : undefined,
      recordingUrl: payload.recordingUrl ? String(payload.recordingUrl) : null,
      raw: payload,
    };
  }

  async testConnection(config: VoipProviderConfig): Promise<{ ok: boolean; detail: string }> {
    if (!config.wssUrl || !/^wss?:\/\//i.test(config.wssUrl)) {
      return { ok: false, detail: 'SIP WebSocket URL (wss://...) is required' };
    }
    if (!config.sipDomain) {
      return { ok: false, detail: 'SIP domain is required' };
    }
    return { ok: true, detail: `SIP WebRTC configured for ${config.sipDomain}` };
  }
}

// ── 2. Twilio Programmable Voice ──────────────────────────────────────────────

export class TwilioAdapter implements TelephonyAdapter {
  readonly provider = 'twilio' as const;

  buildDialRequest(config: VoipProviderConfig, req: DialRequest) {
    const sid = config.accountSid || '';
    const auth = Buffer.from(`${sid}:${config.apiSecret || ''}`).toString('base64');
    const form = new URLSearchParams({
      To: normalizePhoneNumber(req.to) || req.to,
      From: req.callerId || config.defaultCallerId || req.from,
      Record: req.record ? 'true' : 'false',
    });
    if (req.callbackUrl) form.set('StatusCallback', req.callbackUrl);
    return {
      url: `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`,
      method: 'POST',
      headers: {
        authorization: `Basic ${auth}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    };
  }

  async dial(config: VoipProviderConfig, req: DialRequest, fetcher: FetchLike): Promise<DialResult> {
    const built = this.buildDialRequest(config, req);
    const res = await fetcher(built.url, {
      method: built.method,
      headers: built.headers,
      body: built.body,
    });
    if (!res.ok) {
      throw new Error(`Twilio dial failed (HTTP ${res.status})`);
    }
    const json = (await res.json()) as Record<string, unknown>;
    return {
      provider: this.provider,
      providerCallId: String(json.sid || ''),
      status: mapCallStatus(String(json.status || 'queued')),
    };
  }

  async hangup(config: VoipProviderConfig, providerCallId: string, fetcher: FetchLike): Promise<void> {
    const sid = config.accountSid || '';
    const auth = Buffer.from(`${sid}:${config.apiSecret || ''}`).toString('base64');
    await fetcher(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls/${encodeURIComponent(providerCallId)}.json`,
      {
        method: 'POST',
        headers: {
          authorization: `Basic ${auth}`,
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ Status: 'completed' }).toString(),
      },
    );
  }

  async transfer(): Promise<void> {}
  async hold(): Promise<void> {}
  async dtmf(): Promise<void> {}
  async record(): Promise<void> {}

  verifyWebhook(config: VoipProviderConfig, input: WebhookVerifyInput): boolean {
    const token = config.webhookSecret || config.apiSecret;
    if (!token) return false;
    const sig = headerValue(input.headers, 'x-twilio-signature');
    if (!sig) return false;
    const sortedKeys = Object.keys(input.params).sort();
    const data = sortedKeys.reduce((acc, k) => `${acc}${k}${String(input.params[k] ?? '')}`, input.url);
    const expected = crypto.createHmac('sha1', token).update(data, 'utf8').digest('base64');
    return timingSafeHexEquals(sig, expected);
  }

  parseWebhook(payload: Record<string, unknown>): NormalizedCallEvent {
    const dir = String(payload.Direction || '').toLowerCase().includes('outbound') ? 'outbound' : 'inbound';
    return {
      provider: this.provider,
      providerCallId: String(payload.CallSid || ''),
      direction: dir,
      from: normalizePhoneNumber(String(payload.From || '')) || String(payload.From || ''),
      to: normalizePhoneNumber(String(payload.To || '')) || String(payload.To || ''),
      status: mapCallStatus(String(payload.CallStatus || 'ringing')),
      durationSeconds: payload.CallDuration != null ? Number(payload.CallDuration) : undefined,
      recordingUrl: payload.RecordingUrl ? String(payload.RecordingUrl) : null,
      raw: payload,
    };
  }

  async testConnection(config: VoipProviderConfig, fetcher: FetchLike): Promise<{ ok: boolean; detail: string }> {
    if (!config.accountSid || !config.apiSecret) {
      return { ok: false, detail: 'Twilio Account SID and Auth Token are required' };
    }
    const auth = Buffer.from(`${config.accountSid}:${config.apiSecret}`).toString('base64');
    const res = await fetcher(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}.json`,
      { headers: { authorization: `Basic ${auth}` } },
    );
    return res.ok
      ? { ok: true, detail: 'Twilio account verified' }
      : { ok: false, detail: `Twilio returned HTTP ${res.status}` };
  }
}

// ── 3. Africa's Talking Voice ──────────────────────────────────────────────────

export class AfricasTalkingAdapter implements TelephonyAdapter {
  readonly provider = 'africas_talking' as const;

  buildDialRequest(config: VoipProviderConfig, req: DialRequest) {
    const form = new URLSearchParams({
      username: config.accountSid || '',
      from: req.callerId || config.defaultCallerId || req.from,
      to: normalizePhoneNumber(req.to) || req.to,
    });
    return {
      url: 'https://voice.africastalking.com/call',
      method: 'POST',
      headers: {
        apiKey: config.apiKey || '',
        accept: 'application/json',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    };
  }

  async dial(config: VoipProviderConfig, req: DialRequest, fetcher: FetchLike): Promise<DialResult> {
    const built = this.buildDialRequest(config, req);
    const res = await fetcher(built.url, {
      method: built.method,
      headers: built.headers,
      body: built.body,
    });
    if (!res.ok) {
      throw new Error(`Africa's Talking dial failed (HTTP ${res.status})`);
    }
    const json = (await res.json()) as { entries?: Array<{ sessionId?: string; status?: string }> };
    const entry = json.entries?.[0];
    return {
      provider: this.provider,
      providerCallId: String(entry?.sessionId || ''),
      status: mapCallStatus(entry?.status || 'queued'),
    };
  }

  async hangup(): Promise<void> {}
  async transfer(): Promise<void> {}
  async hold(): Promise<void> {}
  async dtmf(): Promise<void> {}
  async record(): Promise<void> {}

  verifyWebhook(config: VoipProviderConfig, input: WebhookVerifyInput): boolean {
    const secret = config.webhookSecret || config.apiKey;
    if (!secret) return false;
    const sig = headerValue(input.headers, 'x-at-signature') || headerValue(input.headers, 'x-voip-signature');
    if (!sig) return false;
    const expected = crypto.createHmac('sha256', secret).update(input.rawBody).digest('hex');
    return timingSafeHexEquals(sig.replace(/^sha256=/i, ''), expected);
  }

  parseWebhook(payload: Record<string, unknown>): NormalizedCallEvent {
    const dir = String(payload.direction || '').toLowerCase() === 'outbound' ? 'outbound' : 'inbound';
    return {
      provider: this.provider,
      providerCallId: String(payload.sessionId || ''),
      direction: dir,
      from: normalizePhoneNumber(String(payload.callerNumber || '')) || String(payload.callerNumber || ''),
      to: normalizePhoneNumber(String(payload.destinationNumber || '')) || String(payload.destinationNumber || ''),
      status: mapCallStatus(payload.isActive === '1' || payload.isActive === true ? 'in_progress' : String(payload.status || 'completed')),
      durationSeconds: payload.durationInSeconds != null ? Number(payload.durationInSeconds) : undefined,
      recordingUrl: payload.recordingUrl ? String(payload.recordingUrl) : null,
      raw: payload,
    };
  }

  async testConnection(config: VoipProviderConfig): Promise<{ ok: boolean; detail: string }> {
    if (!config.accountSid || !config.apiKey) {
      return { ok: false, detail: 'Africa\'s Talking username and API key are required' };
    }
    return { ok: true, detail: `Africa's Talking configured for ${config.accountSid}` };
  }
}

// ── 4. GSM / 4G VoIP Gateway (Yeastar TG, GoIP, Dinstar holding Ethio Telecom / Safaricom SIMs)

export class GsmGatewayAdapter extends SipWebRtcAdapter {
  readonly provider = 'gsm_gateway' as const;

  static readonly SETUP_STEPS = [
    'Insert active Ethio Telecom or Safaricom SIM cards into Yeastar TG / GoIP / Dinstar GSM gateway.',
    'Configure a SIP trunk on the gateway pointing to your Humanitas WSS/SIP domain and enter the gateway IP/outbound proxy below.',
    'Set webhook callback URL to /api/v1/voip/webhooks/<tenantId>/gsm_gateway with x-voip-signature HMAC secret.',
    'Assign SIM port DIDs in Company Numbers (DIDs) to route inbound mobile calls to queues or IVR.',
  ];

  override buildDialRequest(config: VoipProviderConfig, req: DialRequest) {
    const base = (config.outboundProxy || config.wssUrl || '').replace(/^wss?:\/\//i, 'https://').replace(/\/+$/, '');
    return {
      url: `${base}/api/gsm/dial`,
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify({
        from: req.from,
        to: normalizePhoneNumber(req.to) || req.to,
        callerId: req.callerId || config.defaultCallerId || req.from,
        simSlot: req.metadata?.sim_slot ?? 'auto',
      }),
    };
  }

  override async testConnection(config: VoipProviderConfig): Promise<{ ok: boolean; detail: string }> {
    if (!config.outboundProxy && !config.wssUrl) {
      return { ok: false, detail: 'GSM gateway host/proxy URL (Yeastar TG / GoIP / Dinstar) is required' };
    }
    return { ok: true, detail: `GSM gateway configured at ${config.outboundProxy || config.wssUrl}` };
  }
}

// ── 5. Telnyx Call Control ───────────────────────────────────────────────────

export class TelnyxAdapter implements TelephonyAdapter {
  readonly provider = 'telnyx' as const;

  buildDialRequest(config: VoipProviderConfig, req: DialRequest) {
    return {
      url: 'https://api.telnyx.com/v2/calls',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey || ''}`,
      },
      body: JSON.stringify({
        connection_id: config.accountSid || '',
        to: normalizePhoneNumber(req.to) || req.to,
        from: req.callerId || config.defaultCallerId || req.from,
        record: req.record ? 'record-from-answer' : undefined,
      }),
    };
  }

  async dial(config: VoipProviderConfig, req: DialRequest, fetcher: FetchLike): Promise<DialResult> {
    const r = this.buildDialRequest(config, req);
    const res = await fetcher(r.url, { method: r.method, headers: r.headers, body: r.body });
    if (!res.ok) throw new Error(`Telnyx dial failed (${res.status})`);
    const json = (await res.json()) as { data?: { call_control_id?: string } };
    return {
      provider: this.provider,
      providerCallId: json.data?.call_control_id || `telnyx-${crypto.randomUUID()}`,
      status: 'ringing',
    };
  }

  async hangup(config: VoipProviderConfig, providerCallId: string, fetcher: FetchLike): Promise<void> {
    await fetcher(`https://api.telnyx.com/v2/calls/${encodeURIComponent(providerCallId)}/actions/hangup`, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.apiKey || ''}`, 'content-type': 'application/json' },
      body: '{}',
    });
  }

  async transfer(config: VoipProviderConfig, providerCallId: string, target: string, _mode: 'blind' | 'attended', fetcher: FetchLike): Promise<void> {
    await fetcher(`https://api.telnyx.com/v2/calls/${encodeURIComponent(providerCallId)}/actions/transfer`, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.apiKey || ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({ to: target }),
    });
  }

  async hold(config: VoipProviderConfig, providerCallId: string, onHold: boolean, fetcher: FetchLike): Promise<void> {
    const action = onHold ? 'hold' : 'unhold';
    await fetcher(`https://api.telnyx.com/v2/calls/${encodeURIComponent(providerCallId)}/actions/${action}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.apiKey || ''}`, 'content-type': 'application/json' },
      body: '{}',
    });
  }

  async dtmf(config: VoipProviderConfig, providerCallId: string, digits: string, fetcher: FetchLike): Promise<void> {
    await fetcher(`https://api.telnyx.com/v2/calls/${encodeURIComponent(providerCallId)}/actions/send_dtmf`, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.apiKey || ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({ digits }),
    });
  }

  async record(config: VoipProviderConfig, providerCallId: string, action: 'start' | 'stop' | 'pause' | 'resume', fetcher: FetchLike): Promise<void> {
    const ep = action === 'start' ? 'record_start' : action === 'stop' ? 'record_stop' : action === 'pause' ? 'record_pause' : 'record_resume';
    await fetcher(`https://api.telnyx.com/v2/calls/${encodeURIComponent(providerCallId)}/actions/${ep}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${config.apiKey || ''}`, 'content-type': 'application/json' },
      body: '{}',
    });
  }

  verifyWebhook(config: VoipProviderConfig, input: WebhookVerifyInput): boolean {
    const rawKey = (config.telnyxPublicKey || '').trim();
    if (!rawKey) return false;
    const sig = headerValue(input.headers, 'telnyx-signature-ed25519');
    const tsRaw = headerValue(input.headers, 'telnyx-timestamp');
    if (!sig || !tsRaw) return false;

    const ts = Number(tsRaw);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > 300) {
      return false;
    }

    try {
      let publicKey: crypto.KeyObject;
      if (rawKey.startsWith('-----BEGIN')) {
        publicKey = crypto.createPublicKey(rawKey);
      } else {
        const keyBytes = Buffer.from(rawKey, 'base64');
        const spkiDer =
          keyBytes.length === 32
            ? Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), keyBytes])
            : keyBytes;
        publicKey = crypto.createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
      }
      const message = Buffer.from(`${tsRaw}|${input.rawBody}`, 'utf8');
      const sigBytes = Buffer.from(sig, 'base64');
      if (sigBytes.length !== 64) return false;
      return crypto.verify(null, message, publicKey, sigBytes);
    } catch {
      return false;
    }
  }

  parseWebhook(payload: Record<string, unknown>): NormalizedCallEvent {
    const data = (payload.data as Record<string, unknown>) || {};
    const p = (data.payload as Record<string, unknown>) || payload;
    const dir = String(p.direction || 'inbound').toLowerCase() === 'outbound' ? 'outbound' : 'inbound';
    return {
      provider: this.provider,
      providerCallId: String(p.call_control_id || p.call_leg_id || ''),
      direction: dir,
      from: normalizePhoneNumber(String(p.from || '')) || String(p.from || ''),
      to: normalizePhoneNumber(String(p.to || '')) || String(p.to || ''),
      status: mapCallStatus(String(data.event_type || p.state || 'ringing').replace('call.', '')),
      durationSeconds: p.duration_secs != null ? Number(p.duration_secs) : undefined,
      recordingUrl: null,
      raw: payload,
    };
  }

  async testConnection(config: VoipProviderConfig): Promise<{ ok: boolean; detail: string }> {
    if (!config.apiKey) return { ok: false, detail: 'Telnyx API v2 key is required' };
    return { ok: true, detail: `Telnyx configured (connection ${config.accountSid || 'default'})` };
  }
}

// ── 6. Vonage Voice API ──────────────────────────────────────────────────────

export class VonageAdapter implements TelephonyAdapter {
  readonly provider = 'vonage' as const;

  buildDialRequest(config: VoipProviderConfig, req: DialRequest) {
    return {
      url: 'https://api.nexmo.com/v1/calls',
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.apiKey || ''}`,
      },
      body: JSON.stringify({
        to: [{ type: 'phone', number: normalizePhoneNumber(req.to) || req.to }],
        from: { type: 'phone', number: req.callerId || config.defaultCallerId || req.from },
        event_url: req.callbackUrl ? [req.callbackUrl] : undefined,
      }),
    };
  }

  async dial(config: VoipProviderConfig, req: DialRequest, fetcher: FetchLike): Promise<DialResult> {
    const r = this.buildDialRequest(config, req);
    const res = await fetcher(r.url, { method: r.method, headers: r.headers, body: r.body });
    if (!res.ok) throw new Error(`Vonage dial failed (${res.status})`);
    const json = (await res.json()) as { uuid?: string; status?: string };
    return {
      provider: this.provider,
      providerCallId: json.uuid || `vonage-${crypto.randomUUID()}`,
      status: json.status || 'ringing',
    };
  }

  async hangup(config: VoipProviderConfig, providerCallId: string, fetcher: FetchLike): Promise<void> {
    await fetcher(`https://api.nexmo.com/v1/calls/${encodeURIComponent(providerCallId)}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${config.apiKey || ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'hangup' }),
    });
  }

  async transfer(config: VoipProviderConfig, providerCallId: string, target: string, _mode: 'blind' | 'attended', fetcher: FetchLike): Promise<void> {
    await fetcher(`https://api.nexmo.com/v1/calls/${encodeURIComponent(providerCallId)}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${config.apiKey || ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'transfer', destination: { type: 'ncco', url: [target] } }),
    });
  }

  async hold(config: VoipProviderConfig, providerCallId: string, onHold: boolean, fetcher: FetchLike): Promise<void> {
    await fetcher(`https://api.nexmo.com/v1/calls/${encodeURIComponent(providerCallId)}`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${config.apiKey || ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({ action: onHold ? 'earmuff' : 'unearmuff' }),
    });
  }

  async dtmf(config: VoipProviderConfig, providerCallId: string, digits: string, fetcher: FetchLike): Promise<void> {
    await fetcher(`https://api.nexmo.com/v1/calls/${encodeURIComponent(providerCallId)}/dtmf`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${config.apiKey || ''}`, 'content-type': 'application/json' },
      body: JSON.stringify({ digits }),
    });
  }

  async record(): Promise<void> {}

  verifyWebhook(config: VoipProviderConfig, input: WebhookVerifyInput): boolean {
    const secret = config.webhookSecret || '';
    if (!secret) return false;
    const auth = headerValue(input.headers, 'authorization');
    if (!auth || !auth.toLowerCase().startsWith('bearer ')) return false;
    const token = auth.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const [headerB64, payloadB64, sigB64] = parts;

    try {
      const headerJson = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as { alg?: string };
      if (headerJson.alg !== 'HS256') return false;

      const expectedSig = crypto
        .createHmac('sha256', secret)
        .update(`${headerB64}.${payloadB64}`)
        .digest();
      const actualSig = Buffer.from(sigB64, 'base64url');
      if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
        return false;
      }

      const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        exp?: number;
        payload_hash?: string;
      };
      if (typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000)) {
        return false;
      }
      if (typeof payload.payload_hash !== 'string' || !payload.payload_hash) {
        return false;
      }

      const expectedHash = crypto.createHash('sha256').update(input.rawBody, 'utf8').digest('hex');
      return timingSafeHexEquals(payload.payload_hash.toLowerCase(), expectedHash);
    } catch {
      return false;
    }
  }

  parseWebhook(payload: Record<string, unknown>): NormalizedCallEvent {
    const dir = String(payload.direction || 'inbound').toLowerCase() === 'outbound' ? 'outbound' : 'inbound';
    return {
      provider: this.provider,
      providerCallId: String(payload.uuid || payload.conversation_uuid || ''),
      direction: dir,
      from: normalizePhoneNumber(String(payload.from || '')) || String(payload.from || ''),
      to: normalizePhoneNumber(String(payload.to || '')) || String(payload.to || ''),
      status: mapCallStatus(String(payload.status || 'ringing')),
      durationSeconds: payload.duration != null ? Number(payload.duration) : undefined,
      recordingUrl: payload.recording_url ? String(payload.recording_url) : null,
      raw: payload,
    };
  }

  async testConnection(config: VoipProviderConfig): Promise<{ ok: boolean; detail: string }> {
    if (!config.apiKey || !config.apiSecret) return { ok: false, detail: 'Vonage API key and secret are required' };
    return { ok: true, detail: `Vonage Voice configured` };
  }
}

// ── 7. Ethio Telecom / Safaricom SIP Trunk & Existing PBX Connector (AMI/ARI/3CX/Yeastar/Grandstream)

export class EthioSafaricomSipAdapter extends SipWebRtcAdapter {
  override readonly provider: VoipProvider;
  constructor(private readonly carrier: 'ethio_telecom_sip' | 'safaricom_sip' | 'pbx_connector') {
    super();
    this.provider = carrier;
  }

  override async testConnection(config: VoipProviderConfig): Promise<{ ok: boolean; detail: string }> {
    if (!config.sipDomain) {
      return { ok: false, detail: `${this.carrier} SIP domain / host is required` };
    }
    return { ok: true, detail: `${this.carrier} SIP profile ready (${config.sipDomain})` };
  }
}

const ADAPTERS: Record<VoipProvider, TelephonyAdapter> = {
  sip_webrtc: new SipWebRtcAdapter(),
  twilio: new TwilioAdapter(),
  africas_talking: new AfricasTalkingAdapter(),
  telnyx: new TelnyxAdapter(),
  vonage: new VonageAdapter(),
  gsm_gateway: new GsmGatewayAdapter(),
  ethio_telecom_sip: new EthioSafaricomSipAdapter('ethio_telecom_sip'),
  safaricom_sip: new EthioSafaricomSipAdapter('safaricom_sip'),
  pbx_connector: new EthioSafaricomSipAdapter('pbx_connector'),
};

export function getTelephonyAdapter(provider: string | null | undefined): TelephonyAdapter {
  const key = (provider || 'sip_webrtc') as VoipProvider;
  return ADAPTERS[key] ?? ADAPTERS.sip_webrtc;
}

export interface CallerIdRule {
  branch_id?: string | null;
  queue_id?: string | null;
  prefix?: string | null;
  caller_id: string;
}

/** Resolves outbound caller ID by branch, queue, destination prefix, then company default. */
export function resolveOutboundCallerId(
  rules: CallerIdRule[] | null | undefined,
  defaultCallerId: string | null | undefined,
  ctx: { branchId?: string | null; queueId?: string | null; destination?: string },
): string | null {
  const normDest = normalizePhoneNumber(ctx.destination || '');
  for (const r of rules ?? []) {
    if (r.branch_id && r.branch_id !== ctx.branchId) continue;
    if (r.queue_id && r.queue_id !== ctx.queueId) continue;
    if (r.prefix && !normDest.startsWith(r.prefix) && !(ctx.destination || '').startsWith(r.prefix)) continue;
    if (r.caller_id) return r.caller_id;
  }
  return defaultCallerId || null;
}
