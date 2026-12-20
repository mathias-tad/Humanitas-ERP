import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Parses a CSS color string (`#RGB`, `#RRGGBB`, `#AARRGGBB`, or `oklch(L C H [/ A])`)
/// into a Flutter [Color]. Returns `null` if the string is null, empty, or invalid.
Color? parseThemeColor(String? input) {
  if (input == null) return null;
  final raw = input.trim();
  if (raw.isEmpty) return null;

  if (raw.startsWith('#')) {
    return _parseHex(raw);
  }
  if (raw.toLowerCase().startsWith('oklch(') && raw.endsWith(')')) {
    return _parseOklch(raw);
  }
  return null;
}

Color? _parseHex(String hex) {
  final clean = hex.substring(1);
  if (clean.length == 3) {
    final r = int.tryParse('${clean[0]}${clean[0]}', radix: 16);
    final g = int.tryParse('${clean[1]}${clean[1]}', radix: 16);
    final b = int.tryParse('${clean[2]}${clean[2]}', radix: 16);
    if (r == null || g == null || b == null) return null;
    return Color.fromARGB(255, r, g, b);
  }
  if (clean.length == 6) {
    final value = int.tryParse(clean, radix: 16);
    if (value == null) return null;
    return Color(0xFF000000 | value);
  }
  if (clean.length == 8) {
    final value = int.tryParse(clean, radix: 16);
    if (value == null) return null;
    return Color(value);
  }
  return null;
}

Color? _parseOklch(String input) {
  final inner = input.substring(6, input.length - 1).trim();
  if (inner.isEmpty) return null;

  String colorPart = inner;
  double alpha = 1.0;

  final slashIdx = inner.indexOf('/');
  if (slashIdx != -1) {
    colorPart = inner.substring(0, slashIdx).trim();
    final alphaStr = inner.substring(slashIdx + 1).trim();
    final parsedAlpha = _parseAlpha(alphaStr);
    if (parsedAlpha == null) return null;
    alpha = parsedAlpha;
  }

  final parts = colorPart.split(RegExp(r'\s+'));
  if (parts.length != 3) return null;

  final l = _parseLightness(parts[0]);
  final c = _parseChroma(parts[1]);
  final hDeg = _parseHueDegrees(parts[2]);
  if (l == null || c == null || hDeg == null) return null;

  return oklchToColor(l, c, hDeg, alpha: alpha);
}

double? _parseLightness(String token) {
  if (token.endsWith('%')) {
    final v = double.tryParse(token.substring(0, token.length - 1));
    if (v == null || v.isNaN || v.isInfinite) return null;
    return (v / 100.0).clamp(0.0, 1.0);
  }
  final v = double.tryParse(token);
  if (v == null || v.isNaN || v.isInfinite) return null;
  return v.clamp(0.0, 1.0);
}

double? _parseChroma(String token) {
  if (token.endsWith('%')) {
    final v = double.tryParse(token.substring(0, token.length - 1));
    if (v == null || v.isNaN || v.isInfinite || v < 0) return null;
    return (v / 100.0) * 0.4;
  }
  final v = double.tryParse(token);
  if (v == null || v.isNaN || v.isInfinite || v < 0) return null;
  return v;
}

double? _parseHueDegrees(String token) {
  final lower = token.toLowerCase();
  if (lower.endsWith('deg')) {
    final v = double.tryParse(lower.substring(0, lower.length - 3));
    return (v == null || v.isNaN || v.isInfinite) ? null : v;
  }
  if (lower.endsWith('rad')) {
    final v = double.tryParse(lower.substring(0, lower.length - 3));
    return (v == null || v.isNaN || v.isInfinite) ? null : v * 180.0 / math.pi;
  }
  if (lower.endsWith('turn')) {
    final v = double.tryParse(lower.substring(0, lower.length - 4));
    return (v == null || v.isNaN || v.isInfinite) ? null : v * 360.0;
  }
  final v = double.tryParse(lower);
  return (v == null || v.isNaN || v.isInfinite) ? null : v;
}

double? _parseAlpha(String token) {
  if (token.endsWith('%')) {
    final v = double.tryParse(token.substring(0, token.length - 1));
    if (v == null || v.isNaN || v.isInfinite) return null;
    return (v / 100.0).clamp(0.0, 1.0);
  }
  final v = double.tryParse(token);
  if (v == null || v.isNaN || v.isInfinite) return null;
  return v.clamp(0.0, 1.0);
}

/// Converts OKLCH (`L` in 0..1, `C` >= 0, `H` in degrees) to sRGB Flutter [Color].
/// Pipeline: OKLCH -> OKLab -> LMS -> linear sRGB (clamped 0..1) -> sRGB gamma.
Color oklchToColor(double l, double c, double hDeg, {double alpha = 1.0}) {
  final hRad = hDeg * math.pi / 180.0;
  final a = c * math.cos(hRad);
  final b = c * math.sin(hRad);

  final l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  final m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  final s_ = l - 0.0894841775 * a - 1.2914855480 * b;

  final lCubed = l_ * l_ * l_;
  final mCubed = m_ * m_ * m_;
  final sCubed = s_ * s_ * s_;

  final rLin = (4.0767416621 * lCubed - 3.3077115913 * mCubed + 0.2309699292 * sCubed).clamp(0.0, 1.0);
  final gLin = (-1.2684380046 * lCubed + 2.6097574011 * mCubed - 0.3413193965 * sCubed).clamp(0.0, 1.0);
  final bLin = (-0.0041960863 * lCubed - 0.7034186147 * mCubed + 1.7076147010 * sCubed).clamp(0.0, 1.0);

  final r = (_linearToSrgb(rLin) * 255.0).round().clamp(0, 255);
  final g = (_linearToSrgb(gLin) * 255.0).round().clamp(0, 255);
  final bCh = (_linearToSrgb(bLin) * 255.0).round().clamp(0, 255);
  final aCh = (alpha.clamp(0.0, 1.0) * 255.0).round().clamp(0, 255);

  return Color.fromARGB(aCh, r, g, bCh);
}

double _linearToSrgb(double c) {
  if (c <= 0.0031308) {
    return (12.92 * c).clamp(0.0, 1.0);
  }
  return (1.055 * math.pow(c, 1.0 / 2.4) - 0.055).clamp(0.0, 1.0);
}

/// Returns a readable foreground color for [background] when no explicit
/// `primary_foreground` is supplied by the tenant theme.
Color contrastingOnColor(Color background) {
  return background.computeLuminance() > 0.45
      ? const Color(0xFF1A1200)
      : Colors.white;
}

/// Parses a CSS border-radius string (e.g. `0.5rem`, `12px`) to logical pixels.
double? parseThemeRadius(String? input) {
  if (input == null) return null;
  final raw = input.trim().toLowerCase();
  if (raw.isEmpty) return null;
  if (raw.endsWith('rem')) {
    final v = double.tryParse(raw.substring(0, raw.length - 3));
    if (v == null || v.isNaN || v.isInfinite || v < 0) return null;
    return v * 16.0;
  }
  if (raw.endsWith('px')) {
    final v = double.tryParse(raw.substring(0, raw.length - 2));
    if (v == null || v.isNaN || v.isInfinite || v < 0) return null;
    return v;
  }
  final v = double.tryParse(raw);
  if (v == null || v.isNaN || v.isInfinite || v < 0) return null;
  return v;
}
