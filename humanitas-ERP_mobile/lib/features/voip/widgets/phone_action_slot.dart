import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/modules/module_slots.dart';
import '../providers/voip_providers.dart';
import '../screens/voip_calls_screen.dart';

/// Register VoIP's phone.actions slot at app startup (AGENTS.md rule 30).
/// Base modules (Contacts, CRM, Sales) render this without importing VoIP.
void registerVoipSlots() {
  registerModuleSlot(
    'phone.actions',
    ModuleSlotEntry(
      id: 'voip.phoneCall',
      module: 'voip',
      permission: 'view_voip_calls',
      when: (props) => props['phone'] != null && (props['phone'] as String).trim().isNotEmpty,
      builder: (context, props) => _PhoneCallSlotButton(
        phone: props['phone'] as String,
        contactId: props['contactId'] as String?,
        sourceModel: props['sourceModel'] as String?,
        sourceId: props['sourceId'] as String?,
        label: props['label'] as String?,
      ),
    ),
  );
}

class _PhoneCallSlotButton extends ConsumerWidget {
  final String phone;
  final String? contactId;
  final String? sourceModel;
  final String? sourceId;
  final String? label;

  const _PhoneCallSlotButton({
    required this.phone,
    this.contactId,
    this.sourceModel,
    this.sourceId,
    this.label,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return IconButton(
      tooltip: 'Call ${label ?? phone}',
      icon: const Icon(Icons.phone_outlined),
      iconSize: 20,
      onPressed: () => _call(context, ref),
    );
  }

  Future<void> _call(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await launchNativeDialer(phone);
      if (!context.mounted) return;
      final logIt = await showDialog<bool>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: const Text('Log this call?'),
          content: Text('Called $phone. Would you like to log it?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Skip')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Log Call')),
          ],
        ),
      );
      if (logIt == true && context.mounted) {
        final repo = ref.read(voipRepositoryProvider);
        final payload = <String, dynamic>{
          'direction': 'outbound',
          'to_number': phone,
          'channel': 'phone',
          if (contactId != null) 'contact_id': contactId,
          if (sourceModel != null) 'source_model': sourceModel,
          if (sourceId != null) 'source_id': sourceId,
        };
        try {
          await repo.logCall(payload);
          ref.invalidate(voipCallsProvider);
          messenger.showSnackBar(const SnackBar(content: Text('Call logged')));
        } catch (_) {
          await repo.queueOfflineCall(payload);
          messenger.showSnackBar(const SnackBar(content: Text('Call queued (offline)')));
        }
      }
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Could not dial: $e')));
    }
  }
}
