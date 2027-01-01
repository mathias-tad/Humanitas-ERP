import 'package:flutter/material.dart';

/// A numeric PIN pad dialog for POS user switching.
/// Returns the entered PIN string or null if cancelled.
Future<String?> showPinPadDialog(BuildContext context, {String title = 'Enter PIN'}) {
  return showDialog<String>(
    context: context,
    builder: (_) => _PinPadDialog(title: title),
  );
}

class _PinPadDialog extends StatefulWidget {
  final String title;
  const _PinPadDialog({required this.title});

  @override
  State<_PinPadDialog> createState() => _PinPadDialogState();
}

class _PinPadDialogState extends State<_PinPadDialog> {
  String _pin = '';
  static const _maxLength = 6;

  void _append(String digit) {
    if (_pin.length < _maxLength) setState(() => _pin += digit);
  }

  void _delete() {
    if (_pin.isNotEmpty) setState(() => _pin = _pin.substring(0, _pin.length - 1));
  }

  void _submit() {
    if (_pin.length >= 4) Navigator.of(context).pop(_pin);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AlertDialog(
      title: Text(widget.title, textAlign: TextAlign.center),
      content: SizedBox(
        width: 280,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: List.generate(_maxLength, (i) => Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Container(
                  width: 16,
                  height: 16,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: i < _pin.length
                        ? theme.colorScheme.primary
                        : Colors.transparent,
                    border: Border.all(
                      color: i < _pin.length
                          ? theme.colorScheme.primary
                          : theme.colorScheme.outlineVariant,
                      width: 2,
                    ),
                  ),
                ),
              )),
            ),
            const SizedBox(height: 24),
            for (final row in [['1','2','3'], ['4','5','6'], ['7','8','9'], ['','0','del']])
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: row.map((d) {
                    if (d.isEmpty) return const SizedBox(width: 72);
                    if (d == 'del') {
                      return SizedBox(
                        width: 72,
                        height: 56,
                        child: IconButton(
                          icon: const Icon(Icons.backspace_outlined),
                          onPressed: _delete,
                          tooltip: 'Delete',
                        ),
                      );
                    }
                    return Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 4),
                      child: SizedBox(
                        width: 72,
                        height: 56,
                        child: OutlinedButton(
                          onPressed: () => _append(d),
                          child: Text(d, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold)),
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(null),
          child: const Text('Cancel'),
        ),
        FilledButton.icon(
          onPressed: _pin.length >= 4 ? _submit : null,
          icon: const Icon(Icons.login),
          label: const Text('Switch User'),
        ),
      ],
    );
  }
}
