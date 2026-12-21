import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/modules/launcher_cards.dart';
import '../../../core/providers/auth_provider.dart';
import '../../../core/widgets/module_icon.dart';

const String _recentModulesPrefKey = 'humanitas_recent_modules';

Future<List<String>> loadRecentModules() async {
  try {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getStringList(_recentModulesPrefKey) ?? const [];
  } catch (_) {
    return const [];
  }
}

Future<void> pushRecentModule(String key) async {
  try {
    final prefs = await SharedPreferences.getInstance();
    final current = prefs.getStringList(_recentModulesPrefKey) ?? const [];
    final next = [key, ...current.where((k) => k != key)].take(6).toList();
    await prefs.setStringList(_recentModulesPrefKey, next);
  } catch (_) {
    // Storage unavailable: recent order is a convenience only.
  }
}

Future<void> showModuleLauncherSheet(
  BuildContext context, {
  String? activeModuleKey,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    backgroundColor: Colors.transparent,
    builder: (_) => FractionallySizedBox(
      heightFactor: 0.94,
      child: ModuleLauncherSheet(activeModuleKey: activeModuleKey),
    ),
  );
}

class ModuleLauncherSheet extends ConsumerStatefulWidget {
  final String? activeModuleKey;

  const ModuleLauncherSheet({super.key, this.activeModuleKey});

  @override
  ConsumerState<ModuleLauncherSheet> createState() => _ModuleLauncherSheetState();
}

class _ModuleLauncherSheetState extends ConsumerState<ModuleLauncherSheet> {
  final TextEditingController _searchCtrl = TextEditingController();
  String _area = 'all';
  String _query = '';
  List<String> _recent = const [];

  @override
  void initState() {
    super.initState();
    _loadRecent();
  }

  Future<void> _loadRecent() async {
    final list = await loadRecentModules();
    if (!mounted) return;
    setState(() => _recent = list);
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _openScreen(String moduleKey, WidgetBuilder builder) async {
    await pushRecentModule(moduleKey);
    if (!mounted) return;
    final navigator = Navigator.of(context);
    navigator.pop();
    navigator.push(MaterialPageRoute(builder: builder));
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final tt = Theme.of(context).textTheme;
    final auth = ref.watch(authProvider);

    final areaCounts = computeLauncherAreaCounts(
      isSubscribed: auth.isModuleSubscribed,
      can: auth.hasPermission,
    );

    final cards = buildLauncherCards(
      isSubscribed: auth.isModuleSubscribed,
      can: auth.hasPermission,
      recent: _recent,
      activeModuleKey: widget.activeModuleKey,
      areaFilter: _area,
      query: _query,
    );

    return Material(
      color: cs.surface,
      borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          // Drag handle + header
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 8, 4),
            child: Column(
              children: [
                Center(
                  child: Container(
                    width: 40,
                    height: 4,
                    decoration: BoxDecoration(
                      color: cs.outlineVariant,
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Modules',
                        style: tt.titleLarge?.copyWith(fontWeight: FontWeight.w700),
                      ),
                    ),
                    IconButton(
                      tooltip: 'Close',
                      onPressed: () => Navigator.of(context).pop(),
                      icon: const Icon(Icons.close_rounded),
                    ),
                  ],
                ),
              ],
            ),
          ),

          // Search bar
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 4, 16, 10),
            child: TextField(
              controller: _searchCtrl,
              onChanged: (v) => setState(() => _query = v),
              decoration: InputDecoration(
                hintText: 'Search modules and screens (e.g. payslip, trial balance)...',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _query.isNotEmpty
                    ? IconButton(
                        tooltip: 'Clear search',
                        onPressed: () {
                          _searchCtrl.clear();
                          setState(() => _query = '');
                        },
                        icon: const Icon(Icons.clear_rounded),
                      )
                    : null,
                isDense: true,
                contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(14),
                  borderSide: BorderSide(color: cs.outline),
                ),
              ),
            ),
          ),

          // Area filter chips
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: Row(
              children: [
                for (final area in ['all', ...launcherAreas])
                  if (area == 'all' || (areaCounts[area] ?? 0) > 0)
                    Padding(
                      padding: const EdgeInsets.only(right: 8),
                      child: FilterChip(
                        selected: _area == area,
                        onSelected: (_) => setState(() => _area = area),
                        label: Text(
                          '${area == 'all' ? 'All' : area} (${areaCounts[area] ?? 0})',
                        ),
                      ),
                    ),
              ],
            ),
          ),

          const Divider(height: 1),

          // Module cards list
          Expanded(
            child: cards.isEmpty
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Text(
                        'No matching modules or screens found.',
                        style: tt.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  )
                : ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
                    itemCount: cards.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 12),
                    itemBuilder: (context, index) {
                      final card = cards[index];
                      return _LauncherModuleCard(
                        card: card,
                        onOpenModule: card.comingSoon || card.defaultBuilder == null
                            ? null
                            : () => _openScreen(card.key, card.defaultBuilder!),
                        onOpenLink: card.comingSoon
                            ? null
                            : (link) => _openScreen(card.key, link.builder),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}

class _LauncherModuleCard extends StatelessWidget {
  final LauncherCardModel card;
  final VoidCallback? onOpenModule;
  final void Function(LauncherQuickLink link)? onOpenLink;

  const _LauncherModuleCard({
    required this.card,
    this.onOpenModule,
    this.onOpenLink,
  });

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final tt = Theme.of(context).textTheme;

    final cardBody = Container(
      decoration: BoxDecoration(
        color: card.active ? cs.primaryContainer.withValues(alpha: 0.35) : cs.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: card.active ? cs.primary : cs.outlineVariant,
          width: card.active ? 1.5 : 1,
        ),
      ),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              DecoratedBox(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: cs.outlineVariant),
                ),
                child: ModuleIcon(
                  moduleKey: card.key,
                  size: 68,
                  semanticLabel: card.label,
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 8,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          card.label,
                          style: tt.titleMedium?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        if (card.active)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: cs.primary,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              'Open',
                              style: tt.labelSmall?.copyWith(
                                color: cs.onPrimary,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        if (card.comingSoon)
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                            decoration: BoxDecoration(
                              color: cs.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              'Coming soon',
                              style: tt.labelSmall?.copyWith(
                                color: cs.onSurfaceVariant,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      card.description,
                      style: tt.bodySmall?.copyWith(color: cs.onSurfaceVariant),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
            ],
          ),
          if (card.links.isNotEmpty) ...[
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                for (final link in card.links)
                  ActionChip(
                    label: Text(link.title),
                    onPressed: onOpenLink == null ? null : () => onOpenLink!(link),
                    visualDensity: VisualDensity.compact,
                    side: BorderSide(color: cs.outlineVariant),
                  ),
              ],
            ),
          ],
        ],
      ),
    );

    if (card.comingSoon) {
      return Opacity(opacity: 0.55, child: cardBody);
    }

    return InkWell(
      onTap: onOpenModule,
      borderRadius: BorderRadius.circular(16),
      child: cardBody,
    );
  }
}
