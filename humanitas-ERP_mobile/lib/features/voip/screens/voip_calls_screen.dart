import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/products_common.dart' show ProductsErrorView;
import '../models/voip_models.dart';
import '../providers/voip_providers.dart';

const _dialerChannel = MethodChannel('humanitas/dialer');

/// Launches the phone's native dialer for click-to-call from Contacts/Leads/Orders.
Future<void> launchNativeDialer(String phone) async {
  final cleaned = normalizeEthiopianPhone(phone);
  final target = cleaned.isNotEmpty ? cleaned : phone.trim();
  try {
    await _dialerChannel.invokeMethod<void>('dial', {'number': target});
  } catch (_) {
    // Platform handler not registered in headless/test environments
  }
}

/// Post-call "Log this call" sheet (iOS & Android Phone Companion fallback/manual entry).
Future<void> showPostCallLogSheet(
  BuildContext context,
  WidgetRef ref, {
  String initialPhone = '',
  String? contactId,
}) async {
  final phoneCtrl = TextEditingController(text: initialPhone);
  final durationCtrl = TextEditingController(text: '60');
  final notesCtrl = TextEditingController();
  var direction = 'outbound';
  var missed = false;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setSheetState) => Padding(
        padding: EdgeInsets.fromLTRB(
          20,
          4,
          20,
          MediaQuery.of(ctx).viewInsets.bottom + 24,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Log Call (Phone Companion)',
              style: Theme.of(ctx).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 12),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'outbound', label: Text('Outbound')),
                ButtonSegment(value: 'inbound', label: Text('Inbound')),
              ],
              selected: {direction},
              onSelectionChanged: (v) => setSheetState(() => direction = v.first),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: phoneCtrl,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(
                labelText: 'Phone number',
                hintText: '+251911000000',
                isDense: true,
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: durationCtrl,
                    keyboardType: TextInputType.number,
                    enabled: !missed,
                    decoration: const InputDecoration(labelText: 'Duration (s)', isDense: true),
                  ),
                ),
                const SizedBox(width: 12),
                FilterChip(
                  selected: missed,
                  label: const Text('Missed'),
                  onSelected: (v) => setSheetState(() => missed = v),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              controller: notesCtrl,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Notes / Outcome', isDense: true),
            ),
            const SizedBox(height: 8),
            TextField(
              onChanged: (v) {
                if (v.trim().isNotEmpty && notesCtrl.text.trim().isEmpty) {
                  notesCtrl.text = v;
                }
              },
              decoration: const InputDecoration(
                labelText: 'Dictated voice note / iOS transcript (optional)',
                prefixIcon: Icon(Icons.mic_none_rounded),
                isDense: true,
              ),
            ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: () async {
                final phone = phoneCtrl.text.trim();
                if (phone.isEmpty) return;
                final entry = PhoneCompanionCallEntry(
                  phoneNumber: phone,
                  direction: direction,
                  durationSeconds: int.tryParse(durationCtrl.text) ?? 0,
                  missed: missed,
                  timestamp: DateTime.now(),
                  notes: notesCtrl.text.trim().isEmpty ? null : notesCtrl.text.trim(),
                  contactId: contactId,
                  clientRef: 'mob-${DateTime.now().millisecondsSinceEpoch}',
                );
                final payload = entry.toApiPayload();
                final repo = ref.read(voipRepositoryProvider);
                try {
                  await repo.logCall(payload);
                } catch (_) {
                  await repo.queueOfflineCall(payload);
                }
                if (ctx.mounted) Navigator.of(ctx).pop();
                ref.invalidate(voipCallsProvider);
                ref.invalidate(voipOfflineCountProvider);
              },
              child: const Text('Save Call'),
            ),
          ],
        ),
      ),
    ),
  );
}

class VoipCallsScreen extends ConsumerStatefulWidget {
  const VoipCallsScreen({super.key});

  @override
  ConsumerState<VoipCallsScreen> createState() => _VoipCallsScreenState();
}

class _VoipCallsScreenState extends ConsumerState<VoipCallsScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _term = '';
  String _direction = '';
  String _status = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  ({String direction, String status, String search, int page}) get _query =>
      (direction: _direction, status: _status, search: _term, page: 1);

  Color _statusColor(BuildContext context, String s) => switch (s) {
        'answered' => AppColors.success,
        'missed' || 'abandoned' => Theme.of(context).colorScheme.error,
        _ => Theme.of(context).colorScheme.primary,
      };

  Future<void> _toggleCompanion(bool current) async {
    if (!current) {
      final agreed = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Enable Phone Companion Mode?'),
          content: const Text(
            'Phone Companion is opt-in. With your permission, Humanitas logs business call numbers, direction, and duration onto matching customer and lead timelines, and queues calls offline if your connection drops.',
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Enable')),
          ],
        ),
      );
      if (agreed != true) return;
    }
    await ref.read(voipRepositoryProvider).setCompanionOptIn(!current);
    ref.invalidate(voipCompanionOptInProvider);
  }

  Future<void> _showPairPcDialog() async {
    final codeCtrl = TextEditingController();
    final nameCtrl = TextEditingController(text: 'Work Phone');
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Pair Phone with PC'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'Paste the QR payload or pairing code from VoIP -> Settings on your PC to enable live screen pops and click-to-call.',
              style: TextStyle(fontSize: 13),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: nameCtrl,
              decoration: const InputDecoration(labelText: 'Device name', isDense: true),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: codeCtrl,
              decoration: const InputDecoration(labelText: 'Pairing code or QR JSON', isDense: true),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              if (codeCtrl.text.trim().isEmpty) return;
              try {
                await ref.read(voipRepositoryProvider).confirmPairing(
                      codeCtrl.text.trim(),
                      deviceName: nameCtrl.text.trim().isEmpty ? 'Mobile Phone' : nameCtrl.text.trim(),
                      platform: Theme.of(context).platform == TargetPlatform.iOS ? 'ios' : 'android',
                    );
                if (ctx.mounted) Navigator.of(ctx).pop();
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Phone paired with PC session')),
                  );
                }
              } catch (e) {
                if (mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text('Pairing failed: $e')),
                  );
                }
              }
            },
            child: const Text('Pair'),
          ),
        ],
      ),
    );
  }

  Future<void> _showCompanionPrefsSheet() async {
    final repo = ref.read(voipRepositoryProvider);
    var prefs = await repo.getUploadPrefs();
    if (!mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Phone Companion Preferences',
                style: Theme.of(ctx).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
              ),
              SwitchListTile(
                title: const Text('Wi-Fi-only uploads'),
                subtitle: const Text('Queue call logs and recordings until connected to Wi-Fi'),
                value: prefs.wifiOnlyUpload,
                onChanged: (v) async {
                  prefs = CompanionUploadPrefs(
                    wifiOnlyUpload: v,
                    batterySaverUpload: prefs.batterySaverUpload,
                    defaultPhoneApp: prefs.defaultPhoneApp,
                    autoImportRecordings: prefs.autoImportRecordings,
                  );
                  await repo.saveUploadPrefs(prefs);
                  setSheetState(() {});
                },
              ),
              SwitchListTile(
                title: const Text('Battery-saver upload pause'),
                subtitle: const Text('Defer background uploads when battery is low'),
                value: prefs.batterySaverUpload,
                onChanged: (v) async {
                  prefs = CompanionUploadPrefs(
                    wifiOnlyUpload: prefs.wifiOnlyUpload,
                    batterySaverUpload: v,
                    defaultPhoneApp: prefs.defaultPhoneApp,
                    autoImportRecordings: prefs.autoImportRecordings,
                  );
                  await repo.saveUploadPrefs(prefs);
                  setSheetState(() {});
                },
              ),
              SwitchListTile(
                title: const Text('Android Default Phone App mode'),
                subtitle: const Text('Opt-in Google Play compliant call activity sync'),
                value: prefs.defaultPhoneApp,
                onChanged: (v) async {
                  prefs = CompanionUploadPrefs(
                    wifiOnlyUpload: prefs.wifiOnlyUpload,
                    batterySaverUpload: prefs.batterySaverUpload,
                    defaultPhoneApp: v,
                    autoImportRecordings: prefs.autoImportRecordings,
                  );
                  await repo.saveUploadPrefs(prefs);
                  setSheetState(() {});
                },
              ),
              SwitchListTile(
                title: const Text('Auto-import built-in call recordings'),
                subtitle: const Text('Match Samsung/Xiaomi/Google recorder files by number & time'),
                value: prefs.autoImportRecordings,
                onChanged: (v) async {
                  prefs = CompanionUploadPrefs(
                    wifiOnlyUpload: prefs.wifiOnlyUpload,
                    batterySaverUpload: prefs.batterySaverUpload,
                    defaultPhoneApp: prefs.defaultPhoneApp,
                    autoImportRecordings: v,
                  );
                  await repo.saveUploadPrefs(prefs);
                  setSheetState(() {});
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('voip') || !auth.hasPermission('view_calls')) {
      return Scaffold(
        appBar: AppBar(title: const Text('VoIP & Calls')),
        body: const Center(child: Text('Access denied')),
      );
    }

    final cs = Theme.of(context).colorScheme;
    final canCreate = auth.hasPermission('create_calls');
    final async = ref.watch(voipCallsProvider(_query));
    final offlineCount = ref.watch(voipOfflineCountProvider).valueOrNull ?? 0;
    final companionOn = ref.watch(voipCompanionOptInProvider).valueOrNull ?? false;

    return Scaffold(
      appBar: AppBar(
        title: const Text('VoIP & Calls'),
        actions: [
          if (offlineCount > 0)
            IconButton(
              tooltip: 'Upload queued offline calls',
              onPressed: () async {
                await ref.read(voipRepositoryProvider).flushOfflineCalls();
                ref.invalidate(voipOfflineCountProvider);
                ref.invalidate(voipCallsProvider);
              },
              icon: Badge.count(count: offlineCount, child: const Icon(Icons.cloud_upload_outlined)),
            ),
          IconButton(
            tooltip: 'Pair PC with QR code',
            onPressed: _showPairPcDialog,
            icon: const Icon(Icons.qr_code_scanner_rounded),
          ),
          IconButton(
            tooltip: 'Phone Companion upload preferences',
            onPressed: _showCompanionPrefsSheet,
            icon: const Icon(Icons.tune_rounded),
          ),
          IconButton(
            tooltip: companionOn ? 'Phone Companion enabled' : 'Enable Phone Companion',
            onPressed: () => _toggleCompanion(companionOn),
            icon: Icon(
              companionOn ? Icons.phonelink_ring_rounded : Icons.phonelink_setup_rounded,
              color: companionOn ? cs.primary : cs.onSurfaceVariant,
            ),
          ),
        ],
      ),
      floatingActionButton: canCreate
          ? FloatingActionButton.extended(
              tooltip: 'Log call',
              onPressed: () => showPostCallLogSheet(context, ref),
              icon: const Icon(Icons.add_call),
              label: const Text('Log call'),
            )
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              controller: _search,
              onChanged: (v) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 280), () {
                  if (mounted) setState(() => _term = v.trim());
                });
              },
              decoration: InputDecoration(
                hintText: 'Search phone, contact, or notes...',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _term.isNotEmpty
                    ? IconButton(
                        tooltip: 'Clear search',
                        onPressed: () {
                          _search.clear();
                          setState(() => _term = '');
                        },
                        icon: const Icon(Icons.clear_rounded),
                      )
                    : null,
                isDense: true,
              ),
            ),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Row(
              children: [
                FilterChip(
                  selected: _direction.isEmpty && _status.isEmpty,
                  label: const Text('All'),
                  onSelected: (_) => setState(() {
                    _direction = '';
                    _status = '';
                  }),
                ),
                const SizedBox(width: 8),
                FilterChip(
                  selected: _direction == 'inbound',
                  label: const Text('Inbound'),
                  onSelected: (_) => setState(() => _direction = _direction == 'inbound' ? '' : 'inbound'),
                ),
                const SizedBox(width: 8),
                FilterChip(
                  selected: _direction == 'outbound',
                  label: const Text('Outbound'),
                  onSelected: (_) => setState(() => _direction = _direction == 'outbound' ? '' : 'outbound'),
                ),
                const SizedBox(width: 8),
                FilterChip(
                  selected: _status == 'missed',
                  label: const Text('Missed'),
                  onSelected: (_) => setState(() => _status = _status == 'missed' ? '' : 'missed'),
                ),
              ],
            ),
          ),
          Expanded(
            child: async.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (e, _) => ProductsErrorView(
                error: e,
                onRetry: () => ref.invalidate(voipCallsProvider(_query)),
              ),
              data: (page) {
                if (page.items.isEmpty) {
                  return RefreshIndicator(
                    onRefresh: () async => ref.invalidate(voipCallsProvider(_query)),
                    child: ListView(
                      children: [
                        SizedBox(height: MediaQuery.of(context).size.height * 0.22),
                        Center(
                          child: Column(
                            children: [
                              Icon(Icons.phone_in_talk_outlined, size: 48, color: cs.onSurfaceVariant),
                              const SizedBox(height: 12),
                              Text('No calls recorded yet', style: Theme.of(context).textTheme.titleMedium),
                            ],
                          ),
                        ),
                      ],
                    ),
                  );
                }
                return RefreshIndicator(
                  onRefresh: () async => ref.invalidate(voipCallsProvider(_query)),
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 80),
                    itemCount: page.items.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final c = page.items[index];
                      return Card(
                        child: ListTile(
                          leading: Icon(
                            c.status == 'missed'
                                ? Icons.phone_missed_rounded
                                : c.direction == 'inbound'
                                    ? Icons.call_received_rounded
                                    : Icons.call_made_rounded,
                            color: _statusColor(context, c.status),
                          ),
                          title: Text(c.displayTitle, style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text(
                            '${c.channel} · ${c.status} · ${c.durationSeconds}s',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: canCreate
                              ? IconButton(
                                  tooltip: 'Call ${c.remoteNumber}',
                                  onPressed: () => launchNativeDialer(c.remoteNumber),
                                  icon: Icon(Icons.phone_rounded, color: cs.primary),
                                )
                              : null,
                        ),
                      );
                    },
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
