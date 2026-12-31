import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/withholding_cert_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/withholding_certs_providers.dart';
import 'package:humanitas_erp_mobile/features/invoicing/repositories/withholding_certs_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/screens/new_withholding_certificate_screen.dart';

// The shape of POST /invoicing/withholding-certificates/lookup (fake TINs).
Map<String, dynamic> lookupJson({Map<String, dynamic>? existing}) => {
      'invoice': {
        'registered': true, 'irn': 'f' * 64, 'document_type': 'INV', 'document_number': 'S-1', 'document_date': '29-12-2026T10:00:00',
        'seller': {'tin': '0000000002', 'legal_name': 'Test Supplier PLC'},
        'buyer_tin': '0000000001',
        'lines': [
          {'line': 1, 'description': 'Cement', 'quantity': 10, 'total': 6900},
        ],
        'total': 6900, 'tax': 900, 'excise': 0, 'pre_tax': 6000, 'currency': 'ETB', 'exchange_rate': 1,
      },
      'vendor': {'id': 'v1', 'name': 'Test Supplier'},
      'bill': null,
      'existing': existing,
      'suggested': {'withhold_type': 'TWHT', 'withhold_rate': 3, 'pre_tax_amount': 6000, 'withholding_amount': 180},
    };

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _StubAuthNotifier extends AuthNotifier {
  _StubAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }
}

class _FakeRepo implements WithholdingCertsRepository {
  final irns = <String>[];
  Map<String, dynamic> answer = lookupJson();
  @override
  Future<IrnLookup> lookup(String irn) async {
    irns.add(irn);
    return IrnLookup.fromJson(answer);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

Widget _wrap(_FakeRepo repo) => ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _StubAuthNotifier(AuthState(
              status: AuthStatus.authenticated,
              user: UserModel(id: 'u1', email: 'user@example.com', fullName: 'Test User', role: 'employee'),
              permissions: const ['create_withholding_certificates', 'send_withholding_certificates'],
              enabledFeatures: const ['invoicing', 'einvoicing'],
            ))),
        withholdingCertsRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(theme: AppTheme.lightTheme, home: const NewWithholdingCertificateScreen()),
    );

void main() {
  test('parses what MoR holds for the IRN and the suggested withholding', () {
    final l = IrnLookup.fromJson(lookupJson());
    expect(l.invoice.sellerTin, '0000000002');
    expect(l.invoice.sellerName, 'Test Supplier PLC');
    expect(l.invoice.preTax, 6000);
    expect(l.invoice.lines.single.description, 'Cement');
    expect(l.withholdRate, 3);
    expect(l.withholdingAmount, 180);
    expect(l.billId, isNull);
    expect(l.existingId, isNull);
  });

  testWidgets('gets the supplier invoice from MoR and offers create and send', (tester) async {
    final repo = _FakeRepo();
    await tester.pumpWidget(_wrap(repo));
    await tester.enterText(find.byKey(const Key('wh-irn')), 'f' * 64);
    await tester.pump();
    await tester.tap(find.text('Get from MoR'));
    await tester.pumpAndSettle();
    expect(repo.irns.single, 'f' * 64);
    expect(find.text('Test Supplier PLC'), findsOneWidget);
    expect(find.text('180.00'), findsOneWidget);
    expect(find.text('Create and send to MoR'), findsOneWidget);
  });

  testWidgets('says when the invoice is already withheld', (tester) async {
    final repo = _FakeRepo()..answer = lookupJson(existing: {'id': 'w1', 'certificate_number': 'WHC/2026/00001'});
    await tester.pumpWidget(_wrap(repo));
    await tester.enterText(find.byKey(const Key('wh-irn')), 'f' * 64);
    await tester.pump();
    await tester.tap(find.text('Get from MoR'));
    await tester.pumpAndSettle();
    expect(find.text('Already withheld: WHC/2026/00001'), findsOneWidget);
    expect(find.text('Create and send to MoR'), findsNothing);
  });
}
