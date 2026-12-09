/// Module slots (AGENTS.md rule 30): extension points in a base module where modules built on
/// it plug in their widgets at startup, so the base module never imports them.
library;

import 'package:flutter/widgets.dart';

typedef ModuleSlotBuilder = Widget Function(BuildContext context, Map<String, dynamic> props);

class ModuleSlotEntry {
  final String id;
  final String module;
  final String? permission;
  final bool Function(Map<String, dynamic> props)? when;
  final ModuleSlotBuilder builder;

  const ModuleSlotEntry({
    required this.id,
    required this.module,
    this.permission,
    this.when,
    required this.builder,
  });
}

final Map<String, List<ModuleSlotEntry>> _registry = {};

void registerModuleSlot(String slot, ModuleSlotEntry entry) {
  final list = (_registry[slot] ?? []).where((e) => e.id != entry.id).toList()..add(entry);
  _registry[slot] = list;
}

List<ModuleSlotEntry> moduleSlotEntries(
  String slot, {
  required bool Function(String) isModuleSubscribed,
  required bool Function(String) hasPermission,
  Map<String, dynamic>? props,
}) {
  final entries = _registry[slot] ?? const <ModuleSlotEntry>[];
  return entries.where((e) {
    if (!isModuleSubscribed(e.module)) return false;
    if (e.permission != null && !hasPermission(e.permission!)) return false;
    if (props != null && e.when != null && !e.when!(props)) return false;
    return true;
  }).toList();
}
