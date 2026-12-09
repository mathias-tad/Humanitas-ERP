import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../utils/dual_calendar.dart';
import 'providers.dart';

/// The signed-in user's calendar (featureslist §26): Gregorian or Ethiopian first, the other always
/// beside it. Cached on the phone, loaded from GET /users/me/preferences and saved with PATCH, so it
/// is the same on the web and every device.
class CalendarPreferenceNotifier extends StateNotifier<CalendarKind> {
  static const cacheKey = 'humanitas_calendar';
  final Ref _ref;
  bool _loaded = false;

  CalendarPreferenceNotifier(this._ref, [CalendarKind initial = CalendarKind.gregorian]) : super(initial) {
    _readCache();
  }

  Future<void> _readCache() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final cached = prefs.getString(cacheKey);
      if (cached != null && mounted) state = calendarKindFrom(cached);
    } catch (_) {
      // No local storage (tests): the default stays.
    }
  }

  Future<void> _cache(CalendarKind k) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(cacheKey, k.name);
    } catch (_) {}
  }

  /// Load the saved calendar once (errors keep the cached one).
  Future<void> load() async {
    if (_loaded) return;
    try {
      final res = await _ref.read(apiClientProvider).dio.get('/users/me/preferences');
      final data = res.data;
      _loaded = true; // Only once it worked: before sign-in it is tried again next time.
      if (data is Map && (data['calendar'] == 'ethiopian' || data['calendar'] == 'gregorian') && mounted) {
        state = calendarKindFrom(data['calendar'] as String);
        await _cache(state);
      }
    } catch (_) {
      // Offline or signed out: the cached calendar stays.
    }
  }

  /// Save the user's calendar; shown at once and rolled back if the server refuses it.
  Future<void> set(CalendarKind next) async {
    final before = state;
    state = next;
    await _cache(next);
    try {
      await _ref.read(apiClientProvider).dio.patch('/users/me/preferences', data: {'calendar': next.name});
    } catch (e) {
      if (mounted) state = before;
      await _cache(before);
      rethrow;
    }
  }
}

final calendarPreferenceProvider = StateNotifierProvider<CalendarPreferenceNotifier, CalendarKind>((ref) {
  final n = CalendarPreferenceNotifier(ref);
  n.load();
  return n;
});
