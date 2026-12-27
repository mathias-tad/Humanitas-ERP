import 'package:flutter_webrtc/flutter_webrtc.dart';

/// The media side of a call: one peer connection per other person. Whoever joins later sends the
/// offer to everyone already in the call (as on the web), so two people never offer at once.
class MeshCall {
  final List<Map<String, dynamic>> iceServers;
  final MediaStream localStream;
  final void Function(String to, Map<String, dynamic> data) send;
  final void Function(String userId, MediaStream? stream) onRemoteStream;
  final Future<RTCPeerConnection> Function(Map<String, dynamic> config) createPeer;

  final Map<String, RTCPeerConnection> _peers = {};
  final Map<String, List<RTCIceCandidate>> _pending = {};
  final Set<String> _haveRemote = {};
  bool _closed = false;

  MeshCall({
    required this.iceServers,
    required this.localStream,
    required this.send,
    required this.onRemoteStream,
    Future<RTCPeerConnection> Function(Map<String, dynamic> config)? createPeer,
  }) : createPeer = createPeer ?? ((c) => createPeerConnection(c));

  List<String> get people => _peers.keys.toList();

  Future<RTCPeerConnection> _peer(String userId) async {
    final have = _peers[userId];
    if (have != null) return have;
    final pc = await createPeer({'iceServers': iceServers, 'sdpSemantics': 'unified-plan'});
    for (final t in localStream.getTracks()) {
      await pc.addTrack(t, localStream);
    }
    pc.onIceCandidate = (c) {
      if (c.candidate != null) send(userId, {'type': 'candidate', 'candidate': c.toMap()});
    };
    pc.onTrack = (e) {
      if (e.streams.isNotEmpty) onRemoteStream(userId, e.streams.first);
    };
    _peers[userId] = pc;
    return pc;
  }

  Future<void> _flush(String userId, RTCPeerConnection pc) async {
    _haveRemote.add(userId);
    final list = _pending.remove(userId) ?? const [];
    for (final c in list) {
      await pc.addCandidate(c);
    }
  }

  /// Joining: offer to everyone already in the call.
  Future<void> offerTo(List<String> userIds) async {
    for (final u in userIds) {
      if (_closed) return;
      final pc = await _peer(u);
      final offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send(u, {'type': 'offer', 'sdp': offer.sdp});
    }
  }

  /// An offer, answer or candidate from someone in the call.
  Future<void> receive(String from, Map<String, dynamic> data) async {
    if (_closed) return;
    final type = data['type'];
    if (type == 'offer') {
      final pc = await _peer(from);
      await pc.setRemoteDescription(RTCSessionDescription(data['sdp']?.toString(), 'offer'));
      await _flush(from, pc);
      final answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      send(from, {'type': 'answer', 'sdp': answer.sdp});
    } else if (type == 'answer') {
      final pc = _peers[from];
      if (pc == null) return;
      await pc.setRemoteDescription(RTCSessionDescription(data['sdp']?.toString(), 'answer'));
      await _flush(from, pc);
    } else if (type == 'candidate' && data['candidate'] is Map) {
      final m = Map<String, dynamic>.from(data['candidate'] as Map);
      final c = RTCIceCandidate(m['candidate']?.toString(), m['sdpMid']?.toString(), (m['sdpMLineIndex'] as num?)?.toInt());
      final pc = _peers[from];
      if (pc != null && _haveRemote.contains(from)) {
        await pc.addCandidate(c);
      } else {
        (_pending[from] ??= []).add(c);
      }
    }
  }

  /// Sends another video track (the shared screen, or the camera again) to everyone, without
  /// reconnecting.
  Future<void> replaceVideo(MediaStreamTrack track) async {
    for (final pc in _peers.values.toList()) {
      final senders = await pc.getSenders();
      for (final s in senders) {
        if (s.track?.kind == 'video') await s.replaceTrack(track);
      }
    }
  }

  /// Someone left the call.
  Future<void> drop(String userId) async {
    final pc = _peers.remove(userId);
    _pending.remove(userId);
    _haveRemote.remove(userId);
    await pc?.close();
    onRemoteStream(userId, null);
  }

  Future<void> close() async {
    _closed = true;
    for (final e in _peers.entries.toList()) {
      await e.value.close();
      onRemoteStream(e.key, null);
    }
    _peers.clear();
    _pending.clear();
    _haveRemote.clear();
  }
}
