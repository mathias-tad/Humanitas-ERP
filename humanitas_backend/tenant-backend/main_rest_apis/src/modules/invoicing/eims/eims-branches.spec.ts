import 'reflect-metadata';
import type { DatabaseService } from '../../database/database.service';
import { EimsService, BRANCH_FIELDS } from './eims.service';
import { MorClient } from './mor.client';
import type { EimsSecrets } from './eims.secrets';

const eims = new EimsService({} as DatabaseService, {} as EimsSecrets, new MorClient({ post: jest.fn() } as never));
const company = {
  company_id: 'c1', seller_tin: '0000000001', seller_legal_name: 'Acme Trading PLC', seller_vat_number: '1234567',
  seller_region: '13', seller_city: 'Addis Ababa', seller_sub_tin: null, auto_send_pos: true, client_id_enc: 'x', system_number: 'SYS0000001',
};

describe('E-invoicing per company and branch', () => {
  it('a branch overrides only its address, sub-TIN, trade name, contact, tax center and auto-send', () => {
    const out = eims.withBranch(company, {
      seller_city: 'Hawassa', seller_region: '14', seller_sub_tin: '0000000001001', seller_phone: '', auto_send_pos: false,
      // A branch row can never change these, even if a value were there.
      seller_tin: '9999999999', seller_legal_name: 'Other', client_id_enc: 'y', system_number: 'X',
    });
    expect(out).toMatchObject({ seller_city: 'Hawassa', seller_region: '14', seller_sub_tin: '0000000001001', auto_send_pos: false,
      seller_tin: '0000000001', seller_legal_name: 'Acme Trading PLC', seller_vat_number: '1234567', client_id_enc: 'x', system_number: 'SYS0000001' });
    expect(BRANCH_FIELDS).not.toContain('seller_tin' as never);
  });

  it('an empty or missing branch value keeps the company value, and null auto-send keeps the company choice', () => {
    expect(eims.withBranch(company, { seller_city: null, seller_phone: '', auto_send_pos: null })).toEqual(company);
    expect(eims.withBranch(company, null)).toBe(company);
  });

  it('a company reads only its own settings; the shared row counts only in a single-company tenant', async () => {
    const query = jest.fn(async () => []);
    await eims.settingsRow({ query } as never, 'c2');
    const sql = String((query.mock.calls[0] as unknown[])[0]);
    expect(sql).toMatch(/company_id IS NOT DISTINCT FROM \$1/);
    expect(sql).toMatch(/company_id IS NULL AND \(SELECT count\(\*\) FROM companies WHERE COALESCE\(is_active, true\)\) <= 1/);
  });

  it('auto-send follows the branch choice over the company one, only for POS documents', async () => {
    const conn = { query: jest.fn(async (sql: string, p: unknown[]) => (/FROM eims_branch_settings/.test(sql) && p[0] === 'b-off' ? [{ auto_send_pos: false }] : [])) };
    expect(await eims.autoSendFor(conn as never, company, 'b-off', 'pos_order')).toBe(false);
    expect(await eims.autoSendFor(conn as never, company, 'b-any', 'pos_order')).toBe(true);
    expect(await eims.autoSendFor(conn as never, company, 'b-any', 'sale_order')).toBe(false);
  });
});
