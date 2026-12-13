import { decodeTeltonika } from '../src/decoders/teltonika';

describe('Teltonika Codec 8 decoder', () => {
  describe('login packet', () => {
    it('should parse IMEI from login packet', () => {
      // Login packet: 2 bytes length (15) + ASCII IMEI "356307042441013"
      const imei = '356307042441013';
      const lenBuf = Buffer.alloc(2);
      lenBuf.writeUInt16BE(imei.length, 0);
      const imeiBuf = Buffer.from(imei, 'ascii');
      const loginPacket = Buffer.concat([lenBuf, imeiBuf]);

      const result = decodeTeltonika(loginPacket, '127.0.0.1');

      expect(result.imei).toBe('356307042441013');
      expect(result.positions).toHaveLength(0);
      expect(result.ack).not.toBeNull();
      // Ack should be 0x01
      expect(result.ack!.readUInt8(0)).toBe(0x01);
    });

    it('should handle login from hex string', () => {
      // Real Teltonika login: 000F333536333037303432343431303133
      const hex = '000F333536333037303432343431303133';
      const data = Buffer.from(hex, 'hex');

      const result = decodeTeltonika(data, '127.0.0.1');

      expect(result.imei).toBe('356307042441013');
      expect(result.ack).not.toBeNull();
      expect(result.ack!.length).toBe(1);
      expect(result.ack!.readUInt8(0)).toBe(0x01);
    });
  });

  describe('Codec 8 AVL data', () => {
    it('should parse positions from a Codec 8 data packet', () => {
      // Build a minimal Codec 8 packet with one AVL record
      // Preamble: 00000000
      // Data length: will be calculated
      // Codec ID: 0x08
      // Record count: 1
      // Record:
      //   Timestamp: 8 bytes (2024-01-15 12:30:00 UTC = 1705318200000ms)
      //   Priority: 0
      //   GPS: lon=387986000 (38.7986), lat=90222000 (9.0222), altitude=2400, angle=180, sats=12, speed=45
      //   IO: event=0, total=0, 0 of each size

      const timestampMs = BigInt(1705318200000);
      const lon = Math.round(38.7986 * 10000000); // 387986000
      const lat = Math.round(9.0222 * 10000000);  // 90222000

      const recordBuf = Buffer.alloc(30);
      let off = 0;

      // Timestamp (8 bytes)
      recordBuf.writeUInt32BE(Number(timestampMs >> BigInt(32)), off); off += 4;
      recordBuf.writeUInt32BE(Number(timestampMs & BigInt(0xFFFFFFFF)), off); off += 4;

      // Priority
      recordBuf.writeUInt8(0, off); off += 1;

      // GPS: lon (4), lat (4), alt (2), angle (2), sats (1), speed (2)
      recordBuf.writeInt32BE(lon, off); off += 4;
      recordBuf.writeInt32BE(lat, off); off += 4;
      recordBuf.writeUInt16BE(2400, off); off += 2;
      recordBuf.writeUInt16BE(180, off); off += 2;
      recordBuf.writeUInt8(12, off); off += 1;
      recordBuf.writeUInt16BE(45, off); off += 2;

      // IO elements: event=0, total=0, count1=0, count2=0, count4=0, count8=0
      recordBuf.writeUInt8(0, off); off += 1; // event IO
      recordBuf.writeUInt8(0, off); off += 1; // total elements
      recordBuf.writeUInt8(0, off); off += 1; // 1-byte count
      recordBuf.writeUInt8(0, off); off += 1; // 2-byte count
      recordBuf.writeUInt8(0, off); off += 1; // 4-byte count
      recordBuf.writeUInt8(0, off); off += 1; // 8-byte count

      const recordData = recordBuf.subarray(0, off);

      // Build full packet
      // codec(1) + count(1) + record + count(1) = dataLength
      const dataPayload = Buffer.alloc(3 + recordData.length);
      let doff = 0;
      dataPayload.writeUInt8(0x08, doff); doff += 1; // codec 8
      dataPayload.writeUInt8(1, doff); doff += 1;    // 1 record
      recordData.copy(dataPayload, doff); doff += recordData.length;
      dataPayload.writeUInt8(1, doff); doff += 1;    // 1 record (again)

      const actualPayload = dataPayload.subarray(0, doff);

      // Full packet: preamble(4) + dataLength(4) + data + CRC(4)
      const packet = Buffer.alloc(12 + actualPayload.length);
      packet.writeUInt32BE(0x00000000, 0); // preamble
      packet.writeUInt32BE(actualPayload.length, 4); // data length
      actualPayload.copy(packet, 8);
      packet.writeUInt32BE(0, 8 + actualPayload.length); // CRC (not validated in decoder)

      const result = decodeTeltonika(packet, '127.0.0.1');

      expect(result.positions).toHaveLength(1);
      const pos = result.positions[0];
      expect(pos.lat).toBeCloseTo(9.0222, 3);
      expect(pos.lon).toBeCloseTo(38.7986, 3);
      expect(pos.speed).toBe(45);
      expect(pos.bearing).toBe(180);
      expect(pos.altitude).toBe(2400);
      expect(pos.satellites).toBe(12);

      // Ack should be 4 bytes with record count
      expect(result.ack).not.toBeNull();
      expect(result.ack!.length).toBe(4);
      expect(result.ack!.readUInt32BE(0)).toBe(1);
    });

    it('should return empty for invalid preamble', () => {
      const data = Buffer.from('FFFFFFFF00000010', 'hex');
      const result = decodeTeltonika(data, '127.0.0.1');
      expect(result.positions).toHaveLength(0);
      expect(result.ack).toBeNull();
    });

    it('should return empty for too-short data', () => {
      const data = Buffer.from('0000', 'hex');
      const result = decodeTeltonika(data, '127.0.0.1');
      expect(result.positions).toHaveLength(0);
    });
  });
});
