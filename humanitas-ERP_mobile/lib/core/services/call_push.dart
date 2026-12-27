import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_callkit_incoming/entities/entities.dart';
import 'package:flutter_callkit_incoming/flutter_callkit_incoming.dart';

/// A call in chat arriving by push (featureslist §31): the server sends `type: call` when someone
/// calls and `type: call_end` when the call is answered elsewhere, declined or over.
class CallPushData {
  final String type;
  final String callId;
  final String conversationId;
  final String kind;
  final String callerName;

  const CallPushData({required this.type, required this.callId, this.conversationId = '', this.kind = 'audio', this.callerName = ''});

  bool get isEnd => type == 'call_end';
  bool get isVideo => kind == 'video';

  /// The ring screen's title.
  String get title => isVideo ? 'Incoming video call' : 'Incoming voice call';

  /// Null for any push that is not about a call.
  static CallPushData? parse(Map<String, dynamic> data) {
    final type = data['type']?.toString();
    final id = data['call_id']?.toString() ?? '';
    if ((type != 'call' && type != 'call_end') || id.isEmpty) return null;
    return CallPushData(
      type: type!,
      callId: id,
      conversationId: data['conversation_id']?.toString() ?? '',
      kind: data['kind'] == 'video' ? 'video' : 'audio',
      callerName: data['caller_name']?.toString() ?? '',
    );
  }

  /// What the ring screen carries back to the app when the call is answered.
  Map<String, dynamic> get extra => {'callId': callId, 'conversationId': conversationId, 'kind': kind};
}

/// Firebase starts from the config files in the app (google-services.json, GoogleService-Info.plist);
/// false when they are missing, and push is then off.
Future<bool> ensureFirebase() async {
  try {
    if (Firebase.apps.isEmpty) await Firebase.initializeApp();
    return true;
  } catch (_) {
    return false;
  }
}

/// Shows or stops the phone's incoming-call screen for a call push.
/// In the foreground the chat socket already shows the call, so only a stop is acted on.
Future<void> handleCallPush(Map<String, dynamic> data, {bool foreground = false}) async {
  final push = CallPushData.parse(data);
  if (push == null) return;
  try {
    if (push.isEnd) {
      await FlutterCallkitIncoming.endCall(push.callId);
      return;
    }
    if (foreground) return;
    await FlutterCallkitIncoming.showCallkitIncoming(CallKitParams(
      id: push.callId,
      nameCaller: push.callerName.isEmpty ? 'Someone' : push.callerName,
      appName: 'Humanitas',
      handle: push.title,
      type: push.isVideo ? 1 : 0,
      duration: 45000,
      extra: push.extra,
    ));
  } catch (_) {
    // A phone without the call screen still gets the call when the app opens.
  }
}

/// Runs in the background (app closed or in the background) for every push.
@pragma('vm:entry-point')
Future<void> firebaseBackgroundHandler(RemoteMessage message) async {
  await ensureFirebase();
  await handleCallPush(message.data);
}

/// Answer or decline pressed on the phone's incoming-call screen.
class CallPushAction {
  final String callId;
  final String conversationId;
  final bool video;
  final bool accepted;
  const CallPushAction({required this.callId, this.conversationId = '', this.video = false, required this.accepted});

  /// From the call screen's own record of the call.
  static CallPushAction? fromParams(CallKitParams p, {required bool accepted}) =>
      fromBody({'id': p.id, 'type': p.type, 'extra': p.extra}, accepted: accepted);

  /// From the call screen's event body or one of its active calls; null when it is not ours.
  static CallPushAction? fromBody(dynamic body, {required bool accepted}) {
    if (body is! Map) return null;
    final extra = body['extra'] is Map ? Map<String, dynamic>.from(body['extra'] as Map) : const <String, dynamic>{};
    final id = (extra['callId'] ?? body['id'])?.toString() ?? '';
    if (id.isEmpty) return null;
    return CallPushAction(
      callId: id,
      conversationId: extra['conversationId']?.toString() ?? '',
      video: extra['kind'] == 'video' || body['type'] == 1,
      accepted: accepted,
    );
  }
}

/// The phone's incoming-call screen as the app sees it (a fake in tests).
abstract class CallPushBridge {
  /// Answer / decline pressed while the app was running in the background.
  Stream<CallPushAction> get actions;

  /// A call answered on that screen before the app had started.
  Future<List<CallPushAction>> answered();

  /// Takes the screen and its notification away (answered or declined in the app).
  Future<void> dismiss(String callId);
}

class CallkitBridge implements CallPushBridge {
  const CallkitBridge();

  @override
  Stream<CallPushAction> get actions => FlutterCallkitIncoming.onEvent
      .map((CallEvent? e) => switch (e) {
            CallEventActionCallAccept(:final callKitParams) => CallPushAction.fromParams(callKitParams, accepted: true),
            CallEventActionCallDecline(:final callKitParams) => CallPushAction.fromParams(callKitParams, accepted: false),
            _ => null,
          })
      .where((a) => a != null)
      .cast<CallPushAction>()
      .handleError((_) {});

  @override
  Future<List<CallPushAction>> answered() async {
    try {
      final calls = await FlutterCallkitIncoming.activeCalls();
      return [
        for (final c in calls)
          if (c.isAccepted) ?CallPushAction.fromParams(c, accepted: true),
      ];
    } catch (_) {
      return const [];
    }
  }

  @override
  Future<void> dismiss(String callId) async {
    try {
      await FlutterCallkitIncoming.endCall(callId);
    } catch (_) {}
  }
}
