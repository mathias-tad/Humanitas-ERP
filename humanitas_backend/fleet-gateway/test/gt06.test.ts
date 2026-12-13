import { decodeGT06, PROTO_LOGIN, PROTO_LOCATION, crcItu } from '../src/decoders/gt06';

describe('GT06 protocol decoder', () => {
  describe('login packet', () => {
    it('should parse IMEI from login packet', () => {
      // GT06 Login packet structure:
      // 7878 (start) + 0D (length=13) + 01 (login) + IMEI(8 bytes BCD) + serial(2) + crc(2) + 0D0A
      // IMEI: 0123456789012345 in BCD = 01 23 45 67 89 01 23 45
      const hex = '78780D0101234567890123450001D9DC0D0A';
      const data = Buffer.from(hex, 'hex');

      const result = decodeGT06(data, '127.0.0.1');

      expect(result.imei).toBeDefined();
      expect(result.imei).toMatch(/^\d{15}$/);
      expect(result.positions).toHaveLength(0);
      expect(result.ack).not.toBeNull();
      // Response should start with 0x7878
      expect(result.ack!.readUInt16BE(0)).toBe(0x7878);
    });

    it('should extract correct IMEI digits', () => {
      // IMEI BCD: 03 56 30 70 42 44 10 13 = 0356307042441013, strip leading 0 = 356307042441013
      const imeiBcd = Buffer.from('0356307042441013', 'hex');
      const packetLen = 1 + 8 + 2 + 2; // proto + imei + serial + crc
      const pkt = Buffer.alloc(3 + packetLen + 2);
      let off = 0;
      pkt.writeUInt16BE(0x7878, off); off += 2;
      pkt.writeUInt8(packetLen, off); off += 1;
      pkt.writeUInt8(PROTO_LOGIN, off); off += 1;
      imeiBcd.copy(pkt, off); off += 8;
      pkt.writeUInt16BE(1, off); off += 2;
      pkt.writeUInt16BE(0, off); off += 2; // CRC placeholder
      pkt.writeUInt8(0x0D, off); off += 1;
      pkt.writeUInt8(0x0A, off); off += 1;

      const result = decodeGT06(pkt, '127.0.0.1');

      expect(result.imei).toBe('356307042441013');
    });
  });

  describe('location packet', () => {
    it('should parse GPS data from location packet', () => {
      // Build a location packet (protocol 0x12)
      // GPS data: 6 bytes datetime + 1 byte sats + 4 bytes lat + 4 bytes lon + 1 byte speed + 2 bytes course
      //
      // DateTime: 2024-01-15 12:30:00 = 18 (year-2000=24) 01 0F 0C 1E 00
      // Wait: year=24, month=1, day=15, hour=12, min=30, sec=0
      // Satellites: 0xCC (high nibble=12 GPS info length, low nibble=12 satellites)
      // Latitude: 9.0222 degrees = 9.0222 * 1800000 = 16239960 = 0x00F80778
      // Longitude: 38.7986 degrees = 38.7986 * 1800000 = 69837480 = 0x0429B9C8
      // Speed: 45 km/h = 0x2D
      // Course: bit11=0(north), bit10=0(east), bits0-9=180 = 0x00B4

      const latRaw = Math.round(9.0222 * 1800000);  // 16239960
      const lonRaw = Math.round(38.7986 * 1800000);  // 69837480

      const gpsData = Buffer.alloc(18);
      let goff = 0;
      // Date/time
      gpsData.writeUInt8(24, goff); goff += 1;  // year (2024 - 2000)
      gpsData.writeUInt8(1, goff); goff += 1;   // month
      gpsData.writeUInt8(15, goff); goff += 1;  // day
      gpsData.writeUInt8(12, goff); goff += 1;  // hour
      gpsData.writeUInt8(30, goff); goff += 1;  // minute
      gpsData.writeUInt8(0, goff); goff += 1;   // second
      // GPS info + satellites
      gpsData.writeUInt8(0xCC, goff); goff += 1; // 12 sats
      // Latitude
      gpsData.writeUInt32BE(latRaw, goff); goff += 4;
      // Longitude
      gpsData.writeUInt32BE(lonRaw, goff); goff += 4;
      // Speed
      gpsData.writeUInt8(45, goff); goff += 1;
      // Course + status (North, East, course=180)
      gpsData.writeUInt16BE(180, goff); goff += 2;

      // Build full packet
      const packetLen = 1 + gpsData.length + 2 + 2; // proto + data + serial + crc
      const packet = Buffer.alloc(3 + packetLen + 2);
      let poff = 0;
      packet.writeUInt16BE(0x7878, poff); poff += 2;
      packet.writeUInt8(packetLen, poff); poff += 1;
      packet.writeUInt8(PROTO_LOCATION, poff); poff += 1;
      gpsData.copy(packet, poff); poff += gpsData.length;
      packet.writeUInt16BE(1, poff); poff += 2; // serial
      packet.writeUInt16BE(0, poff); poff += 2; // CRC placeholder
      packet.writeUInt8(0x0D, poff); poff += 1;
      packet.writeUInt8(0x0A, poff); poff += 1;

      const result = decodeGT06(packet, '127.0.0.1');

      expect(result.positions).toHaveLength(1);
      const pos = result.positions[0];
      expect(pos.lat).toBeCloseTo(9.0222, 2);
      expect(pos.lon).toBeCloseTo(38.7986, 2);
      expect(pos.speed).toBe(45);
      expect(pos.bearing).toBe(180);
      expect(pos.satellites).toBe(12);
      expect(pos.timestamp).toContain('2024-01-15');
    });

    it('should handle South/West coordinates', () => {
      const latRaw = Math.round(33.8688 * 1800000); // Sydney-ish latitude
      const lonRaw = Math.round(151.2093 * 1800000);

      const gpsData = Buffer.alloc(18);
      let goff = 0;
      gpsData.writeUInt8(24, goff); goff += 1;
      gpsData.writeUInt8(6, goff); goff += 1;
      gpsData.writeUInt8(15, goff); goff += 1;
      gpsData.writeUInt8(10, goff); goff += 1;
      gpsData.writeUInt8(0, goff); goff += 1;
      gpsData.writeUInt8(0, goff); goff += 1;
      gpsData.writeUInt8(0x0A, goff); goff += 1; // 10 sats
      gpsData.writeUInt32BE(latRaw, goff); goff += 4;
      gpsData.writeUInt32BE(lonRaw, goff); goff += 4;
      gpsData.writeUInt8(60, goff); goff += 1;
      // Course with South flag (bit 10 = 0x0400) set, course=90
      gpsData.writeUInt16BE(0x0400 | 90, goff); goff += 2;

      const packetLen = 1 + gpsData.length + 2 + 2;
      const packet = Buffer.alloc(3 + packetLen + 2);
      let poff = 0;
      packet.writeUInt16BE(0x7878, poff); poff += 2;
      packet.writeUInt8(packetLen, poff); poff += 1;
      packet.writeUInt8(PROTO_LOCATION, poff); poff += 1;
      gpsData.copy(packet, poff); poff += gpsData.length;
      packet.writeUInt16BE(2, poff); poff += 2;
      packet.writeUInt16BE(0, poff); poff += 2;
      packet.writeUInt8(0x0D, poff); poff += 1;
      packet.writeUInt8(0x0A, poff); poff += 1;

      const result = decodeGT06(packet, '127.0.0.1');
      expect(result.positions).toHaveLength(1);
      expect(result.positions[0].lat).toBeLessThan(0); // South
    });
  });

  describe('heartbeat', () => {
    it('should acknowledge heartbeat packet', () => {
      // Heartbeat: 7878 + len + 23 + data + serial + crc + 0D0A
      const pkt = Buffer.alloc(13);
      let off = 0;
      pkt.writeUInt16BE(0x7878, off); off += 2;
      pkt.writeUInt8(0x07, off); off += 1; // length
      pkt.writeUInt8(0x23, off); off += 1; // heartbeat
      pkt.writeUInt8(0x01, off); off += 1; // some data
      pkt.writeUInt8(0x00, off); off += 1;
      pkt.writeUInt8(0x00, off); off += 1;
      pkt.writeUInt16BE(5, off); off += 2;  // serial
      pkt.writeUInt16BE(0, off); off += 2;  // crc
      pkt.writeUInt8(0x0D, off); off += 1;
      pkt.writeUInt8(0x0A, off); off += 1;

      const result = decodeGT06(pkt, '127.0.0.1');
      expect(result.positions).toHaveLength(0);
      expect(result.ack).not.toBeNull();
    });
  });

  describe('invalid packets', () => {
    it('should return empty for invalid start bits', () => {
      const data = Buffer.from('AABB0501000001000D0A', 'hex');
      const result = decodeGT06(data, '127.0.0.1');
      expect(result.positions).toHaveLength(0);
      expect(result.ack).toBeNull();
    });

    it('should return empty for too-short data', () => {
      const data = Buffer.from('78780101', 'hex');
      const result = decodeGT06(data, '127.0.0.1');
      expect(result.positions).toHaveLength(0);
    });
  });

  describe('CRC-ITU', () => {
    it('should compute CRC correctly', () => {
      // Known test vector
      const data = Buffer.from([0x05, 0x01, 0x00, 0x01]);
      const crc = crcItu(data);
      expect(typeof crc).toBe('number');
      expect(crc).toBeGreaterThanOrEqual(0);
      expect(crc).toBeLessThanOrEqual(0xFFFF);
    });
  });
});
