import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/crm_models.dart';
import '../providers/crm_providers.dart';
import '../widgets/crm_common.dart';
import '../screens/crm_screen.dart' show CrmPerm;
import '../../../core/providers/auth_provider.dart';

class DuplicateDetectionCard extends ConsumerStatefulWidget {
  final String contactId;

  const DuplicateDetectionCard({super.key, required this.contactId});

  @override
  ConsumerState<DuplicateDetectionCard> createState() => _DuplicateDetectionCardState();
}

class _DuplicateDetectionCardState extends ConsumerState<DuplicateDetectionCard> {
  List<DuplicateMatch>? _matches;
  bool _loading = false;
  Object? _error;

  Future<void> _find() async {
    setState(() { _loading = true; _error = null; });
    try {
      final list = await ref.read(crmRepositoryProvider).findDuplicates(widget.contactId);
      if (mounted) setState(() { _matches = list; _loading = false; });
    } catch (e) {
      if (mounted) setState(() { _error = e; _loading = false; });
    }
  }

  Future<void> _merge(DuplicateMatch match) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Merge duplicate?'),
        content: Text('Merge "${match.name}" into the current customer? This action cannot be undone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Theme.of(ctx).colorScheme.error),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Merge'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(crmRepositoryProvider).mergeContacts(keepId: widget.contactId, mergeId: match.id);
      invalidateCrm(ref);
      messenger.showSnackBar(const SnackBar(content: Text('Duplicate merged')));
      if (mounted) _find();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final canMerge = auth.hasPermission(CrmPerm.mergeCustomers);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(children: [
          const Expanded(child: CrmSectionTitle('Duplicate Detection')),
          if (_matches == null)
            TextButton.icon(
              onPressed: _loading ? null : _find,
              icon: _loading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.find_replace, size: 18),
              label: Text(_loading ? 'Scanning…' : 'Find duplicates'),
            ),
        ]),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(_error.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ),
        if (_matches != null && _matches!.isEmpty)
          const Padding(
            padding: EdgeInsets.only(bottom: 8),
            child: Text('No duplicates found.', style: TextStyle(fontStyle: FontStyle.italic)),
          ),
        if (_matches != null && _matches!.isNotEmpty)
          for (final m in _matches!)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                dense: true,
                leading: CircleAvatar(
                  radius: 16,
                  backgroundColor: Theme.of(context).colorScheme.errorContainer,
                  child: Text('${m.confidence}', style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onErrorContainer)),
                ),
                title: Text(m.name),
                subtitle: Text(m.reason),
                trailing: canMerge
                    ? TextButton(onPressed: () => _merge(m), child: const Text('Merge'))
                    : null,
              ),
            ),
      ],
    );
  }
}
