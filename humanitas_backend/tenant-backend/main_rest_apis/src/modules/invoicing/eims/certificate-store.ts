import type { Queryable } from '../../../common/records/record-scope';
import type { CertInfo } from './certificates';

type Row = Record<string, any>;

/**
 * Makes a certificate the one in use: the one before it becomes the backup (kept with its key, still
 * usable while valid), older backups are retired, and the settings sign in with the new one. Runs in
 * the caller's transaction.
 */
export async function activateCertificate(
  m: Queryable, settings: Row, certId: string, userId: string | null,
): Promise<void> {
  const company = settings.company_id ?? null;
  const [cert] = await m.query(`SELECT * FROM eims_certificates WHERE id = $1 AND company_id IS NOT DISTINCT FROM $2 FOR UPDATE`, [certId, company]);
  if (!cert) throw new Error('That certificate was not found');
  if (!cert.certificate_pem || !cert.private_key_enc) throw new Error('That certificate has no installed certificate and key');
  await m.query(`UPDATE eims_certificates SET status = 'retired', retired_at = now(), updated_at = now()
                  WHERE company_id IS NOT DISTINCT FROM $1 AND status = 'backup' AND id <> $2`, [company, certId]);
  await m.query(`UPDATE eims_certificates SET status = 'backup', updated_at = now()
                  WHERE company_id IS NOT DISTINCT FROM $1 AND status = 'active' AND id <> $2`, [company, certId]);
  await m.query(`UPDATE eims_certificates SET status = 'active', activated_at = now(), activated_by = $2, retired_at = NULL, updated_at = now() WHERE id = $1`,
    [certId, userId]);
  await m.query(
    `UPDATE eims_settings SET certificate_id = $1, private_key_enc = $2, key_passphrase_enc = $3, certificate_pem = $4, certificate_subject = $5,
            certificate_expires_at = $6, updated_by = $7, updated_at = now()
      WHERE id = $8`,
    [certId, cert.private_key_enc, cert.key_passphrase_enc, cert.certificate_pem, String(cert.certificate_subject ?? '').slice(0, 255), cert.expires_at,
      userId, settings.id],
  );
}

/** The certificate fields stored for an installed certificate. */
export function installedFields(leaf: CertInfo, cas: CertInfo[]): Row {
  return {
    certificate_pem: leaf.pem,
    chain_pem: cas.map((c) => c.pem).join('') || null,
    certificate_subject: leaf.subjectText.slice(0, 500),
    certificate_issuer: leaf.issuerText.slice(0, 500),
    certificate_serial: leaf.serial.slice(0, 80),
    fingerprint_sha256: leaf.fingerprint.slice(0, 100),
    valid_from: leaf.validFrom,
    expires_at: leaf.validTo,
    key_bits: leaf.keyBits,
  };
}
