import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../models/tracker_models.dart';
import '../providers/fleet_providers.dart';

/// Add a GPS device by hand (before it has connected): its IMEI is registered to this company at
/// once, so its first message is taken without going through Unclaimed.
class AddGpsDeviceDialog extends ConsumerStatefulWidget {
  final bool canAuthorize;
  const AddGpsDeviceDialog({super.key, required this.canAuthorize});

  @override
  ConsumerState<AddGpsDeviceDialog> createState() => _AddGpsDeviceDialogState();
}

class _AddGpsDeviceDialogState extends ConsumerState<AddGpsDeviceDialog> {
  final _imei = TextEditingController();
  final _name = TextEditingController();
  final _sim = TextEditingController();
  final _notes = TextEditingController();
  String _modelKey = 'teltonika';
  String _carrier = simCarriers.first;
  late bool _authorizeNow = widget.canAuthorize;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _imei.dispose();
    _name.dispose();
    _sim.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _scan() async {
    final result = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const BarcodeCaptureScreen(title: 'Scan IMEI or phone QR code')),
    );
    if (result == null || !mounted) return;
    setState(() => _imei.text = cleanDeviceId(result));
  }

  Future<void> _save() async {
    final id = cleanDeviceId(_imei.text);
    if (id.isEmpty) {
      setState(() => _error = 'Enter or scan the IMEI');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    final model = trackerModelByKey(_modelKey);
    final repo = ref.read(fleetRepositoryProvider);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    try {
      final deviceId = await repo.addGpsDevice({
        'imei': id,
        if (_name.text.trim().isNotEmpty) 'name': _name.text.trim(),
        if (model.key != 'other') 'model': model.label,
        'protocol': model.protocol,
        if (_sim.text.trim().isNotEmpty) 'sim_number': _sim.text.trim(),
        if (_sim.text.trim().isNotEmpty) 'sim_carrier': _carrier,
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
      });
      final authorized = _authorizeNow && widget.canAuthorize;
      if (authorized) await repo.authorizeDevice(deviceId);
      ref.invalidate(gpsDevicesProvider('pending'));
      ref.invalidate(gpsDevicesProvider('authorized'));
      navigator.pop();
      messenger.showSnackBar(SnackBar(
        content: Text(authorized
            ? 'Device added and authorized: bind it to a vehicle'
            : 'Device added: authorize it, then bind it to a vehicle'),
      ));
    } catch (e) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = e.toString().replaceFirst('Exception: ', '');
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final model = trackerModelByKey(_modelKey);
    final baseUrl = ref.read(apiClientProvider).dio.options.baseUrl;
    final host = Uri.tryParse(baseUrl)?.host ?? 'your server';
    return AlertDialog(
      title: const Text('Add GPS device'),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _imei,
                    decoration: InputDecoration(
                      labelText: 'IMEI / Device ID *',
                      errorText: _error,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                IconButton(
                  tooltip: 'Scan the IMEI barcode or the phone QR code',
                  icon: const Icon(Icons.qr_code_scanner),
                  onPressed: _saving ? null : _scan,
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _name,
              decoration: const InputDecoration(labelText: 'Name', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: _modelKey,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Tracker model', border: OutlineInputBorder()),
              items: [
                for (final m in trackerModels)
                  DropdownMenuItem(value: m.key, child: Text(m.label, overflow: TextOverflow.ellipsis)),
              ],
              onChanged: (v) => setState(() => _modelKey = v ?? 'other'),
            ),
            const SizedBox(height: 8),
            Text('Send to: ${trackerTarget(model, host)}', style: Theme.of(context).textTheme.bodySmall),
            const SizedBox(height: 12),
            TextField(
              controller: _sim,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'SIM number', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: _carrier,
              decoration: const InputDecoration(labelText: 'SIM carrier', border: OutlineInputBorder()),
              items: [for (final c in simCarriers) DropdownMenuItem(value: c, child: Text(c))],
              onChanged: (v) => setState(() => _carrier = v ?? simCarriers.first),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _notes,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'Notes', border: OutlineInputBorder()),
            ),
            if (widget.canAuthorize)
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Authorize now'),
                value: _authorizeNow,
                onChanged: (v) => setState(() => _authorizeNow = v),
              ),
          ],
        ),
      ),
      actions: [
        TextButton(onPressed: _saving ? null : () => Navigator.of(context).pop(), child: const Text('Cancel')),
        FilledButton(
          onPressed: _saving ? null : _save,
          child: _saving
              ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : const Text('Add device'),
        ),
      ],
    );
  }
}
