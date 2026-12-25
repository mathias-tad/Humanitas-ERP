import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

/**
 * Encrypts the SMS gateway token (AES-256-GCM). The key is SMS_ENCRYPTION_KEY, else
 * ENCRYPTION_SECRET, else EIMS_ENCRYPTION_KEY; SMS_ENCRYPTION_PREVIOUS_KEYS lists retired keys that
 * still decrypt. Stored as `v1.<key id>.<iv>.<ciphertext>.<tag>` (base64url). Without any key the
 * token cannot be saved (the API says so) rather than being stored in plain text.
 */
@Injectable()
export class SmsSecrets {
  private readonly keys: { id: string; key: Buffer }[];

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const current = env.SMS_ENCRYPTION_KEY || env.ENCRYPTION_SECRET || env.EIMS_ENCRYPTION_KEY || '';
    const previous = (env.SMS_ENCRYPTION_PREVIOUS_KEYS || '').split(',').map((k) => k.trim()).filter(Boolean);
    const seen = new Set<string>();
    this.keys = [current, ...previous].filter(Boolean).map((raw) => {
      const key = crypto.createHash('sha256').update(`sms:${raw}`).digest();
      return { id: crypto.createHash('sha256').update(key).digest('hex').slice(0, 8), key };
    }).filter((k) => (seen.has(k.id) ? false : (seen.add(k.id), true)));
  }

  get available(): boolean {
    return this.keys.length > 0;
  }

  encrypt(plain: string): string {
    if (!this.keys.length) throw new Error('SMS_ENCRYPTION_KEY (or ENCRYPTION_SECRET) is not set on the server, so the SMS token cannot be stored safely');
    const { id, key } = this.keys[0];
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return ['v1', id, iv.toString('base64url'), ct.toString('base64url'), cipher.getAuthTag().toString('base64url')].join('.');
  }

  decrypt(stored: string | null | undefined): string | null {
    if (!stored) return null;
    const [v, id, iv, ct, tag] = stored.split('.');
    if (v !== 'v1' || !iv || !ct || !tag) throw new Error('The SMS token is not in a known format');
    for (const { key } of [...this.keys.filter((k) => k.id === id), ...this.keys.filter((k) => k.id !== id)]) {
      try {
        const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
        d.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
      } catch {
        // next key
      }
    }
    throw new Error('The SMS token could not be decrypted: enter it again in Settings -> SMS');
  }
}
