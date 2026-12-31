import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

import '../../../core/providers/auth_provider.dart';
import '../../../core/providers/providers.dart';
import '../services/messaging_socket_service.dart';
import '../../../core/services/call_push.dart';
import 'call_models.dart';
import 'mesh_call.dart';
import 'screen_capture.dart';

/// The chat socket as calls use it (a fake in tests).
abstract class CallSignal {
  String? get socketId;
  bool get connected;
  void on(String event, void Function(dynamic) handler);
  void emit(String event, Map<String, dynamic> data);
  Future<Map<String, dynamic>?> request(String event, Map<String, dynamic> data);
}

class _SocketSignal implements CallSignal {
  final MessagingSocketService s;
  _SocketSignal(this.s);
  @override
  String? get socketId => s.socketId;
  @override
  bool get connected => s.isConnected;
  @override
  void on(String event, void Function(dynamic) handler) => s.on(event, handler);
  @override
  void emit(String event, Map<String, dynamic> data) => s.emit(event, data);
  @override
  Future<Map<String, dynamic>?> request(String event, Map<String, dynamic> data) => s.request(event, data);
}

class CallState {
  final CallInfo? incoming;
  final CallInfo? active;
  /// idle | outgoing (ringing the others) | active (talking)
  final String phase;
  final DateTime? startedAt;
  final MediaStream? local;
  final Map<String, MediaStream> remote;
  final bool muted;
  final bool cameraOn;
  /// The call goes on in a small bar while the person chats or uses the app.
  final bool minimized;
  /// Who is sharing their screen now.
  final Map<String, bool> remoteSharing;
  /// This phone is sharing its screen in place of the camera.
  final bool sharing;
  /// Users with raised hands.
  final List<String> hands;
  /// Latest reaction emoji.
  final String? lastReaction;
  /// Call locked by host.
  final bool locked;
  /// A message to show once (declined, no answer, could not start).
  final String? notice;

  const CallState({
    this.incoming,
    this.active,
    this.phase = 'idle',
    this.startedAt,
    this.local,
    this.remote = const {},
    this.muted = false,
    this.cameraOn = false,
    this.minimized = false,
    this.remoteSharing = const {},
    this.sharing = false,
    this.hands = const [],
    this.lastReaction,
    this.locked = false,
    this.notice,
  });

  bool get inCall => active != null;

  CallState copy({
    Object? incoming = _keep,
    Object? active = _keep,
    String? phase,
    Object? startedAt = _keep,
    Object? local = _keep,
    Map<String, MediaStream>? remote,
    bool? muted,
    bool? cameraOn,
    bool? minimized,
    Map<String, bool>? remoteSharing,
    bool? sharing,
    List<String>? hands,
    Object? lastReaction = _keep,
    bool? locked,
    Object? notice = _keep,
  }) =>
      CallState(
        incoming: identical(incoming, _keep) ? this.incoming : incoming as CallInfo?,
        active: identical(active, _keep) ? this.active : active as CallInfo?,
        phase: phase ?? this.phase,
        startedAt: identical(startedAt, _keep) ? this.startedAt : startedAt as DateTime?,
        local: identical(local, _keep) ? this.local : local as MediaStream?,
        remote: remote ?? this.remote,
        muted: muted ?? this.muted,
        cameraOn: cameraOn ?? this.cameraOn,
        minimized: minimized ?? this.minimized,
        remoteSharing: remoteSharing ?? this.remoteSharing,
        sharing: sharing ?? this.sharing,
        hands: hands ?? this.hands,
        lastReaction: identical(lastReaction, _keep) ? this.lastReaction : lastReaction as String?,
        locked: locked ?? this.locked,
        notice: identical(notice, _keep) ? this.notice : notice as String?,
      );
}

const _keep = Object();

typedef MediaOpener = Future<MediaStream> Function(bool video);
typedef MeshFactory = MeshCall Function({
  required List<Map<String, dynamic>> iceServers,
  required MediaStream localStream,
  required void Function(String to, Map<String, dynamic> data) send,
  required void Function(String userId, MediaStream? stream) onRemoteStream,
});

Future<MediaStream> _openMedia(bool video) => navigator.mediaDevices.getUserMedia({
      'audio': true,
      'video': video ? {'facingMode': 'user', 'width': 1280, 'height': 720} : false,
    });

/// Voice and video calls in chat (featureslist §31), the same flow as the web: ringing, answering
/// on one device (the others stop ringing), mute, camera, hang up; media peer to peer (WebRTC).
class CallController extends StateNotifier<CallState> {
  final String Function() me;
  final CallSignal signal;
  final MediaOpener openMedia;
  final Future<List<Map<String, dynamic>>> Function() iceServers;
  final MeshFactory newMesh;
  final ScreenCapture screen;
  MeshCall? _mesh;
  Timer? _ring;
  MediaStream? _screenStream;

  CallController({
    required this.me,
    required this.signal,
    required this.iceServers,
    MediaOpener? openMedia,
    MeshFactory? newMesh,
    ScreenCapture? screen,
  })  : openMedia = openMedia ?? _openMedia,
        screen = screen ?? const DeviceScreenCapture(),
        newMesh = newMesh ??
            (({required iceServers, required localStream, required send, required onRemoteStream}) =>
                MeshCall(iceServers: iceServers, localStream: localStream, send: send, onRemoteStream: onRemoteStream)),
        super(const CallState()) {
    signal.on('call:incoming', (d) => _onIncoming(_map(d)));
    signal.on('call:handled', (d) => _onHandled(_map(d)));
    signal.on('call:joined', (d) => _onJoined(_map(d)));
    signal.on('call:signal', (d) => _onSignal(_map(d)));
    signal.on('call:left', (d) => _onLeft(_map(d)));
    signal.on('call:ended', (d) => _onEnded(_map(d)));
    signal.on('call:media', (d) => _onMedia(_map(d)));
  }

  void _onMedia(Map<String, dynamic> d) {
    if (state.active?.id != d['callId']) return;
    state = state.copy(remoteSharing: {...state.remoteSharing, d['userId'].toString(): d['screen'] == true});
  }

  /// Keep talking in a small bar (to chat or use the app), and back to the call screen.
  void minimize() => state = state.copy(minimized: true);
  void restore() => state = state.copy(minimized: false);

  static Map<String, dynamic> _map(dynamic d) => d is Map ? Map<String, dynamic>.from(d) : const {};

  void _startRing() {
    _ring?.cancel();
    HapticFeedback.heavyImpact();
    _ring = Timer.periodic(const Duration(seconds: 2), (_) => HapticFeedback.heavyImpact());
  }

  void _stopRing() {
    _ring?.cancel();
    _ring = null;
  }

  void clearNotice() => state = state.copy(notice: null);

  void _onIncoming(Map<String, dynamic> d) {
    final info = CallInfo.fromJson(d);
    if (state.inCall) {
      signal.emit('call:decline', {'callId': info.id});
      return;
    }
    state = state.copy(incoming: info);
    _startRing();
  }

  void _onHandled(Map<String, dynamic> d) {
    // Answered or declined on another device.
    if (d['by'] != signal.socketId && state.incoming?.id == d['callId']) {
      _stopRing();
      state = state.copy(incoming: null);
    }
  }

  void _onJoined(Map<String, dynamic> d) {
    final a = state.active;
    if (a == null || a.id != d['callId']) return;
    final members = [for (final m in (d['members'] is List ? d['members'] as List : const [])) m.toString()];
    if (d['userId']?.toString() != me()) _stopRing();
    state = state.copy(active: a.withMembers(members), phase: 'active', startedAt: state.startedAt ?? DateTime.now());
  }

  void _onSignal(Map<String, dynamic> d) {
    if (state.active?.id == d['callId'] && d['data'] is Map) {
      unawaited(_mesh?.receive(d['from'].toString(), Map<String, dynamic>.from(d['data'] as Map)));
    }
  }

  void _onLeft(Map<String, dynamic> d) {
    final a = state.active;
    if (a == null || a.id != d['callId']) return;
    unawaited(_mesh?.drop(d['userId'].toString()));
    state = state.copy(active: a.withMembers(a.members.where((m) => m != d['userId']).toList()));
  }

  void _onEnded(Map<String, dynamic> d) {
    if (state.incoming?.id == d['callId']) {
      _stopRing();
      state = state.copy(incoming: null);
    }
    if (state.active?.id != d['callId']) return;
    final reason = d['reason'];
    final notice = reason == 'declined'
        ? 'The call was declined'
        : (reason == 'missed' && state.phase == 'outgoing')
            ? 'No answer'
            : null;
    unawaited(_cleanup(notice: notice));
  }

  Future<void> _cleanup({String? notice}) async {
    _stopRing();
    await _stopScreen();
    await _mesh?.close();
    _mesh = null;
    final local = state.local;
    for (final t in local?.getTracks() ?? const <MediaStreamTrack>[]) {
      await t.stop();
    }
    await local?.dispose();
    state = CallState(incoming: state.incoming, notice: notice);
  }

  Future<void> _begin(CallInfo info, MediaStream local, String phase, {required bool camera}) async {
    final servers = await iceServers();
    _mesh = newMesh(
      iceServers: servers,
      localStream: local,
      send: (to, data) => signal.emit('call:signal', {'callId': info.id, 'to': to, 'data': data}),
      onRemoteStream: (u, s) {
        final remote = Map<String, MediaStream>.from(state.remote);
        if (s == null) {
          remote.remove(u);
        } else {
          remote[u] = s;
        }
        state = state.copy(remote: remote);
      },
    );
    state = state.copy(active: info, phase: phase, startedAt: phase == 'active' ? DateTime.now() : null, local: local, remote: const {}, muted: false, cameraOn: camera, minimized: false, remoteSharing: const {}, sharing: false);
  }

  Future<void> startCall(String conversationId, {required bool video}) async {
    if (state.inCall) {
      state = state.copy(notice: callErrors['busy']);
      return;
    }
    final MediaStream local;
    try {
      local = await openMedia(video);
    } catch (_) {
      state = state.copy(notice: video ? 'Allow the microphone and camera to call' : 'Allow the microphone to call');
      return;
    }
    final res = await signal.request('call:start', {'conversationId': conversationId, 'kind': video ? 'video' : 'audio'});
    if (res == null || res['ok'] != true || res['call'] is! Map) {
      for (final t in local.getTracks()) {
        await t.stop();
      }
      state = state.copy(notice: callErrors[res?['error']] ?? 'The call could not start');
      return;
    }
    await _begin(CallInfo.fromJson(Map<String, dynamic>.from(res['call'] as Map)), local, 'outgoing', camera: video);
    _startRing();
  }

  Future<void> accept({required bool video}) async {
    final info = state.incoming;
    if (info == null) return;
    _stopRing();
    state = state.copy(incoming: null);
    final MediaStream local;
    try {
      local = await openMedia(video);
    } catch (_) {
      signal.emit('call:decline', {'callId': info.id});
      state = state.copy(notice: 'Allow the microphone to answer');
      return;
    }
    final res = await signal.request('call:accept', {'callId': info.id});
    if (res == null || res['ok'] != true || res['call'] is! Map) {
      for (final t in local.getTracks()) {
        await t.stop();
      }
      state = state.copy(notice: callErrors[res?['error']] ?? 'The call could not be answered');
      return;
    }
    final call = CallInfo.fromJson(Map<String, dynamic>.from(res['call'] as Map));
    await _begin(call, local, 'active', camera: video);
    // The one who joins offers to everyone already talking.
    await _mesh?.offerTo(call.members.where((m) => m != me()).toList());
  }

  void decline() {
    final info = state.incoming;
    if (info == null) return;
    _stopRing();
    signal.emit('call:decline', {'callId': info.id});
    state = state.copy(incoming: null);
  }

  Future<void> hangUp() async {
    final a = state.active;
    if (a != null) signal.emit('call:leave', {'callId': a.id});
    await _cleanup();
  }

  /// Waits (a little) for the chat socket, e.g. when the phone's call screen started the app.
  Future<bool> _waitConnected() async {
    for (var i = 0; i < 40 && !signal.connected; i++) {
      await Future<void>.delayed(const Duration(milliseconds: 500));
    }
    return signal.connected;
  }

  /// Answer pressed on the phone's incoming-call screen (the app may have been closed).
  Future<void> answerPushed(CallPushAction a) async {
    if (state.active?.id == a.callId) return;
    if (state.inCall) {
      signal.emit('call:decline', {'callId': a.callId});
      return;
    }
    if (!await _waitConnected()) {
      state = state.copy(notice: 'The call could not be answered');
      return;
    }
    if (state.incoming?.id != a.callId) {
      state = state.copy(incoming: CallInfo(id: a.callId, conversationId: a.conversationId, kind: a.video ? 'video' : 'audio'));
    }
    await accept(video: a.video);
  }

  /// Decline pressed on the phone's incoming-call screen.
  Future<void> declinePushed(String callId) async {
    if (state.incoming?.id == callId) {
      decline();
      return;
    }
    if (await _waitConnected()) signal.emit('call:decline', {'callId': callId});
  }

  /// Share this phone's screen in place of the camera (video calls), and back to the camera.
  Future<void> toggleShare() async {
    final a = state.active;
    if (a == null || !a.isVideo) return;
    if (state.sharing) {
      await _stopScreen();
      final cam = state.local?.getVideoTracks() ?? const <MediaStreamTrack>[];
      if (cam.isNotEmpty) await _mesh?.replaceVideo(cam.first);
      state = state.copy(sharing: false);
      signal.emit('call:media', {'callId': a.id, 'audio': !state.muted, 'video': state.cameraOn, 'screen': false});
      return;
    }
    final MediaStream? shared;
    try {
      shared = await screen.start();
    } catch (_) {
      state = state.copy(notice: 'Screen sharing could not start');
      return;
    }
    final track = shared?.getVideoTracks() ?? const <MediaStreamTrack>[];
    if (shared == null || track.isEmpty) {
      await screen.stop();
      return;
    }
    if (state.active?.id != a.id) {
      for (final t in shared.getTracks()) {
        await t.stop();
      }
      await screen.stop();
      return;
    }
    _screenStream = shared;
    track.first.onEnded = () => unawaited(_screenEnded(a.id));
    await _mesh?.replaceVideo(track.first);
    state = state.copy(sharing: true);
    signal.emit('call:media', {'callId': a.id, 'audio': !state.muted, 'video': state.cameraOn, 'screen': true});
  }

  /// Sharing stopped from the phone's own controls.
  Future<void> _screenEnded(String callId) async {
    if (state.sharing && state.active?.id == callId) await toggleShare();
  }

  Future<void> _stopScreen() async {
    final s = _screenStream;
    _screenStream = null;
    if (s == null) return;
    for (final t in s.getTracks()) {
      await t.stop();
    }
    await s.dispose();
    await screen.stop();
  }

  void toggleMute() {
    final a = state.active;
    final local = state.local;
    if (a == null || local == null) return;
    final muted = !state.muted;
    for (final t in local.getAudioTracks()) {
      t.enabled = !muted;
    }
    state = state.copy(muted: muted);
    signal.emit('call:media', {'callId': a.id, 'audio': !muted, 'video': state.cameraOn, 'screen': state.sharing});
  }

  /// Camera on or off, in a call that has video (a voice call stays a voice call).
  void toggleCamera() {
    final a = state.active;
    final tracks = state.local?.getVideoTracks() ?? const <MediaStreamTrack>[];
    if (a == null || tracks.isEmpty) return;
    final on = !state.cameraOn;
    for (final t in tracks) {
      t.enabled = on;
    }
    state = state.copy(cameraOn: on);
    signal.emit('call:media', {'callId': a.id, 'audio': !state.muted, 'video': on, 'screen': state.sharing});
  }

  /// Raise or lower hand during a call.
  void toggleHand() {
    final a = state.active;
    if (a == null) return;
    final raised = !state.hands.contains(me());
    signal.emit('call:hand', {'callId': a.id, 'raised': raised});
    final next = List<String>.from(state.hands);
    if (raised) {
      if (!next.contains(me())) next.add(me());
    } else {
      next.remove(me());
    }
    state = state.copy(hands: next);
  }

  /// Send an ephemeral emoji reaction during a call.
  void sendReaction(String emoji) {
    final a = state.active;
    if (a == null) return;
    signal.emit('call:reaction', {'callId': a.id, 'emoji': emoji});
    state = state.copy(lastReaction: emoji);
  }

  /// Host controls: mute_all, lock, unlock, remove.
  void hostAction(String action, {String? targetUserId}) {
    final a = state.active;
    if (a == null) return;
    signal.emit('call:host', {
      'callId': a.id,
      'action': action,
      'targetUserId': ?targetUserId,
    });
    if (action == 'lock') state = state.copy(locked: true);
    if (action == 'unlock') state = state.copy(locked: false);
  }

  @override
  void dispose() {
    _stopRing();
    super.dispose();
  }
}

final callControllerProvider = StateNotifierProvider<CallController, CallState>((ref) {
  final socket = ref.watch(messagingSocketProvider);
  return CallController(
    me: () => ref.read(authProvider).user?.id ?? '',
    signal: _SocketSignal(socket),
    iceServers: () async {
      try {
        final res = await ref.read(apiClientProvider).dio.get('/messaging/calls/ice-servers');
        final list = (res.data is Map ? (res.data as Map)['iceServers'] : null);
        if (list is List) return [for (final s in list) if (s is Map) Map<String, dynamic>.from(s)];
      } catch (_) {}
      return [
        {'urls': 'stun:stun.l.google.com:19302'},
      ];
    },
  );
});
