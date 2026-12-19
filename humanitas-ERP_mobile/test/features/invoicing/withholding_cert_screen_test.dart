import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/withholding_cert_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/withholding_certs_providers.dart';
import 'package:humanitas_erp_mobile/features/invoicing/screens/withholding_certificates_screen.dart';

/// A minimal auth state that grants all permissions and all modules.
AuthState _fullAuth() => AuthState(
      status: AuthStatus.authenticated,
      permissions: [
        'view_withholding_certificates',
        'create_withholding_certificates',
        'edit_withholding_certificates',
        'delete_withholding_certificates',
        'confirm_withholding_certificates',
        'send_withholding_certificates',
        'cancel_withholding_certificates',
      ],
      enabledFeatures: ['invoicing'],
    );

/// A sample paged response with two certificates.
final _samplePage = CertPage(
  rows: [
    CertRow.fromJson({
      'id': 'cert-1',
      'certificate_number': 'WHC/2026/00001',
      'vendor_name': 'Acme Trading',
      'vendor_tin': '0012345678',
      'withhold_type': 'TWHT',
      'withhold_rate': 3,
      'pre_tax_amount': 10000,
      'withholding_amount': 300,
      'state': 'draft',
      'eims_status': 'draft',
      'certificate_date': '2026-12-15',
    }),
    CertRow.fromJson({
      'id': 'cert-2',
      'certificate_number': 'WHC/2026/00002',
      'vendor_name': 'Blue Nile Supplies',
      'vendor_tin': '9876543210',
      'withhold_type': 'TWHT',
      'withhold_rate': 3,
      'pre_tax_amount': 50000,
      'withholding_amount': 1500,
      'state': 'sent',
      'eims_status': 'registered',
      'rrn': 'RRN-999',
      'certificate_date': '2026-12-16',
    }),
  ],
  page: 1,
  total: 2,
);

void main() {
  group('WithholdingCertificatesScreen', () {
    testWidgets('renders list with certificate rows', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((_) => _StubAuthNotifier(_fullAuth())),
            withholdingCertPagesProvider.overrideWith(
              (ref, query) => Future.value(_samplePage),
            ),
          ],
          child: const MaterialApp(home: WithholdingCertificatesScreen()),
        ),
      );
      // Let the FutureProvider resolve.
      await tester.pumpAndSettle();

      // The title bar shows.
      expect(find.text('Withholding certificates'), findsOneWidget);

      // Both certificate rows appear.
      expect(find.text('WHC/2026/00001'), findsOneWidget);
      expect(find.text('WHC/2026/00002'), findsOneWidget);

      // Vendor names appear in the subtitle area.
      expect(find.textContaining('Acme Trading'), findsOneWidget);
      expect(find.textContaining('Blue Nile Supplies'), findsOneWidget);

      // State badges appear (cert-1 is 'Draft'; the chip says 'Drafts', so only one exact match).
      expect(find.text('Draft'), findsOneWidget);

      // MoR badge for cert-2 plus the 'Registered' tab chip: at least one present.
      expect(find.text('Registered'), findsAtLeastNWidgets(1));

      // The FAB for creating a new certificate is present (tooltip check).
      expect(find.byTooltip('Create withholding certificate'), findsOneWidget);
    });

    testWidgets('shows access denied without permission', (tester) async {
      final noPerms = AuthState(
        status: AuthStatus.authenticated,
        permissions: const [],
        enabledFeatures: const ['invoicing'],
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((_) => _StubAuthNotifier(noPerms)),
          ],
          child: const MaterialApp(home: WithholdingCertificatesScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Access denied'), findsOneWidget);
    });

    testWidgets('shows access denied without module subscription', (tester) async {
      final noModule = AuthState(
        status: AuthStatus.authenticated,
        permissions: const ['view_withholding_certificates'],
        enabledFeatures: const ['hrms'], // subscribed to something, but not invoicing
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((_) => _StubAuthNotifier(noModule)),
          ],
          child: const MaterialApp(home: WithholdingCertificatesScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('Access denied'), findsOneWidget);
    });

    testWidgets('tab chips are rendered', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((_) => _StubAuthNotifier(_fullAuth())),
            withholdingCertPagesProvider.overrideWith(
              (ref, query) => Future.value(const CertPage(rows: [], page: 1, total: 0)),
            ),
          ],
          child: const MaterialApp(home: WithholdingCertificatesScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('All'), findsOneWidget);
      expect(find.text('Drafts'), findsOneWidget);
      expect(find.text('Confirmed'), findsOneWidget);
      expect(find.text('Registered'), findsOneWidget);
      expect(find.text('Cancelled'), findsOneWidget);
    });

    testWidgets('shows empty message when no certificates', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((_) => _StubAuthNotifier(_fullAuth())),
            withholdingCertPagesProvider.overrideWith(
              (ref, query) => Future.value(const CertPage(rows: [], page: 1, total: 0)),
            ),
          ],
          child: const MaterialApp(home: WithholdingCertificatesScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('No withholding certificates here.'), findsOneWidget);
    });

    testWidgets('FAB hidden when user lacks create permission', (tester) async {
      final viewOnly = AuthState(
        status: AuthStatus.authenticated,
        permissions: const ['view_withholding_certificates'],
        enabledFeatures: const ['invoicing'],
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((_) => _StubAuthNotifier(viewOnly)),
            withholdingCertPagesProvider.overrideWith(
              (ref, query) => Future.value(const CertPage(rows: [], page: 1, total: 0)),
            ),
          ],
          child: const MaterialApp(home: WithholdingCertificatesScreen()),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.byTooltip('Create withholding certificate'), findsNothing);
    });
  });
}

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _StubAuthNotifier extends AuthNotifier {
  _StubAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }

  @override
  Future<void> checkAuthStatus() async {}
}
