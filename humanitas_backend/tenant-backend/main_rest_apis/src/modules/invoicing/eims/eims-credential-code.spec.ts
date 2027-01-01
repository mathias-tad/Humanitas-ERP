import 'reflect-metadata';
import type { DatabaseService } from '../../database/database.service';
import { EimsSecrets } from './eims.secrets';
import type { MorClient } from './mor.client';
import { CODE_TRIES, EimsService } from './eims.service';

/** A tiny in-memory stand-in for eims_settings, eims_credential_codes, users and the audit log. */
function world() {
  const secrets = new EimsSecrets({ EIMS_ENCRYPTION_KEY: 'test-key' });
  const settings: Record<string, any> = { id: 's1', company_id: null, onboarding_state: 'locked', environment: 'sandbox',
    sandbox_url: 'http://127.0.0.1:8766', base_url: null, client_secret_enc: secrets.encrypt('test-secret'), client_id_enc: null };
  const codes: Record<string, any>[] = [];
  const audit: string[] = [];
  const query = jest.fn(async (sql: string, p: any[] = []) => {
    if (/FROM eims_settings/.test(sql) && /^\s*SELECT/.test(sql)) return [settings];
    if (/FROM user_company_access|FROM companies|SELECT company_id FROM users/.test(sql)) return [];
    if (/^\s*UPDATE eims_settings SET/.test(sql)) {
      const cols = /SET (.*), updated_by/.exec(sql)![1].split(', ').map((x) => x.split(' = ')[0]);
      cols.forEach((c, i) => { settings[c] = p[i]; });
      return [settings];
    }
    if (/SELECT email, phone FROM users/.test(sql)) return [{ email: 'user@example.com', phone: '0911000000' }];
    if (/count\(\*\)::int AS n FROM eims_credential_codes/.test(sql)) return [{ n: codes.length }];
    if (/INSERT INTO eims_credential_codes/.test(sql)) {
      codes.push({ id: `c${codes.length}`, user_id: p[0], code_salt: p[3], code_hash: p[4], attempts: 0, used_at: null,
        expires_at: new Date(Date.now() + 600_000), company_id: p[6] });
      return [{ expires_at: codes.at(-1)!.expires_at }];
    }
    if (/FROM eims_credential_codes\s+WHERE user_id/.test(sql)) return codes.filter((c) => !c.used_at).slice(-1).map((c) => ({ ...c }));
    if (/SET attempts = attempts \+ 1/.test(sql)) { codes.find((c) => c.id === p[0])!.attempts++; return []; }
    if (/SET used_at = now\(\)/.test(sql)) { const c = codes.find((x) => x.id === p[0] && !x.used_at); if (c) c.used_at = new Date(); return c ? [{ id: c.id }] : []; }
    if (/INSERT INTO eims_audit_log/.test(sql)) { audit.push(p[0]); return []; }
    return [];
  });
  const conn = { query, transaction: async (fn: (m: unknown) => unknown) => fn(conn) };
  const db = { getTenantConnectionById: jest.fn().mockResolvedValue(conn) } as unknown as DatabaseService;
  const texts: any[] = [];
  const sms = { send: jest.fn(async (i: any) => { texts.push(i); return { status: 'sent', to: i.to, error: null, messageId: 'm', segments: 1 }; }) };
  const email = { sendPlainChecked: jest.fn(async (o: any) => { texts.push(o); return { sent: true, from: 'x' }; }) };
  const mor = { forget: jest.fn() } as unknown as MorClient;
  const svc = new EimsService(db, secrets, mor, email as never, sms as never);
  return { svc, settings, codes, audit, texts, secrets };
}
const ctx = { tenantId: 't', user: { sub: 'u1', role: 'owner', permissions: ['*'], tenantSlug: 't' } } as never;
const codeOf = (t: { text: string }) => /is (\d{6})/.exec(t.text)![1];
const reason = async (p: Promise<unknown>) => p.then(() => null, (e: any) => e.getResponse?.() ?? { message: e.message });

describe('E-invoicing: one-time code before changing MoR credentials', () => {
  it('lists only credentials already saved that the change replaces', () => {
    const { svc, settings } = world();
    expect(svc.guardedChanges(null, { client_secret_enc: 'x' })).toEqual([]);
    expect(svc.guardedChanges(settings, { client_id_enc: 'x' })).toEqual([]); // first entry of the client id
    expect(svc.guardedChanges(settings, { client_secret_enc: null })).toEqual(['client_secret']);
    expect(svc.guardedChanges(settings, { environment: 'sandbox', sandbox_url: 'http://127.0.0.1:8766' })).toEqual([]);
    expect(svc.guardedChanges(settings, { sandbox_url: 'http://elsewhere.example' })).toEqual(['sandbox_url']);
    expect(svc.guardedChanges(settings, { environment: 'production' })).toEqual(['environment']);
  });

  it('refuses a change without a code, then saves it with the right code once', async () => {
    const { svc, settings, secrets, texts, audit } = world();
    const r: any = await reason(svc.updateSettings(ctx, { client_secret: 'other-secret' } as never));
    expect(r).toMatchObject({ code: 'verification_required', changes: ['client_secret'] });
    const sent = await svc.requestCredentialCode(ctx, 'sms');
    expect(sent.sent_to).toBe('*******000');
    const code = codeOf(texts[0]);
    expect(texts[0].logText).not.toContain(code);
    await svc.updateSettings(ctx, { client_secret: 'other-secret', verification_code: code } as never);
    expect(secrets.decrypt(settings.client_secret_enc)).toBe('other-secret');
    const again: any = await reason(svc.updateSettings(ctx, { client_secret: 'third', verification_code: code } as never));
    expect(again.code).toBe('verification_required');
    expect(audit).toEqual(expect.arrayContaining(['credential_code_sent', 'settings_changed']));
  });

  it('counts wrong codes and stops after the last try', async () => {
    const { svc, texts } = world();
    await svc.requestCredentialCode(ctx, 'email');
    expect(texts[0].subject).not.toContain(codeOf(texts[0]));
    const bad = codeOf(texts[0]) === '000000' ? '111111' : '000000';
    const first: any = await reason(svc.updateSettings(ctx, { client_secret: 'x', verification_code: bad } as never));
    expect(first.message).toMatch(`${CODE_TRIES - 1} tries left`);
    for (let i = 1; i < CODE_TRIES; i++) await reason(svc.updateSettings(ctx, { client_secret: 'x', verification_code: bad } as never));
    const last: any = await reason(svc.updateSettings(ctx, { client_secret: 'x', verification_code: codeOf(texts[0]) } as never));
    expect(last.message).toMatch(/expired or was used/);
  });

  it('refuses an expired code and limits codes per hour', async () => {
    const { svc, codes, texts } = world();
    await svc.requestCredentialCode(ctx, 'sms');
    codes[0].expires_at = new Date(Date.now() - 1000);
    const r: any = await reason(svc.updateSettings(ctx, { client_secret: 'x', verification_code: codeOf(texts[0]) } as never));
    expect(r.message).toMatch(/expired/);
    for (let i = 1; i < 5; i++) await svc.requestCredentialCode(ctx, 'sms');
    await expect(svc.requestCredentialCode(ctx, 'sms')).rejects.toThrow(/Too many codes/);
  });
});
