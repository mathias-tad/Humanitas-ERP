import { BadRequestException } from '@nestjs/common';
import { VoipCompanionService } from './voip.companion.service';

describe('VoipCompanionService (Stage 1)', () => {
  const tenantId = '11111111-1111-1111-1111-111111111111';
  const userId = '22222222-2222-2222-2222-222222222222';
  const ctx = {
    tenantId,
    user: { sub: userId, role: 'admin', permissions: ['view_calls', 'create_calls', 'edit_calls', 'view_all_companies', 'view_all_branches'] },
    companyHeader: undefined,
    branchHeader: undefined,
  } as any;

  it('generates a QR pairing payload and confirms pairing with WS notification', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('INSERT INTO voip_companion_pairings')) {
        return [{ id: 'p-1', pairing_code: 'abc123', expires_at: new Date(Date.now() + 600_000).toISOString(), created_at: new Date().toISOString() }];
      }
      if (sql.includes('SELECT * FROM voip_companion_pairings')) {
        return [{ id: 'p-1', user_id: userId, pairing_code: 'abc123' }];
      }
      if (sql.includes('UPDATE voip_companion_pairings SET')) {
        return [{ id: 'p-1', user_id: userId, device_name: 'Pixel 8', platform: 'android', is_active: true }];
      }
      return [];
    });
    const emit = jest.fn();
    const svc = new VoipCompanionService(
      { getTenantConnectionById: async () => ({ query }) } as any,
      { matchByPhone: jest.fn(), createCall: jest.fn(), saveRecording: jest.fn() } as any,
      { server: { to: () => ({ emit }) } } as any,
    );

    const start = await svc.startPairing(ctx);
    expect(start.pairing_code).toBe('abc123');
    expect(JSON.parse(start.qr_payload).type).toBe('humanitas_voip_pair');

    const confirmed = await svc.confirmPairing(ctx, {
      pairing_code: 'abc123',
      device_name: 'Pixel 8',
      platform: 'android',
      wifi_only_upload: true,
    });
    expect(confirmed.device_name).toBe('Pixel 8');
    expect(emit).toHaveBeenCalledWith('voip:companion_paired', expect.objectContaining({ pairing: confirmed }));
  });

  it('rejects expired or unknown pairing codes', async () => {
    const svc = new VoipCompanionService(
      { getTenantConnectionById: async () => ({ query: jest.fn(async () => []) }) } as any,
      {} as any,
    );
    await expect(svc.confirmPairing(ctx, { pairing_code: 'bad' })).rejects.toThrow(BadRequestException);
  });

  it('emits voip:screen_pop on companion call event and pushes click-to-call to paired phone', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM voip_companion_pairings')) {
        return [{ id: 'p-1', device_name: 'Galaxy S24', platform: 'android', device_token: 'fcm-1' }];
      }
      return [];
    });
    const emit = jest.fn();
    const sendPushToUser = jest.fn(async () => ({ sent: 1, failed: 0, totalTokens: 1 }));
    const callsService = {
      matchByPhone: jest.fn(async () => ({ contact_id: 'c-1', contact_name: 'Abebe', entity_type: 'contact', entity_id: 'c-1', entity_label: 'Abebe' })),
      createCall: jest.fn(async (_c, dto) => ({ id: 'call-1', ...dto })),
      saveRecording: jest.fn(async () => ({ id: 'rec-1' })),
    };

    const svc = new VoipCompanionService(
      { getTenantConnectionById: async () => ({ query }) } as any,
      callsService as any,
      { server: { to: () => ({ emit }) } } as any,
      { sendPushToUser } as any,
    );

    const evt = await svc.handleCompanionCallEvent(ctx, {
      phone_number: '0911000000',
      direction: 'inbound',
      status: 'ringing',
    });
    expect(evt.match.contact_name).toBe('Abebe');
    expect(emit).toHaveBeenCalledWith('voip:screen_pop', expect.objectContaining({ phone_number: '+251911000000' }));

    const dial = await svc.dialOnPairedPhone(ctx, { phone_number: '+251911000000' });
    expect(dial.ok).toBe(true);
    expect(emit).toHaveBeenCalledWith('voip:companion_dial', expect.objectContaining({ phone_number: '+251911000000' }));
    expect(sendPushToUser).toHaveBeenCalled();
  });

  it('imports built-in call-recorder file matched by phone number and time window', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM voip_calls vc')) return [{ id: 'call-matched' }];
      return [];
    });
    const saveRecording = jest.fn(async () => ({ id: 'rec-99' }));
    const svc = new VoipCompanionService(
      { getTenantConnectionById: async () => ({ query }) } as any,
      { saveRecording, createCall: jest.fn() } as any,
    );

    const res = await svc.importCompanionRecording(ctx, {
      phone_number: '0911000000',
      started_at: '2026-12-29T06:00:00Z',
      audio_base64: Buffer.from('fake-audio').toString('base64'),
      source: 'android_recorder',
    });
    expect(res.call_id).toBe('call-matched');
    expect(res.recording_id).toBe('rec-99');
  });
});
