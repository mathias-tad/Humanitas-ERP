import { VoipAnalyticsAiService } from './voip.analytics-ai.service';

describe('VoipAnalyticsAiService (Stages 7 & 8)', () => {
  const tenantId = '11111111-1111-1111-1111-111111111111';
  const ctx = {
    tenantId,
    user: { sub: '22222222-2222-2222-2222-222222222222', role: 'admin', permissions: ['view_voip_reports', 'view_all_companies', 'view_all_branches'] },
    companyHeader: undefined,
    branchHeader: undefined,
  } as any;

  it('aggregates usage metering per provider, recording storage, and AI minutes', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('FROM voip_calls')) {
        return [
          { provider: 'twilio', calls: 12, minutes: '45.50', total_cost: '1.2500', ai_minutes: '10.00' },
          { provider: 'sip_webrtc', calls: 8, minutes: '20.00', total_cost: '0.0000', ai_minutes: '0.00' },
        ];
      }
      return [{ recording_count: 5, recording_bytes: 2048000 }];
    });
    const svc = new VoipAnalyticsAiService({ getTenantConnectionById: async () => ({ query }) } as any);
    const m = await svc.getMetering(ctx);
    expect(m.total_minutes).toBe(65.5);
    expect(m.total_ai_minutes).toBe(10);
    expect(m.total_cost).toBe(1.25);
    expect(m.recording_bytes).toBe(2048000);
  });

  it('computes FCR and abandonment KPIs', async () => {
    const query = jest.fn(async () => [{ answered: 20, abandoned: 2, total: 25, fcr_resolved: 17 }]);
    const svc = new VoipAnalyticsAiService({ getTenantConnectionById: async () => ({ query }) } as any);
    const k = await svc.getExtendedKpis(ctx);
    expect(k.fcr_percent).toBe(85);
    expect(k.abandonment_percent).toBe(8);
  });

  it('stores post-call AI summary/sentiment and returns copilot guidance', async () => {
    const record = jest.fn(async () => {});
    const query = jest.fn(async (sql: string) => {
      if (sql.includes('SELECT * FROM voip_calls')) {
        return [{ id: 'call-1', contact_id: 'c-1', direction: 'inbound', duration_seconds: 120 }];
      }
      return [{ id: 'call-1', ai_summary: 'Customer asked about delivery ETA', ai_sentiment: 'positive' }];
    });
    const svc = new VoipAnalyticsAiService({ getTenantConnectionById: async () => ({ query }) } as any, { record } as any);
    const saved = await svc.saveAiInsights(ctx, 'call-1', {
      transcript: 'Hello, checking delivery ETA for order 1002.',
      summary: 'Customer asked about delivery ETA',
      sentiment: 'positive',
      action_items: ['Send tracking link'],
    });
    expect(saved.ai_sentiment).toBe('positive');
    expect(record).toHaveBeenCalled();

    const guide = svc.getCopilotGuidance('Where is my delivery order?');
    expect(guide.suggestions[0]).toContain('Delivery ETA');
  });
});
