import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../services/invoicing_pdf_builder.dart';

const _paperKey = 'invoicing.print.paper';

/// Asks A4 or a receipt roll (80 / 58 mm) before printing a MoR document; the last choice is
/// remembered on this device and comes first. Null when the sheet is dismissed.
Future<PrintPaper?> pickPrintPaper(BuildContext context) async {
  PrintPaper? last;
  try {
    final prefs = await SharedPreferences.getInstance();
    final v = prefs.getString(_paperKey);
    last = PrintPaper.values.where((p) => p.name == v).firstOrNull;
  } catch (_) {
    last = null;
  }
  if (!context.mounted) return null;
  final picked = await showModalBottomSheet<PrintPaper>(
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 0, 16, 8),
            child: Align(alignment: Alignment.centerLeft, child: Text('Print on')),
          ),
          for (final p in PrintPaper.values)
            ListTile(
              key: Key('paper-${p.name}'),
              leading: Icon(p == PrintPaper.a4 ? Icons.description_outlined : Icons.receipt_long_outlined),
              title: Text(p.label),
              trailing: p == last ? const Icon(Icons.check) : null,
              onTap: () => Navigator.of(ctx).pop(p),
            ),
        ],
      ),
    ),
  );
  if (picked != null) {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_paperKey, picked.name);
    } catch (_) {}
  }
  return picked;
}
