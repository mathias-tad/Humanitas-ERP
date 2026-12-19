/// GPS tracker models the fleet gateway (Traccar) understands, with the protocol and the port a
/// tracker of that model sends to. Same list as the web (pages/fleet/trackerModels.ts): Traccar's
/// default ports, except the five the ERP services use on the server (5001, 5002, 5003, 5010,
/// 5011 ...): GPS103 listens on 9001, TK103 on 9002, GL100 on 9003, TRV on 9010, Suntech on 9011.
class TrackerModel {
  final String key;
  final String label;
  final String protocol;

  /// null: no port to configure (phone app) or look it up in Traccar's list (other model).
  final int? port;

  const TrackerModel(this.key, this.label, this.protocol, this.port);
}

const List<TrackerModel> trackerModels = [
  TrackerModel('teltonika', 'Teltonika (FMB, FMC, FMM, FMT)', 'teltonika', 5027),
  TrackerModel('gt06', 'Concox / Jimi (GT06, JM-VL, Wetrack, X3)', 'gt06', 5023),
  TrackerModel('h02', 'SinoTrack / H02 (ST-901, ST-906)', 'h02', 5013),
  TrackerModel('gps103', 'Coban (GPS103, TK103B, GPS303)', 'gps103', 9001),
  TrackerModel('tk103', 'TK103 / TK102 clones', 'tk103', 9002),
  TrackerModel('gl200', 'Queclink (GL, GV series)', 'gl200', 5004),
  TrackerModel('meitrack', 'Meitrack (MVT, T series)', 'meitrack', 5020),
  TrackerModel('ruptela', 'Ruptela (FM-Eco, FM-Pro)', 'ruptela', 5046),
  TrackerModel('suntech', 'Suntech (ST300, ST4300)', 'suntech', 9011),
  TrackerModel('topflytech', 'Topflytech (T8803, TLD)', 'topflytech', 5047),
  TrackerModel('huabao', 'JT808 / Huabao (many dashcams and trackers)', 'huabao', 5015),
  TrackerModel('galileo', 'Galileosky', 'galileo', 5034),
  TrackerModel('osmand', 'Traccar Client / OsmAnd app', 'osmand', 5055),
  TrackerModel('phone', 'Phone with the Humanitas app', 'osmand', null),
  TrackerModel('other', 'Other model (any Traccar protocol)', 'traccar', null),
];

const List<String> simCarriers = ['Ethio telecom', 'Safaricom Ethiopia', 'Other'];

TrackerModel trackerModelByKey(String key) =>
    trackerModels.firstWhere((m) => m.key == key, orElse: () => trackerModels.last);

/// Where a tracker of this model is configured to send ("host : port").
String trackerTarget(TrackerModel model, String host) {
  if (model.key == 'phone') return 'Switch on "Use this phone as a tracker" on the Fleet dashboard.';
  if (model.port == null) return "$host : the port of its protocol in Traccar's device list";
  return '$host : ${model.port}';
}

/// IMEI from a scan or typed text ("IMEI: 3520...", spaces, dashes); a phone id is kept as is.
String cleanDeviceId(String raw) {
  final s = raw.trim();
  if (s.toUpperCase().startsWith('PHONE-')) return s;
  final digits = s.replaceFirst(RegExp(r'^imei[:\s]*', caseSensitive: false), '').replaceAll(RegExp(r'[\s-]'), '');
  final m = RegExp(r'\d{15}').firstMatch(digits);
  return m?.group(0) ?? s;
}
