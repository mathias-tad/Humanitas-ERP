import * as crypto from 'crypto';
import { checkChain, daysLeft, expiryAlertDue, readCertificates } from './certificates';
import { csrProblems, generateKeyAndCsr, readCsr, subjectProblem } from './csr';
import { INSA_REQUEST_TYPE_LABELS, csrFileName, formFileName, insaDetailsProblem, insaEmail, requestFormPdf } from './insa-request';
import { companyCert, insaChain, makeCert } from './test-certificates';

const SUBJECT = { tin: '0012345678', systemNumber: 'SYS0000001', organization: 'Example Trading', department: 'Example Trading Head Office', email: 'contact@example.et' };

describe('INSA certificate request (CSR)', () => {
  const { keyPem, csrPem } = generateKeyAndCsr(SUBJECT);

  it('is RSA 2048, signed with SHA-256 by its key, subject CN=TIN, serialNumber=system, O, OU, C=ET, and carries the contact email', () => {
    const i = readCsr(csrPem);
    expect(i.subject).toEqual({ C: 'ET', O: 'Example Trading', OU: 'Example Trading Head Office', serialNumber: 'SYS0000001', CN: '0012345678' });
    expect(i.emails).toEqual(['contact@example.et']);
    expect(i.keyBits).toBe(2048);
    expect(i.signatureAlgorithm).toBe('SHA256 with RSA');
    expect(i.signatureValid).toBe(true);
    expect(crypto.createPrivateKey(keyPem).asymmetricKeyDetails?.modulusLength).toBe(2048);
    expect(csrPem).not.toMatch(/PRIVATE KEY/);
    expect(csrProblems(csrPem, keyPem, SUBJECT)).toEqual([]);
  });

  it('finds what would make INSA refuse it before it is sent', () => {
    const other = generateKeyAndCsr(SUBJECT).keyPem;
    expect(csrProblems(csrPem, other, SUBJECT)).toContain('The request does not belong to the stored private key');
    expect(csrProblems(csrPem, keyPem, { ...SUBJECT, tin: '1111111111' })).toContain('The CN is 0012345678, not the TIN 1111111111');
    expect(csrProblems(csrPem, keyPem, { ...SUBJECT, systemNumber: 'ABC' })[0]).toMatch(/serialNumber is SYS0000001/);
    expect(csrProblems(csrPem, keyPem, { ...SUBJECT, email: 'other@x.et' })[0]).toMatch(/contact email other@x.et/);
    expect(csrProblems(`${csrPem}${keyPem}`, keyPem, SUBJECT)[0]).toMatch(/contains a private key/);
    // A tampered request no longer verifies.
    const b64 = csrPem.split('\n').slice(1, -2).join('');
    const der = Buffer.from(b64, 'base64');
    der[60] ^= 0x01;
    const tampered = `-----BEGIN CERTIFICATE REQUEST-----\n${der.toString('base64')}\n-----END CERTIFICATE REQUEST-----\n`;
    expect(csrProblems(tampered, keyPem, SUBJECT).join(' ')).toMatch(/not correctly signed|cannot be read|CN|serialNumber/);
    expect(subjectProblem({ ...SUBJECT, tin: '123' })).toMatch(/10 digits/);
    expect(subjectProblem({ ...SUBJECT, email: 'nope' })).toMatch(/email/);
    expect(subjectProblem({ ...SUBJECT, department: '' })).toMatch(/OU/);
  });
});

describe('the certificate INSA sends back', () => {
  const { keyPem } = generateKeyAndCsr(SUBJECT);
  const { root, issuing } = insaChain();
  const leaf = companyCert(keyPem, issuing, SUBJECT.tin, SUBJECT.systemNumber);
  const opts = { keyPem, tin: SUBJECT.tin, systemNumber: SUBJECT.systemNumber };

  it('reads every certificate in the file, finds the company one and checks the chain up to INSA', () => {
    const file = `${leaf}${issuing.pem}${root.pem}`;
    expect(readCertificates(file)).toHaveLength(3);
    const c = checkChain(file, opts);
    expect(c.problems).toEqual([]);
    expect(c.leaf?.subject.CN).toBe(SUBJECT.tin);
    expect(c.cas.map((x) => x.subject.CN)).toEqual(['INSA Issuing CA', 'Ethiopian National Root CA']);
    // The order in the file does not matter.
    expect(checkChain(`${root.pem}${issuing.pem}${leaf}`, opts).leaf?.subject.CN).toBe(SUBJECT.tin);
    // Only the company certificate: the issuer is checked by name.
    const alone = checkChain(leaf, opts);
    expect(alone.problems).toEqual([]);
    expect(alone.notes[0]).toMatch(/issuer was checked by name/);
  });

  it('refuses a certificate for another key, TIN or system, an expired one, a forged chain or a file with a private key', () => {
    const other = generateKeyAndCsr(SUBJECT).keyPem;
    expect(checkChain(leaf, { ...opts, keyPem: other }).problems).toContain('This certificate does not belong to the private key of the request');
    expect(checkChain(leaf, { ...opts, tin: '1111111111' }).problems[0]).toMatch(/not the seller TIN 1111111111/);
    expect(checkChain(leaf, { ...opts, systemNumber: 'OTHER' }).problems[0]).toMatch(/system SYS0000001, not OTHER/);
    const old = companyCert(keyPem, issuing, SUBJECT.tin, SUBJECT.systemNumber, { notBefore: new Date('2026-09-04'), notAfter: new Date('2026-12-03') });
    expect(checkChain(old, { ...opts, now: new Date('2026-12-25') }).problems).toContain('The certificate expired on 2026-12-03');
    const fake = insaChain('Someone Else');
    const fakeLeaf = companyCert(keyPem, fake.issuing, SUBJECT.tin, SUBJECT.systemNumber);
    expect(checkChain(`${fakeLeaf}${fake.issuing.pem}`, opts).problems[0]).toMatch(/not by INSA/);
    // Issued by a CA that is not in the file, but the file has (other) CA certificates.
    expect(checkChain(`${fakeLeaf}${issuing.pem}`, opts).problems[0]).toMatch(/None of the CA certificates in the file issued it/);
    expect(checkChain(`${leaf}${keyPem}`, opts).problems[0]).toMatch(/contains a private key/);
    expect(checkChain('nothing here', opts).problems).toContain('No certificate found (-----BEGIN CERTIFICATE-----)');
    expect(checkChain(`${issuing.pem}${root.pem}`, opts).problems.join(' ')).toMatch(/only has CA certificates/);
    const weak = makeCert({ subject: [['C', 'ET'], ['CN', SUBJECT.tin], ['serialNumber', SUBJECT.systemNumber]], issuer: issuing, bits: 1024 });
    expect(checkChain(weak.pem, { ...opts, keyPem: weak.key.export({ type: 'pkcs8', format: 'pem' }) as string }).problems.join(' ')).toMatch(/1024 bits/);
    // In the sandbox a test CA is accepted.
    expect(checkChain(`${fakeLeaf}${fake.issuing.pem}`, { ...opts, requireInsa: false }).problems).toEqual([]);
  });

  it('warns 30, 14, 7 and 1 day before expiry, once each, then every day once expired', () => {
    expect(daysLeft('2026-12-03T07:16:50Z', new Date('2026-12-25T00:00:00Z'))).toBe(-22);
    expect(expiryAlertDue(45, null, null, '2026-11-01')).toBeNull();
    expect(expiryAlertDue(30, null, null, '2026-11-03')).toBe(30);
    expect(expiryAlertDue(25, 30, null, '2026-11-08')).toBeNull();
    expect(expiryAlertDue(14, 30, null, '2026-11-19')).toBe(14);
    expect(expiryAlertDue(5, 14, null, '2026-11-28')).toBe(7);
    expect(expiryAlertDue(0, 7, null, '2026-12-03')).toBe(1);
    expect(expiryAlertDue(0, 1, null, '2026-12-03')).toBeNull();
    expect(expiryAlertDue(-1, 1, null, '2026-12-04')).toBe('expired');
    expect(expiryAlertDue(-1, 1, '2026-12-04', '2026-12-04')).toBeNull();
    expect(expiryAlertDue(-2, 1, '2026-12-04', '2026-12-05')).toBe('expired');
    // A new certificate starts its warnings again (the thresholds are per certificate).
    expect(expiryAlertDue(10, null, null, '2027-02-20')).toBe(14);
  });
});

describe('what goes to INSA', () => {
  const d = {
    requestType: 'renewal' as const, tin: '0012345678', systemNumber: 'SYS0000001', systemType: 'POS', organization: 'Example Trading',
    department: 'Example Trading Head Office', contactName: 'Example Admin', contactEmail: 'contact@example.et', contactPhone: '+251900000000',
    contactAddress: 'Addis Ababa', softwareSupplier: 'Humanitas ERP', currentSerial: '1A2B', date: new Date('2026-12-25T00:00:00Z'),
  };

  it('names the request type in the subject and lists the two attachments', () => {
    const e = insaEmail(d);
    expect(e.subject).toBe('Certificate Renewal - E-Invoice Certificate - TIN 0012345678 - System SYS0000001');
    expect(e.text).toContain('Request type: Certificate Renewal');
    expect(e.text).toContain(`1. Request Form (PDF): ${formFileName(d.tin, d.systemNumber)}`);
    expect(e.text).toContain(`2. CSR File: ${csrFileName(d.tin, d.systemNumber)}`);
    expect(csrFileName(d.tin, d.systemNumber)).toBe('0012345678_SYS0000001.csr');
    expect(insaEmail({ ...d, requestType: 'revocation' }).text).not.toContain('CSR File');
    expect(Object.values(INSA_REQUEST_TYPE_LABELS)).toEqual(['New Certificate', 'Certificate Renewal', 'Certificate Revocation']);
    expect(insaDetailsProblem({ ...d, contactPhone: '' })).toMatch(/telephone/);
    expect(insaDetailsProblem({ ...d, requestType: 'revocation', currentSerial: null })).toMatch(/revoke/);
  });

  it('makes the request form as a PDF (INSA refuses Word files)', async () => {
    const pdf = await requestFormPdf(d);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1500);
  });
});
