import { SmsSecrets } from './sms.secrets';
import { SmsService } from './sms.service';
import { buildSmsRequest, configProblem, maskPhone, normalizePhone, readSmsResponse, smsSegments } from './sms.providers';

describe('SMS: phone numbers', () => {
  it('writes Ethiopian numbers as +2519… / +2517…', () => {
    expect(normalizePhone('0911 23 45 67')).toBe('+251911234567');
    expect(normalizePhone('0711-234-567')).toBe('+251711234567');
    expect(normalizePhone('911234567')).toBe('+251911234567');
    expect(normalizePhone('251911234567')).toBe('+251911234567');
    expect(normalizePhone('+251 (911) 234.567')).toBe('+251911234567');
    expect(normalizePhone('00251911234567')).toBe('+251911234567');
    expect(normalizePhone('+14155550100')).toBe('+14155550100');
  });
  it('refuses what is not a mobile number', () => {
    expect(normalizePhone('0116 12 34 56')).toBeNull(); // Addis landline
    expect(normalizePhone('+25191123')).toBeNull();
    expect(normalizePhone('hello')).toBeNull();
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });
  it('masks numbers in logs', () => expect(maskPhone('+251911234567')).toBe('+2519•••••567'));
});

describe('SMS: length', () => {
  it('counts GSM-7 and Amharic (UCS-2) segments', () => {
    expect(smsSegments('a'.repeat(160))).toEqual({ encoding: 'GSM-7', length: 160, segments: 1 });
    expect(smsSegments('a'.repeat(161)).segments).toBe(2);
    expect(smsSegments('€'.repeat(80)).length).toBe(160);
    expect(smsSegments('ሰላም'.repeat(23))).toEqual({ encoding: 'UCS-2', length: 69, segments: 1 });
    expect(smsSegments('ሰ'.repeat(71)).segments).toBe(2);
  });
});

describe('SMS: providers', () => {
  const to = '+251911234567';
  it('AfroMessage: bearer token, JSON with from/sender/to/message; only acknowledge "success" is sent', () => {
    const r = buildSmsRequest({ provider: 'afromessage', token: 'TOK', sender: 'ACME', identifier: 'e80ad9d8', callback_url: 'https://x.et/cb' }, to, 'Hi');
    expect(r.url).toBe('https://api.afromessage.com/api/send');
    expect(r.headers.Authorization).toBe('Bearer TOK');
    expect(JSON.parse(r.body!)).toEqual({ from: 'e80ad9d8', sender: 'ACME', to, message: 'Hi', callback: 'https://x.et/cb' });
    expect(readSmsResponse('afromessage', 200, { acknowledge: 'success', response: { status: 'Send is in progress...', message_id: '8b1c' } }))
      .toEqual({ ok: true, messageId: '8b1c', error: null });
    expect(readSmsResponse('afromessage', 200, { acknowledge: 'error', response: { errors: ['Invalid sender name', 'Low balance'] } }))
      .toEqual({ ok: false, messageId: null, error: 'Invalid sender name; Low balance' });
  });
  it('GeezSMS: token as a form field, phone without +; error:true is a failure', () => {
    const r = buildSmsRequest({ provider: 'geezsms', token: 'TOK', sender: '1525' }, to, 'Selam & hi');
    expect(r.url).toBe('https://api.geezsms.com/api/v1/sms/send');
    expect(Object.fromEntries(new URLSearchParams(r.body!))).toEqual({ token: 'TOK', phone: '251911234567', msg: 'Selam & hi', shortcode_id: '1525' });
    expect(readSmsResponse('geezsms', 200, { error: false, msg: 'SMS sent', data: { api_log_id: 77 } })).toEqual({ ok: true, messageId: '77', error: null });
    expect(readSmsResponse('geezsms', 200, { error: true, msg: 'Insufficient balance' }).error).toBe('Insufficient balance');
    expect(readSmsResponse('geezsms', 200, 'GeezSMS Backend is running.').ok).toBe(false);
  });
  it('Twilio: basic auth, From or messaging service', () => {
    const r = buildSmsRequest({ provider: 'twilio', token: 'T', account_sid: 'AC1', sender: '+15005550006' }, to, 'Hi');
    expect(r.url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json');
    expect(r.headers.Authorization).toBe(`Basic ${Buffer.from('AC1:T').toString('base64')}`);
    expect(new URLSearchParams(r.body!).get('From')).toBe('+15005550006');
    expect(new URLSearchParams(buildSmsRequest({ provider: 'twilio', token: 'T', account_sid: 'AC1', sender: 'MG9' }, to, 'Hi').body!).get('MessagingServiceSid')).toBe('MG9');
    expect(readSmsResponse('twilio', 201, { sid: 'SM1' }).ok).toBe(true);
    expect(readSmsResponse('twilio', 400, { message: 'The From number is not valid' }).error).toBe('The From number is not valid');
  });
  it('another HTTP gateway: placeholders URL-encoded in the URL, JSON-escaped in the body', () => {
    const g = buildSmsRequest({ provider: 'http', token: 'K', api_url: 'https://sms.example.et/send?to={to}&text={message}', http_method: 'GET', auth_header: 'X-API-Key' }, to, 'Pay 100 & "now"');
    expect(g.url).toBe('https://sms.example.et/send?to=%2B251911234567&text=Pay%20100%20%26%20%22now%22');
    expect(g.headers['X-API-Key']).toBe('K');
    const p = buildSmsRequest({ provider: 'http', token: 'K', api_url: 'https://sms.example.et/v1', body_template: '{"msisdn":"{to}","text":"{message}","from":"{sender}"}', sender: 'ACME' }, to, 'Line1\n"q"');
    expect(JSON.parse(p.body!)).toEqual({ msisdn: to, text: 'Line1\n"q"', from: 'ACME' });
    expect(p.headers.Authorization).toBe('Bearer K');
  });
  it('says what is missing before it is switched on', () => {
    expect(configProblem({ provider: 'afromessage' })).toBe('Enter the API token');
    expect(configProblem({ provider: 'twilio', token: 't' })).toMatch(/account SID/);
    expect(configProblem({ provider: 'http', token: 't', api_url: 'http://insecure' })).toMatch(/https/);
    expect(configProblem({ provider: 'http', token: 't', api_url: 'https://x.et/send' })).toMatch(/\{to\} and \{message\}/);
    expect(configProblem({ provider: 'http', token: 't', api_url: 'https://x.et/send', body_template: '{"to":"{to}","m":"{message}"' })).toMatch(/not valid JSON/);
    expect(configProblem({ provider: 'afromessage', token: 't', sender: 'ACME' })).toBeNull();
  });
});

describe('SMS: token encryption', () => {
  it('encrypts, decrypts with a retired key, and refuses to store without a key', () => {
    const a = new SmsSecrets({ SMS_ENCRYPTION_KEY: 'one' } as any);
    const enc = a.encrypt('secret-token');
    expect(enc).not.toContain('secret-token');
    expect(new SmsSecrets({ SMS_ENCRYPTION_KEY: 'two', SMS_ENCRYPTION_PREVIOUS_KEYS: 'one' } as any).decrypt(enc)).toBe('secret-token');
    expect(() => new SmsSecrets({ SMS_ENCRYPTION_KEY: 'two' } as any).decrypt(enc)).toThrow(/enter it again/);
    expect(() => new SmsSecrets({} as any).encrypt('x')).toThrow(/cannot be stored safely/);
  });
});

describe('SmsService.send', () => {
  const secrets = new SmsSecrets({ SMS_ENCRYPTION_KEY: 'k' } as any);
  const rows: any[] = [];
  let settings: any;
  const conn = {
    query: jest.fn(async (sql: string, p?: unknown[]) => {
      if (sql.includes('FROM sms_settings')) return settings ? [settings] : [];
      if (sql.includes('count(*)::int AS n')) return [{ n: rows.filter((r) => r[7] === 'sent').length }];
      if (sql.startsWith('INSERT INTO sms_messages') || sql.includes('INSERT INTO sms_messages')) { rows.push(p); return []; }
      return [];
    }),
  };
  const svc = new SmsService({ getTenantConnectionById: async () => conn } as any, secrets);
  beforeEach(() => {
    rows.length = 0;
    settings = { enabled: true, provider: 'afromessage', token_enc: secrets.encrypt('TOK'), sender: 'ACME', daily_limit: 2 };
  });

  it('sends, logs and never throws', async () => {
    svc.fetcher = jest.fn(async () => new Response(JSON.stringify({ acknowledge: 'success', response: { message_id: 'm1' } }), { status: 200 })) as any;
    const r = await svc.send({ tenantId: 't', to: '0911234567', text: 'Your invoice INV/1 is ready', purpose: 'customer_message' });
    expect(r).toMatchObject({ status: 'sent', to: '+251911234567', messageId: 'm1' });
    const [url, init] = (svc.fetcher as jest.Mock).mock.calls[0];
    expect(url).toBe('https://api.afromessage.com/api/send');
    expect(init.headers.Authorization).toBe('Bearer TOK');
    expect(rows[0][0]).toBe('+251911234567');
    expect(rows[0][7]).toBe('sent');
  });

  it('skips when switched off, without a number, or past the daily limit; reports refusals and timeouts', async () => {
    svc.fetcher = jest.fn(async () => new Response(JSON.stringify({ acknowledge: 'error', response: { errors: ['Low balance'] } }), { status: 200 })) as any;
    expect(await svc.send({ tenantId: 't', to: '0911234567', text: 'x', purpose: 'p' })).toMatchObject({ status: 'failed', error: 'Low balance' });
    expect(await svc.send({ tenantId: 't', to: 'none', text: 'x', purpose: 'p' })).toMatchObject({ status: 'skipped' });
    settings.enabled = false;
    expect(await svc.send({ tenantId: 't', to: '0911234567', text: 'x', purpose: 'p' })).toMatchObject({ status: 'skipped', error: expect.stringMatching(/switched off/) });
    svc.fetcher = jest.fn(async () => new Response(JSON.stringify({ acknowledge: 'success', response: {} }), { status: 200 })) as any;
    expect((await svc.send({ tenantId: 't', to: '0911234567', text: 'x', purpose: 'test', test: true })).status).toBe('sent');
    settings.enabled = true;
    await svc.send({ tenantId: 't', to: '0911234567', text: 'x', purpose: 'p' });
    expect(await svc.send({ tenantId: 't', to: '0911234567', text: 'x', purpose: 'p' })).toMatchObject({ status: 'skipped', error: expect.stringMatching(/daily limit of 2/) });
    rows.length = 0;
    svc.timeoutMs = 20;
    svc.fetcher = jest.fn((_u: unknown, init: any) => new Promise((_r, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))))) as any;
    expect(await svc.send({ tenantId: 't', to: '0911234567', text: 'x', purpose: 'p' })).toMatchObject({ status: 'failed', error: expect.stringMatching(/did not answer within/) });
  });
});
