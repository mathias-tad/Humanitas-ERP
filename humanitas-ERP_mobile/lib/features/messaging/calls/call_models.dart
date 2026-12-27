/// Voice and video calls in chat (featureslist §31): what the server says about a call, and the
/// line a finished call leaves in the conversation (`call:<audio|video>:<reason>:<seconds>`).
library;

class CallInfo {
  final String id;
  final String conversationId;
  final String kind;
  final String startedBy;
  final bool direct;
  final List<String> invited;
  final List<String> members;
  final String state;

  const CallInfo({
    required this.id,
    required this.conversationId,
    this.kind = 'audio',
    this.startedBy = '',
    this.direct = true,
    this.invited = const [],
    this.members = const [],
    this.state = 'ringing',
  });

  factory CallInfo.fromJson(Map<String, dynamic> j) => CallInfo(
        id: j['id']?.toString() ?? '',
        conversationId: j['conversationId']?.toString() ?? '',
        kind: j['kind'] == 'video' ? 'video' : 'audio',
        startedBy: j['startedBy']?.toString() ?? '',
        direct: j['direct'] != false,
        invited: [for (final v in (j['invited'] is List ? j['invited'] as List : const [])) v.toString()],
        members: [for (final v in (j['members'] is List ? j['members'] as List : const [])) v.toString()],
        state: j['state']?.toString() ?? 'ringing',
      );

  bool get isVideo => kind == 'video';

  CallInfo withMembers(List<String> m) =>
      CallInfo(id: id, conversationId: conversationId, kind: kind, startedBy: startedBy, direct: direct, invited: invited, members: m, state: state);
}

class CallLine {
  final String kind;
  final String reason;
  final int seconds;
  const CallLine(this.kind, this.reason, this.seconds);

  static CallLine? parse(String? content) {
    final p = (content ?? '').split(':');
    if (p.length < 4 || p[0] != 'call' || (p[1] != 'audio' && p[1] != 'video')) return null;
    if (!const ['missed', 'declined', 'cancelled', 'completed'].contains(p[2])) return null;
    return CallLine(p[1], p[2], int.tryParse(p[3]) ?? 0);
  }

  bool get missed => reason == 'missed';

  String get text {
    final what = kind == 'video' ? 'Video call' : 'Voice call';
    switch (reason) {
      case 'missed':
        return 'Missed ${what.toLowerCase()}';
      case 'declined':
        return '$what declined';
      case 'cancelled':
        return '$what cancelled';
      default:
        return '$what · ${callClock(seconds)}';
    }
  }
}

/// 192 → "3:12"; 3725 → "1:02:05".
String callClock(int seconds) {
  final s = seconds < 0 ? 0 : seconds;
  final h = s ~/ 3600;
  final m = (s % 3600) ~/ 60;
  final r = (s % 60).toString().padLeft(2, '0');
  return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:$r' : '$m:$r';
}

/// Why a call could not start, in words.
const callErrors = <String, String>{
  'busy': 'Already in a call',
  'alone': 'There is nobody else in this conversation to call',
  'too_many': 'Group calls take up to 8 people',
  'not_in_channels': 'Calls are for direct chats and groups, not channels',
  'forbidden': 'You are not in this conversation',
  'not_found': 'That call has ended',
  'ended': 'That call has ended',
  'not_invited': 'You were not called in this call',
  'unavailable': 'Calls are not available right now; try again',
};
