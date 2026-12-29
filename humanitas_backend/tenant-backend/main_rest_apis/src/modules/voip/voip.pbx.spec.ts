import { GsmGatewayAdapter, getTelephonyAdapter } from './voip.adapters';
import { VoipPbxService } from './voip.pbx.service';

describe('VoipPbxService & GSM Gateway (Stage 2)', () => {
  const tenantId = '11111111-1111-1111-1111-111111111111';
  const ctx = {
    tenantId,
    user: { sub: '22222222-2222-2222-2222-222222222222', role: 'admin', permissions: ['view_calls', 'view_all_companies', 'view_all_branches'] },
    companyHeader: undefined,
    branchHeader: undefined,
  } as any;

  it('evaluates IVR against Ethiopian holidays and DTMF branches', async () => {
    const ivrRow = {
      id: 'ivr-1',
      company_id: null,
      branch_id: null,
      default_language: 'am',
      prompts: { am: 'እንኳን ደህና መጡ', en: 'Welcome' },
      nodes: [{ dtmf: '1', label: 'Sales', action: 'queue', target: 'q-sales' }],
      business_hours: { mon: { start: '08:00', end: '17:00', enabled: true } },
      respect_ethiopian_holidays: true,
      after_hours_action: { type: 'voicemail' },
    };

    const holidayQuery = jest.fn(async (sql: string) => {
      if (sql.includes('FROM voip_ivrs')) return [ivrRow];
      if (sql.includes('FROM holidays')) return [{ id: 'h-1', name: 'Enkutatash' }];
      return [];
    });
    const svcHoliday = new VoipPbxService({ getTenantConnectionById: async () => ({ query: holidayQuery }) } as any);
    const holidayRes = await svcHoliday.evaluateIvr(ctx, 'ivr-1', { at: '2026-09-11T10:00:00Z' });
    expect(holidayRes.open).toBe(false);
    expect(holidayRes.reason).toContain('Enkutatash');

    const openQuery = jest.fn(async (sql: string) => {
      if (sql.includes('FROM voip_ivrs')) return [ivrRow];
      return [];
    });
    const svcOpen = new VoipPbxService({ getTenantConnectionById: async () => ({ query: openQuery }) } as any);
    const openRes = await svcOpen.evaluateIvr(ctx, 'ivr-1', {
      at: '2026-12-28T10:00:00Z',
      language: 'en',
      dtmf: '1',
    });
    expect(openRes.open).toBe(true);
    expect(openRes.prompt).toBe('Welcome');
    expect(openRes.node?.target).toBe('q-sales');
  });

  it('routes skills-based queue to highest skill-matching available agent', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM voip_queues')) {
        return [{ id: 'q-1', required_skills: ['amharic', 'billing'], member_user_ids: [] }];
      }
      if (sql.includes('FROM voip_extensions')) {
        return [
          { user_id: 'u-1', extension: '101', skills: ['amharic'], agent_state: 'available', state_updated_at: '2026-12-29T08:00:00Z' },
          { user_id: 'u-2', extension: '102', skills: ['amharic', 'billing'], agent_state: 'available', state_updated_at: '2026-12-29T08:05:00Z' },
        ];
      }
      return [];
    });
    const svc = new VoipPbxService({ getTenantConnectionById: async () => ({ query }) } as any);
    const routed = await svc.routeQueueToBestAgent(ctx, 'q-1');
    expect(routed.selected_agent?.user_id).toBe('u-2');
    expect(routed.selected_agent?.skill_match_count).toBe(2);
  });

  it('creates voicemail and emits voip.call.ended hook for AI transcription', async () => {
    const notify = jest.fn(async () => {});
    const query = jest.fn(async () => [{ id: 'vm-1', from_number: '+251911000000', transcript: 'Please call back' }]);
    const svc = new VoipPbxService(
      { getTenantConnectionById: async () => ({ query }) } as any,
      { notify } as any,
    );
    const vm = await svc.createVoicemail(ctx, { from_number: '+251911000000', transcript: 'Please call back' });
    expect(vm.id).toBe('vm-1');
    expect(notify).toHaveBeenCalledWith('voip.call.ended', expect.objectContaining({ tenantId, status: 'voicemail' }));
  });

  it('provides GSM gateway adapter setup steps and testConnection', async () => {
    const adapter = getTelephonyAdapter('gsm_gateway');
    expect(adapter).toBeInstanceOf(GsmGatewayAdapter);
    const bad = await adapter.testConnection({ provider: 'gsm_gateway' }, fetch);
    expect(bad.ok).toBe(false);
    const ok = await adapter.testConnection({ provider: 'gsm_gateway', outboundProxy: 'https://gsm.local' }, fetch);
    expect(ok.ok).toBe(true);
    expect(GsmGatewayAdapter.SETUP_STEPS.length).toBeGreaterThanOrEqual(3);
  });
});
