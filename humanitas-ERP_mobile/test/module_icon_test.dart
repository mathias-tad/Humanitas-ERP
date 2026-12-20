import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/widgets/module_icon.dart';

void main() {
  group('getModuleIconAsset', () {
    test('returns asset path for known keys', () {
      expect(getModuleIconAsset('hrms'), 'assets/module_icons/hrms.webp');
      expect(getModuleIconAsset('pos'), 'assets/module_icons/pos.webp');
      expect(getModuleIconAsset('accounting'), 'assets/module_icons/accounting.webp');
    });

    test('returns null for unknown keys', () {
      expect(getModuleIconAsset('nonexistent'), isNull);
    });

    test('all top-level modules have icons', () {
      const modules = [
        'hrms', 'pms', 'products', 'inventory', 'purchasing',
        'sales', 'crm', 'pos', 'accounting', 'fleet', 'ai', 'system',
      ];
      for (final m in modules) {
        expect(getModuleIconAsset(m), isNotNull, reason: '$m should have an icon');
      }
    });
  });

  group('ModuleIcon widget', () {
    testWidgets('renders with fallback icon for unknown key', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: ModuleIcon(
              moduleKey: 'unknown_key',
              fallbackIcon: Icons.help_outline,
              size: 48,
            ),
          ),
        ),
      );
      expect(find.byIcon(Icons.help_outline), findsOneWidget);
    });

    testWidgets('renders with correct size', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: ModuleIcon(
              moduleKey: 'unknown_key',
              fallbackIcon: Icons.settings,
              size: 72,
            ),
          ),
        ),
      );
      final sizedBox = tester.widget<SizedBox>(find.byType(SizedBox).first);
      expect(sizedBox.width, 72);
      expect(sizedBox.height, 72);
    });

    testWidgets('renders nothing without fallback for unknown key', (tester) async {
      await tester.pumpWidget(
        const MaterialApp(
          home: Scaffold(
            body: ModuleIcon(
              moduleKey: 'unknown_key',
              size: 48,
            ),
          ),
        ),
      );
      expect(find.byType(SizedBox), findsWidgets);
    });
  });
}
