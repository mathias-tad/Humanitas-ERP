import { BadRequestException } from '@nestjs/common';
import { VoipContactCenterService } from './voip.contact-center.service';

describe('VoipContactCenterService (Stage 5)', () => {
  const tenantId = '11111111-1111-1111-1111-111111111111';
  const ctx = {
    tenantId,
    user: { sub: '22222222-2222-2222-2222-222222222222', role: 'admin', permissions: ['view_contact_center', 'monitor_calls', 'view_all_companies', 'view_all_branches'] },
    companyHeader: undefined,
    branchHeader: undefined,
  } as any;

  it('computes wallboard SLA and agent counts', async () => {
    const query = jest.fn(async () => [{ answered: 10, within_sla: 8, longest_waiting_seconds: 12 }]);
    const svc = new VoipContactCenterService(
      { getTenantConnectionById: async () => ({ query }) } as any,
      {
        getContactCenterBoard: async () => ({
          agents: [{ state: 'available' }, { state: 'busy' }],
          waiting_calls: [],
          today: { answered_today: 10, missed_today: 1, abandoned_today: 0, avg_wait_seconds: 9, avg_handle_seconds: 120 },
        }),
      } as any,
    );
    const wb = await svc.getWallboard(ctx);
    expect(wb.sla_percent).toBe(80);
    expect(wb.agent_counts.available).toBe(1);
    expect(wb.agent_counts.busy).toBe(1);
  });

  it('supports supervisor listen/whisper/barge on active calls and rejects ended calls', async () => {
    const emit = jest.fn();
    const svc = new VoipContactCenterService(
      { getTenantConnectionById: async () => ({ query: jest.fn() }) } as any,
      {
        getCall: jest
          .fn()
          .mockResolvedValueOnce({ id: 'c-1', status: 'in_progress', user_id: 'agent-1' })
          .mockResolvedValueOnce({ id: 'c-2', status: 'answered', user_id: 'agent-1' }),
      } as any,
      { server: { to: () => ({ emit }) } } as any,
    );
    const mon = await svc.monitorCall(ctx, 'c-1', { mode: 'whisper' });
    expect(mon.ok).toBe(true);
    expect(emit).toHaveBeenCalledWith('voip:supervisor_monitor', expect.objectContaining({ mode: 'whisper' }));
    await expect(svc.monitorCall(ctx, 'c-2', { mode: 'barge' })).rejects.toThrow(BadRequestException);
  });

  it('skips DNC numbers when dialing next campaign lead', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM voip_campaigns')) return [{ id: 'camp-1', name: 'Renewal', mode: 'power' }];
      if (sql.includes('FROM voip_campaign_leads')) return [{ id: 'lead-1', phone_number: '+251911000000', normalized_number: '+251911000000' }];
      if (sql.includes('FROM voip_dnc_list')) return [{ '?column?': 1 }];
      return [];
    });
    const createCall = jest.fn();
    const svc = new VoipContactCenterService(
      { getTenantConnectionById: async () => ({ query }) } as any,
      { createCall } as any,
    );
    const res = await svc.dialNextCampaignLead(ctx, 'camp-1');
    expect(res.dnc_skipped).toBe(true);
    expect(createCall).not.toHaveBeenCalled();
  });
});
