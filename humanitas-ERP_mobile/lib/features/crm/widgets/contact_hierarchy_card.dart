import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/crm_models.dart';
import '../providers/crm_providers.dart';
import '../widgets/crm_common.dart';

class ContactHierarchyCard extends ConsumerStatefulWidget {
  final String contactId;

  const ContactHierarchyCard({super.key, required this.contactId});

  @override
  ConsumerState<ContactHierarchyCard> createState() => _ContactHierarchyCardState();
}

class _ContactHierarchyCardState extends ConsumerState<ContactHierarchyCard> {
  HierarchyNode? _tree;
  bool _loading = false;
  Object? _error;

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final tree = await ref.read(crmRepositoryProvider).contactHierarchy(widget.contactId);
      if (mounted) setState(() { _tree = tree; _loading = false; });
    } catch (e) {
      if (mounted) setState(() { _error = e; _loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(children: [
          const Expanded(child: CrmSectionTitle('Company Hierarchy')),
          if (_tree == null)
            TextButton.icon(
              onPressed: _loading ? null : _load,
              icon: _loading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.account_tree_outlined, size: 18),
              label: Text(_loading ? 'Loading…' : 'Show tree'),
            ),
        ]),
        if (_error != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Text(_error.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error)),
          ),
        if (_tree != null) _HierarchyTile(node: _tree!, currentId: widget.contactId),
      ],
    );
  }
}

class _HierarchyTile extends StatelessWidget {
  final HierarchyNode node;
  final String currentId;

  const _HierarchyTile({required this.node, required this.currentId});

  @override
  Widget build(BuildContext context) {
    final isCurrent = node.id == currentId;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: EdgeInsets.only(left: node.depth * 20.0),
          child: ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: Icon(
              node.contactType == 'company' ? Icons.business : Icons.person,
              color: isCurrent ? Theme.of(context).colorScheme.primary : null,
              size: 20,
            ),
            title: Text(
              node.name,
              style: TextStyle(
                fontWeight: isCurrent ? FontWeight.w700 : FontWeight.w400,
                color: isCurrent ? Theme.of(context).colorScheme.primary : null,
              ),
            ),
            subtitle: Text(node.code),
            trailing: node.childrenCount > 0 ? Text('${node.childrenCount} sub', style: Theme.of(context).textTheme.bodySmall) : null,
          ),
        ),
        for (final child in node.children)
          _HierarchyTile(node: child, currentId: currentId),
      ],
    );
  }
}
