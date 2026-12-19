/**
 * GPS tracker models the fleet gateway (Traccar) understands, with the protocol and the port
 * a tracker of that model must send to (TCP, and UDP where the model uses it).
 * Ports are Traccar's defaults, except protocols whose default ports other services on the
 * server use: GPS103 listens on 9001, TK103 on 9002, GL100 on 9003, TRV on 9010, Suntech on 9011
 * and GoTop on 9050.
 * Every other Traccar protocol (200+) is enabled too: choose "Other model" and use its port
 * from Traccar's device list.
 */
export interface TrackerModel {
  key: string;
  label: string;
  protocol: string;
  /** null: the phone app sends through the API, no port to configure. */
  port: number | null;
}

export const TRACKER_MODELS: TrackerModel[] = [
  { key: 'teltonika', label: 'Teltonika (FMB, FMC, FMM, FMT)', protocol: 'teltonika', port: 5027 },
  { key: 'gt06', label: 'Concox / Jimi (GT06, JM-VL, Wetrack, X3)', protocol: 'gt06', port: 5023 },
  { key: 'h02', label: 'SinoTrack / H02 (ST-901, ST-906)', protocol: 'h02', port: 5013 },
  { key: 'gps103', label: 'Coban (GPS103, TK103B, GPS303)', protocol: 'gps103', port: 9001 },
  { key: 'tk103', label: 'TK103 / TK102 clones', protocol: 'tk103', port: 9002 },
  { key: 'gl200', label: 'Queclink (GL, GV series)', protocol: 'gl200', port: 5004 },
  { key: 'meitrack', label: 'Meitrack (MVT, T series)', protocol: 'meitrack', port: 5020 },
  { key: 'ruptela', label: 'Ruptela (FM-Eco, FM-Pro)', protocol: 'ruptela', port: 5046 },
  { key: 'suntech', label: 'Suntech (ST300, ST4300)', protocol: 'suntech', port: 9011 },
  { key: 'topflytech', label: 'Topflytech (T8803, TLD)', protocol: 'topflytech', port: 5047 },
  { key: 'huabao', label: 'JT808 / Huabao (many dashcams and trackers)', protocol: 'huabao', port: 5015 },
  { key: 'galileo', label: 'Galileosky', protocol: 'galileo', port: 5034 },
  { key: 'osmand', label: 'Traccar Client / OsmAnd app', protocol: 'osmand', port: 5055 },
  { key: 'phone', label: 'Phone with the Humanitas app', protocol: 'osmand', port: null },
  { key: 'other', label: 'Other model (any Traccar protocol)', protocol: 'traccar', port: null },
];

export const SIM_CARRIERS = ['Ethio telecom', 'Safaricom Ethiopia', 'Other'];

export function trackerModel(key: string): TrackerModel {
  return TRACKER_MODELS.find((m) => m.key === key) ?? TRACKER_MODELS[TRACKER_MODELS.length - 1];
}

/** "Server address : port" line a tracker is configured with (address = the server this page is served from). */
export function trackerTarget(model: TrackerModel, host: string): string {
  if (model.key === 'phone') return 'Switch on "Use this phone as a tracker" in the mobile app (Fleet dashboard).';
  if (model.port === null) return `${host} : the port of its protocol in Traccar's device list`;
  return `${host} : ${model.port}`;
}
