import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/providers/theme_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('TenantThemeNotifier', () {
    test('applies hex primary color and caches it', () async {
      final notifier = TenantThemeNotifier(
        fetcher: () async => {
          'primary_color': '#2563EB',
          'primary_foreground': '#FFFFFF',
          'radius': '0.75rem',
        },
      );

      await notifier.refresh();

      expect(notifier.state.primaryColor, const Color(0xFF2563EB));
      expect(notifier.state.onPrimaryColor, const Color(0xFFFFFFFF));
      expect(notifier.state.radius, 12.0);
      expect(notifier.state.loaded, isTrue);

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getString('tenant_theme_primary'), '#2563EB');
    });

    test('applies oklch primary color and derives contrasting foreground', () async {
      final notifier = TenantThemeNotifier(
        fetcher: () async => {
          'primary_color': 'oklch(0.627 0.194 149.214)',
        },
      );

      await notifier.refresh();

      expect((notifier.state.primaryColor.g * 255).round(), closeTo(0xA3, 3));
      expect(notifier.state.loaded, isTrue);
    });

    test('falls back to default gold when primary_color is invalid', () async {
      final notifier = TenantThemeNotifier(
        fetcher: () async => {
          'primary_color': 'not-a-valid-color',
          'primary_foreground': 'also-bad',
        },
      );

      await notifier.refresh();

      expect(notifier.state.primaryColor, AppTheme.defaultPrimary);
      expect(notifier.state.onPrimaryColor, AppTheme.defaultOnPrimary);
      expect(notifier.state.loaded, isTrue);
    });

    test('loads cached theme offline on startup', () async {
      SharedPreferences.setMockInitialValues({
        'tenant_theme_primary': '#10B981',
        'tenant_theme_on_primary': '#FFFFFF',
        'tenant_theme_radius': 10.0,
      });

      final notifier = TenantThemeNotifier();
      await notifier.loadCached();

      expect(notifier.state.primaryColor, const Color(0xFF10B981));
      expect(notifier.state.onPrimaryColor, const Color(0xFFFFFFFF));
      expect(notifier.state.radius, 10.0);
    });
  });
}
