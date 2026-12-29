import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/crm_models.dart';
import '../providers/crm_providers.dart';
import '../widgets/crm_common.dart';

/// CRM Teams (CRM 1.6): read-only overview of sales teams with leader and member count.
class TeamsScreen extends ConsumerWidget {
  const TeamsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.hasPermission('view_crm_teams')) {
      return Scaffold(
        appBar: AppBar(title: const Text('Teams')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final teams = ref.watch(crmTeamsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('CRM Teams')),
      body: teams.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: CrmErrorView(error: e, onRetry: () => ref.invalidate(crmTeamsProvider)),
        ),
        data: (list) {
          if (list.isEmpty) {
            return Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(Icons.groups_outlined, size: 48, color: Theme.of(context).colorScheme.outline),
                  const SizedBox(height: 8),
                  const Text('No teams yet'),
                  const SizedBox(height: 4),
                  Text(
                    'Teams are managed on the web app.',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: () async => ref.invalidate(crmTeamsProvider),
            child: ListView.separated(
              padding: const EdgeInsets.only(bottom: 24),
              itemCount: list.length,
              separatorBuilder: (_, __) => const Divider(height: 1),
              itemBuilder: (context, i) => _TeamTile(team: list[i]),
            ),
          );
        },
      ),
    );
  }
}

class _TeamTile extends StatelessWidget {
  final CrmTeam team;

  const _TeamTile({required this.team});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListTile(
      leading: CircleAvatar(
        backgroundColor: theme.colorScheme.primaryContainer,
        child: Icon(Icons.groups, color: theme.colorScheme.onPrimaryContainer),
      ),
      title: Text(team.name, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(
        [
          if (team.leaderName != null) 'Led by ${team.leaderName}',
          '${team.memberCount} member${team.memberCount == 1 ? '' : 's'}',
          if (!team.isActive) 'Inactive',
        ].join(' \u00b7 '),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
      trailing: team.isActive
          ? null
          : Icon(Icons.block, size: 18, color: theme.colorScheme.outline),
    );
  }
}
