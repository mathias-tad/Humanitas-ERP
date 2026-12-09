/// Formatting shared by every printed document (featureslist §41). Platform code, so Invoicing,
/// Sales and Inventory print without importing one another (AGENTS.md rule 30).
library;

/// Empty values print as N/A, as MoR's layout does.
String naOrValue(String? value) => (value == null || value.trim().isEmpty) ? 'N/A' : value.trim();

/// 08-12-2026 G.C
String formatGregorianDate(DateTime? dt) {
  if (dt == null) return 'N/A';
  final d = dt.day.toString().padLeft(2, '0');
  final m = dt.month.toString().padLeft(2, '0');
  return '$d-$m-${dt.year} G.C';
}

String formatTimeHms(DateTime? dt) {
  if (dt == null) return 'N/A';
  final h = dt.hour.toString().padLeft(2, '0');
  final m = dt.minute.toString().padLeft(2, '0');
  final s = dt.second.toString().padLeft(2, '0');
  return '$h:$m:$s';
}

/// 08-12-2026 14:05
String formatPrintedAt(DateTime dt) {
  final d = dt.day.toString().padLeft(2, '0');
  final mo = dt.month.toString().padLeft(2, '0');
  final h = dt.hour.toString().padLeft(2, '0');
  final mi = dt.minute.toString().padLeft(2, '0');
  return '$d-$mo-${dt.year} $h:$mi';
}

/// "1,234.50" (two decimals, thousands separators).
String money(double v) {
  final fixed = v.abs().toStringAsFixed(2);
  final parts = fixed.split('.');
  final whole = parts[0].replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
  return '${v < 0 ? '-' : ''}$whole.${parts[1]}';
}
