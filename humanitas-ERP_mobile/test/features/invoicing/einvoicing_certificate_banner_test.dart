import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/invoicing/widgets/einvoicing_certificate_banner.dart';

void main() {
  group('certificate banner text', () {
    test('expired: sending to MoR stops', () {
      final s = EinvoicingCertificateState.fromJson({'has_certificate': true, 'certificate_days_left': -22, 'certificate_expires_at': '2026-12-03T07:16:50.000Z'});
      expect(s.expired, isTrue);
      expect(certificateBannerText(s), contains('expired on 2026-12-03'));
      expect(certificateBannerText(s), contains('nothing can be sent to MoR'));
    });

    test('expiring within 30 days', () {
      final s = EinvoicingCertificateState.fromJson({'has_certificate': true, 'certificate_days_left': 1, 'certificate_expires_at': '2027-01-01'});
      expect(certificateBannerText(s), contains('expires in 1 day (2027-01-01)'));
      final t = EinvoicingCertificateState.fromJson({'has_certificate': true, 'certificate_days_left': '14', 'certificate_expires_at': '2027-01-08'});
      expect(certificateBannerText(t), contains('expires in 14 days'));
    });

    test('nothing to say when valid for long or no certificate', () {
      expect(certificateBannerText(EinvoicingCertificateState.fromJson({'has_certificate': true, 'certificate_days_left': 90})), isNull);
      expect(certificateBannerText(EinvoicingCertificateState.fromJson({'has_certificate': false, 'certificate_days_left': -3})), isNull);
      expect(certificateBannerText(EinvoicingCertificateState.fromJson({})), isNull);
    });
  });

  testWidgets('shows the banner only when needed', (tester) async {
    // A new key gives each case its own ProviderScope: a scope keeps its first override's value.
    Future<void> pump(EinvoicingCertificateState? s) => tester.pumpWidget(ProviderScope(
          key: UniqueKey(),
          overrides: [einvoicingCertificateProvider.overrideWith((ref) async => s)],
          child: const MaterialApp(home: Scaffold(body: Column(children: [EinvoicingCertificateBanner()]))),
        ));
    await pump(const EinvoicingCertificateState(hasCertificate: true, daysLeft: -2, expiresAt: '2026-12-23'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('einvoicing-certificate-banner')), findsOneWidget);
    expect(find.textContaining('expired on 2026-12-23'), findsOneWidget);

    await pump(const EinvoicingCertificateState(hasCertificate: true, daysLeft: 200, expiresAt: '2027-07-01'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('einvoicing-certificate-banner')), findsNothing);

    await pump(null);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('einvoicing-certificate-banner')), findsNothing);
  });
}
