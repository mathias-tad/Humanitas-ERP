import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../providers/operations_providers.dart';

enum TransferScanCodeKind { id, name }

final _uuidRe = RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', caseSensitive: false);
final _htrRe = RegExp(r'^htr:(.*)$', caseSensitive: false);

/// Parse a scanned QR code (`HTR:<id>`), UUID, or plain transfer reference (`WH/INT/00012`).
({TransferScanCodeKind kind, String value})? parseTransferScanCode(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return null;
  final m = _htrRe.firstMatch(trimmed);
  final inner = (m != null ? m.group(1)! : trimmed).trim();
  if (inner.isEmpty) return null;
  if (_uuidRe.hasMatch(inner)) {
    return (kind: TransferScanCodeKind.id, value: inner);
  }
  return (kind: TransferScanCodeKind.name, value: inner);
}

/// Shared hardware-scanner input field for transfer QR / reference scanning.
class TransferScanField extends StatelessWidget {
  final TextEditingController controller;
  final FocusNode focusNode;
  final ValueChanged<String> onSubmitted;

  const TransferScanField({
    super.key,
    required this.controller,
    required this.focusNode,
    required this.onSubmitted,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
      child: TextField(
        controller: controller,
        focusNode: focusNode,
        autofocus: true,
        decoration: const InputDecoration(
          hintText: 'Scan transfer QR or reference…',
          isDense: true,
          border: OutlineInputBorder(),
          prefixIcon: Icon(Icons.qr_code_scanner, size: 18),
        ),
        onSubmitted: (v) {
          controller.clear();
          onSubmitted(v);
          focusNode.requestFocus();
        },
      ),
    );
  }
}

/// Look up a scanned transfer code/reference and open its operation screen.
Future<bool> openTransferFromScanCode({
  required BuildContext context,
  required WidgetRef ref,
  required String rawCode,
  required Widget Function(String id) buildDetail,
}) async {
  final parsed = parseTransferScanCode(rawCode);
  if (parsed == null) return false;
  try {
    final lookupQuery = parsed.kind == TransferScanCodeKind.id ? 'HTR:${parsed.value}' : parsed.value;
    final found = await ref.read(operationsRepositoryProvider).lookupTransfer(lookupQuery);
    if (!context.mounted) return false;
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => buildDetail(found.id)));
    return true;
  } catch (e) {
    if (!context.mounted) return false;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
    );
    return false;
  }
}

/// Launch camera QR scanner and open the matched transfer.
Future<bool> scanTransferQrWithCamera({
  required BuildContext context,
  required WidgetRef ref,
  required Widget Function(String id) buildDetail,
}) async {
  final code = await Navigator.of(context).push<String>(
    MaterialPageRoute(builder: (_) => const BarcodeCaptureScreen(title: 'Scan transfer QR')),
  );
  if (code == null || !context.mounted) return false;
  return openTransferFromScanCode(
    context: context,
    ref: ref,
    rawCode: code,
    buildDetail: buildDetail,
  );
}
