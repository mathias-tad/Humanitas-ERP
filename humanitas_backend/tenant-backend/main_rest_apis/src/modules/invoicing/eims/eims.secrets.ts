import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

/**
 * Encryption for MoR credentials and the INSA private key, and the outbox HMAC (EIMS_REFERENCE.md
 * §5.10, AGENTS.md rules 24.8 and 28).
 *
 *   - AES-256-GCM with versioned keys: EIMS_ENCRYPTION_KEY is the current key (falls back to
 *     ENCRYPTION_SECRET), EIMS_ENCRYPTION_PREVIOUS_KEYS lists retired keys that still decrypt.
 *     Each value is stored as `v1.<key id>.<iv>.<ciphertext>.<tag>` (base64url), so the key that wrote
 *     it is known; `reencrypt` moves a value to the current key.
 *   - The outbox HMAC uses its own key, EIMS_HMAC_KEY (falls back to a key derived from the secret
 *     with a different label), so a leaked encryption key does not let anyone forge queued documents.
 *   - Plain values never leave the API: responses only say whether a secret is set.
 */
@Injectable()
export class EimsSecrets {
  private readonly keys: { id: string; key: Buffer }[];
  private readonly hmacKey: Buffer;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const current = env.EIMS_ENCRYPTION_KEY || env.ENCRYPTION_SECRET;
    if (!current) throw new Error('FATAL: EIMS_ENCRYPTION_KEY (or ENCRYPTION_SECRET) is not set; MoR credentials cannot be stored');
    const previous = (env.EIMS_ENCRYPTION_PREVIOUS_KEYS || '').split(',').map((k) => k.trim()).filter(Boolean);
    const seen = new Set<string>();
    this.keys = [current, ...previous].map((raw) => {
      const key = crypto.createHash('sha256').update(`eims:${raw}`).digest();
      return { id: crypto.createHash('sha256').update(key).digest('hex').slice(0, 8), key };
    }).filter((k) => (seen.has(k.id) ? false : (seen.add(k.id), true)));
    this.hmacKey = crypto.createHash('sha256').update(env.EIMS_HMAC_KEY ? `hmac:${env.EIMS_HMAC_KEY}` : `eims-outbox-hmac:${current}`).digest();
  }

  encrypt(plain: string): string {
    const { id, key } = this.keys[0];
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', id, iv.toString('base64url'), ct.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
  }

  decrypt(stored: string | null | undefined): string | null {
    if (!stored) return null;
    const [v, id, iv, ct, tag] = stored.split('.');
    if (v !== 'v1' || !iv || !ct || !tag) throw new Error('An e-invoicing secret is not in a known format');
    const candidates = [...this.keys.filter((k) => k.id === id), ...this.keys.filter((k) => k.id !== id)];
    for (const { key } of candidates) {
      try {
        const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
        d.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
      } catch {
        // try the next key
      }
    }
    throw new Error('An e-invoicing secret could not be decrypted with any configured key');
  }

  /** True when the value was written with a retired key and should be re-encrypted. */
  isStale(stored: string | null | undefined): boolean {
    return !!stored && stored.split('.')[1] !== this.keys[0].id;
  }

  reencrypt(stored: string | null | undefined): string | null {
    const plain = this.decrypt(stored);
    return plain === null ? null : this.encrypt(plain);
  }

  /** HMAC-SHA256 of a payload in canonical form (keys sorted at every level). */
  hmac(payload: unknown): string {
    return crypto.createHmac('sha256', this.hmacKey).update(canonicalJson(payload)).digest('hex');
  }

  verify(payload: unknown, mac: string): boolean {
    const a = Buffer.from(this.hmac(payload), 'hex');
    const b = Buffer.from(String(mac ?? ''), 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}

/** JSON with object keys sorted at every level and no whitespace (stable across JSONB round trips). */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v ?? null);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
}
