import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/fleet/helpers/fleet_history_range.dart';

void main() {
  group('resolveRange', () {
    test('today gives start of today to start of tomorrow', () {
      final r = resolveRange(RangePreset.today);
      final now = DateTime.now();
      final todayStart = DateTime(now.year, now.month, now.day);
      final tomorrow = todayStart.add(const Duration(days: 1));

      expect(r.from, todayStart.toIso8601String());
      expect(r.to, tomorrow.toIso8601String());
      expect(r.tz, isNotEmpty);
    });

    test('yesterday gives start of yesterday to start of today', () {
      final r = resolveRange(RangePreset.yesterday);
      final now = DateTime.now();
      final today = DateTime(now.year, now.month, now.day);
      final yesterday = today.subtract(const Duration(days: 1));

      expect(r.from, yesterday.toIso8601String());
      expect(r.to, today.toIso8601String());
    });

    test('thisWeek starts on Monday', () {
      final r = resolveRange(RangePreset.thisWeek);
      final from = DateTime.parse(r.from);
      // Monday is weekday 1
      expect(from.weekday, 1);
    });

    test('thisMonth starts on the 1st', () {
      final r = resolveRange(RangePreset.thisMonth);
      final from = DateTime.parse(r.from);
      expect(from.day, 1);
    });

    test('last30Days covers 30 days', () {
      final r = resolveRange(RangePreset.last30Days);
      final from = DateTime.parse(r.from);
      final to = DateTime.parse(r.to);
      // 30 days: from = today - 29 days, to = tomorrow, so difference = 30 days
      expect(to.difference(from).inDays, 30);
    });

    test('custom range uses provided dates', () {
      final from = DateTime(2026, 6, 15);
      final to = DateTime(2026, 6, 20);
      final r = resolveRange(RangePreset.custom, customFrom: from, customTo: to);

      expect(r.from, DateTime(2026, 6, 15).toIso8601String());
      // to = start of day after last day
      expect(r.to, DateTime(2026, 6, 21).toIso8601String());
    });
  });

  group('durationText', () {
    test('hours and minutes', () {
      expect(durationText(7500), '2 h 05 min');
    });

    test('hours only', () {
      expect(durationText(3600), '1 h');
    });

    test('minutes only', () {
      expect(durationText(300), '5 min');
    });

    test('zero seconds', () {
      expect(durationText(0), '0 min');
    });

    test('negative seconds treated as zero', () {
      expect(durationText(-100), '0 min');
    });

    test('45 minutes', () {
      expect(durationText(2700), '45 min');
    });

    test('2 hours 30 minutes', () {
      expect(durationText(9000), '2 h 30 min');
    });
  });

  group('speedColor', () {
    test('green below 30', () {
      expect(speedColor(0), const Color(0xFF10B981));
      expect(speedColor(29.9), const Color(0xFF10B981));
    });

    test('blue 30-60', () {
      expect(speedColor(30), const Color(0xFF3B82F6));
      expect(speedColor(59.9), const Color(0xFF3B82F6));
    });

    test('orange 60-90', () {
      expect(speedColor(60), const Color(0xFFF59E0B));
      expect(speedColor(89.9), const Color(0xFFF59E0B));
    });

    test('red above 90', () {
      expect(speedColor(90), const Color(0xFFEF4444));
      expect(speedColor(200), const Color(0xFFEF4444));
    });
  });

  group('rangePresetLabel', () {
    test('all presets have labels', () {
      for (final p in RangePreset.values) {
        expect(rangePresetLabel(p), isNotEmpty);
      }
    });

    test('today label', () {
      expect(rangePresetLabel(RangePreset.today), 'Today');
    });
  });
}
