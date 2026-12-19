/// Fleet history date-range helpers: preset resolution, duration formatting,
/// and speed-to-colour mapping.
library;

import 'package:flutter/material.dart';

/// Named presets for the range selector chips.
enum RangePreset { today, yesterday, thisWeek, thisMonth, last30Days, custom }

/// A resolved history range ready to send to the API.
/// Implements [==] and [hashCode] so it can be used as a Riverpod family key.
class HistoryRange {
  /// ISO-8601 instant string (start of the first day, local time).
  final String from;

  /// ISO-8601 instant string (start of the day *after* the last day, local time).
  final String to;

  /// IANA timezone identifier.
  final String tz;

  const HistoryRange({required this.from, required this.to, required this.tz});

  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      other is HistoryRange && from == other.from && to == other.to && tz == other.tz;

  @override
  int get hashCode => Object.hash(from, to, tz);
}

/// Detect the user's IANA timezone from [DateTime.now] offset.
/// Without `flutter_timezone`, we can only guess; +03:00 is very likely
/// Africa/Addis_Ababa for this product's market.
String _guessTimezone() {
  final offset = DateTime.now().timeZoneOffset;
  if (offset.inHours == 3 && offset.inMinutes % 60 == 0) {
    return 'Africa/Addis_Ababa';
  }
  return 'UTC';
}

/// Resolve a [RangePreset] to an [HistoryRange].
///
/// [customFrom] and [customTo] are required when [preset] is [RangePreset.custom].
/// Dates are taken in local time; `from` is the start of the first day,
/// `to` is the start of the day after the last day (exclusive upper bound).
HistoryRange resolveRange(
  RangePreset preset, {
  DateTime? customFrom,
  DateTime? customTo,
}) {
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final tz = _guessTimezone();

  switch (preset) {
    case RangePreset.today:
      return HistoryRange(
        from: today.toIso8601String(),
        to: today.add(const Duration(days: 1)).toIso8601String(),
        tz: tz,
      );
    case RangePreset.yesterday:
      final yest = today.subtract(const Duration(days: 1));
      return HistoryRange(
        from: yest.toIso8601String(),
        to: today.toIso8601String(),
        tz: tz,
      );
    case RangePreset.thisWeek:
      // Week starts Monday (weekday 1).
      final weekday = today.weekday; // 1=Mon .. 7=Sun
      final monday = today.subtract(Duration(days: weekday - 1));
      return HistoryRange(
        from: monday.toIso8601String(),
        to: today.add(const Duration(days: 1)).toIso8601String(),
        tz: tz,
      );
    case RangePreset.thisMonth:
      final firstOfMonth = DateTime(now.year, now.month);
      return HistoryRange(
        from: firstOfMonth.toIso8601String(),
        to: today.add(const Duration(days: 1)).toIso8601String(),
        tz: tz,
      );
    case RangePreset.last30Days:
      final from = today.subtract(const Duration(days: 29));
      return HistoryRange(
        from: from.toIso8601String(),
        to: today.add(const Duration(days: 1)).toIso8601String(),
        tz: tz,
      );
    case RangePreset.custom:
      final f = customFrom ?? today;
      final t = customTo ?? today;
      final startDay = DateTime(f.year, f.month, f.day);
      final endDay = DateTime(t.year, t.month, t.day).add(const Duration(days: 1));
      return HistoryRange(
        from: startDay.toIso8601String(),
        to: endDay.toIso8601String(),
        tz: tz,
      );
  }
}

/// Human-readable duration: "2 h 05 min", "45 min", "0 min".
String durationText(int seconds) {
  final s = seconds < 0 ? 0 : seconds;
  final h = s ~/ 3600;
  final m = (s % 3600) ~/ 60;
  if (h > 0 && m > 0) return '$h h ${m.toString().padLeft(2, '0')} min';
  if (h > 0) return '$h h';
  return '$m min';
}

/// Map speed (km/h) to a colour for route polylines and indicators.
///   - green  < 30
///   - blue   30..60
///   - orange 60..90
///   - red    > 90
Color speedColor(double kmh) {
  if (kmh < 30) return const Color(0xFF10B981); // green / success
  if (kmh < 60) return const Color(0xFF3B82F6); // blue
  if (kmh < 90) return const Color(0xFFF59E0B); // orange / warning
  return const Color(0xFFEF4444); // red / error
}

/// Preset display labels for the range chips.
String rangePresetLabel(RangePreset preset) => switch (preset) {
      RangePreset.today => 'Today',
      RangePreset.yesterday => 'Yesterday',
      RangePreset.thisWeek => 'Week',
      RangePreset.thisMonth => 'Month',
      RangePreset.last30Days => '30 days',
      RangePreset.custom => 'Custom',
    };
