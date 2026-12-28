import * as crypto from 'crypto';
import { normalizePhoneNumber } from './voip.phone';

export const VOIP_PROVIDERS = ['sip_webrtc', 'twilio', 'africas_talking'] as const;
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
  readonly provider = 'sip_webrtc' as const;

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

const ADAPTERS: Record<VoipProvider, TelephonyAdapter> = {
  sip_webrtc: new SipWebRtcAdapter(),
  twilio: new TwilioAdapter(),
  africas_talking: new AfricasTalkingAdapter(),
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
