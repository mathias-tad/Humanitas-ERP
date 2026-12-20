import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../api/api_client.dart';
import '../api/api_constants.dart';
import '../theme/app_theme.dart';
import '../theme/color_converter.dart';
import 'providers.dart';

class TenantThemeState {
  final Color primaryColor;
  final Color onPrimaryColor;
  final double radius;
  final bool loaded;

  const TenantThemeState({
    this.primaryColor = AppTheme.defaultPrimary,
    this.onPrimaryColor = AppTheme.defaultOnPrimary,
    this.radius = AppTheme.defaultRadius,
    this.loaded = false,
  });

  TenantThemeState copyWith({
    Color? primaryColor,
    Color? onPrimaryColor,
    double? radius,
    bool? loaded,
  }) {
    return TenantThemeState(
      primaryColor: primaryColor ?? this.primaryColor,
      onPrimaryColor: onPrimaryColor ?? this.onPrimaryColor,
      radius: radius ?? this.radius,
      loaded: loaded ?? this.loaded,
    );
  }
}

typedef ThemeFetcher = Future<Map<String, dynamic>?> Function();

class TenantThemeNotifier extends StateNotifier<TenantThemeState> {
  static const String _prefPrimaryKey = 'tenant_theme_primary';
  static const String _prefOnPrimaryKey = 'tenant_theme_on_primary';
  static const String _prefRadiusKey = 'tenant_theme_radius';

  final ThemeFetcher? _fetcher;

  TenantThemeNotifier({ThemeFetcher? fetcher})
      : _fetcher = fetcher,
        super(const TenantThemeState()) {
    loadCached();
  }

  Future<void> loadCached() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final rawPrimary = prefs.getString(_prefPrimaryKey);
      final rawOnPrimary = prefs.getString(_prefOnPrimaryKey);
      final rawRadius = prefs.getDouble(_prefRadiusKey);
      if (rawPrimary != null) {
        final parsedPrimary = parseThemeColor(rawPrimary);
        if (parsedPrimary != null) {
          final parsedOnPrimary =
              parseThemeColor(rawOnPrimary) ?? contrastingOnColor(parsedPrimary);
          state = state.copyWith(
            primaryColor: parsedPrimary,
            onPrimaryColor: parsedOnPrimary,
            radius: rawRadius ?? AppTheme.defaultRadius,
            loaded: true,
          );
        }
      }
    } catch (_) {
      // SharedPreferences unavailable in headless tests or early boot; keep fallback gold.
    }
  }

  Future<void> refresh() async {
    final fetcher = _fetcher;
    if (fetcher == null) return;
    try {
      final data = await fetcher();
      if (data == null) return;
      await applyThemePayload(data);
    } catch (_) {
      // Network or auth error; keep cached or fallback gold theme.
    }
  }

  Future<void> applyThemePayload(Map<String, dynamic> data) async {
    final rawPrimary = data['primary_color']?.toString();
    final rawForeground = data['primary_foreground']?.toString();
    final rawRadius = data['radius']?.toString();

    final parsedPrimary = parseThemeColor(rawPrimary);
    final effectivePrimary = parsedPrimary ?? AppTheme.defaultPrimary;
    final parsedForeground = parseThemeColor(rawForeground);
    final effectiveOnPrimary = parsedPrimary == null
        ? AppTheme.defaultOnPrimary
        : (parsedForeground ?? contrastingOnColor(effectivePrimary));
    final effectiveRadius = parseThemeRadius(rawRadius) ?? AppTheme.defaultRadius;

    state = TenantThemeState(
      primaryColor: effectivePrimary,
      onPrimaryColor: effectiveOnPrimary,
      radius: effectiveRadius,
      loaded: true,
    );

    try {
      final prefs = await SharedPreferences.getInstance();
      if (parsedPrimary != null && rawPrimary != null) {
        await prefs.setString(_prefPrimaryKey, rawPrimary);
        if (rawForeground != null && parsedForeground != null) {
          await prefs.setString(_prefOnPrimaryKey, rawForeground);
        } else {
          await prefs.remove(_prefOnPrimaryKey);
        }
      } else {
        await prefs.remove(_prefPrimaryKey);
        await prefs.remove(_prefOnPrimaryKey);
      }
      await prefs.setDouble(_prefRadiusKey, effectiveRadius);
    } catch (_) {}
  }

  Future<void> reset() async {
    state = const TenantThemeState(loaded: true);
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_prefPrimaryKey);
      await prefs.remove(_prefOnPrimaryKey);
      await prefs.remove(_prefRadiusKey);
    } catch (_) {}
  }
}

Future<Map<String, dynamic>?> fetchTenantTheme(ApiClient apiClient) async {
  final res = await apiClient.dio.get(ApiConstants.themeSettings);
  final data = res.data;
  if (data is Map<String, dynamic>) return data;
  if (data is Map) return Map<String, dynamic>.from(data);
  return null;
}

final tenantThemeProvider =
    StateNotifierProvider<TenantThemeNotifier, TenantThemeState>((ref) {
  final apiClient = ref.watch(apiClientProvider);
  return TenantThemeNotifier(
    fetcher: () => fetchTenantTheme(apiClient),
  );
});
