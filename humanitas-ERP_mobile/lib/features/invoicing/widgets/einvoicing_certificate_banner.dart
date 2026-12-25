import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/providers.dart';

/// The INSA certificate's state, from the e-invoicing settings.
class EinvoicingCertificateState {
  final bool hasCertificate;
  final int? daysLeft;
  final String? expiresAt;

  const EinvoicingCertificateState({required this.hasCertificate, this.daysLeft, this.expiresAt});

  factory EinvoicingCertificateState.fromJson(Map<String, dynamic> j) {
    final d = j['certificate_days_left'];
    return EinvoicingCertificateState(
      hasCertificate: j['has_certificate'] == true,
      daysLeft: d is num ? d.toInt() : int.tryParse('${d ?? ''}'),
      expiresAt: j['certificate_expires_at']?.toString(),
    );
  }

  bool get expired => hasCertificate && daysLeft != null && daysLeft! < 0;
  bool get expiring => hasCertificate && daysLeft != null && daysLeft! >= 0 && daysLeft! <= 30;
}

/// What the banner says, or null when nothing needs saying.
String? certificateBannerText(EinvoicingCertificateState s) {
  final day = (s.expiresAt ?? '').length >= 10 ? s.expiresAt!.substring(0, 10) : (s.expiresAt ?? '');
  if (s.expired) {
    return 'The INSA certificate expired on $day: nothing can be sent to MoR until the renewed certificate is installed (web: Settings → E-invoicing → Certificates).';
  }
  if (s.expiring) {
    final d = s.daysLeft!;
    return 'The INSA certificate expires in $d day${d == 1 ? '' : 's'} ($day). Request the renewal on the web: Settings → E-invoicing → Certificates.';
  }
  return null;
}

/// Loaded only for people who can see e-invoicing; any error hides the banner.
final einvoicingCertificateProvider = FutureProvider.autoDispose<EinvoicingCertificateState?>((ref) async {
  try {
    final res = await ref.watch(apiClientProvider).dio.get('/invoicing/e-invoicing/settings');
    final data = res.data;
    return data is Map<String, dynamic> ? EinvoicingCertificateState.fromJson(data) : null;
  } catch (_) {
    return null;
  }
});

class EinvoicingCertificateBanner extends ConsumerWidget {
  const EinvoicingCertificateBanner({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = ref.watch(einvoicingCertificateProvider).asData?.value;
    if (s == null) return const SizedBox.shrink();
    final text = certificateBannerText(s);
    if (text == null) return const SizedBox.shrink();
    final color = s.expired ? AppColors.error : AppColors.warning;
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
      child: Container(
        key: const Key('einvoicing-certificate-banner'),
        width: double.infinity,
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: color.withValues(alpha: 0.4)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.warning_amber_rounded, color: color, size: 20),
            const SizedBox(width: 8),
            Expanded(child: Text(text, style: const TextStyle(fontSize: 13))),
          ],
        ),
      ),
    );
  }
}
