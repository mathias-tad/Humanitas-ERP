import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

final _directiveRe = RegExp(r'''^\s*(?:import|export)\s+['"]([^'"]+)['"]''', multiLine: true);

List<String> _findDisallowedDirectives(String dirPath, RegExp forbidden) {
  final dir = Directory(dirPath);
  if (!dir.existsSync()) return const [];
  final violations = <String>[];
  for (final entity in dir.listSync(recursive: true)) {
    if (entity is! File || !entity.path.endsWith('.dart')) continue;
    final content = entity.readAsStringSync();
    for (final m in _directiveRe.allMatches(content)) {
      final uri = m.group(1) ?? '';
      if (forbidden.hasMatch(uri)) {
        violations.add('${entity.path} -> $uri');
      }
    }
  }
  return violations;
}

void main() {
  group('module import boundaries (AGENTS.md rule 30)', () {
    test('invoicing never imports sales', () {
      expect(
        _findDisallowedDirectives(
          'lib/features/invoicing',
          RegExp(r'(?:^|/)(?:features/)?sales(?:/|$)'),
        ),
        isEmpty,
      );
    });

    test('inventory never imports sales or invoicing', () {
      expect(
        _findDisallowedDirectives(
          'lib/features/inventory',
          RegExp(r'(?:^|/)(?:features/)?(?:sales|invoicing)(?:/|$)'),
        ),
        isEmpty,
      );
    });

    test('purchasing never imports inventory, sales or invoicing', () {
      expect(
        _findDisallowedDirectives(
          'lib/features/purchasing',
          RegExp(r'(?:^|/)(?:features/)?(?:inventory|sales|invoicing)(?:/|$)'),
        ),
        isEmpty,
      );
    });

    test('inventory never imports purchasing', () {
      expect(
        _findDisallowedDirectives(
          'lib/features/inventory',
          RegExp(r'(?:^|/)(?:features/)?purchasing(?:/|$)'),
        ),
        isEmpty,
      );
    });

    test('sales never imports inventory', () {
      expect(
        _findDisallowedDirectives(
          'lib/features/sales',
          RegExp(r'(?:^|/)(?:features/)?inventory(?:/|$)'),
        ),
        isEmpty,
      );
    });

    test('fleet never imports hrms, sales, invoicing, inventory or purchasing', () {
      expect(
        _findDisallowedDirectives(
          'lib/features/fleet',
          RegExp(r'(?:^|/)(?:features/)?(?:hrms|attendance|leave|payroll|scheduling|sales|invoicing|inventory|purchasing)(?:/|$)'),
        ),
        isEmpty,
      );
    });
  });
}
