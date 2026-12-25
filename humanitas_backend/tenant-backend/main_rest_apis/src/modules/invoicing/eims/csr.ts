import * as crypto from 'crypto';

/**
 * INSA certificate requests (MoR "Guide to Generating and Using Certificate for E-Invoicing" §3.1-3.3,
 * INSA ICA submission rules of December 2026): an RSA 2048 key and a PKCS#10 request signed with
 * SHA-256 whose subject is CN = TIN, serialNumber = system number, O = organisation, OU = department,
 * C = ET, with the contact email as subjectAltName (INSA only answers that address).
 *
 * Node has no CSR builder, so the request is written in DER here (RFC 2986) and read back to check
 * it before anything leaves the system: the key size, that the request matches the key and is signed
 * by it, the subject, and that no private key is in the file.
 */

// ── DER writing ────────────────────────────────────────────────────────────────

function len(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag: number, content: Buffer) => Buffer.concat([Buffer.from([tag]), len(content.length), content]);
const seq = (...items: Buffer[]) => tlv(0x30, Buffer.concat(items));
const set = (...items: Buffer[]) => tlv(0x31, Buffer.concat(items));
const int0 = () => tlv(0x02, Buffer.from([0]));
const nul = () => Buffer.from([0x05, 0x00]);
const utf8 = (s: string) => tlv(0x0c, Buffer.from(s, 'utf8'));
const printable = (s: string) => tlv(0x13, Buffer.from(s, 'ascii'));
const octets = (b: Buffer) => tlv(0x04, b);
const bits = (b: Buffer) => tlv(0x03, Buffer.concat([Buffer.from([0]), b]));

function oid(dotted: string): Buffer {
  const parts = dotted.split('.').map(Number);
  const out: number[] = [parts[0] * 40 + parts[1]];
  for (const p of parts.slice(2)) {
    const chunk: number[] = [p & 0x7f];
    for (let v = p >> 7; v > 0; v >>= 7) chunk.unshift((v & 0x7f) | 0x80);
    out.push(...chunk);
  }
  return tlv(0x06, Buffer.from(out));
}

const OID = {
  C: '2.5.4.6', ST: '2.5.4.8', L: '2.5.4.7', O: '2.5.4.10', OU: '2.5.4.11', CN: '2.5.4.3', serialNumber: '2.5.4.5',
  extensionRequest: '1.2.840.113549.1.9.14', subjectAltName: '2.5.29.17', sha256WithRSA: '1.2.840.113549.1.1.11', rsaEncryption: '1.2.840.113549.1.1.1',
} as const;
const OID_NAME: Record<string, string> = Object.fromEntries(Object.entries(OID).map(([k, v]) => [v, k]));

export interface CsrSubject {
  /** Taxpayer TIN (10 digits). */
  tin: string;
  /** The source system number MoR gave (serialNumber). */
  systemNumber: string;
  organization: string;
  /** Department or establishment; the organisation name when there is none. */
  department: string;
  /** The contact email INSA writes back to (subjectAltName). */
  email: string;
  /** Optional region and city (the older einvoice.cnf template); INSA's current rule leaves them out. */
  state?: string | null;
  locality?: string | null;
}

/** The subject in the order INSA lists it: CN, serialNumber, O, OU, C (written C first, as X.509 orders it). */
function subjectName(s: CsrSubject): Buffer {
  const rdn = (type: string, value: Buffer) => set(seq(oid(type), value));
  const parts = [rdn(OID.C, printable('ET'))];
  if (s.state) parts.push(rdn(OID.ST, utf8(s.state)));
  if (s.locality) parts.push(rdn(OID.L, utf8(s.locality)));
  parts.push(rdn(OID.O, utf8(s.organization)), rdn(OID.OU, utf8(s.department)), rdn(OID.serialNumber, printable(s.systemNumber)), rdn(OID.CN, utf8(s.tin)));
  return seq(...parts);
}

/** Why the subject cannot go to INSA, or null. */
export function subjectProblem(s: CsrSubject): string | null {
  if (!/^[0-9]{10}$/.test(s.tin ?? '')) return 'The TIN (CN) has 10 digits';
  if (!/^[A-Za-z0-9]{1,20}$/.test(s.systemNumber ?? '')) return 'The system number (serialNumber) is the letters and digits MoR gave the system';
  if (!s.organization?.trim()) return 'Enter the organisation name (O)';
  if (!s.department?.trim()) return 'Enter the department or establishment name (OU); the organisation name will do';
  if (s.organization.length > 64 || s.department.length > 64) return 'The organisation and department names are at most 64 characters';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.email ?? '')) return 'Enter the email INSA should answer (it must be the address that sends the request)';
  return null;
}

/** A new RSA 2048 key and its certificate request, both PEM. */
export function generateKeyAndCsr(subject: CsrSubject): { keyPem: string; csrPem: string } {
  const problem = subjectProblem(subject);
  if (problem) throw new Error(problem);
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicExponent: 0x10001 });
  const spki = publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
  const san = seq(seq(oid(OID.subjectAltName), octets(seq(tlv(0x81, Buffer.from(subject.email, 'ascii'))))));
  const attributes = tlv(0xa0, seq(oid(OID.extensionRequest), set(san)));
  const info = seq(int0(), subjectName(subject), spki, attributes);
  const signature = crypto.sign('sha256', info, { key: privateKey, padding: crypto.constants.RSA_PKCS1_PADDING });
  const der = seq(info, seq(oid(OID.sha256WithRSA), nul()), bits(signature));
  return {
    keyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    csrPem: toPem('CERTIFICATE REQUEST', der),
  };
}

export function toPem(label: string, der: Buffer): string {
  const b64 = der.toString('base64').match(/.{1,64}/g)!.join('\n');
  return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----\n`;
}

// ── DER reading (just enough for a certificate request) ────────────────────────

interface Node { tag: number; start: number; header: number; length: number; content: Buffer; raw: Buffer }

function read(buf: Buffer, at: number): Node {
  const tag = buf[at];
  let length = buf[at + 1];
  let header = 2;
  if (length & 0x80) {
    const n = length & 0x7f;
    if (n < 1 || n > 4) throw new Error('bad DER length');
    length = 0;
    for (let i = 0; i < n; i++) length = length * 256 + buf[at + 2 + i];
    header = 2 + n;
  }
  if (at + header + length > buf.length) throw new Error('truncated DER');
  return { tag, start: at, header, length, content: buf.subarray(at + header, at + header + length), raw: buf.subarray(at, at + header + length) };
}

function children(n: Node): Node[] {
  const out: Node[] = [];
  for (let at = 0; at < n.content.length;) {
    const c = read(n.content, at);
    out.push(c);
    at += c.header + c.length;
  }
  return out;
}

function oidString(b: Buffer): string {
  const out = [Math.floor(b[0] / 40), b[0] % 40];
  let v = 0;
  for (const byte of b.subarray(1)) {
    v = v * 128 + (byte & 0x7f);
    if (!(byte & 0x80)) { out.push(v); v = 0; }
  }
  return out.join('.');
}

export interface CsrInfo {
  subject: Record<string, string>;
  emails: string[];
  keyBits: number;
  publicKeyDer: Buffer;
  signatureAlgorithm: string;
  signatureValid: boolean;
}

/** Reads a PEM certificate request: subject, SAN emails, key size, signature algorithm and whether its own signature checks. */
export function readCsr(pem: string): CsrInfo {
  const m = pem.match(/-----BEGIN (?:NEW )?CERTIFICATE REQUEST-----([\s\S]+?)-----END (?:NEW )?CERTIFICATE REQUEST-----/);
  if (!m) throw new Error('That is not a certificate request (-----BEGIN CERTIFICATE REQUEST-----)');
  const der = Buffer.from(m[1].replace(/\s+/g, ''), 'base64');
  const root = read(der, 0);
  const [info, alg, sig] = children(root);
  const [, name, spkiNode, attrs] = children(info);
  const subject: Record<string, string> = {};
  for (const rdnSet of children(name)) {
    for (const atv of children(rdnSet)) {
      const [t, v] = children(atv);
      subject[OID_NAME[oidString(t.content)] ?? oidString(t.content)] = v.content.toString('utf8');
    }
  }
  const emails: string[] = [];
  if (attrs && attrs.tag === 0xa0) {
    for (const attr of children(attrs)) {
      const [t, values] = children(attr);
      if (oidString(t.content) !== OID.extensionRequest) continue;
      for (const exts of children(values)) {
        for (const ext of children(exts)) {
          const parts = children(ext);
          if (oidString(parts[0].content) !== OID.subjectAltName) continue;
          const general = read(parts[parts.length - 1].content, 0);
          for (const g of children(general)) if (g.tag === 0x81) emails.push(g.content.toString('ascii'));
        }
      }
    }
  }
  const publicKey = crypto.createPublicKey({ key: spkiNode.raw, format: 'der', type: 'spki' });
  const algOid = oidString(children(alg)[0].content);
  const sigBytes = sig.content.subarray(1);
  const hash = algOid === OID.sha256WithRSA ? 'sha256' : algOid === '1.2.840.113549.1.1.13' ? 'sha512' : null;
  const signatureValid = !!hash && crypto.verify(hash, info.raw, { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING }, sigBytes);
  return {
    subject,
    emails,
    keyBits: publicKey.asymmetricKeyDetails?.modulusLength ?? 0,
    publicKeyDer: spkiNode.raw,
    signatureAlgorithm: hash ? `${hash.toUpperCase()} with RSA` : algOid,
    signatureValid,
  };
}

/**
 * The checks before a request goes to INSA (the INSA rules and the guideline): what is wrong, if
 * anything. An empty list means it can be sent.
 */
export function csrProblems(csrPem: string, keyPem: string | null, expected: Pick<CsrSubject, 'tin' | 'systemNumber' | 'email'>): string[] {
  const problems: string[] = [];
  if (/PRIVATE KEY/.test(csrPem)) problems.push('The request file contains a private key: it must never be sent');
  let info: CsrInfo;
  try {
    info = readCsr(csrPem);
  } catch (e) {
    return [...problems, `The request file cannot be read: ${(e as Error).message}`];
  }
  if (info.keyBits !== 2048) problems.push(`The key is ${info.keyBits} bits; INSA asks for 2048`);
  if (!info.signatureValid) problems.push('The request is not correctly signed by its key');
  if (info.subject.C !== 'ET') problems.push('The country (C) is not ET');
  if (info.subject.CN !== expected.tin) problems.push(`The CN is ${info.subject.CN ?? 'missing'}, not the TIN ${expected.tin}`);
  if (info.subject.serialNumber !== expected.systemNumber) problems.push(`The serialNumber is ${info.subject.serialNumber ?? 'missing'}, not the system number ${expected.systemNumber}`);
  if (!info.subject.O) problems.push('The organisation (O) is missing');
  if (!info.subject.OU) problems.push('The department (OU) is missing');
  if (!info.emails.map((e) => e.toLowerCase()).includes(expected.email.toLowerCase())) problems.push(`The request does not carry the contact email ${expected.email}`);
  if (keyPem) {
    try {
      const pub = crypto.createPublicKey(crypto.createPrivateKey(keyPem)).export({ type: 'spki', format: 'der' }) as Buffer;
      if (!pub.equals(info.publicKeyDer)) problems.push('The request does not belong to the stored private key');
    } catch {
      problems.push('The stored private key cannot be read');
    }
  }
  return problems;
}

/** DER building blocks, for tests that need to make certificates (Node cannot). */
export const der = { tlv, seq, set, oid, utf8, printable, octets, bits, nul, int0, OID };
