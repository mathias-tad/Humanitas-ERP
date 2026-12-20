import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/theme/color_converter.dart';

void main() {
  group('parseThemeColor & oklchToColor', () {
    test('parses 3-digit, 6-digit, and 8-digit hex strings', () {
      expect(parseThemeColor('#D4AF37'), const Color(0xFFD4AF37));
      expect(parseThemeColor('  #2563eb '), const Color(0xFF2563EB));
      expect(parseThemeColor('#0f0'), const Color(0xFF00FF00));
      expect(parseThemeColor('#80FF0000'), const Color(0x80FF0000));
    });

    test('converts gold OKLCH to warm gold sRGB', () {
      final gold = parseThemeColor('oklch(0.76 0.14 85)');
      expect(gold, isNotNull);
      expect((gold!.r * 255).round(), closeTo(218, 1));
      expect((gold.g * 255).round(), closeTo(169, 1));
      expect((gold.b * 255).round(), closeTo(50, 1));
    });

    test('converts blue OKLCH (Tailwind v4 blue-600) to known sRGB #155DFC', () {
      final blue = parseThemeColor('oklch(0.546 0.245 262.881)');
      expect(blue, isNotNull);
      expect((blue!.r * 255).round(), closeTo(0x15, 1));
      expect((blue.g * 255).round(), closeTo(0x5D, 1));
      expect((blue.b * 255).round(), closeTo(0xFC, 1));
    });

    test('converts green OKLCH (Tailwind v4 green-600) to known sRGB #00A63E', () {
      final green = parseThemeColor('oklch(0.627 0.194 149.214)');
      expect(green, isNotNull);
      expect((green!.r * 255).round(), closeTo(0x00, 1));
      expect((green.g * 255).round(), closeTo(0xA6, 1));
      expect((green.b * 255).round(), closeTo(0x3E, 1));
    });

    test('supports percentage lightness and alpha in oklch()', () {
      final c = parseThemeColor('oklch(54.6% 0.245 262.881deg / 50%)');
      expect(c, isNotNull);
      expect((c!.a * 255).round(), closeTo(128, 2));
    });

    test('returns null on invalid, empty, or unsupported color strings', () {
      expect(parseThemeColor(null), isNull);
      expect(parseThemeColor(''), isNull);
      expect(parseThemeColor('not-a-color'), isNull);
      expect(parseThemeColor('#12345'), isNull);
      expect(parseThemeColor('oklch(bad values)'), isNull);
    });
  });
}
