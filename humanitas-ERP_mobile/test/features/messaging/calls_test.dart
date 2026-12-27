import 'package:flutter/material.dart';
import 'package:flutter_callkit_incoming/entities/entities.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:humanitas_erp_mobile/core/services/call_push.dart';
import 'package:humanitas_erp_mobile/features/messaging/calls/call_controller.dart';
import 'package:humanitas_erp_mobile/features/messaging/calls/call_layer.dart';
import 'package:humanitas_erp_mobile/features/messaging/calls/call_models.dart';
import 'package:humanitas_erp_mobile/features/messaging/calls/mesh_call.dart';
import 'package:humanitas_erp_mobile/features/messaging/calls/screen_capture.dart';

class _FakeSignal implements CallSignal {
  final handlers = <String, void Function(dynamic)>{};
  final emitted = <(String, Map<String, dynamic>)>[];
  Map<String, dynamic>? Function(String event, Map<String, dynamic> data) answer = (_, __) => null;
  bool isConnected = true;
  @override
  String? get socketId => 'me-socket';
  @override
  bool get connected => isConnected;
  @override
  void on(String event, void Function(dynamic) handler) => handlers[event] = handler;
  @override
  void emit(String event, Map<String, dynamic> data) => emitted.add((event, data));
  @override
  Future<Map<String, dynamic>?> request(String event, Map<String, dynamic> data) async => answer(event, data);
  void push(String event, Map<String, dynamic> data) => handlers[event]!(data);
}

class _FakeTrack implements MediaStreamTrack {
  final String name;
  bool stopped = false;
  _FakeTrack(this.name);
  @override
  String? get kind => 'video';
  @override
  Future<void> stop() async => stopped = true;
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _FakeStream implements MediaStream {
  final List<MediaStreamTrack> video;
  _FakeStream([this.video = const []]);
  @override
  List<MediaStreamTrack> getTracks() => video;
  @override
  List<MediaStreamTrack> getAudioTracks() => const [];
  @override
  List<MediaStreamTrack> getVideoTracks() => video;
  @override
  Future<void> dispose() async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _FakeMesh extends MeshCall {
  final offered = <String>[];
  final received = <(String, Map<String, dynamic>)>[];
  bool closed = false;
  final sentVideo = <String>[];
  _FakeMesh({required super.iceServers, required super.localStream, required super.send, required super.onRemoteStream});
  @override
  Future<void> offerTo(List<String> userIds) async => offered.addAll(userIds);
  @override
  Future<void> receive(String from, Map<String, dynamic> data) async => received.add((from, data));
  @override
  Future<void> drop(String userId) async {}
  @override
  Future<void> close() async => closed = true;
  @override
  Future<void> replaceVideo(MediaStreamTrack track) async => sentVideo.add((track as _FakeTrack).name);
}

class _FakeScreen implements ScreenCapture {
  MediaStream? next;
  int stops = 0;
  @override
  Future<MediaStream?> start() async => next;
  @override
  Future<void> stop() async => stops++;
}

Map<String, dynamic> _call({String id = 'k1', String kind = 'video', List<String> members = const ['u2']}) =>
    {'id': id, 'conversationId': 'c1', 'kind': kind, 'startedBy': 'u2', 'direct': true, 'invited': ['u1'], 'members': members, 'state': 'ringing'};

void main() {
  // The ring vibrates through the platform channel.
  TestWidgetsFlutterBinding.ensureInitialized();
  late _FakeSignal signal;
  late _FakeMesh? mesh;
  late _FakeScreen screen;
  CallController controller({bool mediaFails = false, MediaStream? camera}) {
    signal = _FakeSignal();
    mesh = null;
    screen = _FakeScreen();
    return CallController(
      screen: screen,
      me: () => 'u1',
      signal: signal,
      iceServers: () async => const [],
      openMedia: (_) async => mediaFails ? throw Exception('denied') : (camera ?? _FakeStream()),
      newMesh: ({required iceServers, required localStream, required send, required onRemoteStream}) =>
          mesh = _FakeMesh(iceServers: iceServers, localStream: localStream, send: send, onRemoteStream: onRemoteStream),
    );
  }

  group('call lines', () {
    test('reads the line a call leaves and says it in words', () {
      expect(CallLine.parse('call:video:completed:192')!.text, 'Video call · 3:12');
      expect(CallLine.parse('call:audio:missed:0')!.text, 'Missed voice call');
      expect(CallLine.parse('call:audio:missed:0')!.missed, isTrue);
      expect(CallLine.parse('hello'), isNull);
      expect(callClock(3725), '1:02:05');
      expect(CallInfo.fromJson(_call()).isVideo, isTrue);
    });
  });

  group('CallController', () {
    test('rings on an incoming call and stops when another device answers it', () {
      final c = controller();
      signal.push('call:incoming', _call());
      expect(c.state.incoming?.id, 'k1');
      signal.push('call:handled', {'callId': 'k1', 'by': 'phone-2'});
      expect(c.state.incoming, isNull);
      c.dispose();
    });

    test('answering joins the call and offers to everyone already in it', () async {
      final c = controller();
      signal.push('call:incoming', _call());
      signal.answer = (event, _) => event == 'call:accept' ? {'ok': true, 'call': _call(members: ['u2', 'u1'])} : null;
      await c.accept(video: true);
      expect(c.state.inCall, isTrue);
      expect(c.state.phase, 'active');
      expect(mesh!.offered, ['u2']);
      // Media from the others goes to the mesh.
      signal.push('call:signal', {'callId': 'k1', 'from': 'u2', 'data': {'type': 'answer', 'sdp': 'x'}});
      expect(mesh!.received.single.$1, 'u2');
      await c.hangUp();
      expect(signal.emitted.last.$1, 'call:leave');
      expect(signal.emitted.last.$2, {'callId': 'k1'});
      expect(c.state.inCall, isFalse);
      expect(mesh!.closed, isTrue);
      c.dispose();
    });

    test('a call made rings until someone joins; declined says so', () async {
      final c = controller();
      signal.answer = (event, _) => event == 'call:start' ? {'ok': true, 'call': _call(members: ['u1'])} : null;
      await c.startCall('c1', video: false);
      expect(c.state.phase, 'outgoing');
      signal.push('call:joined', {'callId': 'k1', 'userId': 'u2', 'members': ['u1', 'u2']});
      expect(c.state.phase, 'active');
      expect(c.state.active!.members, ['u1', 'u2']);
      signal.push('call:ended', {'callId': 'k1', 'reason': 'declined'});
      await Future<void>.delayed(Duration.zero);
      expect(c.state.inCall, isFalse);
      expect(c.state.notice, 'The call was declined');
      c.dispose();
    });

    test('says why a call could not start, and asks for the microphone', () async {
      final c = controller();
      signal.answer = (_, __) => {'ok': false, 'error': 'busy'};
      await c.startCall('c1', video: false);
      expect(c.state.notice, 'Already in a call');
      expect(c.state.inCall, isFalse);
      final d = controller(mediaFails: true);
      await d.startCall('c1', video: true);
      expect(d.state.notice, 'Allow the microphone and camera to call');
      c.dispose();
      d.dispose();
    });

    test('goes to a small bar to chat and back, and shows who shares their screen', () async {
      final c = controller();
      signal.push('call:incoming', _call());
      signal.answer = (event, _) => event == 'call:accept' ? {'ok': true, 'call': _call(members: ['u2', 'u1'])} : null;
      await c.accept(video: true);
      c.minimize();
      expect(c.state.minimized, isTrue);
      expect(c.state.inCall, isTrue);
      c.restore();
      expect(c.state.minimized, isFalse);
      signal.push('call:media', {'callId': 'k1', 'userId': 'u2', 'audio': true, 'video': true, 'screen': true});
      expect(c.state.remoteSharing, {'u2': true});
      signal.push('call:media', {'callId': 'other', 'userId': 'u3', 'screen': true});
      expect(c.state.remoteSharing.containsKey('u3'), isFalse);
      await c.hangUp();
      c.dispose();
    });

    test('answer pressed on the phone call screen joins the call, even before it rang in the app', () async {
      final c = controller();
      signal.answer = (event, data) => event == 'call:accept' && data['callId'] == 'k9' ? {'ok': true, 'call': _call(id: 'k9', members: ['u2', 'u1'])} : null;
      await c.answerPushed(const CallPushAction(callId: 'k9', conversationId: 'c1', video: true, accepted: true));
      expect(c.state.active?.id, 'k9');
      expect(c.state.phase, 'active');
      expect(mesh!.offered, ['u2']);
      // Pressed again (the event and the start-up check): nothing more happens.
      await c.answerPushed(const CallPushAction(callId: 'k9', accepted: true));
      expect(mesh!.offered, ['u2']);
      await c.hangUp();
      c.dispose();
    });

    test('decline pressed on the phone call screen tells the server', () async {
      final c = controller();
      await c.declinePushed('k5');
      expect(signal.emitted.single.$1, 'call:decline');
      expect(signal.emitted.single.$2, {'callId': 'k5'});
      signal.push('call:incoming', _call());
      await c.declinePushed('k1');
      expect(c.state.incoming, isNull);
      expect(signal.emitted.last.$1, 'call:decline');
      expect(signal.emitted.last.$2, {'callId': 'k1'});
      c.dispose();
    });

    test('shares the screen in place of the camera and puts the camera back', () async {
      final cam = _FakeTrack('camera');
      final c = controller(camera: _FakeStream([cam]));
      signal.push('call:incoming', _call());
      signal.answer = (event, _) => event == 'call:accept' ? {'ok': true, 'call': _call(members: ['u2', 'u1'])} : null;
      await c.accept(video: true);
      final shared = _FakeTrack('screen');
      screen.next = _FakeStream([shared]);
      await c.toggleShare();
      expect(c.state.sharing, isTrue);
      expect(mesh!.sentVideo, ['screen']);
      expect(signal.emitted.last.$2['screen'], isTrue);
      // Mute keeps telling the others the screen is still shared.
      c.toggleMute();
      expect(signal.emitted.last.$2['screen'], isTrue);
      await c.toggleShare();
      expect(c.state.sharing, isFalse);
      expect(mesh!.sentVideo, ['screen', 'camera']);
      expect(shared.stopped, isTrue);
      expect(screen.stops, 1);
      expect(signal.emitted.last.$2['screen'], isFalse);
      // Saying no to sharing changes nothing.
      screen.next = null;
      await c.toggleShare();
      expect(c.state.sharing, isFalse);
      await c.hangUp();
      c.dispose();
    });

    test('a voice call has no screen sharing', () async {
      final c = controller();
      signal.push('call:incoming', _call(kind: 'audio'));
      signal.answer = (event, _) => event == 'call:accept' ? {'ok': true, 'call': _call(kind: 'audio', members: ['u2', 'u1'])} : null;
      await c.accept(video: false);
      screen.next = _FakeStream([_FakeTrack('screen')]);
      await c.toggleShare();
      expect(c.state.sharing, isFalse);
      await c.hangUp();
      c.dispose();
    });

    test('declining tells the server and stops ringing', () {
      final c = controller();
      signal.push('call:incoming', _call());
      c.decline();
      expect(signal.emitted.single.$1, 'call:decline');
      expect(signal.emitted.single.$2, {'callId': 'k1'});
      expect(c.state.incoming, isNull);
      c.dispose();
    });
  });

  testWidgets('the incoming call card answers with or without video and declines', (tester) async {
    final c = controller();
    signal.push('call:incoming', _call());
    signal.answer = (_, __) => null;
    await tester.pumpWidget(ProviderScope(
      overrides: [callControllerProvider.overrideWith((_) => c)],
      child: MaterialApp(home: Scaffold(body: IncomingCallCard(info: CallInfo.fromJson(_call()), caller: 'Abebe Kebede'))),
    ));
    expect(find.text('Incoming video call'), findsOneWidget);
    expect(find.text('Abebe Kebede'), findsOneWidget);
    expect(find.byKey(const Key('call-answer-voice')), findsOneWidget);
    await tester.tap(find.byKey(const Key('call-decline')));
    await tester.pump();
    expect(signal.emitted.single.$1, 'call:decline');
  });

  group('call push', () {
    test('reads call pushes and ignores others', () {
      final p = CallPushData.parse({'type': 'call', 'call_id': 'k1', 'conversation_id': 'c1', 'kind': 'video', 'caller_name': 'Abebe'})!;
      expect(p.isVideo, isTrue);
      expect(p.title, 'Incoming video call');
      expect(p.extra, {'callId': 'k1', 'conversationId': 'c1', 'kind': 'video'});
      expect(CallPushData.parse({'type': 'call_end', 'call_id': 'k1'})!.isEnd, isTrue);
      expect(CallPushData.parse({'type': 'leave_approval_requests'}), isNull);
      expect(CallPushData.parse({'type': 'call'}), isNull);
    });

    test('reads what the phone call screen sends back', () {
      final a = CallPushAction.fromBody({'id': 'k1', 'type': 0, 'extra': {'callId': 'k1', 'conversationId': 'c1', 'kind': 'video'}}, accepted: true)!;
      expect((a.callId, a.conversationId, a.video, a.accepted), ('k1', 'c1', true, true));
      expect(CallPushAction.fromBody({'id': 'k2', 'type': 0}, accepted: false)!.video, isFalse);
      expect(CallPushAction.fromBody('x', accepted: true), isNull);
      final p = CallPushAction.fromParams(const CallKitParams(id: 'k3', type: 1, extra: {'callId': 'k3', 'conversationId': 'c9', 'kind': 'video'}), accepted: true)!;
      expect((p.callId, p.conversationId, p.video), ('k3', 'c9', true));
    });
  });
}
