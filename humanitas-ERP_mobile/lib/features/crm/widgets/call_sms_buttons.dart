import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/crm_providers.dart';

/// SMS from a contact or lead card. Calls go through the VoIP module's softphone on the web;
/// the mobile app has no dialler for them yet.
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
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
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
