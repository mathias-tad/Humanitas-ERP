import 'dart:async';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../providers/devices_provider.dart';
import '../services/devices_socket_service.dart';

/// Labels for an employee's state in a device's sync queue.
const syncQueueLabels = <String, String>{
  'waiting': 'Waiting',
  'sent': 'Sent',
  'done': 'On device',
  'failed': 'Failed',
  'not_queued': 'Not sent',
};

/// "12 on device · 2 failed · 1 waiting" for the queue summary.
String syncQueueSummary(Map<String, dynamic>? summary) {
  final s = summary ?? const <String, dynamic>{};
  int n(String k) => (s[k] as num?)?.toInt() ?? 0;
  final parts = <String>[
    if (n('done') > 0) '${n('done')} on device',
    if (n('failed') > 0) '${n('failed')} failed',
    if (n('sent') > 0) '${n('sent')} sent',
    if (n('waiting') > 0) '${n('waiting')} waiting',
    if (n('notQueued') > 0) '${n('notQueued')} not sent',
  ];
  return parts.isEmpty ? 'No employees sent to this device yet' : parts.join(' · ');
}

/// Last check of the device's users (employees deleted on it are sent again), as one line.
String userCheckText(Map<String, dynamic>? check) {
  if (check == null) return 'Not checked yet';
  final state = check['state']?.toString() ?? '';
  final missing = (check['missing'] as num?)?.toInt();
  final reason = check['reason']?.toString();
  if (state == 'waiting' || state == 'sent') return 'Checking the employees on the device';
  if (state == 'failed') return 'Check failed: ${reason ?? 'no answer'}';
  if (missing == null) return reason ?? 'Checked';
  if (missing == 0) return 'All synced employees are on the device';
  return '$missing deleted on the device, sent again';
}

/// Sync queue of one device: every employee "Sync Users" sent and whether the device accepted
/// them. Live over the /devices websocket; a 30-second refresh covers a dropped connection.
class DeviceSyncQueueScreen extends ConsumerStatefulWidget {
  final String deviceId;
  final String deviceName;

  const DeviceSyncQueueScreen({super.key, required this.deviceId, required this.deviceName});

  @override
  ConsumerState<DeviceSyncQueueScreen> createState() => _DeviceSyncQueueScreenState();
}

class _DeviceSyncQueueScreenState extends ConsumerState<DeviceSyncQueueScreen> {
  Map<String, dynamic>? _queue;
  Object? _error;
  bool _retrying = false;
  bool _checking = false;
  Timer? _timer;
  StreamSubscription<String>? _live;

  @override
  void initState() {
    super.initState();
    _load();
    final socket = ref.read(devicesSocketProvider);
    socket.initSocket();
    _live = socket.syncQueueChanges.listen((deviceId) {
      if (deviceId == widget.deviceId) _load();
    });
    _timer = Timer.periodic(const Duration(seconds: 30), (_) => _load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    _live?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final q = await ref.read(devicesRepositoryProvider).getSyncQueue(widget.deviceId);
      if (mounted) setState(() { _queue = q; _error = null; });
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  Future<void> _retry() async {
    setState(() => _retrying = true);
    try {
      final msg = await ref.read(devicesRepositoryProvider).retryFailedSync(widget.deviceId);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Retry failed: $e'), backgroundColor: Theme.of(context).colorScheme.error));
      }
    } finally {
      if (mounted) setState(() => _retrying = false);
    }
  }

  Future<void> _check() async {
    setState(() => _checking = true);
    try {
      final msg = await ref.read(devicesRepositoryProvider).checkDeviceUsers(widget.deviceId);
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
      await _load();
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Check failed: $e'), backgroundColor: Theme.of(context).colorScheme.error));
      }
    } finally {
      if (mounted) setState(() => _checking = false);
    }
  }

  Color _color(String state) {
    switch (state) {
      case 'done': return AppColors.success;
      case 'failed': return Theme.of(context).colorScheme.error;
      case 'sent': return Theme.of(context).colorScheme.secondary;
      case 'waiting': return AppColors.warning;
      default: return Theme.of(context).colorScheme.onSurfaceVariant;
    }
  }

  @override
  Widget build(BuildContext context) {
    final q = _queue;
    final summary = q?['summary'] is Map ? Map<String, dynamic>.from(q!['summary'] as Map) : null;
    final items = q?['items'] is List
        ? (q!['items'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList()
        : <Map<String, dynamic>>[];
    final failed = (summary?['failed'] as num?)?.toInt() ?? 0;
    final total = (summary?['total'] as num?)?.toInt() ?? 0;
    final hasCheck = q != null && q.containsKey('check');
    final check = q?['check'] is Map ? Map<String, dynamic>.from(q!['check'] as Map) : null;

    return Scaffold(
      appBar: AppBar(
        title: Text('Sync queue · ${widget.deviceName}', style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 16)),
        actions: [
          IconButton(icon: const Icon(Icons.refresh_rounded), tooltip: 'Refresh', onPressed: _load),
        ],
      ),
      body: q == null
          ? Center(
              child: _error == null
                  ? const CircularProgressIndicator()
                  : Text('Could not load the queue', style: GoogleFonts.inter(color: Theme.of(context).colorScheme.onSurfaceVariant)),
            )
          : RefreshIndicator(
              onRefresh: _load,
              child: ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Text(syncQueueSummary(summary), style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 14)),
                  SizedBox(height: 4),
                  Text('The device collects waiting employees on its next check-in.',
                      style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  if (hasCheck) ...[
                    SizedBox(height: 8),
                    Text('Deleted on the device: ${userCheckText(check)}',
                        style: GoogleFonts.inter(fontSize: 12, color: check?['state'] == 'failed' ? Theme.of(context).colorScheme.error : null)),
                  ],
                  if (total > 0) ...[
                    const SizedBox(height: 8),
                    OutlinedButton.icon(
                      onPressed: _checking ? null : _check,
                      icon: const Icon(Icons.manage_search_rounded),
                      label: const Text('Check device'),
                    ),
                  ],
                  if (failed > 0) ...[
                    const SizedBox(height: 12),
                    ElevatedButton.icon(
                      onPressed: _retrying ? null : _retry,
                      icon: const Icon(Icons.replay_rounded),
                      label: Text('Retry $failed failed'),
                    ),
                  ],
                  SizedBox(height: 12),
                  if (items.isEmpty)
                    Text('No employees sent to this device yet. Use Sync Users.',
                        style: GoogleFonts.inter(fontSize: 13, color: Theme.of(context).colorScheme.onSurfaceVariant))
                  else
                    ...items.map((i) {
                      final state = i['state']?.toString() ?? 'not_queued';
                      final color = _color(state);
                      final reason = i['reason']?.toString();
                      return Card(
                        margin: const EdgeInsets.only(bottom: 8),
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                        child: ListTile(
                          title: Text(i['fullName']?.toString() ?? '—', style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 14)),
                          subtitle: Text(
                            'ID ${i['biometricId'] ?? '—'}${reason != null && reason.isNotEmpty ? '\n$reason' : ''}',
                            style: GoogleFonts.inter(fontSize: 12, color: reason != null ? Theme.of(context).colorScheme.error : null),
                          ),
                          isThreeLine: reason != null && reason.isNotEmpty,
                          trailing: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                            decoration: BoxDecoration(
                              color: color.withValues(alpha: 0.12),
                              borderRadius: BorderRadius.circular(20),
                            ),
                            child: Text(syncQueueLabels[state] ?? state,
                                style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w700, color: color)),
                          ),
                        ),
                      );
                    }),
                ],
              ),
            ),
    );
  }
}
