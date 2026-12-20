import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/providers/theme_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  testWidgets('ElevatedButton renders in the tenant primary color', (tester) async {
    final notifier = TenantThemeNotifier(
      fetcher: () async => {
        'primary_color': '#2563EB',
        'primary_foreground': '#FFFFFF',
      },
    );
    await notifier.refresh();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          tenantThemeProvider.overrideWith((ref) => notifier),
        ],
        child: Consumer(
          builder: (context, ref, _) {
            final themeState = ref.watch(tenantThemeProvider);
            return MaterialApp(
              theme: AppTheme.buildLightTheme(
                primary: themeState.primaryColor,
                onPrimary: themeState.onPrimaryColor,
                radius: themeState.radius,
              ),
              home: Scaffold(
                body: Center(
                  child: ElevatedButton(
                    onPressed: () {},
                    child: const Text('Save'),
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );

    final materialFinder = find.descendant(
      of: find.byType(ElevatedButton),
      matching: find.byType(Material),
    );
    final material = tester.widget<Material>(materialFinder);
    expect(material.color, const Color(0xFF2563EB));
  });
}
