import { MrpReportsService } from './reports.service';

/** Manufacturing reports: every query they send (overview gave 500 on a column that does not exist). */
describe('MrpReportsService', () => {
  function setup() {
    const sql: string[] = [];
    const conn = {
      query: jest.fn(async (q: string) => {
        sql.push(q);
        if (/FROM companies|FROM user_company|FROM users/i.test(q)) return [];
        return [{}];
      }),
    };
    const svc = new MrpReportsService({ getTenantConnectionById: jest.fn(async () => conn) } as never);
    return { svc, sql };
  }

  it('the overview and the work-center load filter work centers by their active flag', async () => {
    const { svc, sql } = setup();
    const ctx = { tenantId: 't' } as never;
    await svc.overview(ctx);
    await svc.workCenterLoad(ctx, {} as never);
    const wc = sql.filter((q) => /FROM mrp_work_centers wc/.test(q));
    expect(wc.length).toBeGreaterThan(0);
    for (const q of wc) {
      expect(q).not.toMatch(/wc\.status/);
      expect(q).toMatch(/wc\.active = TRUE/);
    }
  });
});
