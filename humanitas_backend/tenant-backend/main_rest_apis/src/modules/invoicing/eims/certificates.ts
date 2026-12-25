import * as crypto from 'crypto';

/**
 * Reading what INSA sends back: a PEM file with the company's certificate and, usually, the INSA
 * Issuing CA and the Ethiopian National Root CA after it. Every certificate in the file is read
 * (not only the first), the company's is found, and the chain, the key, the TIN, the system number
 * and the dates are checked before it is used to sign in to MoR.
 */

export interface CertInfo {
  pem: string;
  subject: Record<string, string>;
  issuer: Record<string, string>;
  subjectText: string;
  issuerText: string;
  serial: string;
  fingerprint: string;
  validFrom: string;
  validTo: string;
  isCa: boolean;
  keyBits: number;
  x509: crypto.X509Certificate;
}

/** "C=ET\nO=..." -> { C: 'ET', O: '...' } (Node prints one attribute per line). */
function dn(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

export function certInfo(pem: string): CertInfo {
  const x509 = new crypto.X509Certificate(pem);
  return {
    pem: x509.toString(),
    subject: dn(x509.subject),
    issuer: dn(x509.issuer),
    subjectText: x509.subject.split('\n').join(', '),
    issuerText: x509.issuer.split('\n').join(', '),
    serial: x509.serialNumber,
    fingerprint: x509.fingerprint256,
    validFrom: new Date(x509.validFrom).toISOString(),
    validTo: new Date(x509.validTo).toISOString(),
    isCa: x509.ca,
    keyBits: x509.publicKey.asymmetricKeyDetails?.modulusLength ?? 0,
    x509,
  };
}

/** Every certificate in a PEM file, in file order. */
export function readCertificates(text: string): CertInfo[] {
  const blocks = String(text ?? '').match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? [];
  return blocks.map((b) => {
    try {
      return certInfo(b);
    } catch {
      throw new Error('A certificate in the file cannot be read');
    }
  });
}

/** INSA's PKI: the issuing CA and the root are both the Information Network Security Administration. */
export const INSA_ORGANIZATION = 'Information Network Security Administration';

export interface ChainCheck {
  leaf: CertInfo | null;
  cas: CertInfo[];
  /** What stops the certificate being used. */
  problems: string[];
  /** Worth knowing, does not stop it. */
  notes: string[];
}

/**
 * Checks an uploaded certificate file against the private key it should belong to:
 *  - it holds the company's certificate (not a CA), RSA 2048 or more;
 *  - the certificate belongs to the key;
 *  - its CN is the TIN and its serialNumber the system number;
 *  - it is valid now (not expired, not before its start);
 *  - it was issued by INSA: by a CA certificate in the file (checked signature) or, when only the
 *    company's certificate was given, at least named as issued by INSA;
 *  - every CA certificate in the file is itself valid now.
 */
export function checkChain(
  text: string,
  opts: { keyPem: string | null; passphrase?: string | null; tin: string | null; systemNumber: string | null; now?: Date; requireInsa?: boolean },
): ChainCheck {
  const now = opts.now ?? new Date();
  const problems: string[] = [];
  const notes: string[] = [];
  if (/PRIVATE KEY-----/.test(text)) problems.push('The file contains a private key. Upload only the certificate INSA sent; the key never leaves the system.');
  let certs: CertInfo[];
  try {
    certs = readCertificates(text);
  } catch (e) {
    return { leaf: null, cas: [], problems: [...problems, (e as Error).message], notes };
  }
  if (!certs.length) return { leaf: null, cas: [], problems: [...problems, 'No certificate found (-----BEGIN CERTIFICATE-----)'], notes };
  let key: crypto.KeyObject | null = null;
  if (opts.keyPem) {
    try {
      key = crypto.createPrivateKey(opts.passphrase ? { key: opts.keyPem, passphrase: opts.passphrase } : { key: opts.keyPem });
    } catch {
      problems.push('The private key cannot be read');
    }
  }
  const leaves = certs.filter((c) => !c.isCa);
  const leaf = (key && leaves.find((c) => c.x509.checkPrivateKey(key!))) || leaves[0] || null;
  const cas = certs.filter((c) => c !== leaf);
  if (!leaf) return { leaf: null, cas, problems: [...problems, 'The file only has CA certificates, not the company\'s certificate'], notes };

  if (!key) problems.push('There is no private key for this certificate: generate the request here, or enter the key that made it');
  else if (!leaf.x509.checkPrivateKey(key)) problems.push('This certificate does not belong to the private key of the request');
  if (leaf.keyBits < 2048) problems.push(`The certificate key is ${leaf.keyBits} bits; at least 2048 are needed`);
  if (opts.tin && leaf.subject.CN !== opts.tin) problems.push(`The certificate is for ${leaf.subject.CN ?? 'no TIN'}, not the seller TIN ${opts.tin}`);
  if (opts.systemNumber && leaf.subject.serialNumber && leaf.subject.serialNumber !== opts.systemNumber) {
    problems.push(`The certificate is for system ${leaf.subject.serialNumber}, not ${opts.systemNumber}`);
  }
  if (Date.parse(leaf.validTo) <= now.getTime()) problems.push(`The certificate expired on ${leaf.validTo.slice(0, 10)}`);
  if (Date.parse(leaf.validFrom) > now.getTime()) problems.push(`The certificate is only valid from ${leaf.validFrom.slice(0, 10)}`);

  const issuer = cas.find((ca) => leaf.x509.checkIssued(ca.x509));
  const insa = (d: Record<string, string>) => (d.O ?? '').toLowerCase() === INSA_ORGANIZATION.toLowerCase();
  if (issuer) {
    if (!leaf.x509.verify(issuer.x509.publicKey)) problems.push(`The certificate is not signed by ${issuer.subject.CN ?? 'its issuer'}`);
    if (opts.requireInsa !== false && !insa(issuer.subject)) problems.push(`It was issued by ${issuer.subjectText}, not by INSA`);
  } else if (cas.length) {
    problems.push(`None of the CA certificates in the file issued it (issuer: ${leaf.issuerText})`);
  } else {
    if (opts.requireInsa !== false && !insa(leaf.issuer)) problems.push(`It was issued by ${leaf.issuerText}, not by INSA`);
    notes.push('Only the company certificate was uploaded; the INSA CA certificates were not in the file, so the issuer was checked by name.');
  }
  for (const ca of cas) {
    if (Date.parse(ca.validTo) <= now.getTime()) problems.push(`The CA certificate ${ca.subject.CN ?? ca.subjectText} expired on ${ca.validTo.slice(0, 10)}`);
    const parent = cas.find((p) => p !== ca && ca.x509.checkIssued(p.x509));
    if (parent && !ca.x509.verify(parent.x509.publicKey)) problems.push(`The CA certificate ${ca.subject.CN} is not signed by ${parent.subject.CN}`);
  }
  const days = Math.floor((Date.parse(leaf.validTo) - now.getTime()) / 86_400_000);
  if (days >= 0 && days <= 30) notes.push(`It expires in ${days} day${days === 1 ? '' : 's'} (${leaf.validTo.slice(0, 10)}).`);
  return { leaf, cas, problems, notes };
}

/** Days until expiry (negative once expired). */
export function daysLeft(expiresAt: string | Date | null | undefined, now = new Date()): number | null {
  if (!expiresAt) return null;
  const t = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  return Math.floor((t - now.getTime()) / 86_400_000);
}

/** The warnings before expiry; once expired, a warning every day. */
export const EXPIRY_THRESHOLDS = [30, 14, 7, 1] as const;

/**
 * Which warning is due now, given the last one sent: the smallest threshold reached that has not
 * been sent, or 'expired' once a day after expiry. null when nothing is due.
 */
export function expiryAlertDue(days: number | null, lastThreshold: number | null, lastExpiredAlertOn: string | null, today: string): number | 'expired' | null {
  if (days === null) return null;
  if (days < 0) return lastExpiredAlertOn === today ? null : 'expired';
  const reached = EXPIRY_THRESHOLDS.filter((t) => days <= t);
  if (!reached.length) return null;
  const smallest = Math.min(...reached);
  return lastThreshold !== null && lastThreshold <= smallest ? null : smallest;
}
