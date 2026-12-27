import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';

import '../../../core/providers/auth_provider.dart';
import '../../../core/providers/providers.dart';
import '../../auth/providers/auth_state.dart';
import '../../../core/routes/router.dart';
import '../../../core/services/call_push.dart';
import '../../../core/services/push_notification_service.dart';
import '../providers/messaging_provider.dart';
import '../screens/chat_screen.dart';
import '../services/messaging_socket_service.dart';
import 'call_controller.dart';
import 'call_models.dart';

/// The phone's incoming-call screen for calls that ring through push.
final callPushBridgeProvider = Provider<CallPushBridge>((ref) => const CallkitBridge());

/// Above every screen: connects chat once signed in (so calls ring anywhere in the app), shows an
/// incoming call and the call screen.
class CallLayer extends ConsumerStatefulWidget {
  final Widget child;
  const CallLayer({super.key, required this.child});

  @override
  ConsumerState<CallLayer> createState() => _CallLayerState();
}

class _CallLayerState extends ConsumerState<CallLayer> {
  bool _connected = false;
  StreamSubscription<CallPushAction>? _pushActions;

  Future<void> _connect() async {
    if (_connected) return;
    _connected = true;
    final token = await ref.read(secureStorageProvider).getAccessToken();
    if (token != null) ref.read(messagingSocketProvider).initSocket(token);
    if (!mounted) return;
    // Calls answered or declined on the phone's call screen (rung by push while the app was closed).
    final bridge = ref.read(callPushBridgeProvider);
    _pushActions ??= bridge.actions.listen(_onPushAction);
    for (final a in await bridge.answered()) {
      if (mounted) _onPushAction(a);
    }
    if (mounted) unawaited(ref.read(pushNotificationServiceProvider).initialize().catchError((_) {}));
  }

  void _onPushAction(CallPushAction a) {
    final c = ref.read(callControllerProvider.notifier);
    if (a.accepted) {
      unawaited(c.answerPushed(a));
    } else {
      unawaited(c.declinePushed(a.callId));
    }
  }

  @override
  void dispose() {
    _pushActions?.cancel();
    super.dispose();
  }

  /// A name for a user or conversation from the chats already loaded.
  String _name(String? conversationId, String? userId) {
    final convs = ref.read(conversationsProvider).asData?.value ?? const [];
    for (final c in convs) {
      if (userId != null) {
        for (final p in c.participants) {
          if ((p['userId']?.toString() ?? '') == userId) {
            final user = p['user'];
            if (user is Map && user['full_name'] != null) return user['full_name'].toString();
          }
        }
      } else if (c.id == conversationId) {
        return c.displayName;
      }
    }
    return userId != null ? 'Someone' : 'Chat';
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (auth.status == AuthStatus.authenticated) unawaited(_connect());
    if (auth.status == AuthStatus.unauthenticated) _connected = false;
    final call = ref.watch(callControllerProvider);
    ref.listen<CallState>(callControllerProvider, (prev, next) {
      // Answered or declined here: the phone's own call screen goes away too.
      final rung = prev?.incoming?.id;
      if (rung != null && next.incoming?.id != rung) unawaited(ref.read(callPushBridgeProvider).dismiss(rung));
      if (next.notice != null) {
        final messenger = ScaffoldMessenger.maybeOf(context);
        messenger?.showSnackBar(SnackBar(content: Text(next.notice!)));
        ref.read(callControllerProvider.notifier).clearNotice();
      }
    });
    final incoming = call.incoming;
    return Stack(
      children: [
        widget.child,
        if (call.active != null && call.minimized)
          Positioned(
            left: 12,
            right: 12,
            top: MediaQuery.of(context).padding.top + 8,
            child: _CallBar(state: call, title: _name(call.active!.conversationId, null)),
          ),
        if (call.active != null && !call.minimized)
          Positioned.fill(
            child: CallScreen(
              state: call,
              title: _name(call.active!.conversationId, null),
              nameOf: (u) => _name(null, u),
            ),
          ),
        if (incoming != null)
          Positioned(
            left: 12,
            right: 12,
            top: MediaQuery.of(context).padding.top + 8,
            child: IncomingCallCard(
              info: incoming,
              caller: _name(null, incoming.startedBy),
              conversation: incoming.direct ? null : _name(incoming.conversationId, null),
            ),
          ),
      ],
    );
  }
}

class IncomingCallCard extends ConsumerWidget {
  final CallInfo info;
  final String caller;
  final String? conversation;
  const IncomingCallCard({super.key, required this.info, required this.caller, this.conversation});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = ref.read(callControllerProvider.notifier);
    final cs = Theme.of(context).colorScheme;
    return Material(
      elevation: 8,
      borderRadius: BorderRadius.circular(16),
      color: cs.surfaceContainerHigh,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Incoming ${info.isVideo ? 'video' : 'voice'} call', style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
            Text(conversation == null ? caller : '$caller · $conversation',
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700), overflow: TextOverflow.ellipsis),
            const SizedBox(height: 10),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                FilledButton.icon(
                  key: const Key('call-decline'),
                  style: FilledButton.styleFrom(backgroundColor: cs.error, foregroundColor: cs.onError),
                  onPressed: c.decline,
                  icon: const Icon(Icons.call_end),
                  label: const Text('Decline'),
                ),
                if (info.isVideo) ...[
                  const SizedBox(width: 8),
                  OutlinedButton.icon(
                    key: const Key('call-answer-voice'),
                    onPressed: () => c.accept(video: false),
                    icon: const Icon(Icons.call),
                    label: const Text('Voice'),
                  ),
                ],
                const SizedBox(width: 8),
                FilledButton.icon(
                  key: const Key('call-answer'),
                  onPressed: () => c.accept(video: info.isVideo),
                  icon: Icon(info.isVideo ? Icons.videocam : Icons.call),
                  label: const Text('Answer'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

/// Shows one stream (a person, or yourself small in the corner).
class _StreamView extends StatefulWidget {
  final MediaStream stream;
  final bool mirror;
  /// A shared screen is shown whole, not cropped.
  final bool whole;
  const _StreamView({required this.stream, this.mirror = false, this.whole = false});

  @override
  State<_StreamView> createState() => _StreamViewState();
}

class _StreamViewState extends State<_StreamView> {
  final _renderer = RTCVideoRenderer();
  bool _ready = false;

  @override
  void initState() {
    super.initState();
    _renderer.initialize().then((_) {
      if (!mounted) return;
      _renderer.srcObject = widget.stream;
      setState(() => _ready = true);
    });
  }

  @override
  void didUpdateWidget(covariant _StreamView old) {
    super.didUpdateWidget(old);
    if (_ready && old.stream != widget.stream) _renderer.srcObject = widget.stream;
  }

  @override
  void dispose() {
    _renderer.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => _ready
      ? RTCVideoView(_renderer,
          mirror: widget.mirror,
          objectFit: widget.whole ? RTCVideoViewObjectFit.RTCVideoViewObjectFitContain : RTCVideoViewObjectFit.RTCVideoViewObjectFitCover)
      : const SizedBox.shrink();
}

class CallScreen extends ConsumerStatefulWidget {
  final CallState state;
  final String title;
  final String Function(String userId) nameOf;
  const CallScreen({super.key, required this.state, required this.title, required this.nameOf});

  @override
  ConsumerState<CallScreen> createState() => _CallScreenState();
}

class _CallScreenState extends ConsumerState<CallScreen> {
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  /// The call shrinks to a bar and the conversation opens, to type while talking.
  void _openChat() {
    final id = widget.state.active!.conversationId;
    final convs = ref.read(conversationsProvider).asData?.value ?? const [];
    final match = convs.where((c) => c.id == id);
    ref.read(callControllerProvider.notifier).minimize();
    if (match.isEmpty) return;
    ref.read(routerProvider).routerDelegate.navigatorKey.currentState?.push(
          MaterialPageRoute(builder: (_) => ChatScreen(conversation: match.first)),
        );
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final c = ref.read(callControllerProvider.notifier);
    final cs = Theme.of(context).colorScheme;
    final video = s.active!.isVideo;
    final hasCamera = (s.local?.getVideoTracks() ?? const []).isNotEmpty;
    final others = s.remote.entries.toList();
    final sharer = s.remoteSharing.entries.where((e) => e.value).map((e) => e.key).firstOrNull;
    final status = s.phase == 'outgoing'
        ? 'Calling…'
        : s.startedAt == null
            ? 'Connecting…'
            : callClock(DateTime.now().difference(s.startedAt!).inSeconds);
    return Material(
      color: video ? Colors.black : cs.surface,
      child: SafeArea(
        child: Stack(
          children: [
            if (video && others.isNotEmpty)
              Positioned.fill(
                child: others.length == 1
                    ? _StreamView(stream: others.first.value, whole: s.remoteSharing[others.first.key] == true)
                    : GridView.count(crossAxisCount: 2, children: [for (final o in others) _StreamView(stream: o.value, whole: s.remoteSharing[o.key] == true)]),
              ),
            if (!video || others.isEmpty)
              Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircleAvatar(radius: 44, child: Text(widget.title.isNotEmpty ? widget.title[0] : '?', style: const TextStyle(fontSize: 32))),
                    const SizedBox(height: 16),
                    Text(widget.title, style: TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: video ? Colors.white : null)),
                    const SizedBox(height: 6),
                    Text(status, style: TextStyle(color: video ? Colors.white70 : cs.onSurfaceVariant)),
                    // A voice call still needs the audio played: an invisible view per person.
                    if (!video) for (final o in others) SizedBox(width: 1, height: 1, child: _StreamView(stream: o.value)),
                  ],
                ),
              ),
            if (video && others.isNotEmpty)
              Positioned(
                top: 12,
                left: 16,
                child: Text(sharer == null ? '${widget.title} · $status' : '${widget.nameOf(sharer)} is sharing their screen · $status',
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
              ),
            if (s.sharing)
              Positioned(
                top: 40,
                left: 16,
                child: Text('You are sharing your screen', key: const Key('call-sharing-label'), style: TextStyle(color: cs.primary, fontWeight: FontWeight.w600)),
              ),
            if (video && hasCamera && s.local != null)
              Positioned(
                right: 12,
                bottom: 110,
                width: 110,
                height: 160,
                child: ClipRRect(borderRadius: BorderRadius.circular(12), child: _StreamView(stream: s.local!, mirror: true)),
              ),
            Positioned(
              left: 0,
              right: 0,
              bottom: 24,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  _RoundButton(
                    key: const Key('call-mute'),
                    tooltip: s.muted ? 'Unmute' : 'Mute',
                    icon: s.muted ? Icons.mic_off : Icons.mic,
                    active: s.muted,
                    onTap: c.toggleMute,
                  ),
                  if (hasCamera) ...[
                    const SizedBox(width: 14),
                    _RoundButton(
                      key: const Key('call-camera'),
                      tooltip: s.cameraOn ? 'Turn camera off' : 'Turn camera on',
                      icon: s.cameraOn ? Icons.videocam : Icons.videocam_off,
                      active: !s.cameraOn,
                      onTap: c.toggleCamera,
                    ),
                  ],
                  if (video) ...[
                    const SizedBox(width: 14),
                    _RoundButton(
                      key: const Key('call-share'),
                      tooltip: s.sharing ? 'Stop sharing your screen' : 'Share your screen',
                      icon: s.sharing ? Icons.stop_screen_share : Icons.screen_share,
                      active: s.sharing,
                      onTap: () => c.toggleShare(),
                    ),
                  ],
                  const SizedBox(width: 14),
                  _RoundButton(key: const Key('call-chat'), tooltip: 'Chat in the call', icon: Icons.chat_bubble_outline, onTap: _openChat),
                  const SizedBox(width: 14),
                  _RoundButton(key: const Key('call-hang-up'), tooltip: 'Hang up', icon: Icons.call_end, danger: true, onTap: () => c.hangUp()),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _RoundButton extends StatelessWidget {
  final String tooltip;
  final IconData icon;
  final bool active;
  final bool danger;
  final VoidCallback onTap;
  const _RoundButton({super.key, required this.tooltip, required this.icon, required this.onTap, this.active = false, this.danger = false});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final bg = danger || active ? cs.error : cs.surfaceContainerHighest;
    final fg = danger || active ? cs.onError : cs.onSurface;
    return Tooltip(
      message: tooltip,
      child: Material(
        color: bg,
        shape: const CircleBorder(),
        child: InkWell(
          customBorder: const CircleBorder(),
          onTap: onTap,
          child: Padding(padding: const EdgeInsets.all(16), child: Icon(icon, color: fg, semanticLabel: tooltip)),
        ),
      ),
    );
  }
}

/// The call while minimized: who, how long, back to the call, hang up.
class _CallBar extends ConsumerStatefulWidget {
  final CallState state;
  final String title;
  const _CallBar({required this.state, required this.title});

  @override
  ConsumerState<_CallBar> createState() => _CallBarState();
}

class _CallBarState extends ConsumerState<_CallBar> {
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.state;
    final c = ref.read(callControllerProvider.notifier);
    final cs = Theme.of(context).colorScheme;
    final time = s.startedAt == null ? 'Calling…' : callClock(DateTime.now().difference(s.startedAt!).inSeconds);
    return Material(
      elevation: 6,
      borderRadius: BorderRadius.circular(14),
      color: cs.primaryContainer,
      child: InkWell(
        key: const Key('call-bar'),
        borderRadius: BorderRadius.circular(14),
        onTap: c.restore,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          child: Row(
            children: [
              Icon(s.active!.isVideo ? Icons.videocam : Icons.call, color: cs.onPrimaryContainer),
              const SizedBox(width: 8),
              Expanded(
                child: Text('${widget.title} · $time · tap to return',
                    overflow: TextOverflow.ellipsis, style: TextStyle(color: cs.onPrimaryContainer, fontWeight: FontWeight.w600)),
              ),
              IconButton(
                tooltip: s.muted ? 'Unmute' : 'Mute',
                icon: Icon(s.muted ? Icons.mic_off : Icons.mic, color: cs.onPrimaryContainer),
                onPressed: c.toggleMute,
              ),
              IconButton(
                key: const Key('call-bar-hang-up'),
                tooltip: 'Hang up',
                icon: Icon(Icons.call_end, color: cs.error),
                onPressed: () => c.hangUp(),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
