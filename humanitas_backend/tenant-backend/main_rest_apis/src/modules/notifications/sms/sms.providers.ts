/**
 * SMS gateways (Settings -> SMS): how each one is called and how its answer is read. Pure, so
 * every provider is tested without the network.
 *
 *   - AfroMessage: POST https://api.afromessage.com/api/send, `Authorization: Bearer <token>`, JSON
 *     {from (identifier id), sender, to, message, callback}. It answers HTTP 200 even on errors:
 *     only `acknowledge: "success"` means sent; errors are in `response.errors`.
 *   - GeezSMS: POST https://api.geezsms.com/api/v1/sms/send, form fields token, phone (2519…), msg,
 *     shortcode_id, callback. `error: true` or a non-2xx status is a failure.
 *   - Twilio: POST /2010-04-01/Accounts/<SID>/Messages.json, basic auth SID:token, form To, From or
 *     MessagingServiceSid, Body. 201 with `sid` is sent.
 *   - Other HTTP gateway: a URL and method; `{to}`, `{message}` and `{sender}` in the URL or the JSON
 *     body template are filled in (URL-encoded in the URL, JSON-escaped in the body); the token goes in
 *     the header named in the settings. Any 2xx is sent.
 */
export const SMS_PROVIDERS = ['afromessage', 'geezsms', 'twilio', 'http'] as const;
export type SmsProvider = (typeof SMS_PROVIDERS)[number];

export const SMS_PROVIDER_LABELS: Record<SmsProvider, string> = {
  afromessage: 'AfroMessage', geezsms: 'GeezSMS', twilio: 'Twilio', http: 'Other HTTP gateway',
};

export interface SmsConfig {
  provider: SmsProvider;
  /** API token / auth token (plain, decrypted just before sending). */
  token: string;
  /** Sender name (AfroMessage), short code id (GeezSMS), From number (Twilio), {sender} (HTTP). */
  sender?: string | null;
  /** AfroMessage identifier id (`from`). */
  identifier?: string | null;
  /** Twilio account SID. */
  account_sid?: string | null;
  /** Override of the provider's URL; required for the HTTP gateway. */
  api_url?: string | null;
  http_method?: 'GET' | 'POST' | null;
  /** HTTP gateway: header that carries the token, e.g. "Authorization" (value "Bearer <token>") or "X-API-Key". */
  auth_header?: string | null;
  /** HTTP gateway: JSON body with {to}, {message}, {sender}. */
  body_template?: string | null;
  callback_url?: string | null;
}

export interface SmsRequest {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
}

export interface SmsResult { ok: boolean; messageId: string | null; error: string | null }

/**
 * An Ethiopian or international number as +<country><number>: 09…/07… and 9…/7… (9 digits) become
 * +2519…/+2517…; 2519… gets its +; spaces, dashes, dots and brackets are dropped. Null when it is
 * not a phone number.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = String(raw).trim().replace(/[\s\-().]/g, '');
  if (s.startsWith('00')) s = `+${s.slice(2)}`;
  if (/^0[79]\d{8}$/.test(s)) s = `+251${s.slice(1)}`;
  else if (/^[79]\d{8}$/.test(s)) s = `+251${s}`;
  else if (/^251[79]\d{8}$/.test(s)) s = `+${s}`;
  if (!/^\+\d{8,15}$/.test(s)) return null;
  if (s.startsWith('+251') && !/^\+251[79]\d{8}$/.test(s)) return null;
  return s;
}

/** GSM-7 characters (the 7-bit alphabet plus its extension table). Anything else (Amharic, emoji) is UCS-2. */
const GSM = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

/** How many SMS a text costs: 160/153 characters in GSM-7, 70/67 in UCS-2 (Amharic). */
export function smsSegments(text: string): { encoding: 'GSM-7' | 'UCS-2'; length: number; segments: number } {
  const gsm = GSM.test(text);
  if (gsm) {
    const length = [...text].reduce((n, c) => n + ('^{}\\[~]|€'.includes(c) ? 2 : 1), 0);
    return { encoding: 'GSM-7', length, segments: length <= 160 ? 1 : Math.ceil(length / 153) };
  }
  const length = [...text].length;
  return { encoding: 'UCS-2', length, segments: length <= 70 ? 1 : Math.ceil(length / 67) };
}

export function configProblem(c: Partial<SmsConfig>): string | null {
  if (!c.provider || !SMS_PROVIDERS.includes(c.provider)) return 'Choose the SMS provider';
  if (!c.token) return 'Enter the API token';
  if (c.provider === 'twilio' && !c.account_sid) return 'Enter the Twilio account SID';
  if (c.provider === 'twilio' && !c.sender) return 'Enter the Twilio From number or messaging service';
  if (c.provider === 'http') {
    if (!c.api_url) return 'Enter the gateway URL';
    if (!/^https:\/\//i.test(c.api_url)) return 'The gateway URL must start with https://';
    if (!/\{to\}/.test(`${c.api_url} ${c.body_template ?? ''}`) || !/\{message\}/.test(`${c.api_url} ${c.body_template ?? ''}`)) {
      return 'Put {to} and {message} in the URL or the body';
    }
    if (c.body_template) {
      try {
        JSON.parse(fillJson(c.body_template, { to: '+251900000000', message: 'x', sender: 'x' }));
      } catch {
        return 'The body template is not valid JSON';
      }
    }
  }
  if (c.api_url && !/^https:\/\//i.test(c.api_url)) return 'The URL must start with https://';
  return null;
}

const jsonEscape = (v: string) => JSON.stringify(v).slice(1, -1);
function fillJson(tpl: string, v: Record<string, string>): string {
  return tpl.replace(/\{(to|message|sender)\}/g, (_, k: string) => jsonEscape(v[k] ?? ''));
}
function fillUrl(tpl: string, v: Record<string, string>): string {
  return tpl.replace(/\{(to|message|sender)\}/g, (_, k: string) => encodeURIComponent(v[k] ?? ''));
}
const form = (o: Record<string, string | null | undefined>) =>
  new URLSearchParams(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '') as [string, string][]).toString();

/** The HTTP request that sends `text` to `to` (already normalized). */
export function buildSmsRequest(c: SmsConfig, to: string, text: string): SmsRequest {
  switch (c.provider) {
    case 'afromessage':
      return {
        url: c.api_url || 'https://api.afromessage.com/api/send',
        method: 'POST',
        headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          ...(c.identifier ? { from: c.identifier } : {}), ...(c.sender ? { sender: c.sender } : {}),
          to, message: text, ...(c.callback_url ? { callback: c.callback_url } : {}),
        }),
      };
    case 'geezsms':
      return {
        url: c.api_url || 'https://api.geezsms.com/api/v1/sms/send',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form({ token: c.token, phone: to.replace(/^\+/, ''), msg: text, shortcode_id: c.sender, callback: c.callback_url }),
      };
    case 'twilio': {
      const sid = String(c.account_sid);
      const from = String(c.sender ?? '');
      return {
        url: c.api_url || `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
        method: 'POST',
        headers: { Authorization: `Basic ${Buffer.from(`${sid}:${c.token}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form({ To: to, ...(from.startsWith('MG') ? { MessagingServiceSid: from } : { From: from }), Body: text, StatusCallback: c.callback_url }),
      };
    }
    case 'http': {
      const v = { to, message: text, sender: c.sender ?? '' };
      const header = (c.auth_header || 'Authorization').trim();
      const headers: Record<string, string> = { Accept: 'application/json', [header]: /^authorization$/i.test(header) ? `Bearer ${c.token}` : c.token };
      const method = c.http_method === 'GET' ? 'GET' : 'POST';
      if (method === 'GET' || !c.body_template) return { url: fillUrl(String(c.api_url), v), method, headers };
      return { url: fillUrl(String(c.api_url), v), method, headers: { ...headers, 'Content-Type': 'application/json' }, body: fillJson(c.body_template, v) };
    }
  }
}

const text = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : typeof v === 'string' ? v : JSON.stringify(v));

/** Whether the gateway took the message, from its HTTP status and body (parsed JSON or text). */
export function readSmsResponse(provider: SmsProvider, status: number, body: unknown): SmsResult {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, any>;
  const http = status >= 200 && status < 300;
  switch (provider) {
    case 'afromessage': {
      if (b.acknowledge === 'success') return { ok: true, messageId: text(b.response?.message_id) ?? text(b.response?.messageId), error: null };
      const errs = b.response?.errors;
      const msg = Array.isArray(errs) ? errs.join('; ') : text(errs) ?? text(b.response?.message) ?? text(b.message) ?? (typeof body === 'string' ? body.slice(0, 300) : null);
      return { ok: false, messageId: null, error: msg ?? `AfroMessage did not accept the message (HTTP ${status})` };
    }
    case 'geezsms': {
      const failed = !http || b.error === true || b.status === 'error' || (typeof body === 'string' && !body.trim().startsWith('{'));
      if (!failed) return { ok: true, messageId: text(b.data?.api_log_id) ?? text(b.api_log_id) ?? text(b.data?.id), error: null };
      return { ok: false, messageId: null, error: text(b.msg) ?? text(b.message) ?? (typeof body === 'string' ? body.slice(0, 300) : null) ?? `GeezSMS refused the message (HTTP ${status})` };
    }
    case 'twilio':
      if (http && b.sid && !b.error_code) return { ok: true, messageId: String(b.sid), error: null };
      return { ok: false, messageId: null, error: text(b.message) ?? `Twilio refused the message (HTTP ${status})` };
    case 'http':
      if (http) return { ok: true, messageId: text(b.id) ?? text(b.message_id) ?? text(b.messageId), error: null };
      return { ok: false, messageId: null, error: text(b.message) ?? text(b.error) ?? (typeof body === 'string' ? body.slice(0, 300) : null) ?? `The gateway answered HTTP ${status}` };
  }
}

/** A number shown as +251 9•• ••• 123 in logs and messages. */
export function maskPhone(p: string | null | undefined): string {
  if (!p) return '';
  return p.length <= 6 ? p : `${p.slice(0, 5)}${'•'.repeat(Math.max(0, p.length - 8))}${p.slice(-3)}`;
}
