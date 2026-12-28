import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';

/**
 * Encrypts VoIP SIP passwords, provider API keys/secrets, webhook secrets, and
 * call recordings (AES-256-GCM). Uses VOIP_ENCRYPTION_KEY, falling back to
 * SMS_ENCRYPTION_KEY, ENCRYPTION_SECRET, or EIMS_ENCRYPTION_KEY; previous keys
 * still decrypt for zero-downtime key rotation (AGENTS.md rule 24.8).
 */
@Injectable()
export class VoipSecrets {
  private readonly keys: { id: string; key: Buffer }[];

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const current =
      env.VOIP_ENCRYPTION_KEY ||
      env.SMS_ENCRYPTION_KEY ||
      env.ENCRYPTION_SECRET ||
      env.EIMS_ENCRYPTION_KEY ||
      '';
    const previousRaw = [
      env.VOIP_ENCRYPTION_PREVIOUS_KEYS || '',
      env.SMS_ENCRYPTION_PREVIOUS_KEYS || '',
    ]
      .filter(Boolean)
      .join(',');
    const previous = previousRaw
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    const seen = new Set<string>();
    this.keys = [current, ...previous]
      .filter(Boolean)
      .map((raw) => {
        const key = crypto.createHash('sha256').update(`voip:${raw}`).digest();
        return {
          id: crypto.createHash('sha256').update(key).digest('hex').slice(0, 8),
          key,
        };
      })
      .filter((k) => (seen.has(k.id) ? false : (seen.add(k.id), true)));
  }

  get available(): boolean {
    return this.keys.length > 0;
  }

  encrypt(plain: string): string {
    if (!this.keys.length) {
      throw new Error(
        'VOIP_ENCRYPTION_KEY (or SMS_ENCRYPTION_KEY / ENCRYPTION_SECRET) is not set on the server, so VoIP credentials cannot be stored safely',
      );
    }
    const { id, key } = this.keys[0];
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [
      'v1',
      id,
      iv.toString('base64url'),
      ct.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
    ].join('.');
  }

  decrypt(stored: string | null | undefined): string | null {
    if (!stored) return null;
    const [v, id, iv, ct, tag] = stored.split('.');
    if (v !== 'v1' || !iv || !ct || !tag) {
      throw new Error('The stored VoIP credential is not in a known format');
    }
    const candidates = [
      ...this.keys.filter((k) => k.id === id),
      ...this.keys.filter((k) => k.id !== id),
    ];
    for (const { key } of candidates) {
      try {
        const decipher = crypto.createDecipheriv(
          'aes-256-gcm',
          key,
          Buffer.from(iv, 'base64url'),
        );
        decipher.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([
          decipher.update(Buffer.from(ct, 'base64url')),
          decipher.final(),
        ]).toString('utf8');
      } catch {
        // try next key
      }
    }
    throw new Error(
      'The stored VoIP credential could not be decrypted: enter it again in VoIP -> Settings',
    );
  }

  encryptBuffer(plain: Buffer): { ciphertext: Buffer; iv: string; tag: string; keyId: string } {
    if (!this.keys.length) {
      throw new Error(
        'VOIP_ENCRYPTION_KEY (or ENCRYPTION_SECRET) is not set on the server, so recordings cannot be encrypted',
      );
    }
    const { id, key } = this.keys[0];
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(plain), cipher.final()]);
    return {
      ciphertext,
      iv: iv.toString('base64url'),
      tag: cipher.getAuthTag().toString('base64url'),
      keyId: id,
    };
  }

  decryptBuffer(ciphertext: Buffer, iv: string, tag: string): Buffer {
    for (const { key } of this.keys) {
      try {
        const decipher = crypto.createDecipheriv(
          'aes-256-gcm',
          key,
          Buffer.from(iv, 'base64url'),
        );
        decipher.setAuthTag(Buffer.from(tag, 'base64url'));
        return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      } catch {
        // try next key
      }
    }
    throw new Error('The call recording could not be decrypted');
  }
}
