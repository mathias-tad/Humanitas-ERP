import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:image_picker/image_picker.dart';

import '../providers/fleet_providers.dart';

/// Rental check-out / check-in inspection form.
class RentalInspectionScreen extends ConsumerStatefulWidget {
  final String bookingId;
  const RentalInspectionScreen({super.key, required this.bookingId});

  @override
  ConsumerState<RentalInspectionScreen> createState() => _RentalInspectionScreenState();
}

class _RentalInspectionScreenState extends ConsumerState<RentalInspectionScreen> {
  final _odometerCtrl = TextEditingController();
  final _engineHoursCtrl = TextEditingController();
  final _damageNotesCtrl = TextEditingController();
  double _fuelLevel = 100;
  String? _photoPath;
  bool _saving = false;

  // Accessories checklist
  final Map<String, bool> _accessories = {
    'Spare tyre': false,
    'Jack': false,
    'Warning triangle': false,
    'First aid kit': false,
    'Fire extinguisher': false,
  };

  @override
  void dispose() {
    _odometerCtrl.dispose();
    _engineHoursCtrl.dispose();
    _damageNotesCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickPhoto() async {
    final picker = ImagePicker();
    final image = await picker.pickImage(source: ImageSource.camera, maxWidth: 1200);
    if (image != null && mounted) {
      setState(() => _photoPath = image.path);
    }
  }

  Future<void> _submit() async {
    setState(() => _saving = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    final nav = Navigator.of(context);
    try {
      await ref.read(fleetRepositoryProvider).createInspection({
        'booking_id': widget.bookingId,
        if (_odometerCtrl.text.trim().isNotEmpty)
          'odometer_km': double.tryParse(_odometerCtrl.text),
        if (_engineHoursCtrl.text.trim().isNotEmpty)
          'engine_hours': double.tryParse(_engineHoursCtrl.text),
        'fuel_level': _fuelLevel.round(),
        if (_damageNotesCtrl.text.trim().isNotEmpty)
          'damage_notes': _damageNotesCtrl.text.trim(),
        if (_photoPath != null) 'photo_path': _photoPath,
        'accessories': _accessories,
      });
      messenger.showSnackBar(
        const SnackBar(content: Text('Inspection saved'), backgroundColor: AppColors.success),
      );
      nav.pop();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Error: $e'), backgroundColor: errorColor));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Vehicle Inspection')),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // ── Meter readings ───────────────────────────────────────
            Text('Meter Readings', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            TextField(
              controller: _odometerCtrl,
              decoration: const InputDecoration(
                labelText: 'Odometer (km)',
                border: OutlineInputBorder(),
                prefixIcon: Icon(Icons.speed),
              ),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _engineHoursCtrl,
              decoration: const InputDecoration(
                labelText: 'Engine hours',
                border: OutlineInputBorder(),
                prefixIcon: Icon(Icons.timer),
              ),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
            ),

            const SizedBox(height: 20),

            // ── Fuel / charge level ──────────────────────────────────
            Text('Fuel / Charge Level', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Row(
              children: [
                const Icon(Icons.local_gas_station, color: AppColors.warning),
                Expanded(
                  child: Slider(
                    value: _fuelLevel,
                    min: 0,
                    max: 100,
                    divisions: 20,
                    label: '${_fuelLevel.round()}%',
                    onChanged: (v) => setState(() => _fuelLevel = v),
                  ),
                ),
                Text('${_fuelLevel.round()}%', style: GoogleFonts.inter(fontWeight: FontWeight.w600)),
              ],
            ),

            const SizedBox(height: 20),

            // ── Damage notes ─────────────────────────────────────────
            Text('Damage Notes', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            TextField(
              controller: _damageNotesCtrl,
              decoration: const InputDecoration(
                labelText: 'Describe any damage',
                border: OutlineInputBorder(),
              ),
              maxLines: 3,
            ),

            const SizedBox(height: 20),

            // ── Photo capture ────────────────────────────────────────
            Text('Photo', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w700)),
            SizedBox(height: 8),
            if (_photoPath != null)
              Container(
                height: 120,
                width: double.infinity,
                decoration: BoxDecoration(
                  color: Theme.of(context).colorScheme.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: Theme.of(context).dividerColor),
                ),
                child: Center(
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(Icons.check_circle, color: AppColors.success),
                      const SizedBox(width: 8),
                      Text('Photo captured', style: GoogleFonts.inter(color: AppColors.success)),
                    ],
                  ),
                ),
              )
            else
              OutlinedButton.icon(
                onPressed: _pickPhoto,
                icon: const Icon(Icons.camera_alt),
                label: const Text('Take photo'),
              ),

            const SizedBox(height: 20),

            // ── Signatures (placeholder) ─────────────────────────────
            Text('Customer Signature', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w700)),
            SizedBox(height: 8),
            Container(
              height: 80,
              width: double.infinity,
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: Theme.of(context).dividerColor),
              ),
              child: Center(child: Text('Signature capture coming soon', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
            ),

            SizedBox(height: 12),
            Text('Staff Signature', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w700)),
            SizedBox(height: 8),
            Container(
              height: 80,
              width: double.infinity,
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.surfaceContainerHighest,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: Theme.of(context).dividerColor),
              ),
              child: Center(child: Text('Signature capture coming soon', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
            ),

            const SizedBox(height: 20),

            // ── Accessories checklist ────────────────────────────────
            Text('Accessories Checklist', style: GoogleFonts.inter(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            ...(_accessories.keys.map((key) => CheckboxListTile(
                  title: Text(key, style: GoogleFonts.inter(fontSize: 14)),
                  value: _accessories[key],
                  onChanged: (v) => setState(() => _accessories[key] = v ?? false),
                  controlAffinity: ListTileControlAffinity.leading,
                  dense: true,
                ))),

            const SizedBox(height: 24),

            // ── Submit ───────────────────────────────────────────────
            SizedBox(
              width: double.infinity,
              height: 48,
              child: ElevatedButton(
                onPressed: _saving ? null : _submit,
                style: ElevatedButton.styleFrom(
                  backgroundColor: Theme.of(context).colorScheme.primary,
                  foregroundColor: Colors.white,
                ),
                child: _saving
                    ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Text('Submit Inspection'),
              ),
            ),

            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }
}
