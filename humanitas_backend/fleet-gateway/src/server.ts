import * as net from 'net';
import { decodeTeltonika } from './decoders/teltonika';
import { decodeGT06 } from './decoders/gt06';
import { forwardPositions, ParsedPosition } from './forwarder';

interface ProtocolConfig {
  name: string;
  port: number;
  decoder: (data: Buffer, remoteAddress: string) => { positions: ParsedPosition[]; ack: Buffer | null; imei?: string };
}

const ERP_URL = process.env.ERP_FORWARD_URL || 'http://localhost:3000/api/v1/fleet/gateway/http';
const DEVICE_TOKEN = process.env.FLEET_DEVICE_TOKEN || '';

/** Session state per TCP connection (some protocols send login first, then data). */
interface ConnectionState {
  imei?: string;
  protocol: string;
}

function createServer(config: ProtocolConfig): net.Server {
  const server = net.createServer((socket) => {
    const remote = `${socket.remoteAddress}:${socket.remotePort}`;
    const state: ConnectionState = { protocol: config.name };

    console.log(`[${config.name}] Connection from ${remote}`);

    socket.on('data', async (data) => {
      try {
        const result = config.decoder(data, socket.remoteAddress || '');

        // Persist IMEI across the connection (login packet sets it)
        if (result.imei) {
          state.imei = result.imei;
        }

        // Send acknowledgement back to the device
        if (result.ack) {
          socket.write(result.ack);
        }

        // Forward positions to ERP if we have any
        if (result.positions.length > 0) {
          const imei = state.imei || result.imei || 'unknown';
          for (const pos of result.positions) {
            pos.imei = pos.imei || imei;
          }
          try {
            await forwardPositions(result.positions, ERP_URL, DEVICE_TOKEN);
          } catch (err) {
            console.error(`[${config.name}] Forward failed for ${remote}: ${err}`);
          }
        }
      } catch (err) {
        console.error(`[${config.name}] Decode error from ${remote}: ${err}`);
      }
    });

    socket.on('error', (err) => {
      console.error(`[${config.name}] Socket error from ${remote}: ${err.message}`);
    });

    socket.on('close', () => {
      console.log(`[${config.name}] Disconnected: ${remote}`);
    });

    // Timeout idle connections after 5 minutes
    socket.setTimeout(300_000, () => {
      console.log(`[${config.name}] Timeout: ${remote}`);
      socket.destroy();
    });
  });

  server.on('error', (err) => {
    console.error(`[${config.name}] Server error: ${err.message}`);
  });

  return server;
}

function main(): void {
  const protocols: ProtocolConfig[] = [
    {
      name: 'teltonika',
      port: parseInt(process.env.TELTONIKA_PORT || '5027', 10),
      decoder: decodeTeltonika,
    },
    {
      name: 'gt06',
      port: parseInt(process.env.GT06_PORT || '5023', 10),
      decoder: decodeGT06,
    },
  ];

  for (const proto of protocols) {
    const server = createServer(proto);
    server.listen(proto.port, '0.0.0.0', () => {
      console.log(`[${proto.name}] Listening on port ${proto.port}`);
    });
  }

  console.log(`Fleet Gateway started. Forwarding to ${ERP_URL}`);
}

main();
