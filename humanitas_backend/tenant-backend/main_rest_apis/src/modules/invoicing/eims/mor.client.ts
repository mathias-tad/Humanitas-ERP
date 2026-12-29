import { Injectable, Logger } from '@nestjs/common';
import axios, { type AxiosInstance } from 'axios';
import * as crypto from 'crypto';

/** What the client needs to talk to MoR for one seller (decrypted, in memory only). */
export interface MorConnection {
  key: string;
  baseUrl: string;
  timeoutMs: number;
  clientId: string;
  clientSecret: string;
  apiKey: string;
  tin: string;
  systemNumber?: string | null;
  systemType?: string | null;
  taxCenter?: string | null;
  privateKeyPem?: string | null;
  passphrase?: string | null;
  certificatePem?: string | null;
}

/**
 * Headers MoR's API collection sends with every /v1 call besides the token: the seller's TIN and
 * the system number (SYSTEM_NUMBER), so the gateway routes the call to the right taxpayer system.
 */
export function morHeaders(c: Pick<MorConnection, 'tin' | 'systemNumber'>): Record<string, string> {
  const h: Record<string, string> = { Accept: 'application/json' };
  if (c.tin) h.TIN = String(c.tin);
  if (c.systemNumber) h.SYSTEM_NUMBER = String(c.systemNumber);
  return h;
}

/** MoR could not be reached or did not answer in time: the document is queued and retried. */
export class MorUnreachableError extends Error {}
/** MoR answered and refused (sign-in or the document). */
export class MorRefusedError extends Error {
  constructor(message: string, readonly httpStatus: number | null, readonly body: Record<string, any> | null) {
    super(message);
  }
}

export interface MorResponse {
  httpStatus: number;
  body: Record<string, any>;
  durationMs: number;
}

interface Token { access: string; refresh: string | null; expiresAt: number }

/** The credentials MoR signs over: top-level keys sorted, compact JSON, UTF-8 (INSA PKI envelope). */
export function canonicalCredentials(creds: Record<string, string>): string {
  return JSON.stringify(Object.fromEntries(Object.keys(creds).sort().map((k) => [k, creds[k]])));
}

/**
 * SHA512withRSA (PKCS#1 v1.5) signature, base64, over the canonical credentials: the MoR certificate
 * guideline §3.7 ("Use SHA512 with RSA algorithm to sign every request payload"), as the
 * MoR-tested tewosERP integration does since its "use SHA-512 per MoR BSP spec" fix.
 */
export function signCredentials(creds: Record<string, string>, privateKeyPem: string, passphrase?: string | null): string {
  const key = crypto.createPrivateKey(passphrase ? { key: privateKeyPem, passphrase } : { key: privateKeyPem });
  return crypto.sign('sha512', Buffer.from(canonicalCredentials(creds), 'utf8'), { key, padding: crypto.constants.RSA_PKCS1_PADDING }).toString('base64');
}

/** Keys whose numbers keep their own precision (an exchange rate is not money). */
const OWN_PRECISION = new Set(['ExchangeRate', 'exchangeRate']);

/**
 * JSON as MoR's BigDecimal checks expect it: money with at most two decimals is written with
 * exactly two (2.3 -> 2.30, so MoR compares 2.30 with 2.30); whole numbers and values with more
 * decimals are written as they are. Strings are never touched.
 */
export function morJson(value: unknown): string {
  const write = (v: unknown, key: string | null): string => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) return 'null';
      if (Number.isInteger(v) || (key !== null && OWN_PRECISION.has(key))) return JSON.stringify(v);
      const cents = Math.round(v * 100);
      return Math.abs(cents - v * 100) < 1e-6 ? (cents / 100).toFixed(2) : JSON.stringify(v);
    }
    if (Array.isArray(v)) return `[${v.map((x) => write(x, key)).join(',')}]`;
    if (typeof v === 'object') {
      const o = v as Record<string, unknown>;
      return `{${Object.keys(o).filter((k) => o[k] !== undefined).map((k) => `${JSON.stringify(k)}:${write(o[k], k)}`).join(',')}}`;
    }
    return JSON.stringify(v);
  };
  return write(value, null);
}

/** The login body: plain over http (sandbox), the signed envelope over https when a key is set. */
export function loginBody(c: MorConnection): Record<string, unknown> {
  const creds: Record<string, string> = { clientId: c.clientId, clientSecret: c.clientSecret, apikey: c.apiKey, tin: c.tin };
  if (c.taxCenter) creds.taxCenter = c.taxCenter;
  if (c.systemNumber) creds.systemNumber = c.systemNumber;
  if (c.systemType) creds.systemType = c.systemType;
  if (!c.baseUrl.startsWith('https://') || !c.privateKeyPem || !c.certificatePem) return creds;
  return {
    request: creds,
    signature: signCredentials(creds, c.privateKeyPem, c.passphrase),
    certificate: Buffer.from(c.certificatePem, 'utf8').toString('base64'),
  };
}

/**
 * MoR EIMS HTTP client (EIMS_REFERENCE.md §1; _checks/eims_api_notes.md §1-2): signs in with the
 * seller's credentials (signed by the INSA key over https), keeps the token per seller and refreshes
 * it 60 s early, signs in again once on 401 / 4408, and turns timeouts and network errors into
 * MorUnreachableError so the caller queues the document instead of losing it.
 */
@Injectable()
export class MorClient {
  /** Built by InvoicingModule's factory (the HTTP instance is swappable in tests). */
  private readonly logger = new Logger('MorClient');
  private readonly tokens = new Map<string, Token>();
  private readonly http: AxiosInstance;

  constructor(http?: AxiosInstance) {
    this.http = http ?? axios.create({ validateStatus: () => true, headers: { 'Content-Type': 'application/json' } });
  }

  forget(key: string): void {
    this.tokens.delete(key);
  }

  /** Drop every token whose key starts with `prefix` (all source systems of a company). */
  forgetStartingWith(prefix: string): void {
    for (const k of [...this.tokens.keys()]) if (k.startsWith(prefix)) this.tokens.delete(k);
  }

  private async send(c: MorConnection, path: string, body: unknown, token?: string): Promise<MorResponse> {
    const started = Date.now();
    try {
      const res = await this.http.post(`${c.baseUrl.replace(/\/+$/, '')}${path}`, morJson(body), {
        timeout: c.timeoutMs,
        headers: token ? { Authorization: `Bearer ${token}`, ...morHeaders(c) } : {},
      });
      const data = res.data && typeof res.data === 'object' ? res.data : { raw: String(res.data ?? '').slice(0, 2000) };
      return { httpStatus: res.status, body: data, durationMs: Date.now() - started };
    } catch (e) {
      const err = e as { code?: string; message?: string };
      throw new MorUnreachableError(`MoR could not be reached (${err.code ?? err.message ?? 'network error'})`);
    }
  }

  async login(c: MorConnection): Promise<Token> {
    const res = await this.send(c, '/auth/login', loginBody(c));
    const b = res.body;
    if (res.httpStatus >= 500) throw new MorUnreachableError(`MoR sign-in failed with HTTP ${res.httpStatus}`);
    if (res.httpStatus >= 400 || (b.status && b.status !== 'SUCCESS') || !b.data?.accessToken) {
      throw new MorRefusedError(String(b.details?.[0]?.errorMessage ?? b.message ?? `MoR refused the sign-in (HTTP ${res.httpStatus})`), res.httpStatus, b);
    }
    const token = { access: String(b.data.accessToken), refresh: b.data.refreshToken ? String(b.data.refreshToken) : null,
      expiresAt: Date.now() + (Number(b.data.expiresIn ?? 3600) - 60) * 1000 };
    this.tokens.set(c.key, token);
    return token;
  }

  private async token(c: MorConnection): Promise<string> {
    const t = this.tokens.get(c.key);
    if (t && Date.now() < t.expiresAt) return t.access;
    if (t?.refresh) {
      // A refused refresh falls back to a full sign-in; an unreachable MoR is thrown as it is.
      const res = await this.send(c, '/auth/refresh-token', { refreshToken: t.refresh });
      const b = res.body;
      if (res.httpStatus < 400 && (!b.status || b.status === 'SUCCESS') && b.data?.accessToken) {
        const next = { access: String(b.data.accessToken), refresh: b.data.refreshToken ? String(b.data.refreshToken) : t.refresh,
          expiresAt: Date.now() + (Number(b.data.expiresIn ?? 3600) - 60) * 1000 };
        this.tokens.set(c.key, next);
        return next.access;
      }
    }
    return (await this.login(c)).access;
  }

  /** POST a document; signs in again once when MoR says the token or API key is no longer valid. */
  async post(c: MorConnection, path: string, body: unknown): Promise<MorResponse> {
    let res = await this.send(c, path, body, await this.token(c));
    const code = String(res.body?.code ?? '');
    if (res.httpStatus === 401 && ['4408', '4411', '4412', '4501', ''].includes(code)) {
      this.tokens.delete(c.key);
      this.logger.warn(`MoR answered 401 (${code || 'no code'}); signing in again`);
      res = await this.send(c, path, body, (await this.login(c)).access);
    }
    if (res.httpStatus >= 500 || res.httpStatus === 408 || res.httpStatus === 429) {
      throw new MorUnreachableError(`MoR answered HTTP ${res.httpStatus}`);
    }
    return res;
  }
}
