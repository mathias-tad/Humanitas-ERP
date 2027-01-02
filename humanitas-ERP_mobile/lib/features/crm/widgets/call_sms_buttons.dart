import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/modules/module_slots.dart';
import '../../../core/providers/auth_provider.dart' show authProvider;
import '../providers/crm_providers.dart';

/// Call and SMS buttons for a contact or lead card.
/// The Call button comes from the VoIP module's phone.actions slot (rule 30):
/// CRM never imports VoIP.
class CallSmsButtons extends ConsumerWidget {
  final String? phone;
  final String? mobile;
  final String contactId;
  final bool isLead;

  const CallSmsButtons({
    super.key,
    this.phone,
    this.mobile,
    required this.contactId,
    this.isLead = false,
  });

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final number = mobile ?? phone;
    if (number == null || number.isEmpty) return const SizedBox.shrink();

    final auth = ref.watch(authProvider);
    bool isModSub(String m) => auth.isModuleSubscribed(m);
    bool hasPerm(String p) => auth.hasPermission(p);

    final callEntries = moduleSlotEntries(
      'phone.actions',
      isModuleSubscribed: isModSub,
      hasPermission: hasPerm,
      props: {
        'phone': number,
        'contactId': isLead ? null : contactId,
        'sourceModel': isLead ? 'crm_lead' : 'contact',
        'sourceId': contactId,
        'label': null,
      },
    );

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final entry in callEntries)
          entry.builder(context, {
            'phone': number,
            'contactId': isLead ? null : contactId,
            'sourceModel': isLead ? 'crm_lead' : 'contact',
            'sourceId': contactId,
          }),
        IconButton(
          tooltip: 'SMS $number',
          icon: const Icon(Icons.sms_outlined),
          onPressed: () => _sms(context, ref, number),
        ),
      ],
    );
  }

  Future<void> _sms(BuildContext context, WidgetRef ref, String number) async {
    final messenger = ScaffoldMessenger.of(context);
    final ctl = TextEditingController();
    final sent = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('SMS to $number'),
        content: TextField(controller: ctl, maxLines: 3, decoration: const InputDecoration(hintText: 'Message…', border: OutlineInputBorder())),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Send')),
        ],
      ),
    );
    if (sent != true || ctl.text.trim().isEmpty) {
      ctl.dispose();
      return;
    }
    try {
      final repo = ref.read(crmRepositoryProvider);
      if (isLead) {
        await repo.sendLeadSms(contactId, message: ctl.text.trim(), toNumber: number);
      } else {
        await repo.sendSms(contactId, message: ctl.text.trim(), toNumber: number);
      }
      messenger.showSnackBar(const SnackBar(content: Text('SMS sent')));
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    } finally {
      ctl.dispose();
    }
  }
}
