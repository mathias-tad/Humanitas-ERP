import { ParsedPosition } from '../forwarder';

/**
 * GT06 / Concox protocol decoder.
 *
 * Packet structure:
 * - Start bits: 0x7878 (short packet, length in 1 byte) or 0x7979 (long packet, length in 2 bytes)
 * - Packet length: 1 or 2 bytes (excludes start bits, includes everything up to and including CRC)
 * - Protocol number: 1 byte
 *   - 0x01: Login packet (IMEI)
 *   - 0x12: GPS location data
 *   - 0x13: Status information
 *   - 0x16: GPS + LBS + Status (alarm)
 *   - 0x23: Heartbeat
 * - Data: variable
 * - Serial number: 2 bytes
 * - CRC: 2 bytes (CRC-ITU)
 * - Stop bits: 0x0D 0x0A
 */

const PROTO_LOGIN = 0x01;
const PROTO_LOCATION = 0x12;
const PROTO_STATUS = 0x13;
const PROTO_ALARM = 0x16;
const PROTO_HEARTBEAT = 0x23;

/**
 * CRC-ITU (CRC-CCITT with XOR 0xFFFF) used by GT06 protocol.
 */
function crcItu(data: Buffer): number {
  const crcTable = buildCrcTable();
  let crc = 0xFFFF;
  for (let i = 0; i < data.length; i++) {
    crc = (crc >> 8) ^ crcTable[(crc ^ data[i]) & 0xFF];
  }
  return crc ^ 0xFFFF;
}

function buildCrcTable(): number[] {
  const table: number[] = [];
  for (let i = 0; i < 256; i++) {
    let crc = i;
    for (let j = 0; j < 8; j++) {
      if (crc & 1) {
        crc = (crc >> 1) ^ 0x8408;
      } else {
        crc >>= 1;
      }
    }
    table.push(crc);
  }
  return table;
}

/**
 * Build a GT06 server response packet.
 */
function buildResponse(protocolNumber: number, serial: number): Buffer {
  // Response: 0x7878 + length(5) + protocol + serial(2) + crc(2) + 0x0D0A
  const payload = Buffer.alloc(5);
  payload.writeUInt8(0x05, 0); // length byte
  payload.writeUInt8(protocolNumber, 1);
  payload.writeUInt16BE(serial, 2);

  // CRC covers: length + protocol + serial
  const crcData = payload.subarray(0, 4);
  const crc = crcItu(crcData);
  payload.writeUInt16BE(crc, 3); // Overwrite last 2 bytes with CRC

  // Rebuild with proper structure
  const response = Buffer.alloc(10);
  response.writeUInt16BE(0x7878, 0);     // Start bits
  response.writeUInt8(0x05, 2);           // Packet length
  response.writeUInt8(protocolNumber, 3); // Protocol number
  response.writeUInt16BE(serial, 4);      // Serial number

  // CRC over bytes 2..5 (length + protocol + serial)
  const forCrc = response.subarray(2, 6);
  const computedCrc = crcItu(forCrc);
  response.writeUInt16BE(computedCrc, 6); // CRC
  response.writeUInt8(0x0D, 8);           // Stop bit 1
  response.writeUInt8(0x0A, 9);           // Stop bit 2

  return response;
}

/**
 * Parse BCD-encoded date/time from GT06 location data.
 * Format: YY MM DD HH MM SS (each byte is BCD or direct value)
 */
function parseDateTime(data: Buffer, offset: number): Date {
  const year = 2000 + data.readUInt8(offset);
  const month = data.readUInt8(offset + 1);
  const day = data.readUInt8(offset + 2);
  const hour = data.readUInt8(offset + 3);
  const minute = data.readUInt8(offset + 4);
  const second = data.readUInt8(offset + 5);
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second));
}

/**
 * Parse GPS data from GT06 location packet.
 * GPS info length: 12 bytes
 * - 6 bytes: date/time (YY MM DD HH MM SS)
 * - 1 byte: GPS info length + satellites (high nibble = length, low nibble = satellites)
 * - 4 bytes: latitude (raw, divide by 30000 * 60)
 * - 4 bytes: longitude (raw, divide by 30000 * 60)
 * - 1 byte: speed (km/h)
 * - 2 bytes: course/status (bit 10 = longitude sign, bit 11 = latitude sign, bits 0-9 = course)
 */
function parseGpsData(data: Buffer, offset: number): {
  timestamp: Date;
  lat: number;
  lon: number;
  speed: number;
  bearing: number;
  satellites: number;
} {
  const timestamp = parseDateTime(data, offset);
  offset += 6;

  const gpsInfoSats = data.readUInt8(offset);
  const satellites = gpsInfoSats & 0x0F;
  offset += 1;

  const latRaw = data.readUInt32BE(offset);
  offset += 4;
  const lonRaw = data.readUInt32BE(offset);
  offset += 4;

  const speed = data.readUInt8(offset);
  offset += 1;

  const courseStatus = data.readUInt16BE(offset);
  const course = courseStatus & 0x03FF;
  const isWest = (courseStatus & 0x0800) !== 0;
  const isSouth = (courseStatus & 0x0400) !== 0;

  // Convert raw coordinates: value / (30000 * 60) = degrees
  let lat = latRaw / 1800000;
  let lon = lonRaw / 1800000;

  if (isSouth) lat = -lat;
  if (isWest) lon = -lon;

  return { timestamp, lat, lon, speed, bearing: course, satellites };
}

export function decodeGT06(
  data: Buffer,
  _remoteAddress: string,
): { positions: ParsedPosition[]; ack: Buffer | null; imei?: string } {
  if (data.length < 10) {
    return { positions: [], ack: null };
  }

  const startBits = data.readUInt16BE(0);
  const isShort = startBits === 0x7878;
  const isLong = startBits === 0x7979;

  if (!isShort && !isLong) {
    return { positions: [], ack: null };
  }

  let headerSize: number;
  let packetLength: number;

  if (isShort) {
    packetLength = data.readUInt8(2);
    headerSize = 3;
  } else {
    packetLength = data.readUInt16BE(2);
    headerSize = 4;
  }

  const protocolNumber = data.readUInt8(headerSize);

  // Extract serial number (2 bytes before CRC)
  // Packet structure: start + length + [protocol + data + serial(2) + crc(2)] + stop(2)
  // packetLength includes protocol + data + serial + crc
  const serialOffset = headerSize + packetLength - 4;
  const serial = serialOffset + 2 <= data.length ? data.readUInt16BE(serialOffset) : 0;

  // --- Login packet (0x01) ---
  if (protocolNumber === PROTO_LOGIN) {
    // Data after protocol byte: 8 bytes IMEI (BCD encoded) + possibly more
    const imeiOffset = headerSize + 1;
    if (imeiOffset + 8 <= data.length) {
      // IMEI is stored as BCD in 8 bytes (16 nibbles, first nibble is 0 or type)
      let imei = '';
      for (let i = 0; i < 8; i++) {
        const byte = data.readUInt8(imeiOffset + i);
        imei += ((byte >> 4) & 0x0F).toString();
        imei += (byte & 0x0F).toString();
      }
      // Strip leading zeros or type indicator, take last 15 digits
      imei = imei.replace(/^0+/, '');
      if (imei.length > 15) imei = imei.slice(imei.length - 15);

      const ack = buildResponse(PROTO_LOGIN, serial);
      return { positions: [], ack, imei };
    }
  }

  // --- Location packet (0x12) ---
  if (protocolNumber === PROTO_LOCATION) {
    const gpsOffset = headerSize + 1; // After protocol byte
    if (gpsOffset + 18 <= data.length) {
      const gps = parseGpsData(data, gpsOffset);
      const pos: ParsedPosition = {
        imei: '',
        lat: gps.lat,
        lon: gps.lon,
        speed: gps.speed,
        bearing: gps.bearing,
        altitude: 0,
        timestamp: gps.timestamp.toISOString(),
        satellites: gps.satellites,
      };
      const ack = buildResponse(PROTO_LOCATION, serial);
      return { positions: [pos], ack };
    }
  }

  // --- Alarm packet (0x16): GPS + LBS + Status ---
  if (protocolNumber === PROTO_ALARM) {
    const gpsOffset = headerSize + 1;
    if (gpsOffset + 18 <= data.length) {
      const gps = parseGpsData(data, gpsOffset);
      const pos: ParsedPosition = {
        imei: '',
        lat: gps.lat,
        lon: gps.lon,
        speed: gps.speed,
        bearing: gps.bearing,
        altitude: 0,
        timestamp: gps.timestamp.toISOString(),
        satellites: gps.satellites,
      };
      const ack = buildResponse(PROTO_ALARM, serial);
      return { positions: [pos], ack };
    }
  }

  // --- Heartbeat (0x23) ---
  if (protocolNumber === PROTO_HEARTBEAT) {
    const ack = buildResponse(PROTO_HEARTBEAT, serial);
    return { positions: [], ack };
  }

  // --- Status (0x13) ---
  if (protocolNumber === PROTO_STATUS) {
    const ack = buildResponse(PROTO_STATUS, serial);
    return { positions: [], ack };
  }

  // Unknown protocol — no ack
  return { positions: [], ack: null };
}

export { PROTO_LOGIN, PROTO_LOCATION, PROTO_STATUS, PROTO_ALARM, PROTO_HEARTBEAT, crcItu, buildResponse };
