import { inflateRawSync } from 'zlib';
import { ZipWriter, crc32 } from './zip';

/** Reads the entries back from a ZIP this writer made (local headers only). */
function read(buf: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  let p = 0;
  while (buf.readUInt32LE(p) === 0x04034b50) {
    const size = buf.readUInt32LE(p + 18);
    const nameLen = buf.readUInt16LE(p + 26);
    const name = buf.subarray(p + 30, p + 30 + nameLen).toString('utf8');
    const data = buf.subarray(p + 30 + nameLen, p + 30 + nameLen + size);
    out[name] = inflateRawSync(data).toString('utf8');
    p += 30 + nameLen + size;
  }
  return out;
}

describe('ZipWriter', () => {
  it('writes entries that read back, with a valid end record', () => {
    const z = new ZipWriter();
    z.add('a.csv', 'x,y\n1,2\n');
    z.add('ፋይል/b.txt', 'ሰላም');
    const buf = z.finish();
    expect(read(buf)).toEqual({ 'a.csv': 'x,y\n1,2\n', 'ፋይል/b.txt': 'ሰላም' });
    expect(buf.readUInt32LE(buf.length - 22)).toBe(0x06054b50);
    expect(buf.readUInt16LE(buf.length - 12)).toBe(2);
    expect(z.hashes.map((h) => h.name)).toEqual(['a.csv', 'ፋይል/b.txt']);
  });

  it('computes the standard CRC-32', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926);
  });
});
