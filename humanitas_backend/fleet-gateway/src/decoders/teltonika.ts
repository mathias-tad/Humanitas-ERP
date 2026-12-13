import { ParsedPosition } from '../forwarder';

/**
 * Teltonika Codec 8 / Codec 8 Extended decoder.
 *
 * Protocol flow:
 * 1. Device sends IMEI login packet: 2 bytes length + ASCII IMEI
 * 2. Server responds: 0x01 (accept)
 * 3. Device sends AVL data: 4-byte preamble (0x00000000) + 4-byte data length +
 *    1-byte codec ID + 1-byte record count + records + 1-byte record count + 4-byte CRC
 * 4. Server responds: 4 bytes = number of records accepted
 *
 * Each AVL record:
 * - 8 bytes: timestamp (ms since epoch)
 * - 1 byte: priority (0=low, 1=high, 2=panic)
 * - GPS element: 4b lon + 4b lat + 2b altitude + 2b angle + 1b satellites + 2b speed
 * - IO elements: event IO ID + total count + 1-byte values + 2-byte values + 4-byte values + 8-byte values
 *
 * For Codec 8 Extended, IO IDs and counts are 2 bytes instead of 1.
 */

/** Known Teltonika IO element IDs */
const IO_IGNITION = 239;
const IO_MOVEMENT = 240;
const IO_BATTERY_VOLTAGE = 66;    // mV
const IO_EXTERNAL_VOLTAGE = 66;
const IO_FUEL_LEVEL = 73;         // percentage (if configured)
const IO_BATTERY_LEVEL = 113;     // percentage

export function decodeTeltonika(
  data: Buffer,
  _remoteAddress: string,
): { positions: ParsedPosition[]; ack: Buffer | null; imei?: string } {
  // --- Login packet: 2 bytes length + ASCII IMEI ---
  if (data.length >= 2) {
    const imeiLen = data.readUInt16BE(0);
    if (imeiLen >= 15 && imeiLen <= 17 && data.length >= 2 + imeiLen) {
      const imeiStr = data.subarray(2, 2 + imeiLen).toString('ascii');
      // Validate it looks like an IMEI (all digits)
      if (/^\d{15,17}$/.test(imeiStr)) {
        // Accept the device
        const ack = Buffer.alloc(1);
        ack.writeUInt8(0x01, 0);
        return { positions: [], ack, imei: imeiStr.slice(0, 15) };
      }
    }
  }

  // --- AVL Data packet ---
  if (data.length < 12) {
    return { positions: [], ack: null };
  }

  // Check preamble (4 zero bytes)
  const preamble = data.readUInt32BE(0);
  if (preamble !== 0x00000000) {
    return { positions: [], ack: null };
  }

  const dataLength = data.readUInt32BE(4);
  if (data.length < 8 + dataLength + 4) {
    // Incomplete packet
    return { positions: [], ack: null };
  }

  const codecId = data.readUInt8(8);
  const recordCount1 = data.readUInt8(9);

  const isCodec8Extended = codecId === 0x8E;
  const isCodec8 = codecId === 0x08;

  if (!isCodec8 && !isCodec8Extended) {
    console.warn(`[teltonika] Unknown codec: 0x${codecId.toString(16)}`);
    return { positions: [], ack: null };
  }

  const positions: ParsedPosition[] = [];
  let offset = 10;

  for (let i = 0; i < recordCount1; i++) {
    if (offset + 25 > data.length) break;

    // Timestamp: 8 bytes, milliseconds since 2000-01-01 or Unix epoch
    const tsHigh = data.readUInt32BE(offset);
    const tsLow = data.readUInt32BE(offset + 4);
    const timestampMs = tsHigh * 0x100000000 + tsLow;
    offset += 8;

    // Priority
    // const priority = data.readUInt8(offset);
    offset += 1;

    // GPS Element: lon (4b) + lat (4b) + altitude (2b) + angle (2b) + satellites (1b) + speed (2b)
    const lonRaw = data.readInt32BE(offset);
    offset += 4;
    const latRaw = data.readInt32BE(offset);
    offset += 4;
    const altitude = data.readUInt16BE(offset);
    offset += 2;
    const angle = data.readUInt16BE(offset);
    offset += 2;
    const satellites = data.readUInt8(offset);
    offset += 1;
    const speed = data.readUInt16BE(offset);
    offset += 2;

    // Convert coordinates (stored as integer with 10^7 precision)
    const latitude = latRaw / 10000000;
    const longitude = lonRaw / 10000000;

    // IO Elements
    const ioValues: Record<number, number> = {};

    if (isCodec8Extended) {
      // Codec 8 Extended: 2-byte IO IDs, 2-byte counts
      // const eventIoId = data.readUInt16BE(offset);
      offset += 2;
      // const totalElements = data.readUInt16BE(offset);
      offset += 2;

      // 1-byte values
      const count1 = data.readUInt16BE(offset);
      offset += 2;
      for (let j = 0; j < count1; j++) {
        if (offset + 3 > data.length) break;
        const id = data.readUInt16BE(offset);
        offset += 2;
        ioValues[id] = data.readUInt8(offset);
        offset += 1;
      }

      // 2-byte values
      const count2 = data.readUInt16BE(offset);
      offset += 2;
      for (let j = 0; j < count2; j++) {
        if (offset + 4 > data.length) break;
        const id = data.readUInt16BE(offset);
        offset += 2;
        ioValues[id] = data.readUInt16BE(offset);
        offset += 2;
      }

      // 4-byte values
      const count4 = data.readUInt16BE(offset);
      offset += 2;
      for (let j = 0; j < count4; j++) {
        if (offset + 6 > data.length) break;
        const id = data.readUInt16BE(offset);
        offset += 2;
        ioValues[id] = data.readUInt32BE(offset);
        offset += 4;
      }

      // 8-byte values
      const count8 = data.readUInt16BE(offset);
      offset += 2;
      for (let j = 0; j < count8; j++) {
        if (offset + 10 > data.length) break;
        const id = data.readUInt16BE(offset);
        offset += 2;
        // Store as high 32 bits for simplicity (most values fit in 32 bits)
        const high = data.readUInt32BE(offset);
        const low = data.readUInt32BE(offset + 4);
        ioValues[id] = high * 0x100000000 + low;
        offset += 8;
      }
    } else {
      // Codec 8: 1-byte IO IDs, 1-byte counts
      // const eventIoId = data.readUInt8(offset);
      offset += 1;
      // const totalElements = data.readUInt8(offset);
      offset += 1;

      // 1-byte values
      const count1 = data.readUInt8(offset);
      offset += 1;
      for (let j = 0; j < count1; j++) {
        if (offset + 2 > data.length) break;
        const id = data.readUInt8(offset);
        offset += 1;
        ioValues[id] = data.readUInt8(offset);
        offset += 1;
      }

      // 2-byte values
      const count2 = data.readUInt8(offset);
      offset += 1;
      for (let j = 0; j < count2; j++) {
        if (offset + 3 > data.length) break;
        const id = data.readUInt8(offset);
        offset += 1;
        ioValues[id] = data.readUInt16BE(offset);
        offset += 2;
      }

      // 4-byte values
      const count4 = data.readUInt8(offset);
      offset += 1;
      for (let j = 0; j < count4; j++) {
        if (offset + 5 > data.length) break;
        const id = data.readUInt8(offset);
        offset += 1;
        ioValues[id] = data.readUInt32BE(offset);
        offset += 4;
      }

      // 8-byte values
      const count8 = data.readUInt8(offset);
      offset += 1;
      for (let j = 0; j < count8; j++) {
        if (offset + 9 > data.length) break;
        const id = data.readUInt8(offset);
        offset += 1;
        const high = data.readUInt32BE(offset);
        const low = data.readUInt32BE(offset + 4);
        ioValues[id] = high * 0x100000000 + low;
        offset += 8;
      }
    }

    // Build parsed position
    const pos: ParsedPosition = {
      imei: '', // Set by caller from login state
      lat: latitude,
      lon: longitude,
      speed, // Already in km/h
      bearing: angle,
      altitude,
      timestamp: new Date(timestampMs).toISOString(),
      satellites,
    };

    // Map IO values to standard fields
    if (IO_IGNITION in ioValues) {
      pos.ignition = ioValues[IO_IGNITION] === 1;
    }
    if (IO_BATTERY_LEVEL in ioValues) {
      pos.battery_level = ioValues[IO_BATTERY_LEVEL];
    }
    if (IO_FUEL_LEVEL in ioValues) {
      pos.fuel_level = ioValues[IO_FUEL_LEVEL];
    }

    positions.push(pos);
  }

  // Send acknowledgement: 4 bytes with number of records
  const ack = Buffer.alloc(4);
  ack.writeUInt32BE(recordCount1, 0);

  return { positions, ack };
}

export { IO_IGNITION, IO_MOVEMENT, IO_BATTERY_VOLTAGE, IO_EXTERNAL_VOLTAGE, IO_FUEL_LEVEL, IO_BATTERY_LEVEL };
