import * as crypto from 'crypto';
import { der, toPem } from './csr';

/**
 * Test helper: a made-up INSA-like CA chain (root -> issuing CA -> company) built in memory, so the
 * certificate checks are tested without any real certificate or key in the repository.
 * Never used outside tests.
 */
type Attr = [keyof typeof der.OID, string];

function name(attrs: Attr[]): Buffer {
  return der.seq(...attrs.map(([t, v]) => der.set(der.seq(der.oid(der.OID[t]), t === 'C' || t === 'serialNumber' ? der.printable(v) : der.utf8(v)))));
}

function time(d: Date): Buffer {
  const iso = d.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return d.getUTCFullYear() < 2050 ? der.tlv(0x17, Buffer.from(`${iso.slice(2)}Z`, 'ascii')) : der.tlv(0x18, Buffer.from(`${iso}Z`, 'ascii'));
}

function integer(n: number): Buffer {
  const hex = n.toString(16).padStart(2, '0');
  let b = Buffer.from(hex.length % 2 ? `0${hex}` : hex, 'hex');
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return der.tlv(0x02, b);
}

export interface TestCert { pem: string; key: crypto.KeyObject; subject: Attr[] }

let serial = 1000;

export function makeCert(opts: {
  subject: Attr[];
  issuer?: TestCert;
  key?: crypto.KeyObject;
  publicKey?: crypto.KeyObject;
  ca?: boolean;
  notBefore?: Date;
  notAfter?: Date;
  bits?: number;
}): TestCert {
  const pair = opts.key && opts.publicKey ? { privateKey: opts.key, publicKey: opts.publicKey }
    : crypto.generateKeyPairSync('rsa', { modulusLength: opts.bits ?? 2048 });
  const spki = pair.publicKey.export({ type: 'spki', format: 'der' }) as Buffer;
  const signer = opts.issuer?.key ?? pair.privateKey;
  const issuerName = name(opts.issuer?.subject ?? opts.subject);
  const basic = der.seq(der.oid('2.5.29.19'), der.tlv(0x01, Buffer.from([0xff])), der.octets(opts.ca ? der.seq(der.tlv(0x01, Buffer.from([0xff]))) : der.seq()));
  const tbs = der.seq(
    der.tlv(0xa0, integer(2)),
    integer(serial++),
    der.seq(der.oid(der.OID.sha256WithRSA), der.nul()),
    issuerName,
    der.seq(time(opts.notBefore ?? new Date(Date.now() - 86_400_000)), time(opts.notAfter ?? new Date(Date.now() + 90 * 86_400_000))),
    name(opts.subject),
    spki,
    der.tlv(0xa3, der.seq(basic)),
  );
  const sig = crypto.sign('sha256', tbs, { key: signer, padding: crypto.constants.RSA_PKCS1_PADDING });
  const cert = der.seq(tbs, der.seq(der.oid(der.OID.sha256WithRSA), der.nul()), der.bits(sig));
  return { pem: toPem('CERTIFICATE', cert), key: pair.privateKey, subject: opts.subject };
}

/** Root and issuing CA named like INSA's. */
export function insaChain(o = 'Information Network Security Administration') {
  const root = makeCert({ subject: [['C', 'ET'], ['O', o], ['CN', 'Ethiopian National Root CA']], ca: true, bits: 2048 });
  const issuing = makeCert({ subject: [['C', 'ET'], ['ST', 'Addis Ababa'], ['O', o], ['OU', 'PKI Center'], ['CN', 'INSA Issuing CA']], issuer: root, ca: true });
  return { root, issuing };
}

/** A company certificate for a key (from its PEM), issued by `issuer`. */
export function companyCert(keyPem: string, issuer: TestCert, tin: string, system: string, dates?: { notBefore?: Date; notAfter?: Date }): string {
  const key = crypto.createPrivateKey(keyPem);
  return makeCert({
    subject: [['C', 'ET'], ['O', 'Test Company'], ['OU', 'Test Company Main'], ['serialNumber', system], ['CN', tin]],
    issuer, key, publicKey: crypto.createPublicKey(key), ...dates,
  }).pem;
}
