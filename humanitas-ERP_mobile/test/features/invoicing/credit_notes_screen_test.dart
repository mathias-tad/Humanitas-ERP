import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/invoicing_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/invoicing_providers.dart';
import 'package:humanitas_erp_mobile/features/invoicing/repositories/invoicing_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/screens/credit_notes_screen.dart';

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _StubAuthNotifier extends AuthNotifier {
  _StubAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }
}

class _FakeInvoicingRepository implements InvoicingRepository {
  final InvoicePage page;
  final types = <String>[];
  _FakeInvoicingRepository(this.page);

  @override
  Future<InvoicePage> list({
    String state = '',
    String documentType = '',
    String filter = '',
    String search = '',
    String? customerId,
    String paymentState = '',
    int page = 1,
    int limit = 40,
  }) async {
    types.add(documentType);
    return this.page;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

AuthState _auth({List<String> permissions = const ['view_invoices']}) => AuthState(
      status: AuthStatus.authenticated,
      user: UserModel(
        id: 'u1',
        email: 'user@example.com',
        fullName: 'Test User',
        role: 'employee',
      ),
      permissions: permissions,
      enabledFeatures: const ['invoicing'],
    );

Widget _wrap(Widget child, {required AuthState auth, InvoicePage? page, _FakeInvoicingRepository? repo}) {
  return ProviderScope(
    overrides: [
      authProvider.overrideWith((_) => _StubAuthNotifier(auth)),
      invoicingRepositoryProvider.overrideWithValue(
        repo ??
            _FakeInvoicingRepository(
              page ?? const InvoicePage(items: [], page: 1, limit: 40, total: 0),
            ),
      ),
    ],
    child: MaterialApp(theme: AppTheme.lightTheme, home: child),
  );
}

void main() {
  testWidgets('CreditNotesScreen renders list of credit notes', (tester) async {
    const page = InvoicePage(
      items: [
        InvoiceRow(
          id: 'cn1',
          name: 'CRE/2026/0001',
          documentType: 'CRE',
          state: 'posted',
          customerName: 'Abebe Trading',
          amountTotal: 1500,
          currency: 'ETB',
        ),
      ],
      page: 1,
      limit: 40,
      total: 1,
    );

    final repo = _FakeInvoicingRepository(page);
    await tester.pumpWidget(_wrap(const CreditNotesScreen(), auth: _auth(), repo: repo));
    await tester.pumpAndSettle();

    // The API filters credit notes by the MoR document type CRE.
    expect(repo.types, everyElement('CRE'));
    expect(find.text('Credit Notes'), findsOneWidget);
    expect(find.text('CRE/2026/0001'), findsOneWidget);
    expect(find.textContaining('Abebe Trading'), findsOneWidget);
  });

  testWidgets('CreditNotesScreen shows empty state when no credit notes', (tester) async {
    await tester.pumpWidget(_wrap(const CreditNotesScreen(), auth: _auth()));
    await tester.pumpAndSettle();

    expect(find.text('No credit notes found'), findsOneWidget);
  });

  testWidgets('CreditNotesScreen denies access without permission', (tester) async {
    await tester.pumpWidget(
      _wrap(const CreditNotesScreen(), auth: _auth(permissions: const [])),
    );
    await tester.pumpAndSettle();

    expect(find.text('Access denied'), findsOneWidget);
  });
}
