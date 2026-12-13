import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../../core/constants/app_colors.dart';
import '../services/phone_tracker_service.dart';

/// "Use this phone as a GPS tracker": a switch, the phone's device id and its QR code.
/// A fleet manager claims the phone on the GPS devices page by scanning the QR code
/// (or typing the id), then authorizes it and binds it to a vehicle, like any tracker.
class PhoneTrackerCard extends ConsumerWidget {
  const PhoneTrackerCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tracking = ref.watch(phoneTrackerProvider);
    final tracker = ref.read(phoneTrackerProvider.notifier);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Card(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(Icons.my_location, color: tracking ? AppColors.success : AppColors.textSecondaryLight),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Use this phone as a tracker',
                          style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w600)),
                      Text(
                        tracking ? 'Sending the position every 15 seconds while the app is open' : 'Off',
                        style: GoogleFonts.inter(
                          fontSize: 12,
                          color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
                        ),
                      ),
                    ],
                  ),
                ),
                Tooltip(
                  message: tracking ? 'Stop tracking this phone' : 'Start tracking this phone',
                  child: Switch(
                    value: tracking,
                    onChanged: (_) async {
                      await tracker.toggle();
                      if (!context.mounted) return;
                      if (!ref.read(phoneTrackerProvider)) {
                        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
                          content: Text('Tracking is off. Allow location access and turn on location to track this phone.'),
                        ));
                      }
                    },
                  ),
                ),
              ],
            ),
            if (tracking) ...[
              const SizedBox(height: 4),
              Row(
                children: [
                  Expanded(
                    child: SelectableText(
                      tracker.deviceId,
                      style: GoogleFonts.robotoMono(fontSize: 11),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Copy the device id',
                    icon: const Icon(Icons.copy, size: 18),
                    onPressed: () async {
                      await tracker.copyDeviceId();
                      if (!context.mounted) return;
                      ScaffoldMessenger.of(context)
                          .showSnackBar(const SnackBar(content: Text('Device id copied')));
                    },
                  ),
                  IconButton(
                    tooltip: 'Show the QR code to claim this phone',
                    icon: const Icon(Icons.qr_code_2, size: 20),
                    onPressed: () => showDialog<void>(
                      context: context,
                      builder: (dialogContext) => AlertDialog(
                        title: const Text('Claim this phone'),
                        content: SizedBox(
                          width: 240,
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              QrImageView(data: tracker.deviceId, size: 220, backgroundColor: Colors.white),
                              const SizedBox(height: 8),
                              const Text(
                                'On GPS devices, choose Claim and scan this code. Then authorize the phone and bind it to the vehicle.',
                                textAlign: TextAlign.center,
                              ),
                            ],
                          ),
                        ),
                        actions: [
                          TextButton(
                            onPressed: () => Navigator.of(dialogContext).pop(),
                            child: const Text('Close'),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
