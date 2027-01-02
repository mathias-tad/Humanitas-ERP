import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/messaging_provider.dart';

class CallHistoryScreen extends ConsumerStatefulWidget {
  const CallHistoryScreen({super.key});

  @override
  ConsumerState<CallHistoryScreen> createState() => _CallHistoryScreenState();
}

class _CallHistoryScreenState extends ConsumerState<CallHistoryScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _rows = [];
  String _kindFilter = 'all';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(messagingRepositoryProvider).getCallHistory(
            kind: _kindFilter == 'all' ? null : _kindFilter,
          );
      final raw = res['data'];
      setState(() {
        _rows = raw is List ? raw.map((e) => Map<String, dynamic>.from(e as Map)).toList() : [];
        _loading = false;
      });
    } catch (e) {
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  String _formatDuration(dynamic secs) {
    final n = int.tryParse(secs?.toString() ?? '') ?? 0;
    if (n <= 0) return '—';
    final m = n ~/ 60;
    final s = (n % 60).toString().padLeft(2, '0');
    return '$m:$s';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Call History'),
        actions: [
          PopupMenuButton<String>(
            tooltip: 'Filter call type',
            onSelected: (v) {
              _kindFilter = v;
              _load();
            },
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'all', child: Text('All types')),
              PopupMenuItem(value: 'audio', child: Text('Voice calls')),
              PopupMenuItem(value: 'video', child: Text('Video calls')),
            ],
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Text(_error!))
              : _rows.isEmpty
                  ? const Center(child: Text('No calls recorded yet.'))
                  : RefreshIndicator(
                      onRefresh: _load,
                      child: ListView.separated(
                        itemCount: _rows.length,
                        separatorBuilder: (_, _) => const Divider(height: 1),
                        itemBuilder: (_, i) {
                          final r = _rows[i];
                          final isVideo = r['kind'] == 'video';
                          final isMissed = r['end_reason'] == 'missed';
                          return ListTile(
                            leading: Icon(
                              isMissed
                                  ? Icons.phone_missed
                                  : isVideo
                                      ? Icons.videocam
                                      : Icons.call,
                              color: isMissed ? Theme.of(context).colorScheme.error : Theme.of(context).colorScheme.primary,
                            ),
                            title: Text(r['conversation_title']?.toString() ?? 'Direct Chat'),
                            subtitle: Text('${r['end_reason'] ?? r['state'] ?? 'ended'} · ${_formatDuration(r['duration_seconds'])}'),
                            trailing: r['source_model'] != null
                                ? Chip(label: Text(r['source_model'].toString().replaceAll('_', ' ')))
                                : null,
                          );
                        },
                      ),
                    ),
    );
  }
}
