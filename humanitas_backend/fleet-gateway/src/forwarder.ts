import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';

export interface ParsedPosition {
  imei: string;
  lat: number;
  lon: number;
  speed: number;       // km/h
  bearing: number;     // degrees
  altitude: number;    // meters
  timestamp: string;   // ISO 8601
  ignition?: boolean;
  fuel_level?: number;
  battery_level?: number;
  satellites?: number;
  hdop?: number;
}

/**
 * POST each parsed position to the ERP generic HTTP ingestion endpoint.
 * Sends one request per position to keep the API simple.
 */
export async function forwardPositions(
  positions: ParsedPosition[],
  erpUrl: string,
  deviceToken: string,
): Promise<void> {
  for (const pos of positions) {
    await forwardOne(pos, erpUrl, deviceToken);
  }
}

function forwardOne(pos: ParsedPosition, erpUrl: string, deviceToken: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = new URL(erpUrl);
    const transport = url.protocol === 'https:' ? https : http;
    const body = JSON.stringify(pos);

    const req = transport.request(
      {
        hostname: url.hostname,
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: url.pathname + url.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          ...(deviceToken ? { 'X-Device-Token': deviceToken } : {}),
        },
        timeout: 10_000,
      },
      (res) => {
        // Drain the response body
        res.resume();
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
          resolve();
        } else {
          reject(new Error(`ERP returned ${res.statusCode}`));
        }
      },
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Request timeout'));
    });
    req.write(body);
    req.end();
  });
}
