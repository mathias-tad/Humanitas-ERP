import { SECRET_COLUMN, SKIPPED_TABLES } from './eims-exports.service';

describe('e-invoicing exports leave secrets out', () => {
  it.each(['password_hash', 'client_secret_enc', 'api_key_enc', 'private_key_enc', 'key_passphrase_enc', 'biometric_pin', 'pos_pin_hash',
    'refresh_token', 'code_hash', 'auth_header', 'totp_secret', 'mfa_enabled', 'smtp_pass'])('drops %s', (c) => {
    expect(SECRET_COLUMN.test(c)).toBe(true);
  });

  it.each(['name', 'tin', 'amount_total', 'irn', 'certificate_pem', 'pinned', 'spin_count', 'shipping_address', 'company_id', 'passing_score'])('keeps %s', (c) => {
    expect(SECRET_COLUMN.test(c)).toBe(false);
  });

  it('skips session and one-time code tables', () => {
    expect(SKIPPED_TABLES.test('eims_credential_codes')).toBe(true);
    expect(SKIPPED_TABLES.test('refresh_tokens')).toBe(true);
    expect(SKIPPED_TABLES.test('invoices')).toBe(false);
  });
});
