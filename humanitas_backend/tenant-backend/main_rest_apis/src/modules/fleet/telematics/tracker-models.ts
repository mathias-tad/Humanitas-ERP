/**
 * Which port each GPS tracker brand sends to (the Traccar gateway in deploy/fleet-gateway).
 * Ports are Traccar's defaults, except protocols whose default ports other services on the server
 * use (5001-5011, 6001-6020, 5050): they listen on 9001 (GPS103), 9002 (TK103), 9003 (GL100),
 * 9010 (TRV), 9011 (Suntech) and 9050 (GoTop), as in docker-compose.fleet-gateway.yml. Keep both in step.
 * The web and the app read this list from GET /fleet/devices/gateway-info.
 */
export interface TrackerModelInfo {
  key: string;
  brand: string;
  /** Example models, so a user finds their device. */
  models: string;
  protocol: string;
  /** null: no port (phone app), or look it up (other models). */
  port: number | null;
  /** How the server address is usually set on this brand. */
  setup: string;
}

/** Ports other services use on the server: no tracker is sent there. */
export const ERP_RESERVED_PORTS = [4001, 4002, 4003, 4010, 4011, 5001, 5002, 5003, 5010, 5011, 5050, 6001, 6010, 6011, 6020, 7001, 7010];

const SMS = "By SMS or the vendor's tool: set the server address and port (see the tracker's manual for its command)";

export const TRACKER_MODELS: TrackerModelInfo[] = [
  { key: 'teltonika', brand: 'Teltonika', models: 'FMB920, FMB120, FMB130, FMB140, FMC130, FMC920, FMM130, FMT100', protocol: 'teltonika', port: 5027,
    setup: 'Teltonika Configurator or FOTA WEB: GPRS > Server settings: Domain, Port, Protocol TCP' },
  { key: 'gt06', brand: 'Concox / Jimi IoT', models: 'GT06N, GT06E, JM-VL01, JM-VL03, Wetrack2, X3, AT4, GV20', protocol: 'gt06', port: 5023, setup: SMS },
  { key: 'h02', brand: 'SinoTrack and H02 trackers', models: 'ST-901, ST-902, ST-906, ST-907, many "H02" clones', protocol: 'h02', port: 5013, setup: SMS },
  { key: 'gps103', brand: 'Coban', models: 'GPS103, GPS303, TK103B, TK303, TK104', protocol: 'gps103', port: 9001, setup: SMS },
  { key: 'tk103', brand: 'TK103 / TK102 clones', models: 'TK102, TK103 (Xexun-style)', protocol: 'tk103', port: 9002, setup: SMS },
  { key: 'gl200', brand: 'Queclink', models: 'GV55, GV300, GV350, GV500, GL300, GL320', protocol: 'gl200', port: 5004, setup: 'Queclink Manage Tool or SMS (AT+GTSRI / AT+GTBSI)' },
  { key: 'meitrack', brand: 'Meitrack', models: 'MVT380, MVT600, T333, T366, P88L', protocol: 'meitrack', port: 5020, setup: 'Meitrack Manager or SMS' },
  { key: 'ruptela', brand: 'Ruptela', models: 'FM-Eco4, FM-Pro4, FM-Tco4, HCV5', protocol: 'ruptela', port: 5046, setup: 'Ruptela Device Center' },
  { key: 'suntech', brand: 'Suntech', models: 'ST300, ST310U, ST340, ST4300, ST4340', protocol: 'suntech', port: 9011, setup: 'Suntech SyncTrack or SMS' },
  { key: 'topflytech', brand: 'Topflytech', models: 'T8803, T8806, TLD1, TLW1', protocol: 'topflytech', port: 5047, setup: SMS },
  { key: 'huabao', brand: 'JT808 / Huabao', models: 'JT808 trackers and dashcams (many Chinese brands)', protocol: 'huabao', port: 5015, setup: SMS },
  { key: 'galileo', brand: 'Galileosky', models: 'Galileosky 7.0, 10, Base Block', protocol: 'galileo', port: 5034, setup: 'Galileosky Configurator' },
  { key: 'wialon', brand: 'Wialon IPS devices', models: 'Trackers set to the Wialon IPS protocol', protocol: 'wialon', port: 5039, setup: "The vendor's tool: protocol Wialon IPS" },
  { key: 'osmand', brand: 'Traccar Client / OsmAnd apps', models: 'Traccar Client (Android, iOS), OsmAnd', protocol: 'osmand', port: 5055,
    setup: 'In the app: server URL http://<address>:5055, device id = the id you claim' },
  { key: 'phone', brand: 'Phone with the Humanitas app', models: 'Android and iPhone', protocol: 'osmand', port: null,
    setup: 'Fleet dashboard in the app: switch on "Use this phone as a tracker", then claim its QR code' },
  { key: 'other', brand: 'Other model', models: 'Any of the 200+ models Traccar supports', protocol: 'traccar', port: null,
    setup: "Find the model on traccar.org/devices: use its protocol's port (if that port is 5001-5011, 6001-6020 or 5050, ask support: it listens elsewhere)" },
];

export function trackerPort(protocol: string | null | undefined): number | null {
  if (!protocol) return null;
  return TRACKER_MODELS.find((m) => m.protocol === protocol && m.port !== null)?.port ?? null;
}

/** What a company needs to point its trackers at the gateway. */
export function gatewayInfo(env: Record<string, string | undefined> = process.env) {
  const host = (env.FLEET_GPS_HOST ?? '').trim() || null;
  return {
    host,
    transport: 'TCP (UDP also open)',
    models: TRACKER_MODELS,
  };
}
