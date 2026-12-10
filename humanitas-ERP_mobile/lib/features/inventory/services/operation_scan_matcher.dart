/// Pure barcode matching logic for OperationDetailScreen and BatchDetailScreen (featureslist §2).
library;

import '../models/batch_models.dart';
import '../models/operation_models.dart';

sealed class ScanMatchResult {
  const ScanMatchResult();
}

class ScanMatchLocation extends ScanMatchResult {
  final String locationCode;
  const ScanMatchLocation(this.locationCode);
}

class ScanMatchPackage extends ScanMatchResult {
  final String packageName;
  final List<OperationLine> lines;
  const ScanMatchPackage(this.packageName, this.lines);
}

class ScanMatchLotPick extends ScanMatchResult {
  final OperationLine line;
  final double nextPicked;
  const ScanMatchLotPick(this.line, this.nextPicked);
}

class ScanMatchAssignLot extends ScanMatchResult {
  final OperationLine line;
  final String lotCode;
  const ScanMatchAssignLot(this.line, this.lotCode);
}

class ScanMatchProductPick extends ScanMatchResult {
  final OperationLine line;
  final double nextPicked;
  const ScanMatchProductPick(this.line, this.nextPicked);
}

class ScanMatchOverScan extends ScanMatchResult {
  final OperationLine line;
  final double nextPicked;
  const ScanMatchOverScan(this.line, this.nextPicked);
}

class ScanMatchWrongLocation extends ScanMatchResult {
  final String productName;
  final String activeLocationCode;
  const ScanMatchWrongLocation(this.productName, this.activeLocationCode);
}

class ScanMatchUnknown extends ScanMatchResult {
  final String code;
  const ScanMatchUnknown(this.code);
}

bool _eq(String? a, String b) => a != null && a.trim().toLowerCase() == b.toLowerCase();

double currentPicked(OperationLine line, Map<String, double> pickedByLineId) =>
    pickedByLineId[line.id] ?? line.doneQuantity ?? 0;

/// Match a scanned barcode (location, package, lot/serial, or product barcode/SKU) against open transfer lines.
ScanMatchResult matchOperationScan(
  String rawCode,
  List<OperationLine> lines,
  Map<String, double> pickedByLineId, {
  String? activeLocationCode,
}) {
  final code = rawCode.trim();
  if (code.isEmpty) return ScanMatchUnknown(rawCode);

  // 1. Source location barcode
  for (final l in lines) {
    if (_eq(l.fromCode, code)) {
      return ScanMatchLocation(l.fromCode!);
    }
  }

  // 2. Package barcode/name -> take the whole package
  final pkgLines = lines.where((l) => _eq(l.packageName, code) || _eq(l.resultPackageName, code)).toList();
  if (pkgLines.isNotEmpty) {
    final pkgName = pkgLines.first.packageName ?? pkgLines.first.resultPackageName!;
    return ScanMatchPackage(pkgName, pkgLines);
  }

  // 3. Lot / serial number matching an existing line's lotName
  final lotMatches = lines.where((l) => _eq(l.lotName, code)).toList();
  if (lotMatches.isNotEmpty) {
    final scoped = activeLocationCode == null
        ? lotMatches
        : lotMatches.where((l) => _eq(l.fromCode, activeLocationCode)).toList();
    if (scoped.isEmpty) {
      return ScanMatchWrongLocation(lotMatches.first.productName, activeLocationCode!);
    }
    final open = scoped.where((l) => currentPicked(l, pickedByLineId) < l.quantity).toList();
    if (open.isNotEmpty) {
      final target = open.first;
      return ScanMatchLotPick(target, currentPicked(target, pickedByLineId) + 1);
    }
    final target = scoped.first;
    return ScanMatchOverScan(target, currentPicked(target, pickedByLineId) + 1);
  }

  // 4. Product barcode or SKU
  final prodMatches = lines.where((l) => _eq(l.barcode, code) || _eq(l.sku, code)).toList();
  if (prodMatches.isNotEmpty) {
    final scoped = activeLocationCode == null
        ? prodMatches
        : prodMatches.where((l) => _eq(l.fromCode, activeLocationCode)).toList();
    if (scoped.isEmpty) {
      return ScanMatchWrongLocation(prodMatches.first.productName, activeLocationCode!);
    }
    final open = scoped.where((l) => currentPicked(l, pickedByLineId) < l.quantity).toList();
    if (open.isNotEmpty) {
      final target = open.first;
      return ScanMatchProductPick(target, currentPicked(target, pickedByLineId) + 1);
    }
    final target = scoped.first;
    return ScanMatchOverScan(target, currentPicked(target, pickedByLineId) + 1);
  }

  // 5. Tracked line missing a lot/serial (sets the lot on the tracked line)
  final needsLot = lines.where((l) {
    if (!l.needsLot) return false;
    return activeLocationCode == null || _eq(l.fromCode, activeLocationCode);
  }).toList();
  if (needsLot.isNotEmpty) {
    return ScanMatchAssignLot(needsLot.first, code);
  }

  return ScanMatchUnknown(code);
}

sealed class BatchScanResult {
  const BatchScanResult();
}

class BatchScanLocation extends BatchScanResult {
  final String locationCode;
  const BatchScanLocation(this.locationCode);
}

class BatchScanPick extends BatchScanResult {
  final int index;
  final BatchPickRow row;
  final double nextPicked;
  const BatchScanPick(this.index, this.row, this.nextPicked);
}

class BatchScanOverScan extends BatchScanResult {
  final int index;
  final BatchPickRow row;
  final double nextPicked;
  const BatchScanOverScan(this.index, this.row, this.nextPicked);
}

class BatchScanWrongLocation extends BatchScanResult {
  final String productName;
  final String activeLocationCode;
  const BatchScanWrongLocation(this.productName, this.activeLocationCode);
}

class BatchScanUnknown extends BatchScanResult {
  final String code;
  const BatchScanUnknown(this.code);
}

/// Match a scanned barcode against a batch pick list (location, lot, or SKU).
BatchScanResult matchBatchPickScan(
  String rawCode,
  List<BatchPickRow> rows,
  Map<int, double> pickedByIndex, {
  String? activeLocationCode,
}) {
  final code = rawCode.trim();
  if (code.isEmpty) return BatchScanUnknown(rawCode);

  for (final r in rows) {
    if (_eq(r.locationCode, code)) {
      return BatchScanLocation(r.locationCode!);
    }
  }

  final matching = <int>[];
  for (var i = 0; i < rows.length; i++) {
    final r = rows[i];
    if (_eq(r.lotName, code) || _eq(r.sku, code)) {
      matching.add(i);
    }
  }
  if (matching.isEmpty) return BatchScanUnknown(code);

  final scoped = activeLocationCode == null
      ? matching
      : matching.where((i) => _eq(rows[i].locationCode, activeLocationCode)).toList();
  if (scoped.isEmpty) {
    return BatchScanWrongLocation(rows[matching.first].productName, activeLocationCode!);
  }

  for (final i in scoped) {
    final picked = pickedByIndex[i] ?? 0;
    if (picked < rows[i].quantity) {
      return BatchScanPick(i, rows[i], picked + 1);
    }
  }
  final first = scoped.first;
  return BatchScanOverScan(first, rows[first], (pickedByIndex[first] ?? 0) + 1);
}
